<script setup lang="ts">
import type { Window as TauriWindow } from "@tauri-apps/api/window"
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import { CopyIcon, MinusIcon, MoonIcon, PanelLeftIcon, Redo2Icon, SettingsIcon, SquareIcon, SunIcon, Undo2Icon, XIcon } from "@lucide/vue"
import { useTheme } from "@/composables/useTheme"
import { useWorkspace } from "@/composables/useWorkspace"
import { isTauriRuntime } from "@/lib/fs"
import { isMacOS } from "@/lib/platform"
import BrowserNotice from "./BrowserNotice.vue"
import NewVersionButton from "./NewVersionButton.vue"
import PageStyleButton from "./PageStyleButton.vue"
import SettingsPanel from "./SettingsPanel.vue"

/**
 * 窗口 chrome —— 无装饰窗口（`tauri.conf.json` 里 `decorations: false`）里自己画的那一条
 * 44px 标题栏：品牌锚点、全局动作（折叠侧栏 / 外观 / 设置）、撤销重做、拖拽面、当前文档的
 * 字数与页面样式入口，以及最小化 / 最大化 / 关闭。
 *
 * 次序按「离窗口越远越抽象」排：品牌与全局动作贴着左缘，文档相关的信息收在右端、
 * 紧挨窗口按钮。窗口按钮必须贴到右上角，那是用户手指的肌肉记忆，不要为了对称把它挪进浮岛。
 *
 * **标签不在这里**（ADR-0033）：标签描述的是文档而不是窗口，所以搬到编辑卡片自己的第一行
 * 去了（`EditorSurface`）。顺带把 ADR-0029 的难题一并解掉 —— 标签和按钮都不带
 * `data-tauri-drag-region`，`data-tauri-drag-region` 又一概只看事件目标自己带没带这个属性；
 * 标签既然不在标题栏里，中段这条拖拽面就永远是整条窗口的，标签开多少个都不影响。
 */
defineProps<{ sidebarCollapsed: boolean }>()
const emit = defineEmits<{ (event: "toggle-sidebar"): void }>()

/**
 * 标题栏那几颗动作按钮的逐颗调整。
 *
 * naive-ui 把主题值写进元素自己的内联变量（`--n-text-color` 那一批），**内联变量的优先级
 * 高于外层 class** —— 所以「悬停时字色转正文色」「圆角不是正圆」这类逐颗的调整只能也写成
 * 内联变量。全局默认（尺寸、字色、悬停底色）在 `lib/naive-theme.ts` 里给。
 *
 * `circle` 给的是正圆（圆角 = 高度的一半），我们要的是 4px 圆角的方块 —— 圆角档位跟
 * 「界面圆角」偏好走，所以引用 `--rad-control` 而不是写死 4px。
 */
const ACTION_STYLE =
  "--n-border-radius: var(--rad-control); --n-text-color-hover: var(--color-foreground)"

/**
 * 主题开关。图标画的是**点下去会变成什么**（深色时给太阳），不是当前状态 ——
 * 一颗只有两个态的按钮，用户点它时想知道的是结果。
 */
const { theme, toggle: toggleTheme } = useTheme()
const themeActionLabel = computed(() => (theme.value === "dark" ? "切换到浅色" : "切换到深色"))

/**
 * 文档信息（面包屑 / 字数 / 页面样式）读工作区。它们原先住在编辑区底部的状态栏里，
 * 而 HIG 的 macOS 条款明确反对把「控制与关键信息」放窗口底部：用户常把窗口移到底部，
 * 底边会被屏幕边缘裁掉。搬上来之后底部那一条整体撤掉，字数不再需要单独一条 32px。
 */
const { activeTab, charCount, isActiveMarkdown, undo, redo, canUndo, canRedo } = useWorkspace()
const hasDocument = computed(() => activeTab.value !== null)

/**
 * 字数与页面样式只对「可编辑的笔记」有意义。Markdown 是只读预览：块数为零会显示
 * 「0 字」，页面样式也没有落点 —— 两处都别露出来，免得看起来像坏了。
 */
const hasNoteDocument = computed(() => hasDocument.value && !isActiveMarkdown.value)

/** 设置抽屉的开合。它是 chrome 上的一个动作，不是工作区状态。 */
const settingsOpen = ref(false)

/** 浏览器里（`pnpm dev`）没有窗口这回事，右侧三颗窗口按钮干脆不渲染。 */
const inTauri = isTauriRuntime()

