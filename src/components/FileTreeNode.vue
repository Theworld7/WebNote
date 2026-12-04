<script setup lang="ts">
import type { DropdownOption } from "naive-ui"
import type { CreateTarget, FileNode, TreeTarget } from "@/types/workspace"
import { computed, useTemplateRef } from "vue"
import { ChevronRightIcon, DatabaseIcon, EllipsisIcon, FileCodeIcon, FilePlusIcon, FileTextIcon, FileUpIcon, FolderIcon, FolderPlusIcon, PlusIcon } from "@lucide/vue"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { useToast } from "@/composables/useToast"
import { usePressHold } from "@/composables/usePressHold"
import { useWorkspace } from "@/composables/useWorkspace"
import { menuIcon, useFileMenu } from "@/composables/useFileMenu"
import { fileStem } from "@/lib/fs/policy"
import { importSummaryText } from "@/lib/markdown"
import { cn } from "@/lib/utils"

const props = defineProps<{
  node: FileNode
  depth: number
}>()

const emit = defineEmits<{
  /** 请求新建：`kind` 决定建笔记还是文件夹，父目录就是这个节点自己。 */
  create: [parentPath: string, kind: CreateTarget["kind"]]
  /** 请求重命名 / 删除这个节点自己。 */
  rename: [path: string, kind: TreeTarget["kind"]]
  remove: [path: string, kind: TreeTarget["kind"]]
}>()

const {
  expandedIds,
  activePath,
  isSearching,
  toggleExpanded,
  openFile,
  draggingPath,
  dropTargetPath,
  importMarkdownInto,
} = useWorkspace()
const { notify } = useToast()

/** 文件菜单（naive-ui 的 `n-dropdown`）的挂起状态 —— 全应用一份，见 `useFileMenu`。 */
const { target: menuTarget, open: openMenu } = useFileMenu()

/**
 * 按住不放的底色。文件夹行与文件行共用一个实例 —— 两个分支互斥渲染，同一时刻只有一行
 * 能收到指针。
 *
 * 到点弹菜单也归它：菜单换成了 naive-ui 的下拉，库里没有「按多久弹菜单」这回事，
 * 长按的计时与随后的 click 拦截都在这里（见 `usePressHold`）。
 */
const { pressed, longPressed, down: pressDown, move: pressMove, release: pressRelease } = usePressHold({
  onLongPress: () => openRowMenu(),
})

/**
 * 这一行的行元素。文件夹行与文件行互斥渲染，共用一个模板 ref —— 菜单的落点要读它的矩形。
 */
const rowEl = useTemplateRef<HTMLElement>("rowEl")

// 节点的 id 就是完整工作区路径（见 `lib/fs/policy` 的 `folderNode` / `fileNode`）。
// 整合视图把数据表挂到笔记名下，这时「父目录 + 名字」拼不出表的真实路径，只能读 id。
const fullPath = computed(() => props.node.id)

const isFolder = computed(() => props.node.kind === "folder")
/** 数据表节点。与 `isFolder` 一起构成四种形态 —— 它们不重叠。 */
const isTable = computed(() => props.node.kind === "table")
/** Markdown 节点。只读预览，图标与笔记区分开，避免和 `.html` 混在一起。 */
const isMarkdown = computed(() => props.node.kind === "markdown")
/**
 * 整合视图开着（`refs` 有定义，哪怕是空数组）。判据只看字段定义与否：
 * 空数组表示「这篇没引用表」，后缀照样要隐，不能让它看起来像没开整合。
 */
const isIntegrated = computed(() => props.node.kind === "note" && props.node.refs !== undefined)
/** 笔记名隐去 `.html` / `.htm`；数据表仍带 `.tbl`，两种文件的读法要能分辨。 */
const label = computed(() => (isIntegrated.value ? fileStem(props.node.name) : props.node.name))
const refs = computed(() => props.node.refs ?? [])
const hasRefs = computed(() => refs.value.length > 0)
/** 搜索态下一律展开，否则命中的子项会被折叠藏起来。 */
const isOpen = computed(() => isSearching.value || expandedIds.value.has(props.node.id))
/** 笔记引用的展开态：与文件夹共用 `expandedIds`，但搜索不自动摊开 —— 引用是附属信息，不是命中项。 */
const isRefsOpen = computed(() => expandedIds.value.has(props.node.id))
const isActive = computed(() => !isFolder.value && activePath.value === fullPath.value)

