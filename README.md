<div align="center">

<img src="src-tauri/icons/icon.png" width="104" height="104" alt="玉简" />

<h1>玉简</h1>

<p><strong>写得出表格、账本、图表和一整个网页的笔记。</strong></p>

<p>二十八种块，每篇笔记带自己的 CSS，还能直接嵌 HTML。<br />
同一份数据表能被八种视图呈现，也能同时被任意多篇笔记引用。<br />
底子是每篇笔记就是磁盘上一个完整、可独立打开的 <code>.html</code> 文件。</p>

<p>
  <a href="https://github.com/Theworld7/WebNote/releases"><img src="https://img.shields.io/github/v/release/Theworld7/WebNote?style=flat-square&color=1D4FD8&label=release" alt="latest release" /></a>
  <img src="https://img.shields.io/badge/Windows%20%7C%20macOS-1D4FD8?style=flat-square" alt="Windows | macOS" />
  <img src="https://img.shields.io/badge/Tauri%202%20%2B%20Vue%203-1D4FD8?style=flat-square" alt="Tauri 2 + Vue 3" />
  <img src="https://img.shields.io/badge/28%20block%20types-64748b?style=flat-square" alt="28 block types" />
</p>

<p>
  <a href="#下载"><strong>下载</strong></a> &nbsp;·&nbsp;
  <a href="#功能">功能</a> &nbsp;·&nbsp;
  <a href="#设计取舍">设计取舍</a> &nbsp;·&nbsp;
  <a href="#从源码构建">从源码构建</a> &nbsp;·&nbsp;
  <a href="#文档">文档</a>
</p>

</div>

## 三十秒了解

| 什么都装得进去 | 长什么样你说了算 | 一份内容多种用法 |
| :-- | :-- | :-- |
| 二十八种块：代码、Mermaid 图、看板、账目、订阅、歌单、对话记录、多栏版面，还能直接嵌 HTML 与 CSS。 | 每篇笔记带自己的页面 CSS、字体与表格效果，版式不与其他笔记共用一套。 | 一张 `.tbl` 数据表可被八种视图呈现 —— 表格、画册、看板、账本、统计卡……也能同时被任意多篇笔记引用。 |

> 别的笔记应用给内容划了上限：能用哪些块、能长成什么样，由它决定。
> 玉简 的边界在你的 CSS 和 HTML 里 —— 应用没提供的版式，自己写一段就能做出来。

保存一篇笔记时，写下去的是一个**完整的、能独立打开的网页**：`<!DOCTYPE html>`、`<head>` 里带着
这份文档的排版样式和你自己写的那段 CSS、`<body>` 里是你写的块。所以这些定制不是应用里的
「皮肤」—— 它们真的写进了文件，发给别人、丢进任何浏览器、十年后再打开，看到的都是同一个样子。
本地文件是这套东西的地基，不是它的卖点。

## 功能

能装什么、能改成什么样、能扩到多远 —— 下面按这个顺序展开。

### 二十八种块

| 分组 | 块 |
| :-- | :-- |
| 基础 | 文本、标题 1–6 |
| 列表 | 待办、无序列表、有序列表 |
| 内容 | 引用、代码块（按语言着色）、Mermaid 图、HTML、标注、分割线 |
| 媒体与数据 | 图片、表格、数据表、画册、书签、看板、账目、统计卡、订阅、歌单、密钥、对话记录 |
| 版面 | 布局块（2–4 栏网格，或并排换行） |

从一行待办到一份带封面的曲目表，块与块之间平铺组合 —— 没有「笔记只该有文字」这个默认假设。

代码块的正文始终是纯文本，着色只画在重合的另一层上，所以复制出去不带颜色、也不会被颜色改写。
Mermaid 与 HTML 的源码只在需要时加载，不画图的笔记不必为它们付启动成本。

### 一份数据，八种看法

数据表是一个独立的 `.tbl` 文件（标准 JSON）：列有 id、显示名和类型（文本、数字、日期、选项、勾选、图片），
行按列 id 存值，数字就是数字、日期就是日期 —— 排序、筛选、求和都靠这一点。数据表没有行数上限。

同一张表，在笔记里可以有八种呈现，**呈现方式是块自己的设置，不是表的一部分**：