/**
 * macOS 上窗口按钮是系统那三颗红绿灯，画在左上角；Windows 上是我们自己画的三颗，
 * 贴在右上角（ADR-0024 留着的那个问题，ADR-0058 定了）。两边的排布因此不同：
 * macOS 的左缘要给红绿灯让出位置，右缘也不再有窗口按钮。
 *
 * 两道都再加上「在 Tauri 里」：浏览器里（`pnpm dev`）压根没有窗口，两样都不该有。
 */
const macTrafficLights = inTauri && isMacOS()
const customWindowButtons = inTauri && !isMacOS()

/**
 * 左缘给红绿灯留的那截。系统那三颗落在窗口左边 9px 起、每颗 14px、间隔 23px，
 * 最后一颗到 69px；80px 正好让开它们还留一点呼吸（标题栏其余部分的左内边距仍是 12px）。
 */
const TRAFFIC_LIGHT_GUTTER = "pl-[5rem]"

/**
 * macOS 上 chrome 的内容要跟系统那三颗红绿灯落在**同一条中线**上。
 *
 * 红绿灯是系统画的，位置定死在「系统标题栏带」的中线上 —— 原生侧量过
 * （`standardWindowButton` 的 frame）：带高 32pt、按钮 14×14pt、中心距窗口顶 16pt。
 * 我们这条 chrome 是 44px 行、内容居中，中心落在 22px，于是红绿灯比内容高 6px。
 *
 * 改法不是给内容加一个 6px 的偏移，而是**让内容居中于那条 32px 的带**：底边让出
 * 「行高 - 32px」，内容盒就成了 32px，中心自然落在 16px。这么写还有个好处 ——
 * 偏移是系统给的刻度，不是我们自己挑的数，换一台 macOS 也照样对。
 *
 * **为什么底边那截是 `calc()` 而不是固定的 12px。** 行高是 rem（跟着「基础字号」
 * 偏好缩放），而 32px 是系统那条带的高度 —— 它不跟我们的字号档走。底边余量得跟着
 * 行高一起算，内容盒才恒为 32px，任何字号档下都压在同一条中线上。
 */
const MAC_TITLEBAR_BAND = "pb-[calc(var(--chrome-row)_-_var(--mac-titlebar-band))]"

/**
 * 浏览器里没有窗口按钮，chrome 右缘就没有「贴边」的东西了 —— 文档信息区要自己收住
 * 右边距，否则页面样式那颗按钮会顶在窗口边上。
 */
const DOC_INFO = inTauri ? "" : "pr-3"

/**
 * 现在是不是最大化。只为了决定右上角画「最大化」还是「还原」——
 * 不从窗口状态里反推，因为窗口可以被打不到我们的方式改变（贴边、双击、快捷键），
 * 所以订阅 onResized 而不是只在点击后更新。
 */
const maximized = ref(false)

/**
 * 窗口操作统一走这里：`@tauri-apps/api/window` 动态 import，失败不静默。
 *
 * 不在模块作用域缓存 `getCurrentWindow()`：它得等 import 落地，多一帧无所谓，
 * 而在模块里存一份就得额外处理「还没加载完就被点了」。
 */
async function runWindowAction(run: (win: TauriWindow) => Promise<void>) {
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window")
    await run(getCurrentWindow())
  } catch (error: unknown) {
    console.warn("[webnote] 窗口操作失败", error)
  }
}

const minimize = () => runWindowAction((win) => win.minimize())

const toggleMaximize = () =>
  runWindowAction(async (win) => {
    await win.toggleMaximize()
    maximized.value = await win.isMaximized()
  })

/** 关窗交给窗口自己走：脏标签的拦截在 App.vue 的 beforeunload 里，不在这里另起一套。 */
const closeWindow = () => runWindowAction((win) => win.close())

let unlistenResized: (() => void) | null = null

/**
 * 右上角那颗图标要跟着窗口状态走：最大化 / 还原可以被打不到我们的方式改变（贴边、双击、
 * 快捷键），所以订阅 onResized 而不是只在点击后更新。
 */
