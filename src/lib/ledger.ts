import type { DataCellValue, DataColumn, DataRow, DataTable } from "@/types/data-table"
import type { LedgerFilter, LedgerGroupMode, LedgerSortDirection, LedgerView } from "@/types/workspace"
import { DATA_TABLE_VERSION } from "@/types/data-table"
import type { ColumnMatch } from "@/lib/data-table"
import { cellValue, emptyColumn, emptyRow, groupRows, valueText } from "@/lib/data-table"

/**
 * 账目块的财务口径 —— 求和、余额、金额格式化、分组小计。
 *
 * 视图(`LedgerBlockView`)与导出快照(`serialize.ts` 的 `ledgerHtml`)共同消费这一份:
 * 「编辑器里算出多少,双击打开就是多少」由单一真源保证,不靠两处各写一套公式对齐。
 *
 * 金额只是数字列上的值(不新增列类型):格式化是账目视图的事,`.tbl` 里存纯数字,
 * 与 Excel 等外部工具互换无损。收入 / 支出列不限定类型 —— 非数字值在求和里按空处理,
 * 与「指向的列被删后退化为未设置」同一立场,渲染时自愈。
 */

/**
 * 金额配色(收入红 / 支出绿,涨红跌绿口径)。
 *
 * 浅色值有三处消费者:编辑器 token(`style.css` 的 `--color-ledger-*`)、导出 CSS
 * (`typography.ts` 插值)、以及本条常量本身。三处必须一致,由 `design/theme-check.html`
 * 逐通道核对 —— 和品牌色镜像图标 tokens 是同一手法。
 */
export const LEDGER_INCOME_COLOR = "#a32d2d"
export const LEDGER_EXPENSE_COLOR = "#3b6d11"

/**
 * 深色外观下的同一对颜色:保色相、提明度,在卡片底 #171717 上 ≥4.5。
 * 浅色那两支落在 oklch(0.145) 的底上只有 2.8 / 3.2 —— 深色界面里金额等于被抹掉。
 */
export const LEDGER_INCOME_COLOR_DARK = "#d45b55"
export const LEDGER_EXPENSE_COLOR_DARK = "#5b8f39"

/** 一组求和结果:`net = income − expense`。 */
export interface LedgerTotals {
  income: number
  expense: number
  net: number
}

/**
 * 新建账目表的预置内容:`日期 / 摘要 / 收入 / 支出` 四列 + 一空行,附上日期列与收入 /
 * 支出两列的 id —— 插入账目块时按它把块指好(并按日期倒序起手),三种记账场景开箱即录。
 * 预置列是**普通列**(date / text / number),不引入新的列类型;用户后续改名、加列都不受影响。
 */
export function createLedgerPreset(): {
  table: DataTable
  dateColumnId: string
  incomeColumnId: string
  expenseColumnId: string
} {
  const date = emptyColumn("日期", "date")
  const summary = emptyColumn("摘要")
  const income = emptyColumn("收入", "number")
  const expense = emptyColumn("支出", "number")
  const columns = [date, summary, income, expense]
  return { table: { version: DATA_TABLE_VERSION, columns, rows: [emptyRow(columns)] }, dateColumnId: date.id, incomeColumnId: income.id, expenseColumnId: expense.id }
}

