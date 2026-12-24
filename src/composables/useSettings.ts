import type { InjectionKey, Ref } from "vue"
import type { FsRoot, WorkspaceFs } from "@/lib/fs"
import type { FontFaceKind } from "@/lib/fonts"
import type { TableEffect, ThemeSettings } from "@/types/workspace"
import { inject, provide, ref, watch } from "vue"
import { setRootFontPx } from "@/lib/base-font"
import { CODE_FONT_VAR, CONTENT_FONT_VAR, fontStack } from "@/lib/fonts"
import { minutesOf, THEME_MODES } from "@/lib/theme-mode"
import { DOC_MEASURE_PX } from "@/lib/typography"

/**
 * 应用设置 —— 用户偏好，与工作区数据完全正交。
 *
 * 这里放的是**看法的开关**，不是笔记的内容：改一个设置不会让任何标签变脏、
 * 不写盘、不进序列化。导出文件必须自包含（能被单独拷走双击打开），读不到
 * `localStorage`，所以设置只驱动编辑器这一侧 —— 导出侧永远是规格里那份规范形态。
 * 这条边界是有意的：把偏好写进笔记文件，同一个文件在两台机器上就会长得不一样，
 * 「往返一致」这条不变量先碎。
 *
 * 与 `useResizableWidth` 同一套持久化口径：一个 `webnote:` 前缀的键、一个默认值
 * 常量、读取时防御性解析（值坏了就退回默认，不抛错）。
 *
 * 在 localStorage 之外，偏好还会随工作区落一份到根目录的 `webnote.json`
 * （`attachStore` 接上后生效）—— localStorage 跟浏览器走，配置文件跟目录走，
 * 两边由同一份内存值喂，永远说同一句话。配置文件只在「有工作区」时读写；
 * 文件的宽容解析走同一套候选表，不会把坏值灌进内存。
 *
 * `TableEffect` 本身定义在 `@/types/workspace`（与其它领域类型同处），这里只是消费它。
 */
export type { TableEffect }

const TABLE_EFFECT_KEY = "webnote:table-effect"
const DEFAULT_TABLE_EFFECT: TableEffect = "wrap"

/**
 * 读取时校验，而不是相信存进去的东西。
 *
 * `localStorage` 是用户可改的、也可能留着上一版的值：类型不是窄到合法值就退回默认。
 * 这里不用类型断言 —— 项目禁用断言，改成用 `includes` 在候选表上做运行期收窄。
 */
const TABLE_EFFECTS: readonly TableEffect[] = ["wrap", "scroll"]

function readTableEffect(): TableEffect {
  const raw = window.localStorage.getItem(TABLE_EFFECT_KEY)
  if (raw === null) return DEFAULT_TABLE_EFFECT
  const found = TABLE_EFFECTS.find((value) => value === raw)
  return found ?? DEFAULT_TABLE_EFFECT
}

/**
 * 内容宽度 —— 正文列（编辑器里那列块）的最大宽度，三档。
 * 档位存字符串 id 而不是像素值：像素只是各档的属性，落在下面的映射表里，
 * 改档位像素时不用动存储格式，旧值也永远合法。
 *
 * 类型放在这里而不是 `@/types/workspace`：与 `TableEffect` 的判据一致 —— 那边进
 * types 是因为 `lib/typography.ts` 要消费它；这里只有组件消费，没有 lib 依赖。
 */
export type ContentWidth = "narrow" | "standard" | "wide"

const CONTENT_WIDTH_KEY = "webnote:content-width"
const DEFAULT_CONTENT_WIDTH: ContentWidth = "standard"

/** 各档的正文列最大宽度（px）。标准档与导出文件的版心同源（`DOC_MEASURE_PX`）。 */
export const CONTENT_WIDTH_PX: Readonly<Record<ContentWidth, number>> = {
  narrow: 600,
  standard: DOC_MEASURE_PX,
  wide: 900,
}

const CONTENT_WIDTHS: readonly ContentWidth[] = ["narrow", "standard", "wide"]

function readContentWidth(): ContentWidth {
  const raw = window.localStorage.getItem(CONTENT_WIDTH_KEY)
  if (raw === null) return DEFAULT_CONTENT_WIDTH
  const found = CONTENT_WIDTHS.find((value) => value === raw)
  return found ?? DEFAULT_CONTENT_WIDTH
}

/**
 * 块菜单分组的排布方向。与 `ContentWidth` 同一判据：只有组件消费，没有 lib 依赖，
 * 类型就留在本文件。
 */
export type MenuGroupLayout = "vertical" | "horizontal"

const MENU_GROUP_LAYOUT_KEY = "webnote:menu-group-layout"
const DEFAULT_MENU_GROUP_LAYOUT: MenuGroupLayout = "vertical"

const MENU_GROUP_LAYOUTS: readonly MenuGroupLayout[] = ["vertical", "horizontal"]

function readMenuGroupLayout(): MenuGroupLayout {
  const raw = window.localStorage.getItem(MENU_GROUP_LAYOUT_KEY)
  if (raw === null) return DEFAULT_MENU_GROUP_LAYOUT
  const found = MENU_GROUP_LAYOUTS.find((value) => value === raw)
  return found ?? DEFAULT_MENU_GROUP_LAYOUT
}

