<script setup lang="ts">
import type { LedgerBlock, LedgerFilter, LedgerView } from "@/types/workspace"
import type { DataColumn, DataRow } from "@/types/data-table"
import type { LedgerSection } from "@/lib/ledger"
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue"
import { PlusIcon, Settings2Icon, Trash2Icon, XIcon } from "@lucide/vue"
import { Button } from "@/components/ui/button"
import BlockDialog from "@/components/BlockDialog.vue"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import ReferenceBlockShell from "@/components/ReferenceBlockShell.vue"
import DateCalendar from "@/components/DateCalendar.vue"
import OptionCell from "@/components/OptionCell.vue"
import { useWorkspace } from "@/composables/useWorkspace"
import { useTableEntry } from "@/composables/useTableEntry"
import { useCellEditing } from "@/composables/useCellEditing"
import { useDateCellPanel } from "@/composables/useDateCellPanel"
import { useToast } from "@/composables/useToast"
import { useTableStickyScrollbar } from "@/composables/useTableStickyScrollbar"
import { cn } from "@/lib/utils"
import * as dt from "@/lib/data-table"
import { amountDirection, balanceMap, createLedgerView, formatAmount, formatExpense, formatIncome, formatYuan, ledgerFilters, ledgerSections, ledgerSort, ledgerTabs, ledgerViewLabel, resolveLedgerAmount, sortRows, sumRows } from "@/lib/ledger"
import {
  BlockMenu,
  MenuSection,
  MenuField,
  MenuSelect,
  MenuSeparator,
  MENU_ITEM,
  MENU_CONTROL,
  MENU_HINT,
  TOOL_PILL,
} from "@/components/settings-menu"
import { NOTICE_TEXT_TIGHT } from "@/components/ui/notice/recipes"

/**
 * 账目块:把一张数据表按财务口径渲染成流水账 —— 收入列 / 支出列带符号的金额、
 * 逐行累计的余额列、分组节(按月 / 按列)标题行内的小计、底部合计行。
 *
 * 数据链路与画册 / 书签 / 看板块完全同源,取数走 `useTableEntry` 共用 seam。
 * 求和 / 格式化 / 分节全部在 `lib/ledger`,与导出快照共用一份 —— 这里不重复公式。
 *
 * 就地增删改与看板卡的逐格编辑同一套口径(解析走 `dt.parseCellInput`):点格值即编辑,
 * 文本框 / 数字 / 日期是输入框,select 换下拉,勾选直接切;回车提交并跳到**下一行同列**
 * —— 纵向把一列金额录完最快;行号列悬停变 ✕ 删行。金额格显示的是格式化后的带符号金额,
 * 一进编辑态就换回**原始数字**,于是「看到的是账,改的是数」,来回一趟不会把显示串解析成空。
 *
 * 新增也走行内(「记一笔」= 顶端插一条**草稿行**就地填):它与别的行同源,解析、提交、
 * 余额、合计都走同一条路,不另起一套表单。唯一的分别是不参与排序 —— 空行的日期还空着,
 * 让它按排序落位就会飞到末尾,所以先钉在列表顶端,焦点离开这一行才归位(见 `releaseDraft`)。
 * 一条都没填就撒手的话把它删掉:误点一次不该在账里留一条空记录。
 *
 * 逐格编辑的输入框**绝对定位浮在格值按钮上**、不参与文档流 —— 表格是 auto 布局,列宽由内容
 * 算出,输入框自带的 intrinsic 宽度会把列撑宽,点一下整张表就横向抖一次(详见模板里的注释)。
 * 校验这一点的断言在 `design/ledger-edit-check.html`(进出编辑态前后几何逐项相同)。
 *
 * 改动经 `useTableEntry` 的 `change` 记在当前笔记名下,与笔记共用同一个保存出口(保存
 * 笔记时 `.tbl` 与快照一起落盘)。注意撤销栈只管**块结构**,表内容不进历史 —— 删行
 * 不能 Ctrl+Z,只能靠不保存退回去。
 */
const props = defineProps<{ block: LedgerBlock }>()

const { setLedgerView, updateBlockSettings } = useWorkspace()

const { state, columns, rows, change } = useTableEntry(() => props.block.path)

const { notify } = useToast()

/** 收入 / 支出列。指向的列被删后落空,视图退化为「未设置」,无需清洗。 */
const incomeColumn = computed<DataColumn | null>(() =>
  props.block.incomeColumnId === "" ? null : columns.value.find((column) => column.id === props.block.incomeColumnId) ?? null,
)
const expenseColumn = computed<DataColumn | null>(() =>
  props.block.expenseColumnId === "" ? null : columns.value.find((column) => column.id === props.block.expenseColumnId) ?? null,
)

/** 单「金额」列口径:设了 `amountColumnId` 且列还在时优先于旧收入 / 支出两列。 */
const amountSource = computed(() => resolveLedgerAmount(props.block.amountColumnId ?? "", columns.value, rows.value))

const hasMoney = computed(() => amountSource.value !== null || incomeColumn.value !== null || expenseColumn.value !== null)

/** 分组列。month 模式下是日期列,column 模式下是任意列;被删后落空退化为平铺。 */
const groupColumn = computed<DataColumn | null>(() =>
  props.block.groupMode === "none" || props.block.groupColumnId === ""
    ? null
    : columns.value.find((column) => column.id === props.block.groupColumnId) ?? null,
)

/** 生效的排序:排序列被删后退化为不排序;月节序跟随方向(不排序时恒升序)。 */
const sort = computed(() => ledgerSort(columns.value, props.block.sortColumnId, props.block.sortDirection))

/**
 * 还活着的那几支页签(不含「全部」)。
 *
 * 条件里的列被删光的那支不画 —— 判据与页签上的字同一份,在 `lib/ledger` 的
 * `ledgerTabs` 里收口,视图不再自己判一遍。`count` 是这一支筛出的行数,直接写在
 * 页签上:切过去看到几行,不用先切过去才知道。
 */
const tabs = computed(() =>
  ledgerTabs(columns.value, props.block.views).map((tab) => ({
    ...tab,
    count: dt.filterRowsByValues(rows.value, tab.conditions).length,
  })),
)

/**
 * 页签条要画的那几支:固定第一支「全部」(它不存盘,数据就是全账),后面是还活着的页签。
 * 只剩第一支 = 这个块没有筛选,整条不画。
 */
const tabItems = computed(() => [
  { id: "", label: "全部", count: rows.value.length },
  ...tabs.value.map((tab) => ({ id: tab.view.id, label: tab.label, count: tab.count })),
])

/** 选中的那一支。空串 = 「全部」;指向的页签没画出来(被删 / 列被删光)也落回「全部」。 */
const activeTabId = computed(() => {
  const id = props.block.viewId ?? ""
  return tabs.value.some((tab) => tab.view.id === id) ? id : ""
})

/**
 * 当前生效的条件 —— 就是选中那支页签的条件(列被删掉的那条已在 `ledgerTabs` 里退出)。
 * 「全部」时为空,`filterRowsByValues` 原样放行。
 */
const filterConditions = computed(() => tabs.value.find((tab) => tab.view.id === activeTabId.value)?.conditions ?? [])

/**
 * 这本账的行:当前页签把不满足条件的行挡在外面。「全部」时一条条件都没有,就是全账。
 *
 * 合计、余额、分节、行号全都从它往下算 —— 「筛出来的就是这本账」(ADR-0054),而不是
 * 「一张全表上盖了个滤镜」。于是只看某个账户 / 类目时,底部合计与逐行余额就是它自己的。
 */
const filteredRows = computed(() => dt.filterRowsByValues(rows.value, filterConditions.value))

/** 展示序 = 筛出的行按块的排序设置排过。`listedRows` 在它之上摘掉草稿行。 */
const orderedRows = computed(() => sortRows(filteredRows.value, sort.value))

/** 编辑开始时钉住的顺序快照。null = 没在编辑，跟着排序走。 */
const frozenOrder = ref<string[] | null>(null)

/**
 * 编辑开始时钉住的**分节**快照 —— 节序、节标题、每节里有哪几行。
 *
 * 只冻行序不够:改日期往往同时改了它属于哪一月,`ledgerSections` 会把这一行从旧节
 * 搬到新节。DOM 上一搬,浏览器就会把正在输入的 `<input>` 里那口气断掉(移动聚焦元素
 * 即失焦)—— 失焦提交、退出编辑、冻结解除,行再排一次,用户眼前就是「点了日期,行跑了」。
 * 所以编辑期间整棵分节结构一起钉住,行只在原节原位置上换值,退出编辑才归位。
 */