| 块 | 它做的事 | 块自己的设置 |
| :-- | :-- | :-- |
| 数据表 | 把这张表铺在笔记里，「打开」跳到它自己的标签页改它 | — |
| 画册 | 每行一张海报卡：图在上、字段在下，就地改 | 列数、图比例、填充方式、隐藏哪些字段 |
| 书签 | 每行一张链接卡，图标在上、名字在下 | 哪列当名字、哪列当地址 |
| 看板 | 按某列的值分列，卡片在列间拖动**就是改那一行的值** | 分组列、卡片显示哪些字段 |
| 账目 | 收入 / 支出两列、带符号金额、逐行余额、节小计与总计；「记一笔」在列表顶端插一条草稿行就地填、光标落在第一个输入格、回车横着走到下一格、焦点离开这一行才按排序归位、一格没填就自动删掉；行号格的 ✕ 删一笔非空的记录会先问一句（数据表编辑页同一个框），空行直接删；表格里日期格点开就是月历，Tab 到的格直接进输入态；选择格 Tab 到即展开下拉，方向键移、回车选、Esc 收而焦点不丢；编辑一行期间不重排，填完才归位 | 两个金额列、是否显示余额、按月还是按列分组 |
| 统计卡 | 把某一列的数值求和成一个大数字 | 求和列、小数位、可选筛选列 |
| 订阅 | 每行一张订阅卡：名称、图标、金额 / 周期、起止日期、试用、自动续费、累计支付，顶部汇总月 / 年支出 | 名称、图标、金额、周期、自动续费、试用期、开始、到期、已取消、累计支付各指哪一列 |
| 歌单 | 一份曲目表：序号、封面、歌名 / 副标题、时长，顶部是曲目数与总时长；就地加歌、删歌；可按歌名 / 歌手 / 专辑模糊搜索，一键复制成 `歌名 - 歌手` 的纯文本（导入听歌软件用）。一个块可绑多张表，顶部胶囊标签切换（标签名即表文件名） | 每张表各有一套：歌名、副标题、封面、时长各指哪一列 |
| 密钥 | 一张卡装一条凭据：名称、值、备注。值默认是八个点的掩码，点眼睛（或点掩码那行）才换成明文输入框并把光标放进去，Esc 收起；有「复制」一键进剪贴板。**不做加密**：明文就在这篇 `.html` 的属性里，掩码只是显示开关 —— 导出的页面里可见文本同样是掩码，双击打开给谁看都不露值（ADR-0047） | — |

所以同一张表可以在两篇笔记里长得完全不同：一篇按状态分组看进度，另一篇按月结算看余额，
谁都不必复制数据。余额和合计都是**视图算出来的**，永远不写进文件。

单选格的那套键盘（Tab 到就展开、↑↓ 移高亮、回车选、Esc 收而焦点不丢）是**格子的约定**，
由 `OptionCell` 一处实现，账目行 / 数据表格 / 看板卡 / 画册卡共用；设置菜单与表单里的下拉仍是原生
`<select>` —— 在那里 Tab 到就展开只会碍事。选值面板的底部还有一行「＋ 新增选项」：缺哪个选项就在
哪儿现建一个，填完回车即建即选中（书签块是表单，给那颗「＋」，点「保存」时才建，ADR-0059）。

### 一篇笔记的 CSS

每篇笔记都能带自己的页面样式，写在文件 `<head>` 的 `<style data-note-style>` 里。它属于这篇笔记，
会被原样保存、原样导出，双击打开时照样生效。

编辑器里的预览按**正文列**作用域化：你写 `body { max-width: 40rem }`，改的就是这篇笔记的页面版心，
而不是整个应用。这段 CSS 用 VS Code 的编辑器内核（Monaco）写，打开时自动排版、保存时压成单行 ——
写的人看结构，文件里不多一行空白。

页面样式里的「浅色 / 深色两套」按**应用当前外观**解析，不是按这台机器的系统外观：`color-scheme` 与
`@media (prefers-color-scheme: …)` 都会收成当前那一种。读者是应用，就该跟应用走。而导出的文件里
那段 CSS 保持原样，谁打开它就跟谁的系统。

### HTML 块

