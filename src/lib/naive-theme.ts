import type { GlobalThemeOverrides } from "naive-ui"

/**
 * Naive UI 的主题覆盖 —— 本项目的 token 与 naive-ui 变量名之间的那张对照表。
 *
 * **值一律写 `var(--token)`，不抄具体色值。** 本项目的颜色真源是 `style.css` 里那批
 * token，深浅两套靠 `.dark` 换（ADR-0010 的教训：同一个颜色只许有一处定义）。这里若抄
 * 一份 hex，就会多出第二处真源 —— 深色档还得记得回来同步改一遍。
 *
 * CSS 变量在运行时解析，所以这份覆盖**不随外观变化**：深浅切换时 naive-ui 拿到的仍是
 * `var(--color-brand)`，由浏览器按当前的 `.dark` 解出值。随外观变的只有 naive-ui 自己
 * 那套基底主题（浅色 / 深色），由 `NaiveProvider` 按应用外观切 —— 它的派生量（禁用态的
 * 透明度、阴影的浓淡）跟基底走才对。
 *
 * 覆盖里写的是 naive-ui 的**变量名**，不是组件的属性：naive-ui 把主题值写进元素的内联
 * 变量（`--n-*`），组件自己再按状态取用。所以同一颗按钮想有两种颜色，主题给默认、
 * 个别位置给内联变量，而不是给组件塞一个 `color` 属性 —— 后者会被 naive-ui 当成颜色
 * 字符串去算派生色，`var(...)` 在那里是非法的。
 */
export const naiveThemeOverrides: GlobalThemeOverrides = {
  common: {
    // 字体栈只有一份（ADR-0027）。naive-ui 自带的那套是 `v-sans, system-ui, ...`。
    fontFamily: "var(--font-sans)",
    fontFamilyMono: "var(--font-mono)",
    // 界面字走九档里的 13px（`text-13`）；naive-ui 默认 14px。
    fontSize: "0.8125rem",
    // 圆角跟「界面圆角」偏好走（ADR-0040）：控件那一档是 `--rad-control`。
    borderRadius: "var(--rad-control)",
    borderRadiusSmall: "var(--rad-control)",
    // 主色 = 品牌色。悬停 / 按下是同色相的深一档，用 color-mix 表达，
    // 深浅两套于是各自算各自的（品牌色在深色下本来就换了值）。
    primaryColor: "var(--color-brand)",
    primaryColorHover: "color-mix(in srgb, var(--color-brand) 88%, black)",
    primaryColorPressed: "color-mix(in srgb, var(--color-brand) 80%, black)",
    primaryColorSuppl: "color-mix(in srgb, var(--color-brand) 88%, black)",
    // 三级文字色：naive-ui 是「正文 / 次级 / 三级」，本项目只有正文与次级两档，
    // 三级就落在次级上（淡到看不清的第三档不如没有）。
    textColorBase: "var(--foreground)",
    textColor1: "var(--foreground)",
    textColor2: "var(--muted-foreground)",
    textColor3: "var(--muted-foreground)",
    textColorDisabled: "var(--muted-foreground)",
    // 面：画布 / 卡片 / 浮层三档，与 ADR-0026 的深色色阶同源。
    bodyColor: "var(--background)",
    cardColor: "var(--card)",
    modalColor: "var(--card)",
    popoverColor: "var(--popover)",
    tableColor: "var(--card)",
    tabColor: "var(--muted)",
    // 悬停 / 按下：静面（`--muted`）与它的加强档。
    actionColor: "var(--muted)",
    hoverColor: "var(--muted)",
    pressedColor: "var(--color-muted-strong)",
    inputColor: "var(--background)",
    // 线：描边与分隔线不是一支（ADR-0025：描边是边界，分隔线是界）。
    borderColor: "var(--border)",
    dividerColor: "var(--color-line)",
    // 图标与关闭键：默认次级字色，悬停转正文色。
    iconColor: "var(--muted-foreground)",
    iconColorHover: "var(--foreground)",
    iconColorPressed: "var(--foreground)",
    closeIconColor: "var(--muted-foreground)",
    closeIconColorHover: "var(--foreground)",
    closeIconColorPressed: "var(--foreground)",
    closeColorHover: "var(--muted)",
    closeColorPressed: "var(--color-muted-strong)",
    placeholderColor: "var(--muted-foreground)",
    // 阴影走本项目那三档浮层阴影（ADR-0026：阴影只作辅助，浮起面用 popover）。
    boxShadow1: "var(--elev-pop)",
    boxShadow2: "var(--elev-pop)",
    boxShadow3: "var(--elev-pop)",
  },
  Button: {
    // 「tiny」这一档在本项目里是 24px 见方的图标按钮（标题栏那几颗）。
    // naive-ui 的 tiny 是 22px 高、图标 14px —— 高度与图标都差着 2px。
    heightTiny: "1.5rem",
    fontSizeTiny: "0.6875rem",
    iconSizeTiny: "0.875rem",
    // 图标按钮是方的（`circle` 给的是正圆角），圆角由内联变量按我们的刻度给。
    borderRadiusTiny: "var(--rad-control)",
    // 带字的那两颗（页面样式 / 新版本）留一点横向内边距。
    paddingTiny: "0 0.375rem",
    // 默认档（quaternary 也走它）的字色：次级字。
    textColor: "var(--muted-foreground)",
    // quaternary 是「无底、悬停才出底」的那一档 —— 标题栏的图标按钮就是它。
    colorQuaternaryHover: "var(--muted)",
    colorQuaternaryPressed: "var(--color-muted-strong)",
    // 禁用态：与界面上其它禁用按钮同档（半透 35%）。
    opacityDisabled: "0.35",
  },
  Tooltip: {
    // 深底浅字的那枚气泡，与本项目原有的提示气泡同一套（`bg-foreground text-background`）。
    color: "var(--foreground)",
    textColor: "var(--background)",
    borderRadius: "var(--rad-md)",
    padding: "0.375rem 0.75rem",
    // 提示文字是界面字里最小的那一档（12px）。
    fontSize: "0.75rem",
    // 原生气泡没有阴影（深底在浅底上已经分得开）。
    boxShadow: "none",
  },
}