/** 某一列在某行上的数值。非数字(null / 文本)按 0 求和,但返回 null 让展示层区分「空格」。 */
function numberAt(row: DataRow, column: DataColumn | null): number | null {
  if (column === null) return null
  const value = cellValue(row, column)
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function sumOf(rows: readonly DataRow[], column: DataColumn | null): number {
  let total = 0
  for (const row of rows) {
    const value = numberAt(row, column)
    if (value !== null) total += value
  }
  return total
}

/**
 * 单「金额」列模式:所有金额写在同一列里,收支方向由 `kind`(收支类型列)给出。
 * 适配「类型 select(收入 / 支出) + 金额 number」的数据表 —— 那里没有独立的收入 / 支出两列。
 */
export interface LedgerAmountSource {
  column: DataColumn
  /** 判定收入 / 支出的列(自动识别含「收入 / 支出」选项或值的 select / 文本列);找不到时为 null,全按支出计。 */
  kind: DataColumn | null
}

/** 一行在单金额列模式下的收支方向:类型显示文本为「收入」计收入,其余(含「支出」与空值)计支出。 */
export function amountDirection(row: DataRow, kind: DataColumn | null): "income" | "expense" {
  if (kind === null) return "expense"
  return valueText(cellValue(row, kind), kind).trim() === "收入" ? "income" : "expense"
}

function kindScore(column: DataColumn, amount: DataColumn, rows: readonly DataRow[]): number {
  if (column.id === amount.id || (column.type !== "select" && column.type !== "text")) return 0
  const names = new Set(column.options.map((option) => option.name.trim()))
  for (const row of rows) {
    const text = valueText(cellValue(row, column), column).trim()
    if (text !== "") names.add(text)
  }
  return (names.has("收入") ? 1 : 0) + (names.has("支出") ? 1 : 0)
}

/**
 * 自动识别收支类型列:优先选同时见过「收入」与「支出」的列,其次只见过其中之一的列
 * (例如目前全是支出的表,只要「类型」列选项里有「支出」就能认出)。列顺序靠前的优先。
 */
export function ledgerKindColumn(columns: readonly DataColumn[], amount: DataColumn, rows: readonly DataRow[]): DataColumn | null {
  let best: DataColumn | null = null
  let bestScore = 0
  for (const column of columns) {
    const score = kindScore(column, amount, rows)
    if (score > bestScore) {
      best = column
      bestScore = score
    }
  }
  return best
}

/** 块上的 `amountColumnId` → 单金额列口径;空串或列被删时返回 null,退回旧双列口径。 */
export function resolveLedgerAmount(amountColumnId: string, columns: readonly DataColumn[], rows: readonly DataRow[]): LedgerAmountSource | null {
  if (amountColumnId === "") return null
  const column = columns.find((item) => item.id === amountColumnId) ?? null
  if (column === null) return null
  return { column, kind: ledgerKindColumn(columns, column, rows) }
}

/** 一段行的合计。单金额列模式(amount 非 null)优先;否则按收入 / 支出两列求和,都为空时恒 0。 */
export function sumRows(
  rows: readonly DataRow[],
  income: DataColumn | null,
  expense: DataColumn | null,
  amount: LedgerAmountSource | null = null,
): LedgerTotals {
  if (amount !== null) {
    let incomeTotal = 0
    let expenseTotal = 0
    for (const row of rows) {
      const value = numberAt(row, amount.column)
      if (value === null) continue
      if (amountDirection(row, amount.kind) === "income") incomeTotal += value
      else expenseTotal += value
    }
    return { income: incomeTotal, expense: expenseTotal, net: incomeTotal - expenseTotal }
  }
  const incomeTotal = income === null ? 0 : sumOf(rows, income)
  const expenseTotal = expense === null ? 0 : sumOf(rows, expense)
  return { income: incomeTotal, expense: expenseTotal, net: incomeTotal - expenseTotal }
}

/**
 * 逐行累计余额:按**行序**(记账发生序)累计 Σ收入 − Σ支出,键是行 id。
 *
 * 分组只是展示顺序,不改变「这笔发生之后账户里剩多少」—— 所以余额永远按原始行序
 * 算,渲染时每行按 id 查自己的那份,分组节里读到的仍是全账口径的余额。
 */
export function balanceMap(
  rows: readonly DataRow[],
  income: DataColumn | null,
  expense: DataColumn | null,
  amount: LedgerAmountSource | null = null,
): Map<string, number> {
  const map = new Map<string, number>()
  let running = 0
  for (const row of rows) {
    if (amount !== null) {
      const value = numberAt(row, amount.column)
      if (value !== null) running += amountDirection(row, amount.kind) === "income" ? value : -value
      map.set(row.id, running)
      continue
    }
    const incomeValue = numberAt(row, income)
    const expenseValue = numberAt(row, expense)
    if (incomeValue !== null) running += incomeValue
    if (expenseValue !== null) running -= expenseValue
    map.set(row.id, running)
  }
  return map
}

// ---- 金额格式化 ----

/** 千分位 + 两位小数,负数带 `-`。`-0` 归一成 `0.00`。 */
export function formatAmount(value: number): string {
  const fixed = (Object.is(value, -0) ? 0 : value).toFixed(2)
  const [whole, decimal] = fixed.split(".")
  const sign = whole !== undefined && whole.startsWith("-") ? "-" : ""
  const digits = sign === "-" ? (whole ?? "0").slice(1) : whole ?? "0"
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  return `${sign}${grouped}.${decimal ?? "00"}`
}

/** 合计行的 ¥ 形态:`¥1,234.50` / `−¥1,234.50`(负号在 ¥ 前,财务惯例)。 */
export function formatYuan(value: number): string {
  return `${value < 0 ? "−" : ""}¥${formatAmount(Math.abs(value))}`
}

/** 收入格:正数带 `+`,负数原样(手输负收入照实显示),零与空留白 —— 零行不值得一个 `+0.00`。 */
export function formatIncome(value: number): string {
  if (value === 0) return ""
  return value > 0 ? `+${formatAmount(value)}` : formatAmount(value)
}

/** 支出格:正数带 `−`(减号,不是连字符),负数原样,零留白。 */
export function formatExpense(value: number): string {
  if (value === 0) return ""
  return value > 0 ? `−${formatAmount(value)}` : formatAmount(value)
}

// ---- 排序 ----

/** 生效的排序:列(被删后落空)+ 方向 + 月份节的读向。 */
export interface LedgerSort {
  column: DataColumn | null
  direction: LedgerSortDirection
  /** 月份节的排序方向:有排序时跟随它,不排序时保持月份升序(既有口径不变)。 */
  monthOrder: LedgerSortDirection
}

/**
 * 块上的两个排序字段 → 一次渲染要用的排序。
 *
 * 「不排序」是 `sortColumnId` 为空串,不是方向为空 —— 方向此时无意义、留着下次用;
 * 但月份节不能跟着一个没生效的方向翻转,所以不排序时 `monthOrder` 恒为升序。
 * 指向的列被删后退化为不排序(与收入 / 支出列的同一自愈立场)。
 */
export function ledgerSort(
  columns: readonly DataColumn[],
  sortColumnId: string,
  direction: LedgerSortDirection,
): LedgerSort {
  const column = sortColumnId === "" ? null : columns.find((item) => item.id === sortColumnId) ?? null
  return { column, direction, monthOrder: column === null ? "asc" : direction }
}

/** 空格:null 与空串。`false`(未勾)是一个值,不在这里 —— 勾选列排序时它该排在「勾上」之前。 */
function isBlank(value: DataCellValue): boolean {
  return value === null || value === ""
}

// ---- 筛选 ----

/**
 * 块上的筛选条件 → 一次渲染要用的比对条件(交给 `dt.filterRowsByValues`)。
 *
 * 指向的列被删后那条条件**失效并退出筛选** —— 与收入 / 支出列、排序列的同一自愈
 * 立场。条件是「我想看这个账户 / 这个类目的账」,那一列没了,留着它比只会把整本账
 * 筛空;其余条件照旧生效,块自己回到「只看得到能看的那部分」。
 */
export function ledgerFilters(columns: readonly DataColumn[], filters: readonly LedgerFilter[] | undefined): ColumnMatch[] {
  if (filters === undefined) return []
  const conditions: ColumnMatch[] = []
  for (const filter of filters) {
    const column = columns.find((item) => item.id === filter.columnId)
    if (column !== undefined) conditions.push({ column, value: filter.value })
  }
  return conditions
}

/**
 * 筛选条件的落盘形态:`data-views` 的 JSON(与歌单的 `data-sources` 同一手法)。
 *
 * 值是**显示文本**,里面可能有逗号、等号、引号,用分隔符拼就得再造一套转义规则;
 * JSON 自带转义,`escapeHtml` 再把双引号转成 `&quot;`。键取短名(`i` / `n` / `c`,
 * 条件是 `column` / `value`)—— 这条属性会出现在每一份导出文件的源码里。
 *
 * `n`(页签名)空着就是「按条件现算」,不写:没有名字就不该在文件里留一个空串。
 * 空数组由调用方判掉,不写。
 */
export function encodeLedgerViews(views: readonly LedgerView[]): string {
  return JSON.stringify(
    views.map((view) => {
      const item: Record<string, unknown> = {
        i: view.id,
        c: view.filters.map((filter) => ({ column: filter.columnId, value: filter.value })),
      }
      if (view.name !== "") item["n"] = view.name
      return item
    }),
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * 一组条件的宽容读取:不是数组 → 空;项不是对象的跳过;缺 `column` 的条件没有比对
 * 对象,丢掉;`value` 缺属性按空串 —— 「等于空值」是合法条件,不是缺配置(与统计块
 * `data-filter-value` 缺属性同一口径)。
 */
function decodeConditions(raw: unknown): LedgerFilter[] {
  if (!Array.isArray(raw)) return []
  const filters: LedgerFilter[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    const columnId = item["column"]
    if (typeof columnId !== "string" || columnId === "") continue
    const value = item["value"]
    filters.push({ columnId, value: typeof value === "string" ? value : "" })
  }
  return filters
}

function parseJson(raw: string | null): unknown {
  if (raw === null || raw.trim() === "") return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/**
 * `data-views` → 筛选页签。宽容读取:坏 JSON / 不是数组 → 空;项缺 `i` 的跳过
 * (没有身份就没法记「当前看哪一支」),`c` 缺失按空数组(页签留着,它等于全账,
 * 渲染时不画 —— 名字还在,用户还能回来改)。
 */
export function decodeLedgerViews(raw: string | null): LedgerView[] {
  const parsed = parseJson(raw)
  if (!Array.isArray(parsed)) return []
  const views: LedgerView[] = []
  for (const item of parsed) {
    if (!isRecord(item)) continue
    const id = item["i"]
    if (typeof id !== "string" || id === "") continue
    const name = item["n"]
    views.push({ id, name: typeof name === "string" ? name : "", filters: decodeConditions(item["c"]) })
  }
  return views
}

/**
 * 老账(`data-filters`)→ 一组条件。ADR-0055 之前整块只有一组条件,那组条件现在
 * 就是一支页签 —— 解析端由 `parseLedger` 包成 `createLedgerView`。
 */
export function decodeLedgerFilters(raw: string | null): LedgerFilter[] {
  return decodeConditions(parseJson(raw))
}

let viewSeq = 0

/** 造一支筛选页签。id 只需在块内唯一 —— 它只当列表 `:key` 与 `viewId` 的比对对象。 */
export function createLedgerView(filters: readonly LedgerFilter[] = []): LedgerView {
  viewSeq += 1
  return { id: `v${Date.now().toString(36)}${viewSeq.toString(36)}`, name: "", filters }
}

/** 页签条上的一支(不含固定第一支「全部」)。 */
export interface LedgerTab {
  view: LedgerView
  /** 页签上的字:存了名就用名,否则按条件现算。 */
  label: string
  /** 还活着的条件 —— 指向的列被删掉的那条已经退出。 */
  conditions: ColumnMatch[]
}

/**
 * 页签上的字。存了名就用名(用户改过),否则只写**值**,如 `餐费`、`餐费 · 招行`。
 *
 * 不写「列 = 」:列名在设置菜单那两格下拉上就在眼前,挤进页签会让一支只有一条条件的
 * 页签叫 `类别 = 餐费` —— 一行放不下两支,而真正要区分的东西是值。空值说成「空」,
 * 一个空白的页签认不出是什么。
 */
export function ledgerViewLabel(view: LedgerView, conditions: readonly ColumnMatch[]): string {
  if (view.name !== "") return view.name
  return conditions.map((condition) => (condition.value === "" ? "空" : condition.value)).join(" · ")
}

/**
 * 页签条上除「全部」之外的那几支。
 *
 * 一支页签的条件**全失效**(它筛的列被删光)时不画 —— 此刻它等于全账,画出来就是一支
 * 叫「餐费」却显示全部行、名字在说谎的按钮。返回空数组 = 整条页签条都不画(块回到
 * 「没有筛选」的样子),这条判据由调用方消费,这里不给视图留第二份。
 */
export function ledgerTabs(columns: readonly DataColumn[], views: readonly LedgerView[] | undefined): LedgerTab[] {
  if (views === undefined) return []
  const tabs: LedgerTab[] = []
  for (const view of views) {
    const conditions = ledgerFilters(columns, view.filters)
    if (conditions.length === 0) continue
    tabs.push({ view, label: ledgerViewLabel(view, conditions), conditions })
  }
  return tabs
}


/**
 * 一格参与排序时的可比形态:数字比数字、布尔比布尔,其余比**文本投影**
 * (select 翻选项名、日期是 `YYYY-MM-DD` 的字典序即时间序)。
 */
function compareCells(a: DataCellValue, b: DataCellValue, column: DataColumn): number {
  if (typeof a === "number" && typeof b === "number") return a - b
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b)
  return valueText(a, column).localeCompare(valueText(b, column), "zh-Hans-CN", { numeric: true })
}

/**
 * 按某列排序行,返回**新数组**(不改入参,与 `lib/data-table` 的纯函数性格一致)。
 *
 * 两条口径:
 * - **空格恒在末尾**,不随方向翻转 —— 空不是「最小」,是「不在这条轴上」;让它跟着
 *   倒序跑到最前面,读账时先看见一片空白,那是排序制造的噪声。
 * - **稳定**:同值行保持表内原有先后(`Array.prototype.sort` 在 ES2019 起稳定)。
 *   于是「按类型排序」这类同值成片的排序,片内仍是记账序。
 *
 * 余额不在这里算 —— 累计按表内原始行序走(见 `balanceMap`),排序只改展示。
 */
export function sortRows(rows: readonly DataRow[], sort: LedgerSort): DataRow[] {
  const column = sort.column
  if (column === null) return [...rows]
  const sign = sort.direction === "desc" ? -1 : 1
  return [...rows].sort((a, b) => {
    const va = cellValue(a, column)
    const vb = cellValue(b, column)
    const blankA = isBlank(va)
    const blankB = isBlank(vb)
    if (blankA || blankB) return blankA === blankB ? 0 : blankA ? 1 : -1
    return sign * compareCells(va, vb, column)
  })
}

// ---- 分组与小计 ----

/** 一个账目节:分组键、标题、节内行与节小计。`none` 模式整表一节,标题空串。 */
export interface LedgerSection {
  key: string
  title: string
  rows: readonly DataRow[]
  totals: LedgerTotals
}

export interface LedgerSections {
  sections: readonly LedgerSection[]
  /** 落不进任何节的行(无日期 / 分组列空值)。null = 没有这样的行或不分组。 */
  loose: LedgerSection | null
}

/**
 * 把行按账目口径分节并各配小计。
 *
 * - `none`:整表一节,不画标题,只有底部合计。
 * - `month`:按日期列的 `YYYY-MM-DD` 值派生 `YYYY-MM` 节,节序按月升序 —— 流水账
 *   的自然读法,不需要手排。`monthOrder` 传 desc 时翻成降序(最近一月在最上),
 *   与块的排序方向一致。日期缺失或不像日期的行进 `loose`(标题「无日期」)。
 * - `column`:复用 `dt.groupRows`(与看板列 / 画册节同一套归桶),组序跟首现序;
 *   空值行进 `loose`(标题「未分组」)。
 *
 * 传进来的行序就是**展示序** —— 调用方先用 `sortRows` 排好再分节,这里不再排序行。
 * 指向的列被删后由调用方落成 `mode: "none"` 的等价调用 —— 渲染时自愈,这里不清洗。
 */
export function ledgerSections(
  rows: readonly DataRow[],
  income: DataColumn | null,
  expense: DataColumn | null,
  group: { mode: LedgerGroupMode; column: DataColumn | null; monthOrder?: LedgerSortDirection },
  amount: LedgerAmountSource | null = null,
): LedgerSections {
  const totals = sumRows(rows, income, expense, amount)

  if (group.mode === "none" || group.column === null) {
    return { sections: [{ key: "", title: "", rows, totals }], loose: null }
  }

  const sectionOf = (key: string, title: string, bucket: readonly DataRow[]): LedgerSection => ({
    key,
    title,
    rows: bucket,
    totals: sumRows(bucket, income, expense, amount),
  })

  if (group.mode === "month") {
    const buckets = new Map<string, DataRow[]>()
    const loose: DataRow[] = []
    for (const row of rows) {
      const value = cellValue(row, group.column)
      const month = typeof value === "string" && /^\d{4}-\d{2}/.test(value) ? value.slice(0, 7) : ""
      if (month === "") {
        loose.push(row)
        continue
      }
      const bucket = buckets.get(month)
      if (bucket === undefined) buckets.set(month, [row])
      else bucket.push(row)
    }
    const keys = [...buckets.keys()].sort()
    if (group.monthOrder === "desc") keys.reverse()
    const sections = keys.map((month) => sectionOf(month, month, buckets.get(month) ?? []))
    return { sections, loose: loose.length > 0 ? sectionOf("__nodate__", "无日期", loose) : null }
  }

  const { groups: bucketed, loose } = groupRows(rows, group.column)
  const sections = bucketed.map((bucket) => sectionOf(bucket.key, bucket.title, bucket.rows))
  return { sections, loose: loose.length > 0 ? sectionOf("__ungrouped__", "未分组", loose) : null }
}
