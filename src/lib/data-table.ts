import type {
  DataCellValue,
  DataColumn,
  DataColumnType,
  DataRow,
  DataSelectOption,
  DataTable,
} from "@/types/data-table"
import {
  DATA_TABLE_VERSION,
  MAX_DATA_TABLE_COLUMNS,
} from "@/types/data-table"

/**
 * 数据表几何与（反）序列化。
 *
 * 与 `lib/table.ts` 同一个性格：**全是纯函数**，入参不改、返回新对象，调用方整体替换。
 * 这样 UI 层不必记住「哪个操作是原地、哪个是替换」。
 *
 * 与 `lib/table.ts` 的分别在于**单元格模型**：那边是 `InlineRun[]` 富文本，这边是
 * 按列类型解释的原生值。两边不共用「值」的概念，只共用几何与视觉常量。
 *
 * 序列化（`tableToJson` / `tableFromJson`）不走 `JSON.parse` 的宽松路径就直接写盘 ——
 * **键序必须自己定死**：`JSON.stringify` 对整数样式的键会按数值重排，`"c1"` 这类不含
 * 数字前缀的键虽然不受影响，但把顺序交给引擎是一个不该存在的依赖。所以写出时逐字段
 * 显式构造，而不是把内部对象直接丢给 `stringify`。
 */

const COLUMN_TYPES: readonly DataColumnType[] = ["text", "number", "date", "select", "checkbox", "image"]

export function isDataColumnType(value: string): value is DataColumnType {
  return COLUMN_TYPES.some((type) => type === value)
}

/** 列类型的中文名，菜单直接消费。 */
export function columnTypeLabel(type: DataColumnType): string {
  switch (type) {
    case "text":
      return "文本"
    case "number":
      return "数字"
    case "date":
      return "日期"
    case "select":
      return "单选"
    case "checkbox":
      return "勾选"
    case "image":
      return "图片"
  }
}

/**
 * 该列是否按数字口径排版（右对齐 + 等宽数字）。
 *
 * 只看列类型 `number`。日期刻意不算 —— 账目块的 `isNumberish` 同样把日期排在数字之外，
 * 同一个 `.tbl` 在读它的两个视图里得长一个样。文本列更不按内容猜：输入过程中列会
 * 随内容左右横跳，比左对齐更难用。
 *
 * 引用块与编辑页共用这一条判据，别在模板里各写一份 `column.type === 'number'`。
 */
export function isNumberColumn(column: DataColumn): boolean {
  return column.type === "number"
}

let seq = 0

/**
 * 列 / 行 / 选项 id。
 *
 * 与 `createBlockId` 同样走进程内自增 + 时间戳前缀：只需在**一个文件内**唯一，
 * 因为它只用来在 `values` 里当键、在列表里当 `:key`。不在文件间比较，也就不需要
 * 全局唯一（也就不会因为换台机器而撞）。
 */