const frozenSections = ref<{ key: string; title: string; rowIds: string[] }[] | null>(null)

/**
 * 正在记的那一笔(草稿行的 id)。空串 = 没有。
 *
 * 「记一笔」造出来的是一行**真的**行:解析、提交、余额、合计都跟别的行走同一条路,
 * 它只是不参与排序 —— 日期还空着,一排序就飞到末尾(空格恒在末尾),而人还在往里填。
 * 于是它钉在列表顶端(见 `allSections` 的第一节),焦点离开这一行才归位(`releaseDraft`)。
 */
const draftRowId = ref("")

/** 这张表 —— 交焦点时在这一棵里找格子(同一张数据表可能被两个块同时引用,行 id 会重)。 */
const tableEl = ref<HTMLTableElement | null>(null)

/** 横向滚动时冻结行号列 + 第一数据列：第二列的 left 偏移取行号列实测宽度（行号位数会撑宽 w-7）。 */
const scrollerEl = ref<HTMLElement | null>(null)
const barEl = ref<HTMLElement | null>(null)
const { barWidth, hasOverflow } = useTableStickyScrollbar(scrollerEl, barEl)
const rowHeadEl = ref<HTMLTableCellElement | null>(null)
const rownumWidth = ref(28)

watch(rowHeadEl, (th, _prev, onCleanup) => {
  if (th === null) return
  rownumWidth.value = th.offsetWidth
  const observer = new ResizeObserver(() => {
    rownumWidth.value = th.offsetWidth
  })
  observer.observe(th)
  onCleanup(() => observer.disconnect())
}, { immediate: true })

/** 草稿行。按 id 从当前表里取 —— 它可能刚被删掉,也可能还没写进去。 */
const draftRow = computed<DataRow | null>(() => {
  const id = draftRowId.value
  if (id === "") return null
  return rows.value.find((row) => row.id === id) ?? null
})

/** 参与排序的行:草稿行不在其中,于是行号列也不会先给它编一个还没定的号。 */
const listedRows = computed(() => {
  const draft = draftRow.value
  const sorted = orderedRows.value
  return draft === null ? sorted : sorted.filter((row) => row.id !== draft.id)
})

/**
 * 眼前这一份顺序。
 *
 * **编辑期间冻结排序**：按日期倒序记一笔时，新行(日期还空)先落在末尾;用户刚输完
 * 日期一失焦,行就按日期飞到中间,而金额还没填 —— 眼前那行凭空换位,下一格落空。
 * 冻结到这次编辑结束(焦点离开这一行 / 回车走到最后一个格)再重排,那时数据已填完,
 * 跳过去正好是它该在的位置。松手时快照一起作废(`releaseDraft`),所以冻结期间不会有
 * 行落进表里;下面「补在末尾」那一支是防御,不是常态。
 */
const displayRows = computed(() => {
  const sorted = listedRows.value
  const order = frozenOrder.value
  if (order === null) return sorted
  const byId = new Map(sorted.map((row) => [row.id, row]))
  const frozen = order.flatMap((id) => {
    const row = byId.get(id)
    return row === undefined ? [] : [row]
  })
  if (frozen.length === sorted.length) return frozen
  const seen = new Set(order)
  for (const row of sorted) if (!seen.has(row.id)) frozen.push(row)
  return frozen
})

/** 分节(按月 / 按列 / 平铺)+ 节小计,含末尾的落空节。公式在 `ledgerSections`,与导出快照共用。 */
const listedSections = computed(() => {
  const frozen = frozenSections.value
  if (frozen !== null) {
    const byId = new Map(displayRows.value.map((row) => [row.id, row]))
    const rebuild = (section: { key: string; title: string; rowIds: string[] }) => {
      const rows = section.rowIds.flatMap((id) => {
        const row = byId.get(id)
        return row === undefined ? [] : [row]
      })
      return { key: section.key, title: section.title, rows, totals: sumRows(rows, incomeColumn.value, expenseColumn.value, amountSource.value) }
    }
    const sections = frozen.map(rebuild)
    // 防御:快照之外的行(松手会连快照一起作废,所以理论上不会有)别让数据因为这个
    // 结构化快照而消失。
    const known = new Set(frozen.flatMap((section) => section.rowIds))
    const extra = displayRows.value.filter((row) => !known.has(row.id))
    if (extra.length > 0) {
      sections.push({ key: "__frozen_extra__", title: "", rows: extra, totals: sumRows(extra, incomeColumn.value, expenseColumn.value, amountSource.value) })
    }
    return sections
  }

  const { sections, loose } = ledgerSections(displayRows.value, incomeColumn.value, expenseColumn.value, {
    mode: groupColumn.value === null ? "none" : props.block.groupMode,
    column: groupColumn.value,
    monthOrder: sort.value.monthOrder,
  }, amountSource.value)
  return loose === null ? sections : [...sections, loose]
})

/**
 * 渲染用的节:草稿行独自占第一节、标题为空 —— 于是它以一条裸行的样子钉在列表最上面,
 * 不落进任何月的节里(它的日期还空着,归不进任何一节)。
 */
const DRAFT_SECTION_KEY = "__draft__"

const allSections = computed<readonly LedgerSection[]>(() => {
  const draft = draftRow.value
  const sections = listedSections.value
  if (draft === null) return sections
  return [
    { key: DRAFT_SECTION_KEY, title: "", rows: [draft], totals: sumRows([draft], incomeColumn.value, expenseColumn.value, amountSource.value) },
    ...sections,
  ]
})

/** 逐行累计余额(键 = 行 id)。按**筛出行的原始行序**算 —— 排序与分组只改展示顺序;筛选是这本账的边界。 */
const balances = computed<Map<string, number> | null>(() =>
  props.block.showBalance && hasMoney.value ? balanceMap(filteredRows.value, incomeColumn.value, expenseColumn.value, amountSource.value) : null,
)

/** 底部合计。跟着筛选走:合计的必须是眼前看得见的那些行。 */
const totals = computed(() => sumRows(filteredRows.value, incomeColumn.value, expenseColumn.value, amountSource.value))