/**
 * 界面圆角 —— 四档。
 *
 * 与 `ContentWidth` 同一判据：存**档位 id** 而不是像素。像素是各档的属性，落在
 * `style.css` 的 `:root[data-corners=…]` 里（七个数一档），改像素不用动存储格式，
 * 旧值也永远合法。
 *
 * 类型留在本文件而不是 `@/types/workspace`：只有组件与这份设置消费它，没有 lib 依赖。
 */
export type CornerStyle = "square" | "small" | "medium" | "large"

const CORNER_STYLE_KEY = "webnote:corners"
const DEFAULT_CORNER_STYLE: CornerStyle = "medium"

const CORNER_STYLES: readonly CornerStyle[] = ["square", "small", "medium", "large"]

function readCornerStyle(): CornerStyle {
  const raw = window.localStorage.getItem(CORNER_STYLE_KEY)
  if (raw === null) return DEFAULT_CORNER_STYLE
  const found = CORNER_STYLES.find((value) => value === raw)
  return found ?? DEFAULT_CORNER_STYLE
}

/**
 * 基础字号 —— 四档，单位 px，作用是把 `<html>` 的根字号换掉。
 *
 * 与圆角同一判据，但这里存的**就是**那四个数：rem 的换算只有一条公式
 * （`1rem = 根字号`），中间再插一层档位 id 只是多一次反查。四个值全是整数，
 * 存成数字比存成 `"large"` 更直接 —— 盘上的值一眼能看出多大。
 *
 * 16 是默认档，也是浏览器的缺省根字号：选它就把 `style.fontSize` 整个删掉，
 * 让「从没设过」与「选了标准」在 DOM 上一致（同 `data-corners` 的立场）。
 */
export type BaseFont = 14 | 16 | 18 | 20

const BASE_FONT_KEY = "webnote:base-font"
const DEFAULT_BASE_FONT: BaseFont = 16

/** 档位表，设置面板按它渲染。顺序即从小到大。 */
export const BASE_FONT_STEPS: readonly BaseFont[] = [14, 16, 18, 20]

function readBaseFont(): BaseFont {
  const raw = window.localStorage.getItem(BASE_FONT_KEY)
  const value = raw === null ? Number.NaN : Number(raw)
  const found = BASE_FONT_STEPS.find((step) => step === value)
  return found ?? DEFAULT_BASE_FONT
}

/**
 * 正文三档间距：字间距（em 值）、行间距（倍率）、段落间距（px 上下外边距）。
 *
 * 与 `BaseFont` 同一判据：存档位数值本身（小数 / 整数都一眼能读懂），靠候选表收窄。
 * 作用范围只限编辑器：默认档删掉 `<html data-…>` 属性，样式表里的覆盖规则只在
 * 属性存在时命中，因此「没设过」与「选了标准」都不碰规范排版，导出文件也不跟随。
 */
export type LetterSpacing = -0.02 | 0 | 0.04 | 0.08
export type LineHeight = 1.4 | 1.6 | 1.8 | 2
export type ParagraphSpacing = 8 | 16 | 24 | 32

const LETTER_SPACING_KEY = "webnote:letter-spacing"
const LINE_HEIGHT_KEY = "webnote:line-height"
const PARAGRAPH_SPACING_KEY = "webnote:paragraph-spacing"

export const DEFAULT_LETTER_SPACING: LetterSpacing = 0
export const DEFAULT_LINE_HEIGHT: LineHeight = 1.6
export const DEFAULT_PARAGRAPH_SPACING: ParagraphSpacing = 16

export const LETTER_SPACING_STEPS: readonly LetterSpacing[] = [-0.02, 0, 0.04, 0.08]
export const LINE_HEIGHT_STEPS: readonly LineHeight[] = [1.4, 1.6, 1.8, 2]
export const PARAGRAPH_SPACING_STEPS: readonly ParagraphSpacing[] = [8, 16, 24, 32]

/** 数值候选表收窄：localStorage 与配置文件共用一个判据，认不出就退回默认。 */
function readStep<T extends number>(key: string, steps: readonly T[], fallback: T): T {
  const raw = window.localStorage.getItem(key)
  const value = raw === null ? Number.NaN : Number(raw)
  return steps.find((step) => step === value) ?? fallback
}

function readLetterSpacing(): LetterSpacing {
  return readStep(LETTER_SPACING_KEY, LETTER_SPACING_STEPS, DEFAULT_LETTER_SPACING)
}

function readLineHeight(): LineHeight {
  return readStep(LINE_HEIGHT_KEY, LINE_HEIGHT_STEPS, DEFAULT_LINE_HEIGHT)
}

function readParagraphSpacing(): ParagraphSpacing {
  return readStep(PARAGRAPH_SPACING_KEY, PARAGRAPH_SPACING_STEPS, DEFAULT_PARAGRAPH_SPACING)
}

/**
 * 文件树是否整合数据表视图。
 *
 * 只是**看法的开关**：被笔记引用的 `.tbl` 从原位置收进引用它的笔记名下，笔记名隐去
 * `.html` 后缀 —— 盘上一个文件都没有动，路径、引用关系、数据表本身全照旧。
 */
const INTEGRATE_TABLES_KEY = "webnote:integrate-tables"

function readIntegrateTables(): boolean {
  return window.localStorage.getItem(INTEGRATE_TABLES_KEY) === "true"
}

/**
 * 文件树的层级连线。开关默认**开**（线本来就画在树上，关掉才是选择），
 * 所以读取时认的是「存过 false」。
 */