/** 这个节点正在被拖 —— 源行画淡，让用户看清自己拖的是哪个。 */
const isDragging = computed(() => draggingPath.value === fullPath.value)
/** 这个文件夹是当前合法落点。文件行不会有值，所以「能不能落」用户一眼能分辨。 */
const isDropTarget = computed(() => isFolder.value && dropTargetPath.value === fullPath.value)
/** 菜单正开在这一行上 —— 整行保持深底，用户始终知道菜单作用于哪一行。 */
const isMenuOpen = computed(() => menuTarget.value?.path === fullPath.value)

// 缩进靠 padding 而非嵌套容器的 margin，这样 hover 底色仍是一整行。
const rowStyle = computed(() => ({ paddingLeft: `${6 + props.depth * 16}px` }))

/**
 * 层级引导线的 x：每级祖先画一根，落在那一级箭头的中心（缩进起点 6 + 6）。
 * 与 `rowStyle` 共用同一套 16px 步长，所以对齐不会随层级跑偏。
 *
 * 画不画由设置决定 —— 偏好落成 `<html data-tree-guides="off">`，样式表那边一票否决
 * （见 `style.css` 的 `.tree-guide`）。这里照旧把节点画出来：线是装饰，不是内容，
 * 走样式表比每个节点都去读一遍设置省事，也不必给这条链上多挂一层注入。
 */
const guides = computed(() => Array.from({ length: props.depth }, (_, level) => 12 + level * 16))

/**
 * 行。
 *
 * 底色分三层，触摸端全靠它们说话（`hover:` 在 Tailwind v4 里只对带指针的设备生效，
 * 手指按下时那一层根本不触发）：
 * - `hover:bg-muted` 悬停；
 * - `data-[pressed]` 按住。落下去先垫一层浅底，再交给 `data-[pressed]:duration-500`
 *   把底色在 `LONG_PRESS_MS` 里推到 `muted-strong` —— 按住的那半秒看得见在蓄力，
 *   到点菜单弹出。状态由 `usePressHold` 算，不靠 `:active`，理由见那边的注释；
 * - `data-[state=open]`：菜单开着时整行保持深色，用户始终知道菜单作用于哪一行。
 *   文件夹行不套这一层 —— 它同时是 CollapsibleTrigger，`data-state` 表示的是展开，
 *   展开态改由引导线与旋转的箭头表达，不再靠底色。
 */
const ROW =
  "relative mb-0.5 flex h-7 cursor-default items-center gap-1.5 rounded-md pr-1.5 text-13 select-none transition-colors duration-100 hover:bg-muted data-[pressed]:bg-muted-strong data-[pressed]:duration-500 group/row"

/**
 * 行尾那两颗按钮（新建 / 更多操作）。
 *
 * naive-ui 的按钮把尺寸、圆角、内边距都写成元素自己的内联变量（`--n-height` 等），
 * 内联变量压得住主题 —— 所以 20px 见方这件事在这里逐颗写，不进主题覆盖。
 * 平时透明、hover 才出底，与 `⋯` 那一颗同一套观感。
 */
const MENU_BUTTON =
  "--n-height: 1.25rem; --n-width: 1.25rem; --n-padding: 0; --n-border-radius: var(--rad-control); --n-icon-size: 0.875rem; --n-color-hover: var(--color-muted-strong); --n-color-pressed: var(--color-muted-strong); --n-text-color: var(--muted-foreground); --n-text-color-hover: var(--foreground)"

/** 落点用描边环而不是填充：与 hover 的底色分属两层，叠加时仍能分辨。 */
const DROP_TARGET = "ring-1 ring-selection-foreground ring-inset"

/**
 * 文件夹行的「新建」菜单。
 *
 * 菜单本体是 naive-ui 的 `n-dropdown`：触发器是那颗 `+` 按钮，选项是一份数据。
 */
const createOptions: DropdownOption[] = [
  { key: "note", label: "新建笔记", icon: menuIcon(FilePlusIcon) },
  { key: "table", label: "新建数据表", icon: menuIcon(DatabaseIcon) },
  { key: "folder", label: "新建文件夹", icon: menuIcon(FolderPlusIcon) },
  { type: "divider", key: "divider-import" },
  { key: "import", label: "从 Markdown 导入…", icon: menuIcon(FileUpIcon) },
]

/** 从这个文件夹导入 Markdown 文件，可以一次选多篇；重名的按 ADR-0002 跳过。 */
async function importMarkdown() {
  const summary = await importMarkdownInto(fullPath.value)
  if (summary === null) return
  notify(importSummaryText(summary), summary.failed.length > 0 ? "error" : "success")
}

