<script setup lang="ts">
import type { DropdownOption } from "naive-ui"
import type { CreateTarget } from "@/types/workspace"
import { EllipsisIcon, FileDownIcon, FolderIcon, FolderOpenIcon, PlusIcon, RefreshCwIcon, SearchIcon, ServerIcon } from "@lucide/vue"
import { computed } from "vue"
import { useToast } from "@/composables/useToast"
import { useTreeDialogs } from "@/composables/useTreeDialogs"
import { useWorkspace } from "@/composables/useWorkspace"
import { exportSummaryText, importSummaryText } from "@/lib/markdown"
import { menuIcon } from "@/composables/useFileMenu"
import CreateDialog from "./CreateDialog.vue"
import DeleteDialog from "./DeleteDialog.vue"
import FileTree from "./FileTree.vue"
import RenameDialog from "./RenameDialog.vue"

/**
 * `overlay` 是窄屏（<900）下的形态：它不在布局里流动，而是一张盖在编辑区上的卡片。
 * 宽度因此不读桌面拖拽出来的那份偏好 —— 232px 在手机上正好卡掉半屏、露出多少正文
 * 全凭运气，所以按视口算。
 *
 * 两段：手机（<480）铺满，左右各留 10px；平板竖屏（480~899）仍是一张 280px 的卡片，
 * 右边露出来的那一列正文要读得下去。480 以下露出来的那条既读不了也点不到（点上去是
 * 关浮层），只是装饰，不如让给树。
 */
defineProps<{ width: number; overlay?: boolean }>()

const { query, rootName, hasRoot, root, scanning, fsHint, openRoot, refreshTree, importMarkdownInto, exportMarkdownTree, requestWebDav } = useWorkspace()
const { notify } = useToast()

/** 当前库在服务器上还是盘上。两条来源的「换一个」是不同的动作，菜单据此只露一条。 */
const isWebDav = computed(() => root.value?.kind === "webdav")

/**
 * 三个对话框的挂起目标住在 `useTreeDialogs`（模块作用域）—— 树上没有「导出全部」那一行，
 * 而编辑器标签的右键菜单也要能重命名 / 删除同一个文件，两处入口共用一份目标状态。
 */
const { createTarget, renameTarget, deleteTarget, closeCreate, closeRename, closeRemove } = useTreeDialogs()

/**
 * 头部那几颗按钮的逐颗调整。
 *
 * naive-ui 把主题值写进元素自己的内联变量（`--n-*` 那一批），**内联变量的优先级
 * 高于外层 class** —— 所以「悬停时字色转正文色」「圆角不是正圆」这类逐颗的调整只能也写成
 * 内联变量。全局默认（尺寸、字色、悬停底色）在 `lib/naive-theme.ts` 里给。
 *
 * 圆角档位跟「界面圆角」偏好走（ADR-0040），所以引用 `--rad-control` 而不是写死 4px；
 * `circle` 给的是正圆，我们要的是方块。
 */
const ICON_BUTTON =
  "--n-border-radius: var(--rad-control); --n-icon-size: 1rem; --n-text-color-hover: var(--color-foreground)"

/**
 * 搜索框。
 *
 * 框是外层那个圆角容器（底色 `muted`，聚焦时转 `muted-strong`），输入框自己透明无边框 ——
 * 所以「聚焦时那层底色」这个提示只有一个出处，不会出现框与底色各亮一次。
 */
const SEARCH_INPUT =
  "--n-height: 1.875rem; --n-border-radius: 0; --n-color: transparent; --n-color-focus: transparent; --n-border: 1px solid transparent; --n-border-hover: 1px solid transparent; --n-border-focus: 1px solid transparent; --n-box-shadow-focus: none; --n-padding-left: 0; --n-padding-right: 0"

/**
 * 搜索词。`n-input` 的 `update:value` 给的是 string，写回工作区那份 ref。
 *
 * 显式收窄而不是在模板里直接赋值 —— 模板里对 ref 赋值要靠编译器的解包规则，
 * 写成函数更直白。
 */
function setQuery(value: string) {
  query.value = value
}

/**
 * 根层的「新建」菜单：落在工作区根目录。每个文件夹行另有自己的 `+`，这一处是根层入口，
 * 也是空库时唯一的入口（此时树里一行都没有）。
 */