const TREE_GUIDES_KEY = "webnote:tree-guides"

function readTreeGuides(): boolean {
  return window.localStorage.getItem(TREE_GUIDES_KEY) !== "false"
}

/**
 * 标题导航 —— 笔记页右端那列标题刻度。开关默认**开**（这项功能就是默认在的，
 * 关掉才是选择），所以读取时认的是「存过 false」，没存过一律算开。
 */
const HEADING_NAV_KEY = "webnote:heading-nav"

function readHeadingNav(): boolean {
  return window.localStorage.getItem(HEADING_NAV_KEY) !== "false"
}

/**
 * 离开即保存 —— 切标签、窗口失焦、关窗时把当前这一篇写盘。
 *
 * 默认**开**，与 `headingNav` 同一判据：编辑器本来就该「不按 Ctrl+S 也不丢东西」，
 * 关掉才是选择，所以认的是「存过 false」。
 */
const AUTO_SAVE_KEY = "webnote:auto-save"

function readAutoSave(): boolean {
  return window.localStorage.getItem(AUTO_SAVE_KEY) !== "false"
}

/**
 * 标题导航的出现门槛：笔记里的标题数**达到**这个数才显示。
 *
 * 一两节的短笔记不需要目录 —— 屏幕上一眼看得完，多一列刻度只是噪音。所以它不是
 * 「最多显示几条」而是一个开关的临界值：够长才值得一张地图。
 * 下限 1（1 = 只要有标题就显示），默认 5。
 */
const HEADING_NAV_MIN_KEY = "webnote:heading-nav-min"
export const DEFAULT_HEADING_NAV_MIN = 5
export const HEADING_NAV_MIN_FLOOR = 1

/** 门槛的合法形状：整数且不低于下限。坏值（0、负数、小数、NaN）一律退回默认。 */
function readHeadingNavMin(): number {
  const raw = window.localStorage.getItem(HEADING_NAV_MIN_KEY)
  if (raw === null) return DEFAULT_HEADING_NAV_MIN
  const parsed = Number.parseInt(raw, 10)
  return Number.isInteger(parsed) && parsed >= HEADING_NAV_MIN_FLOOR ? parsed : DEFAULT_HEADING_NAV_MIN
}

/**
 * 字体 —— 内容字体与代码字体各一项，值是一个 family 名，空串表示「系统默认」。
 *
 * 存 family 名而不是整条 CSS 栈：栈由 `lib/fonts.ts` 现拼（用户字体 + 系统栈兜底），
 * 系统栈改了旧值不用迁移。名字为空的语义是「没选」，比存一个哨兵字符串干净。
 */
const CONTENT_FONT_KEY = "webnote:content-font"
const CODE_FONT_KEY = "webnote:code-font"

/** family 名的长度上限：容得下任何真实字体名，也挡住把整份 CSS 塞进配置文件的坏值。 */
const FONT_NAME_MAX = 120

function readFontName(key: string): string {
  const raw = window.localStorage.getItem(key)
  if (raw === null) return ""
  return raw.length <= FONT_NAME_MAX ? raw : ""
}

/**
 * 主题 —— 界面配色，整组存成**一个值**（`ThemeSettings`）而不是五个独立偏好。
 *
 * 拆开存会出现「模式选了日出日落、经纬度却是空的」这种半截状态，而它们只在
 * 「现在该是什么配色」这一件事上有意义，没有独立存在的理由。所以这里没有
 * 五个 `webnote:*` 键，只有一条 `webnote:theme`，内容是 JSON。
 *
 * 默认跟随系统：应用本来没有深色，第一次装上时它应当与系统外观一致，而不是
 * 硬塞一套浅色（见 ADR-0014）。
 */
const THEME_KEY = "webnote:theme"

export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  mode: "system",
  lightAt: "07:00",
  darkAt: "19:00",
  latitude: null,
  longitude: null,
}

/** 单个坐标的收窄：非数字、越界一律归为「没设」，由调用方决定整组是否退回系统时区。 */
function readCoordinate(value: unknown, limit: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > limit) return null
  return value
}

/**
 * 把任意来源（localStorage 的 JSON、`webnote.json` 的字段）收成一份合法的主题偏好。
 * 坏字段各自退回默认，不整组丢弃 —— 用户填错经纬度不该把「跟随系统」也一起弄丢。
 */
function readTheme(source: Record<string, unknown>): ThemeSettings {
  const mode = THEME_MODES.find((item) => item === source["mode"]) ?? DEFAULT_THEME_SETTINGS.mode
  const readTime = (value: unknown, fallback: string): string =>
    typeof value === "string" && minutesOf(value) !== null ? value : fallback

  const latitude = readCoordinate(source["latitude"], 90)
  const longitude = readCoordinate(source["longitude"], 180)
  // 经纬度要么都设、要么都不设：只有一个坐标的日出日落没有意义，退回系统时区。
  const manual = latitude !== null && longitude !== null

  return {
    mode,
    lightAt: readTime(source["lightAt"], DEFAULT_THEME_SETTINGS.lightAt),
    darkAt: readTime(source["darkAt"], DEFAULT_THEME_SETTINGS.darkAt),
    latitude: manual ? latitude : null,
    longitude: manual ? longitude : null,
  }
}