需要一点 CSS 才能做出来的东西（分栏、小演示、贴一段现成代码），用一个 HTML 块解决。

源码**逐字**落盘，不转义、不改写，两头用一对 `<!--note-html-->` / `<!--/note-html-->` 注释标记边界
（浏览器不渲染注释，所以别人双击文件时看到的就是你写的那段）。编辑器里它渲染在沙箱 iframe 里，
高度跟着内容长，不给滚动条；块里拿得到这篇笔记的页面样式，因为导出的文件里它们本来就是同一份文档。

块里的那张纸也跟着应用外观走：作者没写底色时，画布刷成当前背景色，深色界面里不会突然出现一块白。

### 版面

布局块是笔记里**唯一**的容器块：网格模式分成 2–4 个等宽格子，或者并排换行。每格是一个独立的块列表，
块可以拖进去、拖出来，格子里的块支持同一套编辑。容器不嵌套 —— 顶层始终是平铺列表，层级只深一层。

### 行内格式

选中文字浮出格式条：**加粗**、*斜体*、<u>下划线</u>、~~删除线~~、`行内代码`、高亮，共六种标记，
外加链接。链接有两种形态 —— 普通文本链接，或者一张小卡片（图标在上、名字在下）；
卡片形态跟着链接地址一起存进文件，图标从地址推出来，不额外占字段。

行内格式不走浏览器的 `execCommand`：那套 API 产出 `<b>` / `<span style>`，与序列化结果对不上，
各平台 WebView 的行为也不一致。这里改的是正文的 run 结构，再自己重画。

### 一块一块地写

正文是一串**块**的平铺列表，不是一棵树。每块自带类型，在空块里敲 `/` 就地把这一块换成别的类型；
左侧手柄可以把块拖到别的位置，也能拖进版面格子。列表类块用缩进表达层级，序号由编辑器与导出
各自按同一套规则算出来。

- 文档级撤销 / 重做（`Ctrl/Cmd+Z`、`Ctrl/Cmd+Shift+Z` 或 `Ctrl+Y`）—— 覆盖插入、删除、拖动、换类型，
  不只是文字输入
- 跨块选区：按住从一段拖到另一段，`Ctrl/Cmd+C` 连抄几刀，`Backspace` 整片删掉
- 每篇笔记记住自己的滚动位置，切走再切回来还在原处

### 浏览 Markdown

工作区里的 `.md` / `.markdown` 和笔记一起出现在树上，点开是只读预览：标题、列表、表格、代码与引用
按导出文档同一套排版画出来，`> [!NOTE]` 这类 GFM alert 渲染成提示框。预览里的外链走系统浏览器；
相对地址按这份文件所在目录解析——相对图片从盘上读出来显示，指向工作区文档的相对链接在应用内开标签。
右上角「转为笔记」把当前 Markdown 落成**同目录同名**的 `.html` 笔记；同名文件已存在时拒绝覆盖，
原 `.md` 原样留在盘上。

### 外观

标签栏最右那颗按钮随时切换，设置面板的**外观**分区里配规则：

| 模式 | 行为 |
| :-- | :-- |
| 浅色 / 深色 | 定死，不随任何东西变 |
| 跟随系统 | 系统换外观时跟着换 |
| 固定时间 | 两个时刻，到点切换 |
| 日出日落 | 按城市坐标算本地日出日落（可改成自己的经纬度） |

推导方式是「以此刻反推当前时段」，不是到点执行一次 —— 休眠唤醒、改系统时间、跨时区都不会错位。
自动模式下那颗按钮只覆盖**当前时段**，下一个切换点（日出、日落、固定时刻、系统外观翻转）就交回自动，
设置本身不被改掉。日出日落走本地 NOAA 近似式，误差约一分钟，不联网。

切换真的会走遍全应用：正文、表格、浮层、源码抽屉里那套 Monaco（纸面、正文、选区、光标、行号、补全
浮层都从同一批 token 取色）、HTML 块里的纸，以及**窗口自己那圈原生边框** —— 最后这项是系统画的
（Windows 上是 DWM，macOS 上是 AppKit），CSS 碰不到，得由 Rust 侧直接跟系统说话。

### 文件与标签