const createOptions: DropdownOption[] = [
  { key: "note", label: "新建笔记" },
  { key: "table", label: "新建数据表" },
  { key: "folder", label: "新建文件夹" },
  { type: "divider", key: "divider-import" },
  { key: "import", label: "从 Markdown 导入…" },
]

/**
 * 工作区级别的动作。根部在树上没有自己的行，所以「整批导出」只能挂在这里 ——
 * 文件夹级别的同款动作在文件夹行的菜单上。
 */
const moreOptions = computed<DropdownOption[]>(() => [
  isWebDav.value
    ? { key: "local", label: "换回本地目录…", icon: menuIcon(FolderOpenIcon) }
    : { key: "webdav", label: "连接 WebDAV…", icon: menuIcon(ServerIcon) },
  { type: "divider", key: "divider-export" },
  { key: "export-all", label: "导出整个工作区为 Markdown…", icon: menuIcon(FileDownIcon) },
])

/** 树的根层新建（父目录 = 工作区根，路径为空串）。空库时这里是唯一的入口。 */
function requestCreate(kind: CreateTarget["kind"]) {
  if (!hasRoot.value) return
  createTarget.value = { parentPath: "", kind }
}

/** 根层导入 Markdown：和根层新建一样落在工作区根目录。可以一次选多篇。 */
async function requestImport() {
  if (!hasRoot.value) return
  const summary = await importMarkdownInto("")
  if (summary === null) return
  notify(importSummaryText(summary), summary.failed.length > 0 ? "error" : "success")
}

/**
 * 整个工作区导出成 Markdown。
 *
 * 没有「导出全部」的节点可右键 —— 工作区根在树上没有自己的行，所以入口放在侧栏头部
 * 的 `⋯` 菜单里。文件夹级别的批量导出在文件树的文件夹菜单上（导出的是那一层的子树）。
 */
async function requestExport() {
  if (!hasRoot.value) return
  const summary = await exportMarkdownTree("")
  if (summary === null) return
  notify(exportSummaryText(summary), summary.failed.length > 0 ? "error" : "success")
}

/** 「新建」菜单里选了哪一项。 */
function onCreateSelect(key: string | number) {
  if (key === "import") {
    void requestImport()
    return
  }
  if (key !== "note" && key !== "table" && key !== "folder") return
  requestCreate(key)
}

/** 工作区级别的 `⋯` 菜单里选了哪一项。 */
function onMoreSelect(key: string | number) {
  if (key === "local") {
    openRoot()
    return
  }
  if (key === "webdav") {
    requestWebDav()
    return
  }
  if (key === "export-all") void requestExport()
}

/**
 * 悬停提示。
 *
 * 未选目录时要同时说清「点了会发生什么」和「这个平台能记住多少」；已选目录时只剩一个动作，
 * 再挂平台说明是多余信息 —— 那是每次都要重新选目录的人才需要知道的。
 */
const workspaceTip = computed(() =>
  hasRoot.value ? "点击更换目录" : `选择一个存放笔记的文件夹 · ${fsHint.value}`,
)
</script>