/** 「新建」菜单里选了哪一项。 */
function onCreateSelect(key: string | number) {
  if (key === "import") {
    void importMarkdown()
    return
  }
  if (key !== "note" && key !== "table" && key !== "folder") return
  emit("create", fullPath.value, key)
}

/** 这一行的菜单给谁 —— 与标签的菜单共用同一份动作清单（ADR-0046）。 */
function menuTargetOf() {
  return { path: fullPath.value, kind: props.node.kind, name: props.node.name }
}

/**
 * 弹出这一行的菜单 —— 行尾的 `⋯`、右键、长按三个入口都走这里，落点**只有一个**：
 * 贴着这一行的右缘往下展开（与行尾那颗 `⋯` 同一处）。
 *
 * 菜单不跟光标走：右键点在这一行的哪里，菜单都落在同一处 —— 用户不必在菜单弹出后再去
 * 辨认「这份菜单是给谁的」，行上那层 `data-state=open` 的深底说的也是同一句话。
 */
function openRowMenu() {
  const rect = rowEl.value?.getBoundingClientRect()
  if (rect === undefined) return
  openMenu(menuTargetOf(), { x: rect.right, y: rect.bottom, placement: "bottom-end" })
}

/** 右键：菜单贴着这一行展开。 */
function onContextMenu(event: MouseEvent) {
  event.preventDefault()
  openRowMenu()
}

/**
 * 点行打开文件。
 *
 * 长按之后浏览器仍可能补一个 click —— 那是长按的余波，不该顺手打开这一行。
 */
function onRowClick() {
  if (longPressed.value) {
    longPressed.value = false
    return
  }
  openFile(fullPath.value)
}

/** 文件行可拖，且拖的是「这个文件」。路径作为 `dataTransfer` 载荷由 FileTree 写。 */
function startDrag(event: DragEvent) {
  draggingPath.value = fullPath.value
  if (event.dataTransfer === null) return
  event.dataTransfer.effectAllowed = "move"
  // 自定义类型让接收方能与「拖入图片文件」区分开；`text/plain` 是 WebView 的兼容兜底
  // ——不写点数据某些 WebView 不给 dragover（BlockEditor 踩过同一个坑）。
  event.dataTransfer.setData("application/x-webnote-path", fullPath.value)
  event.dataTransfer.setData("text/plain", fullPath.value)
}
</script>