左侧是你选的目录树，顶部一行搜索按名字过筛。点一下开一篇笔记，一个标签一篇，未保存的标签打点标记，
关掉它会先问一次。

- 新建笔记 / 数据表 / 文件夹；重命名；删除（文件夹连同其下所有内容，会要求确认）
- 拖动笔记或文件夹到别的文件夹 —— 是**移动**，不是排序：磁盘上没有「谁在上面」这回事，树永远按名字重排
- 重名直接拒绝，不会悄悄给你加个 ` (1)`：盘上的名字必须是你打的那个
- 数据表有未保存改动时，删除会被拒绝 —— 不能出现「保存把已删的文件写回来」这种事
- 偏好（表格效果、字体、外观）存在应用自己的设置里，工作区打开时另存一份 `webnote.json` 在目录根，
  换机器重读同一份；它不会写进你的笔记，也就不会让标签变脏

### 观感

界面是浮岛式的：画布一层底色，文件树、正文各自是圆角卡片，打开的标签就住在正文那张卡片的
第一行；侧栏宽度可拖。窗口窄于 900px（手机、平板竖屏）时侧栏改盖在正文之上、默认不出现，
点标题栏那颗按钮才浮出来；手机上铺满整宽，平板竖屏仍是一张留着右边可见正文的卡片。
没有多余的边框和分隔线，层级靠明暗关系表达。
窗口四角的弧线是系统给的那一圈 —— Windows 11 由 DWM 画，macOS 由 AppKit 画，两边看起来是一回事。
窗口按钮也各归各的系统：macOS 是左上角那三颗红绿灯，Windows 是右上角自绘的那三颗。

- **一套排版规格**驱动两处渲染：编辑器里看到的字号、行高、块间距，与导出文件里的完全同源 ——
  不会出现「编辑器里挺好、双击打开全变了」
- **表格效果**可选：内容自适应换行不滚动（默认，也是导出的形态），或撑开横向滚动（6px 细滚动条，
  右缘在还有内容时压一层软阴影）
- **字体**可换：内容与代码各一个选择框，候选读自本机已安装的字体，缺字自动回落到系统栈
- 标题栏右端是字数与「页面样式」入口

## 设计取舍

没有免费的架构。下面每一条都是选了一个方向、并接受了它的代价：

| 选择 | 得到 | 付出 |
| :-- | :-- | :-- |
| 笔记 = 标准 HTML | 每篇笔记的排版、CSS、HTML 块都是文件的一部分，改样子不需要应用先支持；同时任何浏览器都能开，文件寿命与应用无关 | 没有双链图谱、没有数据库式查询；结构比私有格式松 |
| 每篇笔记可写自己的 CSS 与 HTML | 版式不必等应用支持，它没提供的自己补一段就能做 | 没有可视化编排器兜底，样式写错了得自己看代码修 |
| 数据表是独立文件 | 一份数据多处引用，改一处全同步 | 移动笔记不会带走表；表丢了块会显示「表找不到了」，可以重新指过去 |
| 引用块导出时写成快照 `<table>` | 导出的文件单独打开也能看到表格内容 | 把这个文件再读回来，得到的是普通表格块 —— 这是**有意的、有边界的不精确往返** |
| 本地图片内联成 data URI | 笔记自包含，拷给别人不丢图，不依赖「图在哪个相对路径」 | 文件体积约增加三分之一 |
| 图片格也接受在线地址 | 封面本来就存在别人的服务器上，粘个链接就能用 | 那张图不再随文件走；断网或对方删图时退化成图标 |
| 偏好不进笔记 | 同一个文件在哪台机器上都渲染得一样 | 每台机器的显示偏好各自独立 |
| 只发桌面端（Windows / macOS） | 交互可以只为桌面取舍：拖拽、分栏、内嵌 Monaco | 手机和平板上不能记；Linux 需要自己构建 |
| 不做云同步、不做账号 | 没有服务端就没有服务端故障、订阅与迁移问题 | 同步要你自己用同步盘或 Git 解决 |

### 它可能不适合你，如果

- 你的笔记主要靠**双向链接和图谱**组织，而不是靠目录与搜索
- 你需要在**手机或平板上**随时记一笔
- 你希望有一个账号替你管好备份与多端一致