function createId(prefix: string): string {
  seq += 1
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}`
}

export function createColumnId(): string {
  return createId("c")
}

export function createRowId(): string {
  return createId("r")
}

export function createOptionId(): string {
  return createId("o")
}

// ---- 构造 ----

/** 某个类型下的空值。`checkbox` 是 `false` 而不是 `null` —— 未勾与空在复选上是一回事。 */
export function emptyValueOf(type: DataColumnType): DataCellValue {
  return type === "checkbox" ? false : null
}

export function emptyColumn(name: string, type: DataColumnType = "text"): DataColumn {
  return { id: createColumnId(), name, type, options: [] }
}

export function emptyRow(columns: readonly DataColumn[]): DataRow {
  const values: Record<string, DataCellValue> = {}
  for (const column of columns) values[column.id] = emptyValueOf(column.type)
  return { id: createRowId(), values }
}

/** 一张带若干列的空表。新建 `.tbl` 时的初始内容。 */
export function createEmptyTable(columnNames: readonly string[] = ["标题"]): DataTable {
  const columns = columnNames.map((name) => emptyColumn(name))
  return { version: DATA_TABLE_VERSION, columns, rows: [emptyRow(columns)] }
}

/** 深拷一张表。写盘前或拷进状态时用 —— 避免两份表共享同一批对象。 */
export function cloneTable(table: DataTable): DataTable {
  return {
    version: table.version,
    columns: table.columns.map((column) => ({
      id: column.id,
      name: column.name,
      type: column.type,
      options: column.options.map((option) => ({ id: option.id, name: option.name })),
    })),
    rows: table.rows.map((row) => ({ id: row.id, values: { ...row.values } })),
  }
}

// ---- 值 ----

/**
 * 某一格的值。**永不返回 `undefined`**：列被删掉之后行里可能还留着那个键，
 * 但调用方不该因此拿到一个未定义的值 —— 对不上列的格就是空。
 *
 * 同时是 select 值的**归一读口**：格子里存的应当永远是选项 id，盘上却可能留着
 * 选项**名**（早期 select 格的编辑入口是纯文本框，把显示名当值存了下来）。见
 * `resolveSelectValue`。归一放在这一个读口上，是为了让下游全部自动一致 ——
 * 分节建桶（画册 / 书签）、单元格显示、导出快照都只经 `cellValue`，不必各自
 * 再认一遍名字。
 */
export function cellValue(row: DataRow, column: DataColumn): DataCellValue {
  const value = row.values[column.id]
  return resolveSelectValue(column, value === undefined ? emptyValueOf(column.type) : value)
}

/**
 * select 列的值 → 选项 id。
 *
 * 只认「名字与某个选项**完全相同**」这一种情况：存进来的名字没有别的解释，
 * 且这是**逐字段无损**的 —— 归一前后显示出来的名字一模一样，改的只是内部标识。
 *
 * 不做的事：
 * - 不认 id 之外的模糊匹配（不做大小写 / 空格折叠）。名字对不上就不动它，
 *   硬塞进某个选项才是真的改数据；
 * - 只对 `select` 列生效。文本列里的 `"工作"` 就是文本，不是选项名。
 */
function resolveSelectValue(column: DataColumn, value: DataCellValue): DataCellValue {
  if (column.type !== "select" || typeof value !== "string") return value
  if (column.options.some((option) => option.id === value)) return value
  const option = column.options.find((item) => item.name === value)
  return option === undefined ? value : option.id
}

/**
 * 值的纯文本投影。用于渲染、搜索与导出快照。
 *
 * `select` 存的是选项 id，投影要翻成名字 —— 直接显示 id 等于把内部标识漏给用户。
 */
export function valueText(value: DataCellValue, column: DataColumn): string {
  if (value === null) return ""
  // 图片没有文本投影：data URI 进文本是把几千个字符漏给搜索框和快照，排序更是无意义。
  if (column.type === "image") return ""
  if (typeof value === "boolean") return value ? "✓" : ""
  if (typeof value === "number") return String(value)
  if (column.type === "select") {
    const option = column.options.find((item) => item.id === value)
    return option === undefined ? "" : option.name
  }
  return value
}

/**
 * 输入框文本 → 列类型对应的值。
 *
 * `text` 与 `select` 原样收下（`select` 这里暂时存字面量，选项系统是下一轮的事）；
 * 数字解析不出就给 `null` —— **不保留原字符串**，否则一列数字里混进一个 `"abc"`，
 * 排序与求和会静默出错，而错误本身看不见。用户输了非法值就应当看到它被拒绝。
 * 日期只认 `YYYY-MM-DD`，与模型里的存储口径一致。
 *
 * 表格视图与画册卡片共用这一条口径：同一格在两个入口编辑，解析规则必须一致，
 * 否则「在编辑页合法、在卡片上被拒」这种分叉迟早被用户撞上。
 */
export function parseCellInput(raw: string, type: DataColumnType): DataCellValue {
  if (type === "number") {
    if (raw.trim() === "") return null
    const parsed = Number(raw)
    return Number.isFinite(parsed) ? parsed : null
  }
  if (type === "date") {
    const trimmed = raw.trim()
    return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null
  }
  if (type === "checkbox") return raw !== ""
  return raw === "" ? null : raw
}

/**
 * 改一个格子的值。
 *
 * 空值**写进对象**而不是删掉键：`values` 是「每列一个键」的矩形，删键会让一份数据
 * 在两次渲染之间改变形状，而列还在、只是这一格空着，是常态。
 */
export function setCell(row: DataRow, columnId: string, value: DataCellValue): DataRow {
  return { id: row.id, values: { ...row.values, [columnId]: value } }
}

// ---- 列操作 ----

export function addColumn(table: DataTable, name = ""): DataTable {
  if (table.columns.length >= MAX_DATA_TABLE_COLUMNS) return table
  const label = name === "" ? `列 ${table.columns.length + 1}` : name
  const column = emptyColumn(label)
  return {
    version: table.version,
    columns: [...table.columns, column],
    rows: table.rows.map((row) => setCell(row, column.id, null)),
  }
}

/**
 * 删一列。
 *
 * 行里的值**一并删掉**（而不是留成孤儿键）：留着的键既不会被渲染、又会在导出时
 * 悄悄漏出去，还会让「删列 = 数据变少」这件事在文件大小上看不出来。
 */
export function removeColumn(table: DataTable, columnId: string): DataTable {
  if (table.columns.length <= 1) return table
  return {
    version: table.version,
    columns: table.columns.filter((column) => column.id !== columnId),
    rows: table.rows.map((row) => {
      const values: Record<string, DataCellValue> = {}
      for (const [key, value] of Object.entries(row.values)) {
        if (key !== columnId) values[key] = value
      }
      return { id: row.id, values }
    }),
  }
}

/**
 * 改列类型。
 *
 * 值要被**按新类型重新解释**，不能原样留着：一列从 `text` 改成 `number` 之后，
 * `"abc"` 这个值会让排序与求和都失效。解释不了的变成空 —— 丢数据在这里比留着更安全，
 * 因为留下的错值不会被任何人发现。
 */
export function setColumnType(table: DataTable, columnId: string, type: DataColumnType): DataTable {
  const source = table.columns.find((column) => column.id === columnId)
  if (source === undefined) return table
  const from = source.type
  return {
    version: table.version,
    columns: table.columns.map((column) =>
      column.id === columnId
        ? { id: column.id, name: column.name, type, options: type === "select" ? column.options : [] }
        : column,
    ),
    rows: table.rows.map((row) => setCell(row, columnId, coerceValue(cellValue(row, source), from, type))),
  }
}

export function renameColumn(table: DataTable, columnId: string, name: string): DataTable {
  return {
    version: table.version,
    columns: table.columns.map((column) =>
      column.id === columnId ? { id: column.id, name, type: column.type, options: column.options } : column,
    ),
    rows: table.rows,
  }
}

/**
 * 把值从一种列类型解释成另一种。
 *
 * 只有两条**无损**通道值得保留：`text` ↔ `number`（能解析出数字就留），
 * 以及 `checkbox` → `number`（`true`/`false` 是 1/0）。其余一律清空 —— 与其猜
 * 「这串文本是不是一个日期」，不如空着让用户重填。
 *
 * `image` 不设任何无损通道，于是天然落在「清空」里：text 的内容当 `src` 渲染出来
 * 是一张烂图，data URI 当文本留下是几千个字符的垃圾 —— 双向都是解释不清的值。
 */
function coerceValue(value: DataCellValue, from: DataColumnType, to: DataColumnType): DataCellValue {
  if (from === to) return value
  if (to === "checkbox") return value === true
  if (value === null) return null
  if (to === "number" && typeof value === "string") {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  if (to === "text" && typeof value === "number") return String(value)
  return emptyValueOf(to)
}

// ---- 行操作 ----

export function addRow(table: DataTable, at = table.rows.length): DataTable {
  const rows = [...table.rows]
  rows.splice(Math.min(Math.max(at, 0), rows.length), 0, emptyRow(table.columns))
  return { version: table.version, columns: table.columns, rows }
}

export function removeRow(table: DataTable, rowId: string): DataTable {
  return {
    version: table.version,
    columns: table.columns,
    rows: table.rows.filter((row) => row.id !== rowId),
  }
}

/** 用一行的新值整体替换。手写行编辑走这条，粒度比逐格更省心。 */
export function replaceRow(table: DataTable, row: DataRow): DataTable {
  return {
    version: table.version,
    columns: table.columns,
    rows: table.rows.map((item) => (item.id === row.id ? row : item)),
  }
}

/**
 * 一行的每一格都是该列的空值（`false` 也算空 —— 没勾就是没勾）。
 *
 * 两处用它：账目块的草稿行松手时据此自动删掉（ADR-0035），两处删除确认据此不对空行发问
 * （ADR-0037）—— 问「要删掉一条什么都没有的记录吗」没有决策含量。
 */
export function isBlankRow(row: DataRow, columns: readonly DataColumn[]): boolean {
  return columns.every((column) => {
    const value = cellValue(row, column)
    return value === null || value === "" || value === false
  })
}

/** 一列数值的合计。非数字(文本 / 勾选 / 空)按空跳过 —— 统计块的视图与导出快照共用这一份口径。 */
export function sumColumn(rows: readonly DataRow[], column: DataColumn): number {
  let total = 0
  for (const row of rows) {
    const value = cellValue(row, column)
    if (typeof value === "number" && Number.isFinite(value)) total += value
  }
  return total
}

/** 一条「某列等于某显示文本」的比对条件。列对象已解析好,供 `filterRowsByValues` 消费。 */
export interface ColumnMatch {
  column: DataColumn
  value: string
}

/** 单格是否满足一条比对条件。比较的是 `valueText` 投影,见 `filterRowsByValue`。 */
function matchesValue(row: DataRow, condition: ColumnMatch): boolean {
  return valueText(cellValue(row, condition.column), condition.column) === condition.value
}

/**
 * 按显示文本精确匹配筛行(统计卡的筛选,视图与导出快照共用)。
 *
 * 比较发生在 `valueText` 投影上而不是原始值:select 列拿选项名比、勾选列拿
 * `✓` 比、数字列拿 `String(number)` 比 —— 用户在设置里填的就是他**看见**的
 * 文本,「所见即所比」不会出现填 `true` 却匹配不上勾选这种错位。
 */
export function filterRowsByValue(rows: readonly DataRow[], column: DataColumn, value: string): DataRow[] {
  return filterRowsByValues(rows, [{ column, value }])
}

/**
 * 多条件筛行,全部满足才留(AND)。空条件 = 不筛,原样返回**新数组**
 * (与 `sortRows` 同一性格:不改入参)。
 *
 * 账目块的筛选与统计块共用这一份比对口径 —— 同一个值在「统计这张表多少」和
 * 「只看这些账」里必须是同一个意思。
 */
export function filterRowsByValues(rows: readonly DataRow[], conditions: readonly ColumnMatch[]): DataRow[] {
  if (conditions.length === 0) return [...rows]
  return rows.filter((row) => conditions.every((condition) => matchesValue(row, condition)))
}

/**
 * 一列出现过的**显示文本**,去重、按首现序 —— 筛选值下拉的选项来源。
 *
 * 空值也在列表里(空串):「只看没填这一列的行」是合法条件,与统计块的空值筛选
 * 同一条口径。图片列的投影恒为空串,调用方不该拿它当筛选项。
 */
export function columnValues(rows: readonly DataRow[], column: DataColumn): string[] {
  const seen = new Set<string>()
  for (const row of rows) seen.add(valueText(cellValue(row, column), column))
  return [...seen]
}

/** 千分位分组 + 原样小数。统计块的数字显示形态,视图与导出快照共用,两处观感不漂移。 */
/** 统计卡合计的缺省小数位数。缺省值不落盘（序列化/解析都以它兜底），改档显式存。 */
export const STAT_PRECISION_DEFAULT = 2

/** 统计卡小数位数的合法档位（设置菜单与解析宽容读取共用同一边界）。 */
export const STAT_PRECISION_OPTIONS = [0, 1, 2, 3] as const

/**
 * 千分位分组 + 固定小数位。`precision` 缺省 = 统计卡的默认两位；`toFixed` 负责
 * 四舍五入与补零，「保留 N 位」是显示层的事，不碰数据。
 */
export function formatGrouped(value: number, precision: number = STAT_PRECISION_DEFAULT): string {
  const [whole, frac] = (Object.is(value, -0) ? 0 : value).toFixed(precision).split(".")
  const sign = whole !== undefined && whole.startsWith("-") ? "-" : ""
  const digits = sign === "-" ? (whole ?? "0").slice(1) : whole ?? "0"
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  return `${sign}${grouped}${frac === undefined ? "" : `.${frac}`}`
}

// ---- select 选项 ----

/**
 * 加一个选项。值仍是新生成的 id —— 格子里存的永远是 id,名字只是显示投影。
 * （原签名返回选项数组,与 `removeOption` 不对称,且全项目无调用者 —— 一并收口成表变换。）
 *
 * `id` 可以指定:调用方要**建完就把某格指过去**的话得先知道这个 id,自己生成一个传
 * 进来,省得回头在列里翻「哪个是刚加的那个」。
 */
export function addOption(table: DataTable, columnId: string, name: string, id = createOptionId()): DataTable {
  return {
    version: table.version,
    columns: table.columns.map((column) =>
      column.id === columnId
        ? { id: column.id, name: column.name, type: column.type, options: [...column.options, { id, name }] }
        : column,
    ),
    rows: table.rows,
  }
}

/**
 * 加一个选项,并让某一行的那一格指过去。
 *
 * 选值面板里的「＋ 新增选项」走这条路:建完即选中,一次回答「我需要一个叫这个名字的
 * 选项」。选项与格子在同一次变换里改完 —— 分两次改表会多记一次脏,也会让中间那一瞬
 * 出现「有选项、没值」的表。
 */
export function addOptionAndPick(table: DataTable, columnId: string, rowId: string, name: string): DataTable {
  const id = createOptionId()
  const withOption = addOption(table, columnId, name, id)
  return {
    version: withOption.version,
    columns: withOption.columns,
    rows: withOption.rows.map((row) => (row.id === rowId ? setCell(row, columnId, id) : row)),
  }
}

/** 改选项名。格子里存的是 id,所以改名一行都不用动。 */
export function renameOption(table: DataTable, columnId: string, optionId: string, name: string): DataTable {
  return {
    version: table.version,
    columns: table.columns.map((column) =>
      column.id === columnId
        ? {
            id: column.id,
            name: column.name,
            type: column.type,
            options: column.options.map((option) => (option.id === optionId ? { id: option.id, name } : option)),
          }
        : column,
    ),
    rows: table.rows,
  }
}

/** 删选项。引用它的格子会被清空 —— 保留一个指向不存在选项的 id 等于留一个空显示。 */
export function removeOption(table: DataTable, columnId: string, optionId: string): DataTable {
  return {
    version: table.version,
    columns: table.columns.map((column) =>
      column.id === columnId
        ? { id: column.id, name: column.name, type: column.type, options: column.options.filter((o) => o.id !== optionId) }
        : column,
    ),
    rows: table.rows.map((row) => {
      const column = table.columns.find((item) => item.id === columnId)
      if (column === undefined) return row
      return cellValue(row, column) === optionId ? setCell(row, columnId, null) : row
    }),
  }
}

// ---- 分组 ----

/** 按某列归出来的一组行。看板列 / 画册节 / 书签节共用这一个形状。 */
export interface RowGroup {
  /** 稳定 key:原始值的字符串形式(select 即选项 id)。 */
  key: string
  /** 组的原始值。看板拖拽落位把它直接写回分组列。 */
  value: DataCellValue
  /** 组标题:文本投影(select 翻选项名);投影为空回退到 key,列头不留空白。 */
  title: string
  rows: DataRow[]
}

export interface RowGroups {
  groups: RowGroup[]
  /** 空值(null / "")行。**不归组** ——「没有这一项」的行互相无关,混进第一个组是错的;
   * 放哪一端(看板最左的「未分组」列 / 画册书签末尾的「未分组」节)是各视图的展示决策。 */
  loose: DataRow[]
}

/**
 * 按某列的值把行归组 —— 看板列、画册分节、书签分节共用的唯一真源。
 *
 * 曾经是三份逐字平行的实现(连手排的 rank 比较器都逐字相同),而三个块可以指向
 * 同一张表,规则一漂移用户直接看见「画册和看板分组不一致」。规则收在这里:
 *
 * - 归桶按 `cellValue`(select 值经它归一成选项 id),组序跟值的首次出现序;
 * - `manualOrder` 手排:记录过的组按记录序靠前,没记录的跟首现序排在后面
 *   (JS sort 稳定,同为未记录的组之间保持原相对顺序);
 * - `emptySelectGroups`:select 列里没有行落在其上的选项也占一组 —— 空组正是
 *   拖拽归组的落点(看板);其余类型的值来自行本身,凭空造不出「还没有行」的值。
 */
export function groupRows(
  rows: readonly DataRow[],
  column: DataColumn,
  opts: { manualOrder?: readonly string[]; emptySelectGroups?: boolean } = {},
): RowGroups {
  const buckets = new Map<string, { value: DataCellValue; title: string; rows: DataRow[] }>()
  const loose: DataRow[] = []

  if (opts.emptySelectGroups === true && column.type === "select") {
    for (const option of column.options) {
      buckets.set(option.id, { value: option.id, title: option.name, rows: [] })
    }
  }

  for (const row of rows) {
    const value = cellValue(row, column)
    if (value === null || value === "") {
      loose.push(row)
      continue
    }
    const key = String(value)
    const bucket = buckets.get(key)
    if (bucket === undefined) buckets.set(key, { value, title: "", rows: [row] })
    else bucket.rows.push(row)
  }

  const out: RowGroup[] = []
  for (const [key, bucket] of buckets) {
    // 行内推导不出标题的空组带着选项名进来;行内组标题走文本投影,空投影回退到键。
    const title = bucket.title === "" ? valueText(bucket.value, column) || key : bucket.title
    out.push({ key, value: bucket.value, title, rows: bucket.rows })
  }

  const order = opts.manualOrder ?? []
  if (order.length === 0) return { groups: out, loose }
  return {
    groups: out
      .map((group, index) => ({ group, index, rank: order.indexOf(group.key) }))
      .sort((a, b) => {
        const ra = a.rank === -1 ? order.length + a.index : a.rank
        const rb = b.rank === -1 ? order.length + b.index : b.rank
        return ra - rb
      })
      .map((item) => item.group),
    loose,
  }
}

/**
 * 手排清单里的相邻交换(上移 / 下移)。返回交换后的**新**清单;找不到该值或越界
 * 返回 `null` —— 调用方原样不动,不产生一次假写入。之后传回 `manualOrder` 的就是
 * 全量清单:后续新增的组值不在列表里,照常按首现序排在末尾,无需清洗。
 */
export function swapInOrder(values: readonly string[], value: string, dir: -1 | 1): string[] | null {
  const i = values.indexOf(value)
  const j = i + dir
  if (i === -1 || j < 0 || j >= values.length) return null
  const a = values[i]
  const b = values[j]
  if (a === undefined || b === undefined) return null
  const next = [...values]
  next[i] = b
  next[j] = a
  return next
}

// ---- 看板便签色 ----

/** 便签贴纸的浅色调色板:保证黑字可读(背景足够浅)。 */
export const KANBAN_PALETTE = [
  "#fff4c2",
  "#ffe0b3",
  "#ffd6e0",
  "#d7f0d4",
  "#d4e8ff",
  "#e0d4ff",
  "#d4f0ec",
  "#f7e0c2",
] as const

/**
 * 行 id 哈希出固定浅色:同卡每次同色,稳定可复现。
 *
 * 编辑器视图与导出快照共用这一个真源 —— 颜色不是数据(不进 `.tbl` 也不进笔记),
 * 但它是看板观感的一半,两处各写一份迟早漂移。
 */
export function kanbanCardColor(id: string): string {
  let h = 0
  for (let i = 0; i < id.length; i += 1) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0
  return KANBAN_PALETTE[h % KANBAN_PALETTE.length] ?? KANBAN_PALETTE[0]
}

// ---- 序列化 ----

/**
 * 表 → `.tbl` 文件文本。
 *
 * **逐字段显式构造**，不把内部对象直接 `stringify`：内部对象的键序是「谁先写进去谁在前」，
 * 而盘上的文件应当只由数据决定。显式构造之后，同一份表永远得到同一份文本，
 * 这才是「保存后文件不变」这件事成立的前提。
 *
 * 缩进用 2 空格：`.tbl` 是给人看也给人手改的（它是标准 JSON，不是私有格式），
 * 压成一行的收益只有文件小一点，代价是丢了可读性。
 */
export function tableToJson(table: DataTable): string {
  const payload = {
    version: table.version,
    columns: table.columns.map((column) => ({
      id: column.id,
      name: column.name,
      type: column.type,
      options: column.options.map((option) => ({ id: option.id, name: option.name })),
    })),
    rows: table.rows.map((row) => ({
      id: row.id,
      values: Object.fromEntries(
        table.columns.map((column) => [column.id, cellValue(row, column)] as const),
      ),
    })),
  }
  return `${JSON.stringify(payload, null, 2)}\n`
}

/** `.tbl` 落盘格式：原生对象格式，或鸿蒙端等外部工具写出的简表（列名数组 + 二维数组）。 */
export type TableFileFormat = "native" | "array"

/**
 * `.tbl` 文件文本 → 内存表。只关心数据、不关心落盘格式的调用方用这个。
 */
export function tableFromJson(source: string): DataTable {
  return parseTableFile(source).table
}

/**
 * 读 `.tbl` 并同时报出它的落盘格式 —— 注册表据此决定 `flush` 写回哪种格式。
 *
 * 宽容解析：字段缺失按默认值补，认不出的列类型退回 `text`，行里对不上列的键直接丢掉。
 * 只有**整个文件不是 JSON**、或原生格式的 **version 缺失 / 超出已知范围**才抛错。
 *
 * 外部简表格式（如鸿蒙端）按形状识别：`columns` 为非空列名数组（`rows` 为二维数组）。
 * 内存里统一转成标准 `DataTable` 供所有视图与引用块消费；落盘格式由 `format` 记住，
 * 简表仍写回简表（鸿蒙端继续可读），原生格式仍写回原生格式。
 *
 * 与 `parse.ts` 的宽松解析同一个立场：接受编辑器从未写过的输入。
 */
export function parseTableFile(source: string): { table: DataTable; format: TableFileFormat } {
  const parsed: unknown = JSON.parse(source)
  if (typeof parsed !== "object" || parsed === null) throw new Error("数据表文件不是一个对象")

  const rawColumns = Reflect.get(parsed, "columns")
  if (!Array.isArray(rawColumns)) throw new Error("数据表文件缺少 columns")

  if (rawColumns.length > 0 && rawColumns.every((raw): raw is string => typeof raw === "string")) {
    return { table: tableFromArrayJson(rawColumns, Reflect.get(parsed, "rows")), format: "array" }
  }

  const version = Reflect.get(parsed, "version")
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    throw new Error("数据表文件缺少有效的 version")
  }
  if (version > DATA_TABLE_VERSION) {
    throw new Error(`数据表版本 ${version} 比这个编辑器支持的 ${DATA_TABLE_VERSION} 更新`)
  }

  const columns: DataColumn[] = []
  for (const raw of rawColumns) {
    if (typeof raw !== "object" || raw === null) continue
    const id = Reflect.get(raw, "id")
    if (typeof id !== "string" || id === "") continue
    const name = Reflect.get(raw, "name")
    const rawType = Reflect.get(raw, "type")
    const type = typeof rawType === "string" && isDataColumnType(rawType) ? rawType : "text"

    const options: DataSelectOption[] = []
    const rawOptions = Reflect.get(raw, "options")
    if (Array.isArray(rawOptions)) {
      for (const option of rawOptions) {
        if (typeof option !== "object" || option === null) continue
        const optionId = Reflect.get(option, "id")
        const optionName = Reflect.get(option, "name")
        if (typeof optionId !== "string" || typeof optionName !== "string") continue
        options.push({ id: optionId, name: optionName })
      }
    }

    columns.push({ id, name: typeof name === "string" ? name : "", type, options })
  }

  // 一列都没有的文件没有意义，给一个默认列 —— 否则表无法渲染、也无法加行。
  if (columns.length === 0) columns.push(emptyColumn("列 1"))

  const rawRows = Reflect.get(parsed, "rows")
  const rows: DataRow[] = []
  if (Array.isArray(rawRows)) {
    for (const raw of rawRows) {
      if (typeof raw !== "object" || raw === null) continue
      const rawId = Reflect.get(raw, "id")
      const id = typeof rawId === "string" && rawId !== "" ? rawId : createRowId()
      const rawValues = Reflect.get(raw, "values")
      const values: Record<string, DataCellValue> = {}
      for (const column of columns) {
        // 按**列**遍历而不是按源对象的键遍历：列是矩形，行里多出来的键一律丢掉。
        const source = typeof rawValues === "object" && rawValues !== null
          ? Reflect.get(rawValues, column.id)
          : undefined
        values[column.id] = normalizeValue(source, column.type)
      }
      rows.push({ id, values })
    }
  }

  return { table: { version: DATA_TABLE_VERSION, columns, rows }, format: "native" }
}

/**
 * 简表写出：仍是 `{columns: string[], rows: string[][]}`，不带 `version`。
 *
 * 单元格一律写成字符串（空值 `""`）：`select` 写**选项名**而不是内部 id（鸿蒙端没有选项
 * id 的概念），数字写十进制串，勾选写 `"true"` / `"false"`，图片列写原始 data URI / 地址
 * （不能走 `valueText` —— 它对图片列与未勾恒返回空串）。
 */
export function tableToArrayJson(table: DataTable): string {
  return `${JSON.stringify({
    columns: table.columns.map((column) => column.name),
    rows: table.rows.map((row) => table.columns.map((column) => arrayCellText(cellValue(row, column), column))),
  }, null, 2)}\n`
}

function arrayCellText(value: DataCellValue, column: DataColumn): string {
  if (value === null) return ""
  if (column.type === "select") {
    const option = column.options.find((item) => item.id === value)
    if (option !== undefined) return option.name
    return typeof value === "string" ? value : ""
  }
  if (typeof value === "boolean") return value ? "true" : "false"
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : ""
  return value
}

/** 简表格式里的数字：只收有限数与十进制数字串，空串与 "0x10" 这类不算。 */
function decimalNumberOf(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim())) return Number(value.trim())
  return null
}

/** 空列（没有非空值可供推断）按列名兜底类型 —— 鸿蒙端新建的空表（如 `进度表.tbl`）靠它起步。 */
function arrayTypeHintByName(name: string): DataColumnType {
  if (name === "日期" || name.endsWith("日期") || name.toLowerCase() === "date") return "date"
  if (["封面", "封面图", "图片", "海报", "图标", "头像"].includes(name)) return "image"
  if (["金额", "收入", "支出", "数值", "数量", "价格", "单价", "余额", "当前集", "总集数", "集数"].includes(name)) return "number"
  return "text"
}

const ARRAY_FREE_TEXT_NAMES: readonly string[] = ["名称", "标题", "摘要", "备注", "链接", "网址", "地址", "描述"]

/**
 * 简表的列类型推定：非空值全是 `YYYY-MM-DD` 给 `date`，全是 `data:image/` 给 `image`，
 * 全是数字（或数字串）给 `number`，取值不超过 20 个且都是短串（≤16 字）给 `select`
 * （选项由已有值去重得来），其余给 `text`。`date` 与 `number` 必须推对 —— 前者是账目块
 * 按月分节的前提，后者的值若留成字符串会被求和当成空；`image` 推对画册封面才取得到图。
 */
function inferArrayColumnType(name: string, rows: readonly unknown[][], index: number): DataColumnType {
  const values = rows
    .map((row) => row[index])
    .filter((value) => value !== null && value !== undefined && !(typeof value === "string" && value.trim() === ""))
  if (values.length === 0) return arrayTypeHintByName(name)
  if (values.every((value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value))) return "date"
  if (values.every((value) => typeof value === "string" && value.startsWith("data:image/"))) return "image"
  if (values.every((value) => decimalNumberOf(value) !== null)) return "number"
  // 名称 / 备注 / 链接这类字段要能随手打新词，做成下拉反而碍事；混了数字串的列也按文本收。
  if (!ARRAY_FREE_TEXT_NAMES.includes(name) && values.every((value): value is string =>
    typeof value === "string" && decimalNumberOf(value) === null,
  )) {
    const distinct = new Set(values)
    if (distinct.size <= 20 && values.every((value) => value.length <= 16)) return "select"
  }
  return "text"
}

/**
 * 由键名生成确定性 id（FNV-1a 32 位哈希，进程内外可复现）。
 *
 * 简表文件里不存列 id 与选项 id，若每次读盘都临时发随机 id，笔记里按列 id 记的引用
 * （账目块的收入/支出列、画册的分组列等）在重读 `.tbl` 后就会全部落空。确定性 id 保证
 * 同名列、同名选项每次读出来 id 都一样；`used` 去重兜住重名列或哈希碰撞。
 */
function stableUniqueId(prefix: string, seed: string, used: Set<string>): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  const base = `${prefix}${hash.toString(36)}`
  let id = base
  let suffix = 2
  while (used.has(id)) {
    id = `${base}_${suffix}`
    suffix += 1
  }
  used.add(id)
  return id
}

function arrayCellValue(value: unknown, column: DataColumn): DataCellValue {
  if (column.type === "number") return decimalNumberOf(value)
  if (column.type === "checkbox") return value === true || value === "true"
  return normalizeValue(value, column.type)
}

/** 外部简表（`columns: string[]`、`rows: unknown[][]`）→ 标准内存表。 */
function tableFromArrayJson(rawColumns: string[], rawRows: unknown): DataTable {
  const rowArrays = Array.isArray(rawRows) ? rawRows.filter((raw) => Array.isArray(raw)) : []
  const usedColumnIds = new Set<string>()
  const columns: DataColumn[] = []
  const sourceIndices: number[] = []

  rawColumns.forEach((name, index) => {
    const type = inferArrayColumnType(name, rowArrays, index)
    const options: DataSelectOption[] = []
    if (type === "select") {
      const seen = new Set<string>()
      const usedOptionIds = new Set<string>()
      for (const row of rowArrays) {
        const cell = row[index]
        if (typeof cell !== "string" || cell === "" || seen.has(cell)) continue
        seen.add(cell)
        options.push({ id: stableUniqueId("on", cell, usedOptionIds), name: cell })
      }
    }
    columns.push({ id: stableUniqueId("cn", name, usedColumnIds), name, type, options })
    sourceIndices.push(index)
  })

  const rows: DataRow[] = rowArrays.map((raw) => {
    const values: Record<string, DataCellValue> = {}
    columns.forEach((column, position) => {
      values[column.id] = arrayCellValue(raw[sourceIndices[position] ?? position], column)
    })
    return { id: createRowId(), values }
  })

  return { version: DATA_TABLE_VERSION, columns, rows }
}

/** 把外来值收成某一列类型认得的形状。认不出的给空。 */
function normalizeValue(value: unknown, type: DataColumnType): DataCellValue {
  switch (type) {
    case "text":
      return typeof value === "string" ? value : value === null || value === undefined ? null : String(value)
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? value : null
    case "date":
      return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
    case "select":
      return typeof value === "string" ? value : null
    case "checkbox":
      return value === true
    case "image":
      // 与 date 同一个严格度:长得不对的一律空。任意字符串渲染出来是一张烂图。
      // 两种形态例外地都放行:data URI(本地选的图)与 http(s) 地址(在线封面)——
      // 歌单 / 画册里的封面常常就存在别人的服务器上,只认 data URI 等于把它们判成空。
      return typeof value === "string" && /^(data:image\/|https?:\/\/)/i.test(value.trim()) ? value.trim() : null
  }
}