onMounted(() => {
  // macOS 上那颗图标压根不存在（红绿灯是系统的），没什么可跟的。
  if (!customWindowButtons) return
  void (async () => {
    const { getCurrentWindow } = await import("@tauri-apps/api/window")
    const win = getCurrentWindow()
    maximized.value = await win.isMaximized()
    unlistenResized = await win.onResized(async () => {
      maximized.value = await win.isMaximized()
    })
  })().catch((error: unknown) => {
    console.warn("[webnote] 没能订阅窗口尺寸（右上角的图标可能不跟着变）", error)
  })
})

onBeforeUnmount(() => {
  unlistenResized?.()
})

/** 窗口按钮：直角、贴边，跟 Windows 原生那三颗一样高；只有关闭键在 hover 时变红。 */
const WINDOW_BTN =
  "flex h-full w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
const CLOSE_BTN = `${WINDOW_BTN} hover:bg-[#c42b1c] hover:text-white`

/** 面包屑末段（文件名）不让位：路径被截断时，用户最先要看的是自己在哪个文件里。 */
</script>

<template>
  <!-- 整条都是拖拽区（`data-tauri-drag-region` 只看事件目标自己带不带这个属性，
       所以按钮不吃它，点得动）。双击标题栏最大化由 Tauri 内建处理。
       中段那段 flex-1 是窗口唯一的拖拽面 —— 标签已经不在这里了（ADR-0033），
       它的宽度只由两端的内容决定，开多少个文件都一样宽。
       macOS 上左缘要让开系统那三颗红绿灯（它们画在窗口左上角，正压在品牌名上）。 -->
  <header
    class="flex flex-none items-center gap-2 pr-3 select-none h-[var(--chrome-row)]"
    :class="macTrafficLights ? `${TRAFFIC_LIGHT_GUTTER} ${MAC_TITLEBAR_BAND}` : 'pl-3'"
    data-tauri-drag-region
  >
    <!-- 品牌名从侧栏顶部搬上来：它描述的是窗口（与 productName 同一件事），不是侧栏。
         留在 chrome 里还顺带解决了「折叠侧栏时标签整排左跳 40px」。 -->
    <n-text depth="1" strong class="flex-none text-13 tracking-[0.01em]">玉简</n-text>

    <div class="flex flex-none items-center gap-0.5">
      <!-- 三颗按钮都 `native-focus-behavior="false"`：点下去不抢焦点。否则点完焦点留在按钮上，
           接着按空格 / 回车会把「刚才那个动作」再触发一次。键盘用户照旧 Tab 得到它。 -->
      <n-tooltip :delay="0" placement="bottom">
        <template #trigger>
          <n-button
            quaternary
            circle
            size="tiny"
            :style="ACTION_STYLE"
            :native-focus-behavior="false"
            aria-label="折叠侧栏"
            @click="emit('toggle-sidebar')"
          >
            <template #icon><PanelLeftIcon class="size-3.5" /></template>
          </n-button>
        </template>
        {{ sidebarCollapsed ? "展开侧栏" : "折叠侧栏" }}
      </n-tooltip>

      <!-- 自动模式下它只覆盖当前时段，具体到下一个跳变点会不会被自动接管，看设置面板里的「外观」。 -->
      <n-tooltip :delay="0" placement="bottom">
        <template #trigger>
          <n-button
            quaternary
            circle
            size="tiny"
            :style="ACTION_STYLE"
            :native-focus-behavior="false"
            :aria-label="themeActionLabel"
            @click="toggleTheme"
          >
            <template #icon>
              <SunIcon v-if="theme === 'dark'" class="size-3.5" />
              <MoonIcon v-else class="size-3.5" />
            </template>
          </n-button>
        </template>
        {{ themeActionLabel }}
      </n-tooltip>

      <n-tooltip :delay="0" placement="bottom">
        <template #trigger>
          <n-button
            quaternary
            circle
            size="tiny"
            :style="ACTION_STYLE"
            :native-focus-behavior="false"
            aria-label="设置"
            @click="settingsOpen = true"
          >
            <template #icon><SettingsIcon class="size-3.5" /></template>
          </n-button>
        </template>
        设置
      </n-tooltip>

      <!-- 撤销 / 重做。与上面那三颗之间隔一道线：那组改的是**应用**（侧栏、外观、设置），
           这两颗改的是**当前这篇文档**。以前只有快捷键，界面上没有任何入口 ——
           删错一个块的用户不该需要先知道 Ctrl+Z 才能救回来。
           禁用态来自文档级历史（`canUndo` / `canRedo`），与浏览器自带的那套无关。 -->
      <span class="mx-0.5 h-4 w-px flex-none bg-line" aria-hidden="true" />

      <n-tooltip :delay="0" placement="bottom">
        <template #trigger>
          <n-button
            quaternary
            circle
            size="tiny"
            :style="ACTION_STYLE"
            :native-focus-behavior="false"
            aria-label="撤销"
            :disabled="!canUndo"
            @click="undo"
          >
            <template #icon><Undo2Icon class="size-3.5" /></template>
          </n-button>
        </template>
        撤销 · Ctrl+Z
      </n-tooltip>

      <n-tooltip :delay="0" placement="bottom">
        <template #trigger>
          <n-button
            quaternary
            circle
            size="tiny"
            :style="ACTION_STYLE"
            :native-focus-behavior="false"
            aria-label="重做"
            :disabled="!canRedo"
            @click="redo"
          >
            <template #icon><Redo2Icon class="size-3.5" /></template>
          </n-button>
        </template>
        重做 · Ctrl+Shift+Z
      </n-tooltip>

      <!-- 新版本提示跟在撤销重做这一簇的右端：它是「当前这个应用该换了」的提醒，
           不是某篇文档的动作，所以不另起一簇、也不加分隔线 —— 品牌色已经把它区分开了。 -->
      <NewVersionButton />
    </div>

    <!-- 动作区与右侧文档信息之间整段都可拖，也是唯一放得下「跨浏览器提示」的地方
         （见 BrowserNotice）：它左右两边的内容宽度都在变，只有这段是空的。
         `min-w-4` 是底线：窗口窄到极限时它仍然存在，标题栏不会整条变成「点得动但拖不动」。 -->
    <div class="flex h-full min-w-4 flex-1 items-center justify-center px-2" data-tauri-drag-region>
      <BrowserNotice />
    </div>

    <!-- 右端文档信息：窄窗口先让字数，页面样式与窗口按钮永远留位 ——
         前者是整篇笔记排版的唯一入口，后者是平台约定。
         这里曾经有一段面包屑（`文件夹 / 文件名`），删了：文件名在标签上已经有了，
         文件夹层级在文件树里高亮着，占着右端最值钱的位置只是重复。 -->
    <div class="flex min-w-0 flex-none items-center gap-3" :class="DOC_INFO">
      <!-- 字数每敲一字都变：定宽 + 等宽数字，变化只发生在自己这一格里，
           不会推着右边的页面样式按钮和窗口按钮来回动。
           60px 是按六位数（`114564 字`）量的：52px 装不下，文字会折成两行。
           `whitespace-nowrap` 是兜底 —— 真到了七位数，宁可撑宽也不换行。 -->
      <n-text
        v-if="hasNoteDocument"
        depth="3"
        class="w-[3.75rem] flex-none whitespace-nowrap text-right text-11 tabular-nums max-[820px]:hidden"
      >
        {{ charCount }} 字
      </n-text>

      <!-- 页面样式入口住在 chrome 右端，抽屉本身仍挂编辑区（见 PageStyleButton）。 -->
      <PageStyleButton v-if="hasNoteDocument" />
    </div>

    <!-- 窗口按钮只在 Windows 上有：macOS 用系统那三颗红绿灯（ADR-0058）。
         这三颗**仍是自己画的原生按钮**，没换成 naive-ui：它们复刻的是 Windows 标题栏按钮的
         约定（贴满行高、直角、关闭键悬停变红），naive-ui 没有对应组件；硬套 n-button 只会
         让这三颗与系统那三颗长得不一样（圆角、悬停底色、焦点环都是 n-button 自己的）。 -->
    <div v-if="customWindowButtons" class="-mr-3 flex h-full flex-none items-center">
      <button type="button" :class="WINDOW_BTN" aria-label="最小化" @click="minimize">
        <MinusIcon class="size-3.5" />
      </button>
      <button
        type="button"
        :class="WINDOW_BTN"
        :aria-label="maximized ? '还原' : '最大化'"
        @click="toggleMaximize"
      >
        <CopyIcon v-if="maximized" class="size-3" />
        <SquareIcon v-else class="size-3" />
      </button>
      <button type="button" :class="CLOSE_BTN" aria-label="关闭" @click="closeWindow">
        <XIcon class="size-3.5" />
      </button>
    </div>
  </header>

  <SettingsPanel v-model:open="settingsOpen" />
</template>