function readThemeSettings(): ThemeSettings {
  const raw = window.localStorage.getItem(THEME_KEY)
  if (raw === null) return { ...DEFAULT_THEME_SETTINGS }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ...DEFAULT_THEME_SETTINGS }
  }
  return isRecord(parsed) ? readTheme(parsed) : { ...DEFAULT_THEME_SETTINGS }
}

/** 两组主题偏好是否逐字段相同。`applyPrefs` 用它决定要不要静默。 */
function sameTheme(left: ThemeSettings, right: ThemeSettings): boolean {
  return (
    left.mode === right.mode &&
    left.lightAt === right.lightAt &&
    left.darkAt === right.darkAt &&
    left.latitude === right.latitude &&
    left.longitude === right.longitude
  )
}

/**
 * 工作区根目录下的应用配置文件。
 *
 * localStorage 跟着浏览器走，换目录 / 换机器就丢了；这份文件让偏好**跟着工作区走**。
 * 文件树之所以看不见它：扫描只认 `.html / .htm / .tbl` 白名单（`lib/fs/policy.ts`），
 * 非笔记、非数据表的文件一律不进树 —— 「不可见」是白名单的既定结果，不靠点名过滤。
 */
export const PREFERENCE_FILE = "webnote.json"

/** 盘上配置文件的形状。字段全可选 —— 宽容读取，缺哪个字段哪个保持现状。 */
interface PreferenceFile {
  tableEffect?: TableEffect
  contentWidth?: ContentWidth
  menuGroupLayout?: MenuGroupLayout
  corners?: CornerStyle
  baseFont?: BaseFont
  letterSpacing?: LetterSpacing
  lineHeight?: LineHeight
  paragraphSpacing?: ParagraphSpacing
  integrateTables?: boolean
  treeGuides?: boolean
  autoSave?: boolean
  headingNav?: boolean
  headingNavMin?: number
  contentFont?: string
  codeFont?: string
  theme?: ThemeSettings
}

/** 从盘上文本解析偏好。文件坏了 / 字段非法都不抛错，非法字段退回「不覆盖」。 */
function parsePreferenceFile(text: string): PreferenceFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return {}
  }
  if (!isRecord(data)) return {}
  const source = data
  const pick = <T extends string>(candidates: readonly T[], value: unknown): T | undefined =>
    candidates.find((item) => item === value)
  // 字体名不做候选表收窄（本机字体集因人而异），只卡类型和长度；空串是合法值（系统默认）。
  const pickFont = (value: unknown): string | undefined =>
    typeof value === "string" && value.length <= FONT_NAME_MAX ? value : undefined
  // 门槛是整数下限，不是候选表：任何 ≥ 下限的整数都合法，坏值整项丢弃（保持内存现状）。
  const pickCount = (value: unknown): number | undefined =>
    typeof value === "number" && Number.isInteger(value) && value >= HEADING_NAV_MIN_FLOOR ? value : undefined
  // 数值档位（字号与三档间距）走候选表，`pick` 只收字符串，另写一条泛型。
  const pickNumber = <T extends number>(steps: readonly T[], value: unknown): T | undefined =>
    typeof value === "number" ? steps.find((step) => step === value) : undefined
  return {
    tableEffect: pick(TABLE_EFFECTS, source["tableEffect"]),
    contentWidth: pick(CONTENT_WIDTHS, source["contentWidth"]),
    menuGroupLayout: pick(MENU_GROUP_LAYOUTS, source["menuGroupLayout"]),
    corners: pick(CORNER_STYLES, source["corners"]),
    baseFont: pickNumber(BASE_FONT_STEPS, source["baseFont"]),
    letterSpacing: pickNumber(LETTER_SPACING_STEPS, source["letterSpacing"]),
    lineHeight: pickNumber(LINE_HEIGHT_STEPS, source["lineHeight"]),
    paragraphSpacing: pickNumber(PARAGRAPH_SPACING_STEPS, source["paragraphSpacing"]),
    // 布尔偏好没有候选表可收窄，类型对得上才认。
    integrateTables: typeof source["integrateTables"] === "boolean" ? source["integrateTables"] : undefined,
    treeGuides: typeof source["treeGuides"] === "boolean" ? source["treeGuides"] : undefined,
    autoSave: typeof source["autoSave"] === "boolean" ? source["autoSave"] : undefined,
    headingNav: typeof source["headingNav"] === "boolean" ? source["headingNav"] : undefined,
    headingNavMin: pickCount(source["headingNavMin"]),
    contentFont: pickFont(source["contentFont"]),
    codeFont: pickFont(source["codeFont"]),
    // 主题是一整个对象：整个字段缺失（旧版写的文件）就保持内存里的现状，
    // 不能拿默认值把用户当前的选择覆盖掉。
    theme: isRecord(source["theme"]) ? readTheme(source["theme"]) : undefined,
  }
}