/** 某行在金额列上的数值。非数字(null / 文本)返回 null,展示为空格。 */
function moneyAt(row: DataRow, column: DataColumn | null): number | null {
  if (column === null) return null
  const value = dt.cellValue(row, column)
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function incomeText(row: DataRow): string {
  const value = moneyAt(row, incomeColumn.value)
  return value === null ? "" : formatIncome(value)
}

function expenseText(row: DataRow): string {
  const value = moneyAt(row, expenseColumn.value)
  return value === null ? "" : formatExpense(value)
}

/** 普通格的文本投影(image 列显示「[图片]」占位,与看板卡同一口径)。 */
function cellText(row: DataRow, column: DataColumn): string {
  const value = dt.cellValue(row, column)
  if (column.type === "image") return typeof value === "string" && value !== "" ? "[图片]" : ""
  return dt.valueText(value, column)
}

function isAmountColumn(column: DataColumn): boolean {
  return amountSource.value !== null && amountSource.value.column === column
}

function amountCellText(row: DataRow): string {
  const source = amountSource.value
  if (source === null) return ""
  const value = moneyAt(row, source.column)
  if (value === null) return ""
  return amountDirection(row, source.kind) === "income" ? formatIncome(value) : formatExpense(value)
}

function isIncomeAmountRow(row: DataRow): boolean {
  return amountDirection(row, amountSource.value?.kind ?? null) === "income"
}

/** 右对齐(等宽数字)的列:数字列与金额列 —— 表体、合计行、编辑按钮共用同一条判据。 */
function isNumberish(column: DataColumn): boolean {
  return column.type === "number" || column === incomeColumn.value || column === expenseColumn.value || isAmountColumn(column)
}

/** 合计标签的落点:第一个非金额列的下标。全列都是金额列时返回 -1,不画标签。 */
const labelIndex = computed(() =>
  columns.value.findIndex((column) => column !== incomeColumn.value && column !== expenseColumn.value && !isAmountColumn(column)),
)

/** 行号:按**展示序**编号 —— 表里从上往下第几行,与眼前看到的顺序一致。 */
const rowNumbers = computed(() => {
  const numbers = new Map<string, number>()
  displayRows.value.forEach((row, index) => numbers.set(row.id, index + 1))
  return numbers
})

/** 一行总格数:行号列 + 数据列 + 余额列。节标题行与空态的 colspan 都用它。 */
const cellCount = computed(() => columns.value.length + (balances.value === null ? 0 : 1) + 1)

// ---- 就地增删改 ----

/**
 * 格编辑（编辑态 / 提交 / 勾选 / select）走共用模块；账目只多两件**读法**上的事：
 * 编辑态初值要把金额换回原始数字，回车要跳到下一行同列。
 */
const { editing, cellKey, commit, commitOnBlur, createOption, toggleCheck, focusOnMount } = useCellEditing(change)

/**
 * 编辑态的初值。金额格显示的是 `+5,000.00` 这种格式化文本,进编辑态必须换回原始数字
 * —— 否则一回车就把显示串解析成了 null,账目被「编辑」没了。其余列取文本投影。
 */
function editText(row: DataRow, column: DataColumn): string {
  const value = dt.cellValue(row, column)
  if (column === incomeColumn.value || column === expenseColumn.value || isAmountColumn(column)) {
    return typeof value === "number" ? String(value) : ""
  }
  return dt.valueText(value, column)
}

/** 回车:提交 + 跳到**展示序**的下一行同列(纵向录一列最快);已是最后一行就退出编辑态。 */
function commitOnEnter(row: DataRow, column: DataColumn, event: Event): void {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return
  if (row.id === draftRowId.value) {
    // 草稿行是**横着**填的:一条记录从左往右走完,走到最后一个输入格就收工(退出编辑态,
    // 草稿行随之归位)。纵向跳格留给已经记过的账 —— 那儿「下一行同列」才是在录一列。
    advanceDraft(row, column, target.value)
    return
  }
  commit(row, column, target.value)
  const index = displayRows.value.findIndex((item) => item.id === row.id)
  const next = displayRows.value[index + 1]
  editing.value = next === undefined ? "" : cellKey(next, column)
  // 出了最后一行 = 这一列录完了。输入框会被拆掉,拆掉时浏览器不一定补一次 focusout,
  // 所以在这里明说一句「收工」,不指望焦点那条路。
  if (next === undefined) settleOrder()
}

/**
 * 草稿行里「这一格填完了,往下走」—— 提交当前格,把编辑态挪到同一行的下一个输入格;
 * 后面没有能打字的格了,就收工归位。
 *
 * 这是**回车**走的路:一条记录从左往右走完,走到最后一个输入格就收工。Tab 走
 * `onRowKeydown` —— 它还要停在选择格 / 勾选格上,两件事,两条路。
 */
function advanceDraft(row: DataRow, column: DataColumn, value: string): void {
  commit(row, column, value)
  const next = nextInputColumn(column)
  if (next !== null) {
    editing.value = cellKey(row, next)
    return
  }
  finishDraft()
}

/**
 * 收工:退出编辑态,再松开这一条。
 *
 * 顺序有讲究 —— 松手放在退出编辑态之前:此刻焦点还在这一格里,靠焦点判「有没有离开
 * 这一行」会判成没离开(输入框是拆掉之后才失焦的),而拆输入框那一瞬间的 focusout
 * 落在渲染过程中 —— 在那里改状态就会再触发一次渲染。
 */
function finishDraft(): void {
  editing.value = ""
  releaseDraft()
}

/** 能就地打字的列:图片列不给编辑,勾选 / 选择是别的控件(没有输入态)。 */
function isInputColumn(column: DataColumn): boolean {
  return column.type === "text" || column.type === "number" || column.type === "date"
}

/** 某列之后的第一个输入列。草稿行里的回车靠它一格一格往右走。 */
function nextInputColumn(column: DataColumn): DataColumn | null {
  const start = columns.value.findIndex((item) => item.id === column.id)
  return columns.value.slice(start + 1).find(isInputColumn) ?? null
}

/**
 * 草稿行里的 Tab —— 与回车**不是**同一条路。
 *
 * 回车只走输入格(见 `advanceDraft`):录一列金额靠它连续提交。Tab 要走到**每一格**上,
 * 包括没有输入态的选择格与勾选格 —— 一条记录的每个字段都该能只用键盘填完,「类型」
 * 这种一格一组选项的字段尤其如此。Tab 落到选择格,它自己会把面板展开(那是
 * `OptionCell` 的约定),这里只管把焦点交过去。
 *
 * 不接管不行:这一行其余的格此刻都没有输入态,浏览器去找的下一个可聚焦元素在表外,
 * 焦点一出去 `editing` 就空,草稿行当场按排序归位(见 ADR-0035)。所以 Tab 一律拦下,
 * 由我们自己交给下一格,走到最后一个能落焦点的格就收工。往回走(Shift+Tab)不接管。
 */
function onRowKeydown(row: DataRow, event: KeyboardEvent): void {
  if (event.key !== "Tab" || event.shiftKey) return
  if (row.id !== draftRowId.value) return
  const column = columnAt(event.target)
  if (column === null) return
  event.preventDefault()
  // 当前格的值先落地。选择格 / 勾选格是即时提交,没有待办的值。
  const target = event.target
  if (isInputColumn(column) && target instanceof HTMLInputElement) commit(row, column, target.value)
  const next = nextTabColumn(column)
  if (next === null) {
    finishDraft()
    return
  }
  focusCell(row, next)
}

/** 事件落在哪一格 —— 每个数据格的 `<td>` 上都挂着它的列 id。 */
function columnAt(target: EventTarget | null): DataColumn | null {
  if (!(target instanceof Element)) return null
  const id = target.closest("[data-column-id]")?.getAttribute("data-column-id") ?? ""
  return columns.value.find((column) => column.id === id) ?? null
}

/** Tab 能落到的列:输入格 + 选择格 + 勾选格。图片格没有可聚焦的控件。 */
function isTabColumn(column: DataColumn): boolean {
  return isInputColumn(column) || column.type === "select" || column.type === "checkbox"
}

/** 某列之后的第一个能落焦点的列。 */
function nextTabColumn(column: DataColumn): DataColumn | null {
  const start = columns.value.findIndex((item) => item.id === column.id)
  return columns.value.slice(start + 1).find(isTabColumn) ?? null
}

/**
 * 把焦点交到某一格。输入格靠编辑态(输入框挂上就拿焦点);选择格 / 勾选格没有编辑态 ——
 * 先把编辑态收掉、等这一帧把上一格的输入框拆干净,再直接给控件焦点。
 */
function focusCell(row: DataRow, column: DataColumn): void {
  if (isInputColumn(column)) {
    editing.value = cellKey(row, column)
    return
  }
  editing.value = ""
  void nextTick(() => {
    cellElement(row, column)?.querySelector<HTMLElement>("button, input")?.focus()
  })
}

/** 某一格在文档里的那个 `<td>`。行与列都按它们的 id 认,不靠下标对位。 */
function cellElement(row: DataRow, column: DataColumn): Element | null {
  const cell = `[data-row-id="${CSS.escape(row.id)}"] [data-column-id="${CSS.escape(column.id)}"]`
  return tableEl.value?.querySelector(cell) ?? null
}

// ---- 编辑期间钉住顺序 ----

const flashRow = ref("")
let flashTimer: number | undefined
/** `focusout` 那条路的定时器 —— 等渲染与焦点转移落定再判「走没走」。 */
let draftFocusTimer: number | undefined
/** 最后一次编辑的是哪一行 —— 退出编辑时拿它看有没有挪位置。 */
let lastRowId = ""

/** 焦点是否还落在某一行里(行在 DOM 上的身份是 `data-row-id`)。 */
function focusInRow(rowId: string): boolean {
  const active = document.activeElement
  if (!(active instanceof Element)) return false
  return active.closest("[data-row-id]")?.getAttribute("data-row-id") === rowId
}

watch(editing, (key) => {
  const cellRowId = key === "" ? "" : key.slice(0, key.indexOf(":"))

  // 开始编辑**别的行** = 草稿行这一笔记完了:松开它,按排序归位。
  //
  // 这一句必须赶在渲染前(watch 的 pre 冲刷)说出口 —— 等焦点真的挪过去才松,草稿行
  // 会在渲染途中换位,顺带把刚聚焦的那个输入框一起抖掉。
  if (draftRowId.value !== "" && cellRowId !== "" && cellRowId !== draftRowId.value) releaseDraft()

  if (key !== "") {
    if (frozenOrder.value === null) {
      // 先拍分节(此刻还没冻结,拿到的是实时结果),再钉行序。草稿行不在快照里 ——
      // 它归 `allSections` 的第一节管,不跟旧账的先后比。
      frozenSections.value = listedSections.value.map((section) => ({
        key: section.key,
        title: section.title,
        rowIds: section.rows.map((row) => row.id),
      }))
      frozenOrder.value = listedRows.value.map((row) => row.id)
    }
    lastRowId = cellRowId
    return
  }

  // 退出编辑态。焦点**还在草稿行里**就不算离开这一行 —— 同一行的选择格 / 勾选格没有
  // 输入态,Tab 进去会让 `editing` 变空,可人还在填这一条;这时松手,行会在他手底下
  // 按排序飞走,连焦点一起丢(自检里 Tab 进选择格就是这么露出来的)。
  if (draftRowId.value !== "" && !focusInRow(draftRowId.value)) releaseDraft()

  // 一样的判据也管旧账:**`editing` 变空不等于离开这一行**。Tab 从正文格走到同一行的
  // 选择格 / 勾选格时,后者没有输入态,`editing` 会先变空 —— 那一刻重排,行就在用户
  // 还在这一行里填的时候飞走,下一格落空(「只有 Tab 后会立刻排序」就是这么来的)。
  // 焦点还在这一行,顺序就继续钉着;真走出去由 `onRowFocusOut` 收口。
  if (lastRowId !== "" && focusInRow(lastRowId)) return

  settleOrder()
})

/**
 * 收工:松开钉住的顺序,让它按排序归位。
 *
 * 「跳了位置就闪一下底纹」也在这里 —— 行挪到别处时,用户只会觉得「我刚填的那行不见了」。
 * 没有可变的时候什么都不做,所以重复调用是安全的(焦点那两条路可能各来一次)。
 */
function settleOrder(): void {
  const id = lastRowId
  const before = displayRows.value.findIndex((row) => row.id === id)
  frozenOrder.value = null
  frozenSections.value = null
  const after = displayRows.value.findIndex((row) => row.id === id)
  if (id !== "" && before !== -1 && after !== -1 && before !== after) flash(id)
}

/**
 * 松开草稿行:一格都没填就把它删掉(误点一次「记一笔」不该在账里留一条空记录),
 * 填过的按排序归位并闪一下底纹 —— 它从顶端跳到日期该在的位置,不提示就等于
 * 「我刚填的行不见了」。
 *
 * **松手必须连冻结快照一起作废**:快照是草稿行还钉在顶端时拍的,里面没有这一行。
 * 不解除的话,归位后的行会被当成「快照之外的行」塞进表尾那个临时节里 —— 眼前就是
 * 一条凭空多出来的末行,要等整个编辑结束才挪回它该在的位置。作废之后,如果紧跟着
 * 又进了别的格,`editing` 那个 watch 会按新状态重新拍照(见上面那一支)。
 */
function releaseDraft(): void {
  const row = draftRow.value
  draftRowId.value = ""
  frozenOrder.value = null
  frozenSections.value = null
  if (row === null) return
  if (isBlankRow(row)) {
    void change((current) => dt.removeRow(current, row.id))
    return
  }
  // 筛选生效时,刚填的这一笔很可能不满足条件 —— 它归位就消失,不说明一句就成了
  // 「我刚记的账丢了」。数据是写进去了,只是这本账的边界把它挡在外面。
  if (!keptByFilters(row)) notify("已记入，但当前筛选看不到这一笔")
  flash(row.id)
}

/** 这一行过不过当前筛选。草稿行收工时靠它决定要不要说那句「看不见」。 */
function keptByFilters(row: DataRow): boolean {
  return dt.filterRowsByValues([row], filterConditions.value).length === 1
}

/** 一条全空的记录。判据在 `lib/data-table`(删除确认也用它),这里只补上当前列。 */
function isBlankRow(row: DataRow): boolean {
  return dt.isBlankRow(row, columns.value)
}

/**
 * 焦点离开草稿行 —— `editing` 那一层管不到的时候补位。
 *
 * 选择格 / 勾选格没有输入态:Tab 进去时 `editing` 早就空了,人却还在这一行里填。等他
 * 从这些格子直接走掉(点正文 / Tab 到表外),`editing` 不会再有第二次变化,于是只能由
 * `focusout` 说这一句「走了」。
 *
 * 判据不用 `relatedTarget`,而是**等这一轮落定再看焦点在哪**:回车跳到同一行的下一格时,
 * 旧输入框被拆掉也会补一个 `relatedTarget` 为空的 focusout(而且那一刻它还在文档里,
 * `isConnected` 也骗人),按事件判会把「换格」当成「走人」。焦点到底挪没挪走,等渲染与
 * 焦点转移都完事之后才有定论。
 */
function onRowFocusOut(row: DataRow, event: FocusEvent): void {
  // 要盯的两种「还没松手」:草稿行(空着自删、填了归位),和钉住顺序的那一行(等它归位)。
  const drafting = row.id === draftRowId.value
  const settling = frozenOrder.value !== null && row.id === lastRowId
  if (!drafting && !settling) return
  // 同一行内部挪焦点:直接跳过,连定时器都不用挂。
  const next = event.relatedTarget
  if (next instanceof Node && event.currentTarget instanceof Node && event.currentTarget.contains(next)) return
  const id = row.id
  window.clearTimeout(draftFocusTimer)
  draftFocusTimer = window.setTimeout(() => {
    if (focusInRow(id)) return
    if (draftRowId.value === id) releaseDraft()
    if (frozenOrder.value !== null && lastRowId === id) settleOrder()
  }, 0)
}

/**
 * 行被重排到别处时给一段短暂底纹。
 *
 * 没有这一步,用户只会看到「我刚填的那行不见了」—— 它其实在同一张表的另一个位置,
 * 只是眼睛没跟上。底纹只闪一次,不阻挡任何操作。
 */
function flash(id: string): void {
  flashRow.value = id
  window.clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => (flashRow.value = ""), 1400)
}