<template>
  <!-- `maxWidth` 兜住窄窗口：记下来的宽度可以到 420px，而窗口最小只有 720 ——
       不放这条的话，用户在宽窗口里把侧栏拖到最宽，之后把窗口缩小，编辑区就只剩一条。
       480px 是编辑区还读得下去的下限（正文 gutter 收缩之后的行宽）。
       浮层形态下宽度改按视口算（且带一段手机全宽，见上面的 prop 注释），阴影也跟着换一级 ——
       它盖在正文之上，是 pop 那一档。 -->
  <aside
    class="flex flex-none flex-col overflow-hidden rounded-block bg-card"
    :class="
      overlay
        ? 'w-[min(17.5rem,82vw)] max-[479px]:w-[calc(100vw-1.25rem)] shadow-pop'
        : 'shadow-block'
    "
    :style="overlay ? undefined : { width: `${width}px`, maxWidth: 'calc(100vw - 480px)' }"
  >
    <!-- 工作区行：当前根目录 + 新建 + 换目录 + 重扫。品牌名已经搬到窗口 chrome（ADR-0024），
         这一行就是侧栏的顶 —— 树是主角，不为了「有个头部」再占掉 42px。
         未选目录时这一行就是入口本身，不再额外塞一个「新建文件夹」之类的空按钮 ——
         点了没反应的按钮比没有更糟。换目录与刷新是两个动作，不能并进一个按钮：只想重读盘上
         内容的人不该被弹出的选目录对话框打断；刷新按钮也不能嵌进行按钮里，嵌套 button 非法
         且会误触换目录。 -->
    <div class="flex-none px-2.5 pt-2 pb-2">
      <div class="flex h-7 items-center gap-0.5">
        <!-- 这一颗是复合布局（图标 + 可截断的目录名 + 尾图标），naive-ui 的按钮把内容
             包在自己的 span 里，截断与两端对齐都不好控 —— 它仍是一颗原生按钮。 -->
        <n-tooltip :delay="0">
          <template #trigger>
            <button
              type="button"
              data-workspace-button
              class="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 text-12 transition-colors hover:bg-muted"
              :class="hasRoot ? 'text-muted-foreground' : 'font-medium text-foreground'"
              @click="openRoot"
            >
              <FolderOpenIcon class="size-3.5 shrink-0" />
              <span class="min-w-0 flex-1 truncate text-left">
                {{ scanning ? "正在读取…" : hasRoot ? rootName : "打开文件夹" }}
              </span>
              <FolderIcon v-if="hasRoot" class="size-3.5 shrink-0 opacity-45" />
            </button>
          </template>
          {{ workspaceTip }}
        </n-tooltip>
        <!-- 全局新建：落在工作区根目录。每个文件夹行另有自己的 `+`，这一处是根层入口，
             也是空库时唯一的入口（此时树里一行都没有）。没选目录时不给点 ——
             按下去不知道往哪儿建，禁用比报错好。 -->
        <n-dropdown v-if="hasRoot" trigger="click" :options="createOptions" placement="bottom-end" @select="onCreateSelect">
          <n-button
            quaternary
            circle
            size="tiny"
            :style="ICON_BUTTON"
            :native-focus-behavior="false"
            aria-label="新建"
          >
            <template #icon><PlusIcon class="size-4" /></template>
          </n-button>
        </n-dropdown>
        <n-tooltip v-if="hasRoot" :delay="0">
          <template #trigger>
            <n-button
              quaternary
              circle
              size="tiny"
              :style="ICON_BUTTON"
              :native-focus-behavior="false"
              :disabled="scanning"
              aria-label="刷新目录"
              @click="refreshTree"
            >
              <template #icon><RefreshCwIcon class="size-3.5" /></template>
            </n-button>
          </template>
          刷新目录
        </n-tooltip>
        <!-- 工作区级别的动作。根部在树上没有自己的行，所以「整批导出」只能挂在这里 ——
             文件夹级别的同款动作在文件夹行的菜单上。 -->
        <n-dropdown v-if="hasRoot" trigger="click" :options="moreOptions" placement="bottom-end" @select="onMoreSelect">
          <n-button
            quaternary
            circle
            size="tiny"
            :style="ICON_BUTTON"
            :native-focus-behavior="false"
            aria-label="更多操作"
          >
            <template #icon><EllipsisIcon class="size-3.5" /></template>
          </n-button>
        </n-dropdown>
      </div>
    </div>

    <div class="flex-none px-2.5 pb-2">
      <div
        class="flex h-[1.875rem] items-center gap-1.5 rounded-[10px] bg-muted px-2.5 transition-colors focus-within:bg-muted-strong"
      >
        <SearchIcon class="size-3.5 shrink-0 text-muted-foreground" />
        <n-input
          :value="query"
          placeholder="搜索笔记…"
          class="min-w-0 flex-1"
          :style="SEARCH_INPUT"
          @update:value="setQuery"
        />
      </div>
    </div>

    <FileTree
      @create="(parentPath, kind) => (createTarget = { parentPath, kind })"
      @rename="(path, kind) => (renameTarget = { path, kind })"
      @remove="(path, kind) => (deleteTarget = { path, kind })"
    />

    <CreateDialog :target="createTarget" @close="closeCreate" />
    <RenameDialog :target="renameTarget" @close="closeRename" />
    <DeleteDialog :target="deleteTarget" @close="closeRemove" />
  </aside>
</template>