/** `object` → `Record<string, unknown>` 的收窄守卫。项目禁断言，判型走守卫。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

interface Settings {
  /** 表格效果。`ref` 而不是 `reactive`：设置项各自独立，且都会被整体读写。 */
  tableEffect: Ref<TableEffect>
  /** 改设置并落盘。唯一写入口，避免有人绕过持久化直接改 ref。 */
  setTableEffect: (value: TableEffect) => void
  /** 内容宽度（正文列最大宽度档位）。同上，`ref` 且只经 setter 写。 */
  contentWidth: Ref<ContentWidth>
  setContentWidth: (value: ContentWidth) => void
  /** 块菜单分组的排布方向。同上，`ref` 且只经 setter 写。 */
  menuGroupLayout: Ref<MenuGroupLayout>
  setMenuGroupLayout: (value: MenuGroupLayout) => void
  /** 界面圆角档位。同上，`ref` 且只经 setter 写。 */
  corners: Ref<CornerStyle>
  setCorners: (value: CornerStyle) => void
  /** 基础字号（px）。同上，只经 setter 写。 */
  baseFont: Ref<BaseFont>
  setBaseFont: (value: BaseFont) => void
  /** 字间距档位（em 数值，0 = 默认）。只驱动编辑器，只经 setter 写。 */
  letterSpacing: Ref<LetterSpacing>
  setLetterSpacing: (value: LetterSpacing) => void
  /** 行间距倍率档位（默认 1.6）。只驱动编辑器，只经 setter 写。 */
  lineHeight: Ref<LineHeight>
  setLineHeight: (value: LineHeight) => void
  /** 段落间距档位（px，默认 16）。只驱动编辑器，只经 setter 写。 */
  paragraphSpacing: Ref<ParagraphSpacing>
  setParagraphSpacing: (value: ParagraphSpacing) => void
  /** 文件树是否把被引用的数据表收进笔记名下（整合数据表视图）。同上，只经 setter 写。 */
  integrateTables: Ref<boolean>
  setIntegrateTables: (value: boolean) => void
  /** 文件树的层级引导线是否显示。同上，只经 setter 写。 */
  treeGuides: Ref<boolean>
  setTreeGuides: (value: boolean) => void
  /** 离开（切标签 / 失焦 / 关窗）时是否把当前笔记写盘。同上，只经 setter 写。 */
  autoSave: Ref<boolean>
  setAutoSave: (value: boolean) => void
  /** 笔记页右端的标题导航是否显示。同上，只经 setter 写。 */
  headingNav: Ref<boolean>
  setHeadingNav: (value: boolean) => void
  /** 标题导航的出现门槛：标题数达到它才显示（最小 1）。 */
  headingNavMin: Ref<number>
  setHeadingNavMin: (value: number) => void
  /** 内容字体（正文与界面）。空串 = 系统默认栈。 */
  contentFont: Ref<string>
  setContentFont: (value: string) => void
  /** 代码字体（代码块、行内 code、HTML 抽屉的 Monaco）。空串 = 系统默认栈。 */
  codeFont: Ref<string>
  setCodeFont: (value: string) => void
  /** 界面配色（模式 + 固定时刻 + 经纬度）。整组读写，见 `ThemeSettings`。 */
  theme: Ref<ThemeSettings>
  /** 改主题偏好：合并写，只动 patch 里给出的字段。 */
  setTheme: (patch: Partial<ThemeSettings>) => void
  /**
   * 接上工作区这对 driver / root。接上后工作区根的 `webnote.json`（见
   * `PREFERENCE_FILE`）成为第二份存储：启动 / 换目录时读取并应用，文件内容
   * 与内存全同时静默不动。不接（自检页、未打开目录）则只有 localStorage
   * 一份，行为与从前完全一致。
   */
  attachStore: (driver: Ref<WorkspaceFs | null>, root: Ref<FsRoot | null>) => void
}