// ---- 日期格的下拉面板 ----

/** 月历浮层的开合 / 落位 / 焦点处理在 `useDateCellPanel`,与看板卡同源。 */
const {
  panel: calendarPanel,
  open: openCalendar,
  close: closeCalendar,
  pick: pickDate,
  blur: blurCell,
  keydown: dateKeydown,
} = useDateCellPanel(
  { editing, cellKey, commit, commitOnBlur },
  { rows: () => rows.value, columns: () => columns.value },
)

/**
 * 格子的键盘。日期格把方向键与回车让给月历(高亮那天、回车确认)，其余键照常
 * 进输入框打日期;非日期格就是原来的「回车提交 + 跳下一行同列」。
 *
 * Tab 不在这里 —— 它挂在这一行上(`onRowKeydown`),因为它要走到别的格上,
 * 而其中一些格根本没有输入框。
 */
function onCellKeydown(row: DataRow, column: DataColumn, event: KeyboardEvent): void {
  if (column.type === "date") {
    if (dateKeydown(event)) return
    // 草稿行里回车 = 确认月历上**高亮的那一天**(空格子就是今天)。面板既然把高亮
    // 画在那一格上,回车就该照着它落值 —— 否则日期留在空里、光标已经跑到金额上,
    // 这一笔归位时会因为没有日期排到末尾。手敲过日期时不接管(判据见
    // `picksHighlight`):那时的回车还是「提交我打的字,然后往下一格」。
    if (event.key === "Enter" && row.id === draftRowId.value && picksHighlight(event)) {
      event.preventDefault()
      const current = calendarPanel.value
      if (current !== null) pickDate(current.focus)
      return
    }
  }
  if (event.key === "Enter") {
    event.preventDefault()
    commitOnEnter(row, column, event)
  }
}

/**
 * 这个回车是不是「确认月历上高亮的那一天」:面板开着,而且输入框里的字**没被手改过**。
 * 与 `useDateCellPanel` 里那道判据同源 —— 手敲了日期,回车就该提交那几个字。
 */
function picksHighlight(event: KeyboardEvent): boolean {
  const current = calendarPanel.value
  const target = event.target
  if (current === null || !(target instanceof HTMLInputElement)) return false
  return target.value === current.value
}

// ---- 选择格 ----