反过来，如果你写的东西里有表格、代码、图、账本，如果你会为了一个版式去写十几行 CSS，
如果你希望十年后这些文件还能被打开 —— 它大概正好。

## 下载

安装包在 [Releases](https://github.com/Theworld7/WebNote/releases) 页面：

| 平台 | 文件 |
| :-- | :-- |
| Windows 10 / 11（x64） | `WebNote_<版本>_x64-setup.exe`（安装包）、`WebNote_<版本>_x64_zh-CN.msi` |
| macOS（Apple Silicon） | `WebNote_<版本>_aarch64.dmg` |

首次打开工作区时选一个文件夹即可 —— 里面已有的 `.html` 笔记、`.tbl` 数据表与 `.md` 文件会直接
出现在树上，不需要导入。

安装包的签名情况见下一节；不想用预编译包就按「从源码构建」自己编。

## 代码签名

Windows 安装包正在申请 [SignPath Foundation](https://signpath.org/) 的免费开源代码签名：证书由
SignPath Foundation 颁发，因而发布者一栏显示的是 `SignPath Foundation`，不是本项目的名字。
签名由 CI 在每次发版时从本仓库自动构建出的产物上提交，人工审批后生效 —— 这样签名也顺带证明了
「你下载的二进制就是这份源码编出来的」。

申请获批前，以及 macOS 安装包（未签名也未公证），首次打开会被系统要求确认一次。

签名不等于没有提示：Windows 对新证书同样从零积累下载声誉，最早几批下载仍可能看到一次
SmartScreen 确认。

## 从源码构建

需要 [Node.js](https://nodejs.org/) 22+、[pnpm](https://pnpm.io/)、Rust stable，以及
[Tauri 2 的系统依赖](https://tauri.app/start/prerequisites/)（Windows 上是 WebView2 + MSVC 工具链，
macOS 上是 Xcode 命令行工具）。

```bash
pnpm install
pnpm tauri dev      # 桌面端：Rust 外壳 + WebView
pnpm tauri build    # 打包安装包，产物在 src-tauri/target/release/bundle/
```

其它常用命令：

```bash
pnpm dev            # 只跑前端，在浏览器里用 File System Access API 读写你选的目录
pnpm build          # vue-tsc 类型检查 + vite build
pnpm icon           # 重算应用图标（改 design/icon/icon.tokens.json 之后跑）
```

浏览器模式走的是同一份前端代码，不是 mock —— 调试、截图、自检页都靠它。差别只有一处：目录句柄
没法跨会话恢复，所以每次打开都要重新选一次目录。

## 技术栈

| 层 | 选型 |
| :-- | :-- |
| 外壳 | Tauri 2（Rust 侧保持很薄：目录授权、目录扫描、文本读写、原生窗口外观） |
| 前端 | Vue 3 + TypeScript（`strict` + `noUnusedLocals`，全项目零类型断言） |
| 构建 | Vite + pnpm |
| 样式 | Tailwind v4 + shadcn-vue（neutral 主题） |
| 组件库 | Naive UI（**窗口 chrome、左侧文件树、块内对话框与设置下拉已换**，其余按区域推进 —— 见下） |
| 编辑器内核 | Monaco（源码抽屉 / 页面样式）、highlight.js（代码块）、mermaid（图块） |

### Naive UI（引入中）

组件库现在有两套：现有的 Tailwind + shadcn-vue，和新接进来的 Naive UI。替换按区域来，一块
一块换、一块一块验（取舍见
[ADR-0061](docs/adr/0061-naive-ui-joins-as-an-on-demand-library.md)）。**窗口 chrome 是第一块**
 —— 标题栏里的按钮走 `n-button`、提示走 `n-tooltip`、品牌名与字数走 `n-text`（见
[ADR-0062](docs/adr/0062-the-window-chrome-is-the-first-region-on-naive-ui.md)）。
**块内是第三块** —— 块内八处对话框走 `n-modal`（经 `BlockDialog` 一层薄封装）、块设置菜单里的
下拉走 `n-select`（经 `MenuSelect` 一处）；表单与格子里的单选格、代码块的语言选择仍是原生
`<select>`，理由是键盘模型与焦点模型（见
[ADR-0064](docs/adr/0064-block-dialogs-and-settings-dropdowns-move-to-naive-ui.md)）。

接法是自动引入：模板里直接写组件名，脚本里直接用 API，两处都不用手写 import。

```vue
<script setup lang="ts">
const message = useMessage() // 来自 naive-ui，自动 import
</script>

<template>
  <n-button type="primary" @click="message.info('好')">好</n-button>
</template>
```

替换时要先补齐的三件事：

- **Provider**：`useMessage` / `useDialog` / `useNotification` / `useLoadingBar` / `useModal` 各自
  要一个 provider（`n-message-provider` 等）挂在树上，缺了会**抛错**（不是警告），整块跟着不渲染。
- **外观**：Naive UI 自带一套主题，和本项目的 token 不是一套。要对齐得挂 `n-config-provider`
  并把 token 映进去 —— 这一步已经做了：`src/components/NaiveProvider.vue` 挂那层壳，
  `src/lib/naive-theme.ts` 是 token 与 Naive UI 变量名之间的对照表，**值一律写 `var(--token)`**
  （不抄色值，深浅两套仍由 `style.css` 那批 token 说了算）。
- **字体**：Naive UI 自带字体栈，本项目的字体栈只有一份，组件得改用我们的（同上那张表）。

类型是现成的：`src/naive-ui.d.ts` 从 naive-ui 自己的导出表推出全部组件，模板里写 `<n-button>`
就有 `NButton` 的属性类型，不用等构建。

## 架构约定

项目不大，但有几条硬约定，改代码前值得先读：

- **单一真源**。块类型标识符只在 `lib/blocks.ts` 的 `BLOCK_TYPES`；工作区路径格式只在 `lib/paths.ts`；
  目录扫描的过滤与排序只在 `lib/fs/policy.ts`（桌面端与浏览器端两份 `WorkspaceFs` 实现共用）；
  「什么算列表族」只在 `isListBlock()` 一处；数据表的列类型只在 `lib/data-table.ts` 的 `COLUMN_TYPES`；
  画册的宫格归桶（空值行不聚合、单行组平铺、≥2 行折成叠卡）只在 `lib/gallery.ts`，编辑器的视图与
  导出的静态快照共用这一份。
- **数据表的脏态只在注册表**。`useTables` 每条 `entry.dirty` 是唯一答案 —— 表是全局的（一张表可能被
  好几篇引用），标签上只记「正文脏了」；「这个标签有没有未保存的东西」问 `tabHasUnsaved`，
  保存时把脏表**全部**落盘。早先标签另记一份 `dirtyTables`，那份镜像要在改动 / 保存 / 丢弃 / 换名
  四处各维护一次，漏一处就留下无人认领的脏表。
- **正文是 `InlineRun[]`**，不是字符串。需要纯文本时投影（`runsText` / `blockText`），不另存一份字符串字段。
- **`contenteditable` 必须非受控**：DOM 只在 `onMounted` 写一次，Vue 不回写；格式化后由编辑逻辑自己
  重画并复原选区。
- **行内格式走 runs，不走 `execCommand`**：后者产出 `<b>` / `<span style>`，与序列化产物对不上，
  且各 WebView 行为不一致。
- **有序列表序号与序列化的分组对齐**：`orderedIndexes()` 镜像 `blocksToHtml` 的建树规则，所以
  **不相邻的 `<ol>` 各自从 1 起**。两边漂移会让编辑器显示的数字与导出文件里的对不上。
- **引用块里的 `entry` 必须用 `shallowRef`**：`useTables()` 返回的 `TableEntry` 三个字段本身就是 `Ref`，
  用 `ref()` 装它会被 Vue 深度解包，`entry.value.table` 退化成 `DataTable | null`，于是 `.value` 读到
  `undefined`、视图永远停在「正在读取」。
- **读盘留在 composable、拼 HTML 留在纯函数**：`blocksToHtml` 不能 `await`，所以引用块的表由
  `useWorkspace.saveTab` 先 `preload` 进内存，再用可选的 `DataTableLookup` 同步查询注入 ——
  两边各自仍然可测。

## 自检

没有测试框架，回归靠两条：`pnpm build` 的类型门，以及 `design/*.html` 这批能直接在浏览器里跑的
自检页（`pnpm dev` 后访问 `/design/<名字>.html`，每个用例输出 `OK` / `FAIL` 行）。

| 区域 | 页面 |
| :-- | :-- |
| 解析与往返 | `parse-check`、`inline-check` |
| 编辑器交互 | `chrome-check`、`tab-check`、`tab-housing-check`、`toolbar-check`、`sidebar-check`、`tree-integration-check`、`drag-check`、`split-check`、`cell-check`、`undo-check`、`undo-paint-check`、`autosave-check`、`session-check`、`scroll-memory-check`、`menu-nav-check`、`focus-check`、`link-check`、`heading-nav-check`、`block-select-check`、`context-menu-check` |
| 块类型 | `table-check`、`table-align-check`、`data-table-check`、`table-ref-check`、`gallery-check`、`gallery-select-check`、`bookmark-select-check`、`kanban-check`、`kanban-date-check`、`ledger-check`、`ledger-edit-check`、`ledger-entry-check`、`ledger-date-check`、`option-cell-check`、`subscription-check`、`playlist-check`、`playlist-edit-check`、`layout-check`、`html-check`、`html-drawer-check`、`code-edit-check`、`mermaid-check`、`vault-check` |
| 样式与外观 | `typography-check`、`theme-check`、`theme-mode-check`、`page-style-check`、`settings-check` |
| 文件操作 | `create-check`、`move-check`、`markdown-check`、`markdown-batch-check`、`markdown-view-check` |
| 其它 | `update-check`（新版本检测）、`drawer-jitter-probe`（抽屉抖动守卫）、`icon-check`（图标观感） |

其中有几页要等一次真实的读盘（挂真实编辑器、有顶层 `await`），`--dump-dom` 抓不到结果，用配套的
CDP 驱动：`node design/cdp-dump.mjs http://localhost:1420/design/<名字>.html`（加 `SHOT=/tmp/x.png`
可整页截图）。代码块那页想肉眼看深色下的观感，URL 上带 `?theme=dark` 收尾在深色外观。
改到哪一层就跑哪一页，映射写在 [AGENTS.md](AGENTS.md)。

标题栏（窗口 chrome）、左侧文件树区域与块内已经换成 Naive UI，`chrome-check` 的第九节钉着「用的是
naive-ui」这件事本身：动作按钮是 `n-button`、品牌名与字数是 `n-text`、按钮仍是 24px 见方、
圆角是控件档。文件树那一侧的取舍（为什么菜单是手动触发的 `n-dropdown`、为什么树行仍手绘）
见 [docs/adr/0063](docs/adr/0063-the-file-tree-region-moves-to-naive-ui.md)；块内那一侧的取舍
（为什么对话框经一层薄封装、为什么四处单选格仍是原生 `<select>`）见
[docs/adr/0064](docs/adr/0064-block-dialogs-and-settings-dropdowns-move-to-naive-ui.md)。

> `src/data/notes/**` 是本地私人的测试工作区，已从仓库排除。缺它时 `parse-check.html` 会改跑内置样本，
> 不会因此变红。

## 文档

| 文件 | 内容 |
| :-- | :-- |
| [GLOSSARY.md](GLOSSARY.md) | 领域词汇与「避免用词」—— 命名、注释、界面文案之前先读它 |
| [AGENTS.md](AGENTS.md) | 给智能体/新人的入口：硬约定索引、改哪层跑哪页 |
| [docs/adr](docs/adr) | 架构决策记录 —— 每个反直觉的设计都有一篇解释 |

应用图标的真源是 `design/icon/icon.tokens.json`（几何、配色、构图），界面主题色 `--color-brand`
直接取图标背景蓝的中间档，所以「主题色」在全项目只有一个地方可改；`pnpm icon` 会重新生成 SVG、
跑结构自检、再渲染出各档位图。相关取舍见 [docs/adr/0010](docs/adr/0010-theme-color-is-the-icon-background.md)。

## 许可证

[MIT](LICENSE)。用、改、再分发都行，保留版权声明即可。

<div align="center">
<br />
<sub>内容是你写的，样子是你定的。</sub>
</div>