function createSettings(): Settings {
  const tableEffect = ref<TableEffect>(readTableEffect())

  function setTableEffect(value: TableEffect) {
    tableEffect.value = value
    window.localStorage.setItem(TABLE_EFFECT_KEY, value)
    void persistToStore()
  }

  const contentWidth = ref<ContentWidth>(readContentWidth())

  function setContentWidth(value: ContentWidth) {
    contentWidth.value = value
    window.localStorage.setItem(CONTENT_WIDTH_KEY, value)
    void persistToStore()
  }

  const menuGroupLayout = ref<MenuGroupLayout>(readMenuGroupLayout())

  function setMenuGroupLayout(value: MenuGroupLayout) {
    menuGroupLayout.value = value
    window.localStorage.setItem(MENU_GROUP_LAYOUT_KEY, value)
    void persistToStore()
  }

  const corners = ref<CornerStyle>(readCornerStyle())

  function setCorners(value: CornerStyle) {
    corners.value = value
    window.localStorage.setItem(CORNER_STYLE_KEY, value)
    void persistToStore()
  }

  const baseFont = ref<BaseFont>(readBaseFont())

  function setBaseFont(value: BaseFont) {
    baseFont.value = value
    window.localStorage.setItem(BASE_FONT_KEY, String(value))
    void persistToStore()
  }

  const letterSpacing = ref<LetterSpacing>(readLetterSpacing())

  function setLetterSpacing(value: LetterSpacing) {
    letterSpacing.value = value
    window.localStorage.setItem(LETTER_SPACING_KEY, String(value))
    void persistToStore()
  }

  const lineHeight = ref<LineHeight>(readLineHeight())

  function setLineHeight(value: LineHeight) {
    lineHeight.value = value
    window.localStorage.setItem(LINE_HEIGHT_KEY, String(value))
    void persistToStore()
  }

  const paragraphSpacing = ref<ParagraphSpacing>(readParagraphSpacing())

  function setParagraphSpacing(value: ParagraphSpacing) {
    paragraphSpacing.value = value
    window.localStorage.setItem(PARAGRAPH_SPACING_KEY, String(value))
    void persistToStore()
  }

  const integrateTables = ref(readIntegrateTables())

  function setIntegrateTables(value: boolean) {
    integrateTables.value = value
    window.localStorage.setItem(INTEGRATE_TABLES_KEY, String(value))
    void persistToStore()
  }

  const treeGuides = ref(readTreeGuides())

  function setTreeGuides(value: boolean) {
    treeGuides.value = value
    window.localStorage.setItem(TREE_GUIDES_KEY, String(value))
    void persistToStore()
  }

  const autoSave = ref(readAutoSave())

  function setAutoSave(value: boolean) {
    autoSave.value = value
    window.localStorage.setItem(AUTO_SAVE_KEY, String(value))
    void persistToStore()
  }

  const headingNav = ref(readHeadingNav())

  function setHeadingNav(value: boolean) {
    headingNav.value = value
    window.localStorage.setItem(HEADING_NAV_KEY, String(value))
    void persistToStore()
  }

  const headingNavMin = ref(readHeadingNavMin())

  function setHeadingNavMin(value: number) {
    // 门槛只有一个写入口，就地兜住下限 —— 面板上输了 0 或空也得落成一个能工作的值。
    const next = Number.isInteger(value) && value >= HEADING_NAV_MIN_FLOOR ? value : HEADING_NAV_MIN_FLOOR
    headingNavMin.value = next
    window.localStorage.setItem(HEADING_NAV_MIN_KEY, String(next))
    void persistToStore()
  }

  const contentFont = ref(readFontName(CONTENT_FONT_KEY))

  function setContentFont(value: string) {
    contentFont.value = value
    window.localStorage.setItem(CONTENT_FONT_KEY, value)
    void persistToStore()
  }

  const codeFont = ref(readFontName(CODE_FONT_KEY))

  function setCodeFont(value: string) {
    codeFont.value = value
    window.localStorage.setItem(CODE_FONT_KEY, value)
    void persistToStore()
  }

  const theme = ref<ThemeSettings>(readThemeSettings())

  function setTheme(patch: Partial<ThemeSettings>) {
    theme.value = { ...theme.value, ...patch }
    window.localStorage.setItem(THEME_KEY, JSON.stringify(theme.value))
    void persistToStore()
  }

  /**
   * 字体偏好 → CSS 变量。
   *
   * 写的是 `<html>` 的内联样式：优先级高过 `:root` 上的 `@theme` 定义，所以不用重建
   * 样式表；空串就撤掉内联覆盖，回落到系统栈。导出文件不跟随 —— 那边是
   * `lib/typography.ts` 自己的栈，Preference 只驱动编辑器这一侧。
   */
  function applyFontName(name: string, kind: FontFaceKind) {
    const variable = kind === "code" ? CODE_FONT_VAR : CONTENT_FONT_VAR
    const stack = fontStack(name, kind)
    if (stack === "") document.documentElement.style.removeProperty(variable)
    else document.documentElement.style.setProperty(variable, stack)
  }

  // immediate：存过的字体要在首帧就生效，不能等用户再动一次设置。
  watch(contentFont, (name) => applyFontName(name, "content"), { immediate: true })
  watch(codeFont, (name) => applyFontName(name, "code"), { immediate: true })

  /**
   * 圆角偏好 → `<html data-corners>`。
   *
   * 走属性而不是把七个 `--rad-*` 内联到 `<html>`：档位是**一组**数，在样式表里按档名
   * 列一次，比在 TS 里再铺一张七列的映射表省事 —— 那种表迟早和 `style.css` 各说一遍。
   * 默认档不写属性：`:root` 上那组值就是默认，少一个能被改动的状态。
   */
  function applyCornerStyle(value: CornerStyle) {
    if (value === DEFAULT_CORNER_STYLE) delete document.documentElement.dataset.corners
    else document.documentElement.dataset.corners = value
  }

  // immediate：存过的档位同样要首帧生效，否则打开应用先闪一下默认圆角。
  watch(corners, applyCornerStyle, { immediate: true })

  /**
   * 层级引导线偏好 → `<html data-tree-guides>`。
   *
   * 走属性而不是让树组件去 inject：引导线是**样式**问题，样式表一句就能关掉，
   * 树那一侧一行都不用改（挂着侧栏的六个自检页也就都还能跑）。
   * 默认开着，所以默认**不写**属性 —— 与 `data-corners` 同一立场：
   * 「没设过」与「明确选了开」在 DOM 上无从分辨，两者本来就该一样。
   */
  function applyTreeGuides(value: boolean) {
    if (value) delete document.documentElement.dataset.treeGuides
    else document.documentElement.dataset.treeGuides = "off"
  }

  watch(treeGuides, applyTreeGuides, { immediate: true })

  /**
   * 基础字号 → `<html>` 的根字号。
   *
   * 改的是**根**，不是某个容器的字号：整套界面与正文的字号、间距、图标都写在 rem 上，
   * 换根值就是整站等比缩放，不需要任何组件配合。默认档删掉这条内联样式而不是写
   * `16px` —— 让「没设过」保持没有样式，别人（自检页、导出预览）算 1rem 时才不会被
   * 一个多余的内联值影响。
   */
  function applyBaseFont(value: BaseFont) {
    const style = document.documentElement.style
    if (value === DEFAULT_BASE_FONT) style.removeProperty("font-size")
    else style.fontSize = `${value}px`
    // 子文档（HTML 块的 iframe、Monaco）读这个模块级 ref —— 它们跨文档看不到根字样，
    // 也不该为了知道字号就被迫注入整个设置上下文。
    setRootFontPx(value)
  }

  watch(baseFont, applyBaseFont, { immediate: true })

  /**
   * 三档间距偏好 → `<html data-…>`，具体数值写在 `style.css` 的属性选择器里。
   *
   * 走属性而不走内联 CSS 变量：档位只有三四档，在样式表里按档名列一次比维护一套
   * 变量名省事（同 `data-corners` 的立场）；默认档删属性后规则整条不命中，不会
   * 压过 Tailwind 的 `leading-[1.6]`、`my-4` 或页面级样式。映射值的一致性由
   * `settings-check` 切档后量 computed 值钉住。
   */
  function applyLetterSpacing(value: LetterSpacing) {
    if (value === DEFAULT_LETTER_SPACING) delete document.documentElement.dataset.letterSpacing
    else document.documentElement.dataset.letterSpacing = String(value)
  }

  function applyLineHeight(value: LineHeight) {
    if (value === DEFAULT_LINE_HEIGHT) delete document.documentElement.dataset.lineHeight
    else document.documentElement.dataset.lineHeight = String(value)
  }

  function applyParagraphSpacing(value: ParagraphSpacing) {
    if (value === DEFAULT_PARAGRAPH_SPACING) delete document.documentElement.dataset.paragraphSpacing
    else document.documentElement.dataset.paragraphSpacing = String(value)
  }

  watch(letterSpacing, applyLetterSpacing, { immediate: true })
  watch(lineHeight, applyLineHeight, { immediate: true })
  watch(paragraphSpacing, applyParagraphSpacing, { immediate: true })

  /**
   * 工作区侧的读写。`attachStore` 接上前是 null —— 那时偏好只走 localStorage，
   * 这是「没打开目录也想能设置」的退化路径，不是缺功能。
   */
  let storeDriver: Ref<WorkspaceFs | null> | null = null
  let storeRoot: Ref<FsRoot | null> | null = null

  /** 把当前偏好序列化成配置文件文本。全量写，不做「只写非默认值」的省略。 */
  function serializePrefs(): string {
    const file: PreferenceFile = {
      tableEffect: tableEffect.value,
      contentWidth: contentWidth.value,
      menuGroupLayout: menuGroupLayout.value,
      corners: corners.value,
      baseFont: baseFont.value,
      letterSpacing: letterSpacing.value,
      lineHeight: lineHeight.value,
      paragraphSpacing: paragraphSpacing.value,
      integrateTables: integrateTables.value,
      treeGuides: treeGuides.value,
      autoSave: autoSave.value,
      headingNav: headingNav.value,
      headingNavMin: headingNavMin.value,
      contentFont: contentFont.value,
      codeFont: codeFont.value,
      theme: theme.value,
    }
    return `${JSON.stringify(file, null, 2)}\n`
  }

  /** 把偏好落到 `webnote.json`。写失败静默 —— 偏好不是文档，丢一次下次改动会再写。 */
  async function persistToStore(): Promise<void> {
    if (storeDriver === null || storeRoot === null) return
    const driver = storeDriver.value
    const root = storeRoot.value
    if (driver === null || root === null) return
    storeEpoch++ // 用户主动改设置：作废在途的配置读取，新选择优先于盘上旧值
    try {
      await driver.writeNote(root, PREFERENCE_FILE, serializePrefs())
    } catch {
      // 静默：设置写失败不该弹错误打扰阅读，localStorage 那份仍然生效。
    }
  }

  /** 应用盘上读回的偏好。逐项比对，只动有差异的字段；全同则什么都不碰（静默）。 */
  function applyPrefs(prefs: PreferenceFile): boolean {
    let changed = false
    if (prefs.tableEffect !== undefined && prefs.tableEffect !== tableEffect.value) {
      tableEffect.value = prefs.tableEffect
      window.localStorage.setItem(TABLE_EFFECT_KEY, prefs.tableEffect)
      changed = true
    }
    if (prefs.contentWidth !== undefined && prefs.contentWidth !== contentWidth.value) {
      contentWidth.value = prefs.contentWidth
      window.localStorage.setItem(CONTENT_WIDTH_KEY, prefs.contentWidth)
      changed = true
    }
    if (prefs.menuGroupLayout !== undefined && prefs.menuGroupLayout !== menuGroupLayout.value) {
      menuGroupLayout.value = prefs.menuGroupLayout
      window.localStorage.setItem(MENU_GROUP_LAYOUT_KEY, prefs.menuGroupLayout)
      changed = true
    }
    if (prefs.corners !== undefined && prefs.corners !== corners.value) {
      corners.value = prefs.corners
      window.localStorage.setItem(CORNER_STYLE_KEY, prefs.corners)
      changed = true
    }
    if (prefs.baseFont !== undefined && prefs.baseFont !== baseFont.value) {
      baseFont.value = prefs.baseFont
      window.localStorage.setItem(BASE_FONT_KEY, String(prefs.baseFont))
      changed = true
    }
    if (prefs.letterSpacing !== undefined && prefs.letterSpacing !== letterSpacing.value) {
      letterSpacing.value = prefs.letterSpacing
      window.localStorage.setItem(LETTER_SPACING_KEY, String(prefs.letterSpacing))
      changed = true
    }
    if (prefs.lineHeight !== undefined && prefs.lineHeight !== lineHeight.value) {
      lineHeight.value = prefs.lineHeight
      window.localStorage.setItem(LINE_HEIGHT_KEY, String(prefs.lineHeight))
      changed = true
    }
    if (prefs.paragraphSpacing !== undefined && prefs.paragraphSpacing !== paragraphSpacing.value) {
      paragraphSpacing.value = prefs.paragraphSpacing
      window.localStorage.setItem(PARAGRAPH_SPACING_KEY, String(prefs.paragraphSpacing))
      changed = true
    }
    if (prefs.integrateTables !== undefined && prefs.integrateTables !== integrateTables.value) {
      integrateTables.value = prefs.integrateTables
      window.localStorage.setItem(INTEGRATE_TABLES_KEY, String(prefs.integrateTables))
      changed = true
    }
    if (prefs.treeGuides !== undefined && prefs.treeGuides !== treeGuides.value) {
      treeGuides.value = prefs.treeGuides
      window.localStorage.setItem(TREE_GUIDES_KEY, String(prefs.treeGuides))
      changed = true
    }
    if (prefs.autoSave !== undefined && prefs.autoSave !== autoSave.value) {
      autoSave.value = prefs.autoSave
      window.localStorage.setItem(AUTO_SAVE_KEY, String(prefs.autoSave))
      changed = true
    }
    if (prefs.headingNav !== undefined && prefs.headingNav !== headingNav.value) {
      headingNav.value = prefs.headingNav
      window.localStorage.setItem(HEADING_NAV_KEY, String(prefs.headingNav))
      changed = true
    }
    if (prefs.headingNavMin !== undefined && prefs.headingNavMin !== headingNavMin.value) {
      headingNavMin.value = prefs.headingNavMin
      window.localStorage.setItem(HEADING_NAV_MIN_KEY, String(prefs.headingNavMin))
      changed = true
    }
    if (prefs.contentFont !== undefined && prefs.contentFont !== contentFont.value) {
      contentFont.value = prefs.contentFont
      window.localStorage.setItem(CONTENT_FONT_KEY, prefs.contentFont)
      changed = true
    }
    if (prefs.codeFont !== undefined && prefs.codeFont !== codeFont.value) {
      codeFont.value = prefs.codeFont
      window.localStorage.setItem(CODE_FONT_KEY, prefs.codeFont)
      changed = true
    }
    if (prefs.theme !== undefined && !sameTheme(prefs.theme, theme.value)) {
      theme.value = prefs.theme
      window.localStorage.setItem(THEME_KEY, JSON.stringify(prefs.theme))
      changed = true
    }
    return changed
  }

  /**
   * 读写竞争的代币：每次发起读取前 +1，用户主动改设置（落盘）时也 +1。
   * 读回时对不上号，说明读盘期间用户改了设置 —— 盘上那份是旧的，静默丢弃，
   * 用户的新选择赢。没有这个守卫，慢盘上的读取会在落盘后把旧值灌回来。
   */
  let storeEpoch = 0

  function attachStore(driver: Ref<WorkspaceFs | null>, root: Ref<FsRoot | null>): void {
    storeDriver = driver
    storeRoot = root
    // 启动即读取：attachStore 发生在根组件 setup、bootstrap 挑驱动之前，此刻 root
    // 还是 null，真正的首次读取由 bootstrap 恢复目录时触发；`immediate` 兜的是
    // 「root 先于接线就绪」的调用序，让「启动读取」不依赖接线顺序。文件不存在
    // （首次打开这个目录）是正常路径，保持 localStorage 里的现状即可。
    watch(
      root,
      (current) => {
        const workspaceDriver = driver.value
        if (workspaceDriver === null || current === null) return
        const epoch = ++storeEpoch
        void workspaceDriver
          .readNote(current, PREFERENCE_FILE)
          .then((text) => {
            if (epoch !== storeEpoch) return // 读期间用户改了设置，盘上这份作废
            // 文件与内存全同时 applyPrefs 内部静默 —— 不碰 ref、不写 localStorage、
            // 不触发任何订阅了设置的副作用。
            applyPrefs(parsePreferenceFile(text))
          })
          .catch(() => {})
      },
      { immediate: true },
    )
  }

  return {
    tableEffect,
    setTableEffect,
    contentWidth,
    setContentWidth,
    menuGroupLayout,
    setMenuGroupLayout,
    corners,
    setCorners,
    baseFont,
    setBaseFont,
    letterSpacing,
    setLetterSpacing,
    lineHeight,
    setLineHeight,
    paragraphSpacing,
    setParagraphSpacing,
    integrateTables,
    setIntegrateTables,
    treeGuides,
    setTreeGuides,
    autoSave,
    setAutoSave,
    headingNav,
    setHeadingNav,
    headingNavMin,
    setHeadingNavMin,
    contentFont,
    setContentFont,
    codeFont,
    setCodeFont,
    theme,
    setTheme,
    attachStore,
  }
}

export type { Settings }

const SETTINGS_KEY: InjectionKey<Settings> = Symbol("webnote-settings")

/** 在 App.vue 调用一次；子树里用 `useSettings()` 取同一份状态。 */
export function provideSettings(): Settings {
  const settings = createSettings()
  provide(SETTINGS_KEY, settings)
  return settings
}

export function useSettings(): Settings {
  const settings = inject(SETTINGS_KEY)
  if (!settings) throw new Error("useSettings() 必须在 provideSettings() 的子树内调用")
  return settings
}