/**
 * 选中一项:写进格。
 *
 * 面板的开合、键盘、焦点、落位全在 `OptionCell` 里 —— 这套键盘模型（Tab 到就展开）
 * 是**格子的约定**而不是账目的约定,数据表块与看板块的同类格子用的是同一个组件,
 * 免得同一件事在两个入口有两种手感。
 *
 * 行与列按 id 从**当前**表里重取:面板开着的时候表可能已经变过(别的窗口改了同一张
 * 表、或这一行刚被删),闭包里那份旧行写回去会把这中间别的改动覆盖掉。
 */
function pickOption(row: DataRow, column: DataColumn, value: string): void {
  const freshRow = rows.value.find((item) => item.id === row.id)
  const freshColumn = columns.value.find((item) => item.id === column.id)
  if (freshRow === undefined || freshColumn === undefined) return
  commit(freshRow, freshColumn, value)
}

onBeforeUnmount(() => {
  window.clearTimeout(flashTimer)
  window.clearTimeout(draftFocusTimer)
})

/**
 * 记一笔:在**列表顶端**插一条空行就地填,光标落在第一个能打字的格上。
 *
 * 数据行本身仍追加在表尾 —— 余额按记账发生序累计(`balanceMap` 读原始行序),插到行首
 * 会让新的一笔变成「第一笔」,整列余额都算错。顶端只是**展示**上的落点(见 `draftRowId`)。
 */
async function addEntry(): Promise<void> {
  // 草稿行同时只能有一条。再点一次「记一笔」时前一条得先松手(空的自删,填了的归位),
  // 否则老的那条会留在表里当一条没人认领的空记录 —— 它的 `draftRowId` 已经被这一句覆盖。
  if (draftRowId.value !== "") releaseDraft()
  await change((current) => dt.addRow(current))
  const added = rows.value[rows.value.length - 1]
  if (added === undefined) return
  draftRowId.value = added.id
  // 等这一帧先把行画出来,再进编辑态:草稿行换了个节渲染(它原来在末尾那一节里),
  // 这一次渲染会造一个新的 `<tr>` —— 输入框在同一帧里挂上去时它还没接进文档,
  // `focusOnMount` 打在游离节点上就丢了焦点。分成两帧,第二帧只是往已连通的格子里塞输入框。
  await nextTick()
  const first = columns.value.find(isInputColumn)
  // 一列能打字的都没有(全是图片 / 勾选 / 选择):不留一条只能靠鼠标一格一格点的行。
  if (first === undefined) {
    releaseDraft()
    return
  }
  editing.value = cellKey(added, first)
}

/**
 * 待确认删除的行 id;空串 = 没有确认框。删的是盘上数据表里的一行,没有撤销 ——
 * 悬停按钮就在行号那一格里,鼠标划过去就点到了,直接删太危险。
 */
const deletingId = ref("")

/**
 * 一格的「认人」文本。文本 / 日期照原样;数字列带上货币符号 —— 裸的 `5000` 认不出是钱,
 * 而金额正是账目行最要紧的那一栏;图片格跳过,`[图片]` 指认不了任何东西。
 */
function summaryText(row: DataRow, column: DataColumn): string {
  if (column.type === "image") return ""
  if (!isNumberish(column)) return cellText(row, column).trim()
  const value = moneyAt(row, column)
  return value === null ? "" : formatYuan(value)
}

/**
 * 确认框里那一行的人话摘要:前两个非空格。账目行没有「名字」字段,单说「一行」用户
 * 对不上号;日期 + 事项(或人名 + 金额)通常正好能把这一条认出来。
 */
const deletingSummary = computed(() => {
  const row = rows.value.find((item) => item.id === deletingId.value)
  if (row === undefined) return ""
  return columns.value
    .map((column) => summaryText(row, column))
    .filter((text) => text !== "")
    .slice(0, 2)
    .join(" · ")
})

/**
 * 点行尾的删除钮。
 *
 * 空行不问:草稿行 / 被清空的记录本来就会在失焦时自己消失(ADR-0035),为一条什么都没有的
 * 记录弹框只是多一次点击。有内容的才停下来问一句。
 */
function requestDelete(row: DataRow): void {
  if (editing.value.startsWith(row.id + ":")) editing.value = ""
  if (isBlankRow(row)) {
    removeEntry(row)
    return
  }
  deletingId.value = row.id
}

function closeDelete(): void {
  deletingId.value = ""
}

function confirmDelete(): void {
  const row = rows.value.find((item) => item.id === deletingId.value)
  deletingId.value = ""
  if (row !== undefined) removeEntry(row)
}

/**
 * 真删。正在编辑这一行时先把编辑态收掉,免得输入框跟着一个已消失的行。
 *
 * 删掉的正好是草稿行时,冻结快照也得一起作废(`releaseDraft` 里那一条是同一个理由):
 * 快照是它还钉在顶端时拍的,不解除的话表就僵在这次拍照的顺序上,后面改别的行也不再归位。
 */
function removeEntry(row: DataRow): void {
  if (editing.value.startsWith(row.id + ":")) editing.value = ""
  if (draftRowId.value === row.id) {
    draftRowId.value = ""
    frozenOrder.value = null
    frozenSections.value = null
  }
  void change((current) => dt.removeRow(current, row.id))
}

// ---- 块设置 ----

/** 选「金额」列即切到单金额列口径:清掉旧双列映射,免得两套列 id 同时在块上打架。 */
function setAmountColumn(value: string): void {
  updateBlockSettings(props.block.id, { amountColumnId: value, incomeColumnId: "", expenseColumnId: "" })
}

function toggleBalance(checked: boolean): void {
  updateBlockSettings(props.block.id, { showBalance: checked })
}

/** 排序字段。空串 = 不排序(回到表内行序)。方向留着不动,下次选字段即生效。 */
function setSortColumn(value: string): void {
  updateBlockSettings(props.block.id, { sortColumnId: value })
}

function setSortDirection(value: string): void {
  updateBlockSettings(props.block.id, { sortDirection: value === "asc" ? "asc" : "desc" })
}

/**
 * 分组下拉的合并取值:空串 = 不分组;`month:<列id>` = 按月 · 某日期列;`<列id>` =
 * 按某列。设置落盘时拆回 groupMode + groupColumnId 两个字段。
 */
const groupSelection = computed({
  get: () => {
    if (props.block.groupMode === "month") return `month:${props.block.groupColumnId}`
    if (props.block.groupMode === "column") return props.block.groupColumnId
    return ""
  },
  set: (value: string) => {
    if (value === "") updateBlockSettings(props.block.id, { groupMode: "none", groupColumnId: "" })
    else if (value.startsWith("month:")) updateBlockSettings(props.block.id, { groupMode: "month", groupColumnId: value.slice(6) })
    else updateBlockSettings(props.block.id, { groupMode: "column", groupColumnId: value })
  },
})

const dateColumns = computed(() => columns.value.filter((column) => column.type === "date"))

/** 可排序列:图片列除外(data URI 排序没有意义,投影也是空串)。 */
const sortableColumns = computed(() => columns.value.filter((column) => column.type !== "image"))

/** 设置菜单里几个下拉的选项。 */
const columnOptions = computed(() => columns.value.map((column) => ({ value: column.id, label: column.name })))

/** 分组那个下拉：日期列先给「按月」，其余列按列分组。 */
const groupOptions = computed(() => [
  ...dateColumns.value.map((column) => ({ value: `month:${column.id}`, label: `按月 · ${column.name}` })),
  ...columns.value.map((column) => ({ value: column.id, label: `按列 · ${column.name}` })),
])

/** 可排序列的下拉选项。 */
const sortableColumnOptions = computed(() =>
  sortableColumns.value.map((column) => ({ value: column.id, label: column.name })),
)

/** 排序方向那两个选项。 */
const DIRECTION_OPTIONS = [
  { value: "desc", label: "倒序" },
  { value: "asc", label: "正序" },
]

// ---- 块设置 · 页签 ----

/**
 * 可筛列:图片列除外。它的文本投影恒为空串,拿它筛只会把整本账筛空 —— 那不是
 * 用户想要的任何一件事,所以干脆不给这个选项。
 */
const filterableColumns = computed(() => columns.value.filter((column) => column.type !== "image"))

const filterColumnOptions = computed(() =>
  filterableColumns.value.map((column) => ({ value: column.id, label: column.name })),
)

/**
 * 某个条件可选的比对值:该列**出现过**的显示文本(去重、首现序)。
 *
 * 选项来自数据本身而不是列定义 —— 文本列没有枚举可列,只有「这张表里写过哪些字」。
 * 当前值不在其中时补一项:数据改过之后条件仍然看得见,不至于静默显示成空白。
 */