<template>
  <Collapsible v-if="isFolder" :open="isOpen" @update:open="toggleExpanded(node.id)">
    <!-- 触发区是**整行**：原来就是整行可点，把 trigger 收到内层会让缩进区与
         「行右缘的空白」点不动 —— 用户会以为折叠坏了。`+` 按钮用 `@click.stop`
         把自己摘出去，既不折叠也不影响行。 -->
    <CollapsibleTrigger as-child>
      <div
        :class="cn(ROW, 'font-medium', isDropTarget && DROP_TARGET)"
        :style="rowStyle"
        ref="rowEl"
        :data-tree-kind="'folder'"
        :data-tree-path="fullPath"
        :data-pressed="pressed ? 'true' : undefined"
        @contextmenu="onContextMenu"
        @pointerdown="pressDown"
        @pointermove="pressMove"
        @pointerup="pressRelease"
        @pointercancel="pressRelease"
      >
        <span
          v-for="x in guides"
          :key="x"
          aria-hidden="true"
          class="tree-guide"
          :style="{ left: `${x}px` }"
        />
        <ChevronRightIcon
          :class="cn('size-3 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-90')"
        />
        <FolderIcon class="size-3.5 shrink-0 text-muted-foreground" />
        <span class="min-w-0 flex-1 truncate text-left">{{ node.name }}</span>
        <!-- 「新建」是这一行自己的入口，菜单本体走 naive-ui 的下拉。 -->
        <n-dropdown trigger="click" :options="createOptions" placement="bottom-end" @select="onCreateSelect">
          <n-button
            quaternary
            size="tiny"
            :style="MENU_BUTTON"
            class="opacity-0 focus-visible:opacity-100 group-hover/row:opacity-100"
            draggable="false"
            :native-focus-behavior="false"
            aria-label="新建"
            @click.stop
          >
            <template #icon><PlusIcon class="size-3.5" /></template>
          </n-button>
        </n-dropdown>
        <!-- 与文件行同一套 `⋯` 菜单：重命名 / 删除从这里走，「新建」独立在左侧的 `+`。 -->
        <n-button
          quaternary
          size="tiny"
          :style="MENU_BUTTON"
          class="opacity-0 focus-visible:opacity-100 group-hover/row:opacity-100"
          draggable="false"
          :native-focus-behavior="false"
          aria-label="更多操作"
          @click.stop="openRowMenu()"
        >
          <template #icon><EllipsisIcon class="size-3.5" /></template>
        </n-button>
      </div>
    </CollapsibleTrigger>
    <CollapsibleContent class="tree-children">
      <FileTreeNode
        v-for="child in node.children"
        :key="child.id"
        :node="child"
        :depth="depth + 1"
        @create="(parent, kind) => emit('create', parent, kind)"
        @rename="(path, kind) => emit('rename', path, kind)"
        @remove="(path, kind) => emit('remove', path, kind)"
      />
    </CollapsibleContent>
  </Collapsible>

  <!-- 文件行（笔记 / 数据表）。整合视图把引用表挂在笔记名下，所以行外面套一层
       Collapsible —— 但触发区**不是**整行：点行要打开文件，只有右端的箭头才折叠。 -->
  <Collapsible v-else :open="isRefsOpen">
    <div
      draggable="true"
      :class="cn(
        ROW,
        isActive ? 'bg-selection font-medium text-selection-foreground' : 'text-foreground/80',
        isDragging && 'opacity-50',
        'data-[state=open]:bg-muted-strong',
      )"
      :style="rowStyle"
      ref="rowEl"
      :data-tree-kind="node.kind"
      :data-tree-path="fullPath"
      :data-pressed="pressed ? 'true' : undefined"
      :data-state="isMenuOpen ? 'open' : undefined"
      @contextmenu="onContextMenu"
      @dragstart="startDrag"
      @dragend="draggingPath = ''"
      @click="onRowClick"
      @pointerdown="pressDown"
      @pointermove="pressMove"
      @pointerup="pressRelease"
      @pointercancel="pressRelease"
    >
      <span
        v-for="x in guides"
        :key="x"
        aria-hidden="true"
        class="tree-guide"
        :style="{ left: `${x}px` }"
      />
      <!-- 数据表、Markdown 各一个图标：树上同名 / 相邻的几种文件靠它一眼分开。 -->
      <DatabaseIcon
        v-if="isTable"
        :class="cn('size-3.5 shrink-0', isActive ? 'text-selection-foreground' : 'text-muted-foreground')"
      />
      <FileCodeIcon
        v-else-if="isMarkdown"
        :class="cn('size-3.5 shrink-0', isActive ? 'text-selection-foreground' : 'text-muted-foreground')"
      />
      <FileTextIcon
        v-else
        :class="cn('size-3.5 shrink-0', isActive ? 'text-selection-foreground' : 'text-muted-foreground')"
      />
      <span class="min-w-0 flex-1 truncate">{{ label }}</span>
      <n-button
        quaternary
        size="tiny"
        :style="MENU_BUTTON"
        class="opacity-0 focus-visible:opacity-100 group-hover/row:opacity-100"
        draggable="false"
        :native-focus-behavior="false"
        aria-label="更多操作"
        @click.stop="openRowMenu()"
      >
        <template #icon><EllipsisIcon class="size-3.5" /></template>
      </n-button>
      <!-- 引用展开箭头：常显（不随 hover），因为它是「这篇笔记下挂着东西」的唯一线索。
           点它只折叠/展开，`@click.stop` 挡住行本身的“打开文件”。 -->
      <button
        v-if="hasRefs"
        type="button"
        draggable="false"
        class="grid size-5 shrink-0 place-items-center rounded text-muted-foreground transition-colors hover:bg-muted-strong hover:text-foreground"
        :aria-expanded="isRefsOpen"
        :aria-label="isRefsOpen ? '收起引用的数据表' : '展开引用的数据表'"
        @click.stop="toggleExpanded(node.id)"
      >
        <ChevronRightIcon
          :class="cn('size-3.5 transition-transform', isRefsOpen && 'rotate-90')"
        />
      </button>
    </div>
    <CollapsibleContent v-if="hasRefs">
      <FileTreeNode
        v-for="child in refs"
        :key="child.id"
        :node="child"
        :depth="depth + 1"
        @create="(parent, kind) => emit('create', parent, kind)"
        @rename="(path, kind) => emit('rename', path, kind)"
        @remove="(path, kind) => emit('remove', path, kind)"
      />
    </CollapsibleContent>
  </Collapsible>
</template>