function filterValueOptions(condition: LedgerFilter): { value: string; label: string }[] {
  const column = columns.value.find((item) => item.id === condition.columnId)
  const values = column === undefined ? [] : dt.columnValues(rows.value, column)
  if (!values.includes(condition.value)) values.unshift(condition.value)
  return values.map((value) => ({ value, label: value === "" ? "（空）" : value }))
}

/**
 * 切页签。这是**换个看法**,不是改内容 —— 走 `setLedgerView` 而不是
 * `updateBlockSettings`,标签不亮脏点、也不催保存(与歌单块切歌单同一立场)。
 * 页签本身(有哪些支、每支什么条件、叫什么名)才是内容,那条路照旧标脏。
 *
 * 先收掉编辑态:切过去之后原来那一行可能根本不在这一本账里,输入框跟着一个已经
 * 不在表里的行没有意义。
 */
function selectTab(id: string): void {
  if (id === activeTabId.value) return
  editing.value = ""
  setLedgerView(props.block.id, id)
}

/**
 * 设置菜单正在改的那支页签 —— 就是块顶选中的那支。null = 「全部」:全账没有条件可改。
 *
 * 判据看**块字段**而不是 `activeTabId`:一支条件全失效的页签不画在条上,但它的条件
 * 还在块里,菜单得能回去把它改掉或删掉。
 */
const editingView = computed<LedgerView | null>(() => {
  const id = props.block.viewId ?? ""
  if (id === "") return null
  return props.block.views?.find((view) => view.id === id) ?? null
})

/** 菜单分组标题上那行字:「筛选 · 全部」/「筛选 · 餐费」—— 只写值,与块顶那颗页签同一份。 */
const editingViewLabel = computed(() => {
  const view = editingView.value
  return view === null ? "全部" : ledgerViewLabel(view, ledgerFilters(columns.value, view.filters))
})

/** 没起名时页签会显示的那串字 —— 拿它当输入框的占位,用户能看见「不填会叫什么」。 */
const editingAutoLabel = computed(() => {
  const view = editingView.value
  return view === null ? "" : ledgerViewLabel({ ...view, name: "" }, ledgerFilters(columns.value, view.filters))
})

/** 写回整组页签(并可顺带换选中项)。空数组 = 一支都不剩,块顶的页签条跟着消失。 */
function setViews(next: readonly LedgerView[], viewId: string = props.block.viewId ?? ""): void {
  updateBlockSettings(props.block.id, { views: next, viewId })
}

/** 只改当前页签的条件,身份与名字不动。 */
function setViewFilters(filters: readonly LedgerFilter[]): void {
  const view = editingView.value
  if (view === null) return
  setViews((props.block.views ?? []).map((item) => (item.id === view.id ? { ...item, filters } : item)))
}

/**
 * 加一条条件 —— 排在当前页签这一组里(组内 AND)。停在「全部」上没有可加的组:
 * 那一步是**新建页签**(见 `addView`),这里不做两件事合成一件。
 */
function addCondition(): void {
  const first = filterableColumns.value[0]
  const view = editingView.value
  if (first === undefined || view === null) return
  setViewFilters([...view.filters, { columnId: first.id, value: "" }])
}

/** 新建一支页签并切过去。页签里的第一条条件先落在第一个可筛列上,值留空等着挑。 */
function addView(): void {
  const first = filterableColumns.value[0]
  if (first === undefined) return
  const created = createLedgerView([{ columnId: first.id, value: "" }])
  setViews([...(props.block.views ?? []), created], created.id)
}

function removeConditionAt(index: number): void {
  const view = editingView.value
  if (view === null) return
  setViewFilters(view.filters.filter((_, at) => at !== index))
}

/**
 * 换条件列,值一起清空 —— 上一列的值在下一列上没有意义。这就是「级联」的全部:
 * 值下拉的选项由刚选中的那一列现算(见 `filterValueOptions`)。
 */
function setConditionColumnAt(index: number, columnId: string): void {
  const view = editingView.value
  if (view === null) return
  setViewFilters(view.filters.map((filter, at) => (at === index ? { columnId, value: "" } : filter)))
}

function setConditionValueAt(index: number, value: string): void {
  const view = editingView.value
  if (view === null) return
  setViewFilters(view.filters.map((filter, at) => (at === index ? { columnId: filter.columnId, value } : filter)))
}

/**
 * 改页签名。留空 = 回到「按条件现算」,所以清空输入框是**撤销改名**,不是把页签弄成无名。
 *
 * 落在 `change`(失焦 / 回车)而不是 `input`:打一半的字不该一路写进块字段,每敲一个
 * 字母标一次笔记脏。
 */
function renameView(event: Event): void {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return
  const view = editingView.value
  if (view === null) return
  const name = target.value.trim()
  setViews((props.block.views ?? []).map((item) => (item.id === view.id ? { ...item, name } : item)))
}

/** 删掉当前这支页签并回到「全部」。页签只是看起来的样子,`.tbl` 里的账一条不少。 */
function removeView(): void {
  const view = editingView.value
  if (view === null) return
  setViews((props.block.views ?? []).filter((item) => item.id !== view.id), "")
}

</script>

<template>
  <ReferenceBlockShell
    :block-id="props.block.id"
    :path="props.block.path"
    label="账目"
    :state="state"
  >
    <!-- 块操作入口:右上角,悬停浮现。「记一笔」排在最前 —— 它是这块的主要动作;
         表底那条常驻行撤掉之后,这是唯一入口。 -->
    <template #actions>
      <Button
        variant="ghost"
        size="sm"
        :class="TOOL_PILL"
        @click="addEntry"
      >
        <PlusIcon class="size-3" />记一笔
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button variant="ghost" size="sm" :class="TOOL_PILL">
            <Settings2Icon class="size-3" />设置
          </Button>
        </DropdownMenuTrigger>
        <BlockMenu :width="15.5" align="end">
          <MenuSection>金额</MenuSection>
          <MenuField>
            <MenuSelect
              :model-value="props.block.amountColumnId ?? ''"
              empty-label="未设置"
              :options="columnOptions"
              @update:model-value="(value: string) => setAmountColumn(value)"
            />
          </MenuField>
          <MenuSeparator />
          <MenuSection>分组</MenuSection>
          <MenuField>
            <MenuSelect v-model="groupSelection" empty-label="不分组" :options="groupOptions" />
          </MenuField>
          <MenuSeparator />
          <MenuSection>排序</MenuSection>
          <div class="flex gap-1 px-2 pb-1.5">
            <MenuSelect
              class="min-w-0 flex-1"
              :model-value="props.block.sortColumnId"
              empty-label="不排序"
              :options="sortableColumnOptions"
              @update:model-value="(value: string) => setSortColumn(value)"
            />
            <MenuSelect
              class="w-[3.875rem] shrink-0"
              :model-value="props.block.sortDirection"
              :options="DIRECTION_OPTIONS"
              :disabled="props.block.sortColumnId === ''"
              @update:model-value="(value: string) => setSortDirection(value)"
            />
          </div>
          <!--
            筛选页签:一支 = 一组「列 = 值」(组内 AND),块顶按支切换。页签上的字只写值,跟着条件现算,
            除非用户自己起了名。值下拉的选项来自该列**写过**的那些显示文本(级联),所以
            这里不提供手打 —— 打了错字只会筛出空表。

            菜单改的是**块顶选中那一支** —— 页签是唯一的选择器,不在这里再放一个下拉,
            否则「现在改的是哪一支」会有两个说法。
          -->
          <MenuSeparator />
          <MenuSection class="truncate">筛选 · {{ editingViewLabel }}</MenuSection>
          <template v-if="editingView !== null">
            <MenuField label="页签名">
              <input
                :class="MENU_CONTROL"
                :value="editingView.name"
                :placeholder="editingAutoLabel"
                @change="renameView"
                @keydown.stop
              >
            </MenuField>
            <MenuField v-for="(condition, index) in editingView.filters" :key="index">
              <div class="flex items-center gap-1">
                <MenuSelect
                  class="min-w-0 flex-1"
                  :model-value="condition.columnId"
                  :options="filterColumnOptions"
                  @update:model-value="(value: string) => setConditionColumnAt(index, value)"
                />
                <MenuSelect
                  class="min-w-0 flex-1"
                  :model-value="condition.value"
                  :options="filterValueOptions(condition)"
                  @update:model-value="(value: string) => setConditionValueAt(index, value)"
                />
                <button
                  type="button"
                  class="shrink-0 rounded p-0.5 text-muted-foreground hover:text-destructive"
                  aria-label="删除这条筛选"
                  @click="removeConditionAt(index)"
                >
                  <XIcon class="size-3" />
                </button>
              </div>
            </MenuField>
          </template>
          <MenuField>
            <!-- MENU_CONTROL 自带 w-full,和 flex-1 并排时会把同行那颗挤成竖排字 ——
                 交给 cn 合一次类,宽度改由 flex 决定。 -->
            <div v-if="editingView !== null" class="mb-1 flex items-center gap-1">
              <button
                type="button"
                :class="cn(MENU_CONTROL, 'flex min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap text-muted-foreground hover:text-foreground disabled:opacity-40')"
                :disabled="filterableColumns.length === 0"
                @click="addCondition"
              >
                <PlusIcon class="size-3" />添加条件
              </button>
              <button
                type="button"
                :class="cn(MENU_CONTROL, 'w-auto shrink-0 whitespace-nowrap text-muted-foreground hover:text-destructive')"
                @click="removeView"
              >
                删除页签
              </button>
            </div>
            <button
              type="button"
              :class="cn(MENU_CONTROL, 'flex items-center gap-1 whitespace-nowrap text-muted-foreground hover:text-foreground disabled:opacity-40')"
              :disabled="filterableColumns.length === 0"
              @click="addView"
            >
              <PlusIcon class="size-3" />新建页签
            </button>
          </MenuField>
          <p
            v-if="editingView === null && tabs.length > 0"
            :class="MENU_HINT"
          >
            要改某一支的条件，先点块顶那颗页签。
          </p>
          <MenuSeparator />
          <DropdownMenuCheckboxItem
            :class="MENU_ITEM"
            :model-value="props.block.showBalance"
            :disabled="!hasMoney"
            @update:model-value="(checked: boolean) => toggleBalance(checked)"
            @select.prevent
          >
            <span class="truncate">显示余额列</span>
          </DropdownMenuCheckboxItem>
        </BlockMenu>
      </DropdownMenu>
    </template>

    <!-- 未设金额列:引导去设,表格照常渲染(不做金额格式化与合计)。 -->
    <p
      v-if="!hasMoney"
      :class="NOTICE_TEXT_TIGHT"
    >
      账目尚未设置金额列 —— 点右上角「设置」选择金额列(收支方向按表里的「类型」列判定),
      金额求和、余额与合计才会出现。
    </p>

    <!--
      页签条:一支 = 一本小账。没有筛选时整条不画(块就是一本全账);有筛选时「全部」
      永远固定在第一支 —— 它是退出筛选唯一的那条路,不能被删掉、也不会因为筛出零行而消失。

      每支带上自己筛出的行数:合计与余额都只算筛出的行(ADR-0054),不说清「这一支几行」,
      切过去之后的数字就会被当成全账。行数也正好是「哪一支是空的」的提示。
    -->
    <div
      v-if="tabItems.length > 1"
      class="mb-1.5 flex flex-wrap items-center gap-1"
      role="tablist"
      aria-label="筛选页签"
    >
      <button
        v-for="item in tabItems"
        :key="item.id === '' ? '__all__' : item.id"
        type="button"
        role="tab"
        :data-ledger-tab="item.id === '' ? '__all__' : item.id"
        :aria-selected="activeTabId === item.id"
        class="flex max-w-[16rem] items-center gap-1 rounded-full px-2 py-0.5 text-11 transition-colors"
        :class="activeTabId === item.id ? 'bg-selection font-medium text-selection-foreground' : 'text-muted-foreground hover:bg-muted'"
        @click="selectTab(item.id)"
      >
        <span class="truncate">{{ item.label }}</span>
        <span class="tabular-nums opacity-60">{{ item.count }}</span>
      </button>
    </div>

    <!--
      不换行 + 横向滚动,与数据表 scroll 档同一套几何(typography.ts 的 TABLE_SCROLL):
      格子 nowrap 让列宽由内容决定;表要 `w-max min-w-full` 而不是 `w-full` —— w-full
      被容器宽钉死,内容再宽也只会溢出格子,w-max 才产生可滚动量;容器 pb-2 把细滚动条
      从圆角底边推开。
    -->
    <div>
      <div
        ref="scrollerEl"
        class="table-scrollbar tab-scrollbar overflow-x-auto rounded-lg border border-line"
        :style="{ scrollbarWidth: 'none', '--rownum-w': `${rownumWidth}px` }"
      >
        <table ref="tableEl" class="w-max min-w-full whitespace-nowrap border-collapse text-12">
          <thead>
            <tr class="border-b border-line bg-muted/40 text-left text-muted-foreground">
              <!-- 行号列(空表头):宽度定死,行号与悬停删除钮共用这一格。 -->
              <th ref="rowHeadEl" class="sticky left-0 z-20 w-7 bg-muted px-2 py-1.5 font-normal"></th>
              <th
                v-for="(column, colIndex) in columns"
                :key="column.id"
                class="px-2.5 py-1.5 font-normal"
                :class="colIndex === 0 && 'sticky left-[var(--rownum-w)] z-20 bg-muted shadow-[inset_-1px_0_0_var(--color-line)]'"
              >{{ column.name }}</th>
              <th v-if="balances !== null" class="px-2.5 py-1.5 text-right font-normal">余额</th>
            </tr>
          </thead>
        <tbody>
          <template v-for="section in allSections" :key="section.key">
            <!-- 节标题行:分组名 + 行内小计(平铺模式没有标题行)。 -->
            <tr v-if="section.title !== ''" class="border-b border-line bg-muted/20">
              <th :colspan="cellCount" class="px-2.5 py-1 text-left text-11 font-medium text-muted-foreground">
                <!-- 整格 colspan 很宽,不适合钉格本身;钉里面的文字块,横向滚动时组名与小计留在表左缘。 -->
                <div class="sticky left-2.5 z-10 w-max">
                  {{ section.title }}
                  <span v-if="section.totals.income !== 0 || section.totals.expense !== 0" class="ml-2.5 font-normal">
                    收入 <span class="text-ledger-income">{{ formatYuan(section.totals.income) }}</span>
                    · 支出 <span class="text-ledger-expense">{{ formatYuan(section.totals.expense) }}</span>
                  </span>
                </div>
              </th>
            </tr>
            <tr
              v-for="row in section.rows"
              :key="row.id"
              :data-row-id="row.id"
              class="group/lrow border-b border-line transition-colors last:border-b-0"
              :class="flashRow === row.id && 'bg-tint'"
              @focusout="onRowFocusOut(row, $event)"
              @keydown="onRowKeydown(row, $event)"
            >
              <!-- 行号 / 删除同占一格(与数据表编辑页同一手法):悬停换成 ✕,列宽不变、行不跳。 -->
              <th class="sticky left-0 z-10 w-7 bg-card px-2 py-1 text-right align-top font-mono text-11 font-normal text-muted-foreground/60">
                <span class="group-hover/lrow:invisible">{{ rowNumbers.get(row.id) }}</span>
                <button
                  type="button"
                  class="absolute inset-y-0 right-1 hidden items-center text-muted-foreground hover:text-destructive group-hover/lrow:flex"
                  aria-label="删除本行"
                  @click="requestDelete(row)"
                >
                  <Trash2Icon class="size-3" />
                </button>
              </th>
              <td
                v-for="(column, colIndex) in columns"
                :key="column.id"
                :data-column-id="column.id"
                class="px-2.5 py-1 align-top"
                :class="[
                  isNumberish(column) && 'text-right tabular-nums',
                  colIndex === 0 && 'sticky left-[var(--rownum-w)] z-10 bg-card shadow-[inset_-1px_0_0_var(--color-line)]',
                ]"
              >
                <!-- 图片格不就地编辑:data URI 在表格里没处看,换图去数据表。 -->
                <span v-if="column.type === 'image'" class="opacity-60">{{ cellText(row, column) }}</span>

                <input
                  v-else-if="column.type === 'checkbox'"
                  type="checkbox"
                  class="size-3.5 align-middle"
                  :checked="dt.cellValue(row, column) === true"
                  @change="(event: Event) => toggleCheck(row, column, event)"
                >

                <!--
                  选择格:自绘下拉(Tab 到就展开、↑↓ 移、回车选、Esc 收而焦点不丢)。
                  按钮就是一个格子大小的可聚焦块,面板由 `OptionCell` 自己托管 —— 那套
                  键盘模型是**格子的约定**,数据表块与看板块的同类格子用的是同一个组件。
                  面板底部那行「＋ 新增选项」可以就地建一个,建完本格就指过去。
                -->
                <OptionCell
                  v-else-if="column.type === 'select'"
                  class="rounded px-0.5 hover:bg-muted/60"
                  :class="cellText(row, column) === '' && 'text-muted-foreground'"
                  :model-value="String(dt.cellValue(row, column) ?? '')"
                  :options="column.options"
                  creatable
                  @pick="pickOption(row, column, $event)"
                  @create="createOption(row, column, $event)"
                />

                <!--
                  格值按钮**始终留在文档流里**(进编辑态只是隐形),输入框绝对定位浮在它上面。
                  理由是表格是 auto 布局,列宽由格里内容的最大宽度算出来:若把按钮换成输入框,
                  输入框自带的 intrinsic 宽度(`size=20` ≈ 200px —— `w-full` 的百分比在算内在
                  尺寸时退化为 auto)会把整列撑宽几十像素,其余列被挤走,点一下整张表横向抖一次。
                  输入框定在按钮的框上(inset-0),顺带同一条对齐线 —— input 的 text-align 计算值
                  是 UA 的 start(不继承 td 的 right),不显式声明的话数字一进编辑态就跳到左边。
                -->
                <!-- 文本格按钮带 max-w 截断：nowrap 表格里一格误粘上百字账单详情会把名称列撑到上千 px，把右侧金额列挤出首屏。 -->
                <span v-else class="relative block min-h-[1.125rem] w-full min-w-0">
                  <!--
                    平时是格值,点进去才编辑;空格按钮撑满格子,保证点哪都能进编辑态。
                    `mousedown.prevent` 让鼠标点击不把焦点给按钮(点击照旧走 click 进编辑),
                    于是 `focus` 只剩键盘 Tab 这一条来路 —— **Tab 到哪一格,哪一格就进输入态**,
                    不必再按一下回车;Shift+Tab 反向同理。勾选 / 下拉是原生控件,Tab 进去即可操作。
                  -->
                  <button
                    type="button"
                    class="block min-h-[1.125rem] w-full min-w-0 rounded px-0.5 hover:bg-muted/60"
                    :class="[isNumberish(column) ? 'text-right' : 'max-w-[18rem] cursor-text truncate text-left', editing === cellKey(row, column) && 'invisible']"
                    @mousedown.prevent
                    @click="editing = cellKey(row, column)"
                    @focus="editing = cellKey(row, column)"
                  >
                    <template v-if="isAmountColumn(column)"><span :class="isIncomeAmountRow(row) ? 'text-ledger-income' : 'text-ledger-expense'">{{ amountCellText(row) }}</span></template>
                    <template v-else-if="column === incomeColumn"><span class="text-ledger-income">{{ incomeText(row) }}</span></template>
                    <template v-else-if="column === expenseColumn"><span class="text-ledger-expense">{{ expenseText(row) }}</span></template>
                    <template v-else>{{ cellText(row, column) }}</template>
                  </button>

                  <!--
                    日期格:输入框一聚焦就展开月历(浮层在模板末尾的 Teleport 里)。
                    面板上所有 mousedown 都 prevent,点日期不会让输入框失焦 —— 失焦即提交、
                    一提交就退出编辑态,面板跟着消失,那一天根本点不到。
                  -->
                  <input
                    v-if="editing === cellKey(row, column)"
                    :ref="focusOnMount"
                    class="absolute inset-0 rounded bg-transparent px-0.5 text-12 outline-none"
                    :class="isNumberish(column) ? 'text-right tabular-nums' : 'text-left'"
                    :value="editText(row, column)"
                    :placeholder="column.type === 'date' ? 'YYYY-MM-DD' : ''"
                    @focus="column.type === 'date' && openCalendar(row, column, $event)"
                    @click="column.type === 'date' && openCalendar(row, column, $event)"
                    @keydown="onCellKeydown(row, column, $event)"
                    @keydown.esc.prevent="column.type === 'date' && closeCalendar()"
                    @blur="column.type === 'date' ? blurCell(row, column, $event) : commitOnBlur(row, column, $event)"
                  >
                </span>
              </td>
              <td v-if="balances !== null" class="px-2.5 py-1 text-right tabular-nums text-muted-foreground">
                {{ formatAmount(balances.get(row.id) ?? 0) }}
              </td>
            </tr>
          </template>

          <!-- 空表:一句话引导。入口在块顶右上角(悬停浮现),表底不再常驻一行按钮。 -->
          <tr v-if="rows.length === 0">
            <td :colspan="cellCount" class="px-2.5 py-4 text-center text-muted-foreground">
              这张表还没有账目 —— 点右上角「记一笔」开始记。
            </td>
          </tr>
          <!-- 表里有账、但这一支页签一行都没过:说清是筛掉的,不是没有。 -->
          <tr v-else-if="filteredRows.length === 0">
            <td :colspan="cellCount" class="px-2.5 py-4 text-center text-muted-foreground">
              这一支页签没有匹配的行 —— 点上方「全部」回到全账。
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr v-if="hasMoney" class="bg-muted/40 font-medium">
            <td class="sticky left-0 z-10 w-7 bg-muted"></td>
            <td
              v-for="(column, index) in columns"
              :key="column.id"
              class="px-2.5 py-1.5"
              :class="[
                isNumberish(column) && 'text-right tabular-nums',
                index === 0 && 'sticky left-[var(--rownum-w)] z-10 bg-muted shadow-[inset_-1px_0_0_var(--color-line)]',
              ]"
            >
              <template v-if="isAmountColumn(column)"><span class="tabular-nums">{{ formatAmount(totals.net) }}</span></template>
              <template v-else-if="column === incomeColumn"><span class="text-ledger-income">{{ formatIncome(totals.income) }}</span></template>
              <template v-else-if="column === expenseColumn"><span class="text-ledger-expense">{{ formatExpense(totals.expense) }}</span></template>
              <template v-else-if="index === labelIndex">合计</template>
            </td>
            <!-- 结余跟余额列同生共死:它占的就是余额那一列。余额列藏起来时若还留着这一格,
                 表格会凭空多出一列(HTML 表格的列数由最宽的那一行决定),右侧空出正好一格 ——
                 而这一列没有表头,看着就是「表格没铺满」。 -->
            <td v-if="balances !== null" class="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">
              结余 {{ formatYuan(totals.net) }}
            </td>
          </tr>
        </tfoot>
      </table>
      </div>
      <!-- 横向滚动条代理:表底超出视口时吸在笔记底部,表底回到视口内落回表尾。 -->
      <div
        v-show="hasOverflow"
        ref="barEl"
        class="table-scrollbar table-sticky-scrollbar sticky bottom-1 z-20 h-3 overflow-x-auto rounded-full bg-popover shadow-island"
      >
        <div class="h-px" :style="{ width: `${barWidth}px` }"></div>
      </div>
    </div>

    <!-- 删除确认:删的是盘上数据表里的一行,没有撤销;表被多篇笔记共用时,
         别处也会跟着少一行,得先说清楚。 -->
    <BlockDialog
      :open="deletingId !== ''"
      title="删除这一笔"
      :description="`「${deletingSummary === '' ? '这一行' : deletingSummary}」将从数据表中删除，此操作不可恢复。表被多篇笔记共用时，别处也会跟着少一行。`"
      :width="18.75"
      @update:open="(open: boolean) => !open && closeDelete()"
    >
      <template #action>
        <n-button size="small" quaternary @click="closeDelete">取消</n-button>
        <n-button size="small" type="error" @click="confirmDelete">删除</n-button>
      </template>
    </BlockDialog>
  </ReferenceBlockShell>

  <!-- 日期浮层:挂到 body 上、fixed 定位 —— 账目表外面是横向滚动容器,格内浮层会被裁掉。
       `mousedown.prevent` 是这套面板的命门:点日期时输入框不失焦,编辑态与面板都还活着。 -->
  <Teleport to="body">
    <div
      v-if="calendarPanel !== null"
      class="fixed z-50 rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10"
      :style="{ top: `${calendarPanel.top}px`, left: `${calendarPanel.left}px` }"
      @mousedown.prevent
    >
      <DateCalendar :value="calendarPanel.value" :focus="calendarPanel.focus" @pick="pickDate($event)" @clear="pickDate('')" />
    </div>
  </Teleport>
</template>
