import type { DropdownOption } from "naive-ui"
import type { TreeTarget } from "@/types/workspace"
import type { Component } from "vue"
import { computed, h, ref } from "vue"
import {
  ArrowLeftToLineIcon,
  ArrowRightToLineIcon,
  ClipboardCopyIcon,
  CopyIcon,
  FileDownIcon,
  FolderOpenIcon,
  GlobeIcon,
  PencilIcon,
  TrashIcon,
  XIcon,
} from "@lucide/vue"
import { useToast } from "@/composables/useToast"
import { useTreeDialogs } from "@/composables/useTreeDialogs"
import { useWorkspace } from "@/composables/useWorkspace"
import { describeError } from "@/lib/errors"
import { exportSummaryText } from "@/lib/markdown"

/** 菜单针对的那个文件 / 文件夹。 */
export interface FileMenuTarget {
  /** 工作区路径（树行 id / 标签路径）。 */
  path: string
  kind: TreeTarget["kind"]
  /** 节点名。只有 HTML 判断要看扩展名，读它比拿路径再切一次稳。 */
  name: string
  /** 这份菜单是不是开在编辑器标签上（决定要不要多出「关闭其他 / 左侧 / 右侧」三条）。 */
  fromTab?: boolean
}

/**
 * 菜单挂在哪儿、给谁。
 *
 * 模块作用域的单例（与 `useTreeDialogs` 同一思路）：树行与标签都埋在很深的地方，
 * 而菜单本体只画一次 —— 它挂在应用根上（`FileContextMenu`），行与标签只负责
 * 「说清楚给谁、在哪儿」。菜单用 naive-ui 的 `n-dropdown`（手动触发），所以位置
 * 由我们自己给。
 */
const target = ref<FileMenuTarget | null>(null)
const show = ref(false)
const x = ref(0)
const y = ref(0)
/** 贴着触发物的那一端：树行菜单一律右对齐（贴着行的右缘），标签的右键从光标处往右展开。 */
const placement = ref<"bottom-start" | "bottom-end">("bottom-start")

export function useFileMenu() {
  /** 在给定位置弹出针对 `next` 的菜单。 */
  function open(next: FileMenuTarget, at: { x: number; y: number; placement?: "bottom-start" | "bottom-end" }): void {
    target.value = next
    x.value = at.x
    y.value = at.y
    placement.value = at.placement ?? "bottom-start"
    show.value = true
  }

  function close(): void {
    show.value = false
  }

  return { target, show, x, y, placement, open, close }
}

/**
 * 菜单项的图标。
 *
 * naive-ui 把图标放进固定宽的一列（`optionIconPrefixWidth`），所以这里只给尺寸，
 * 颜色由它自己的 token 走。
 */
export function menuIcon(component: Component) {
  return () => h(component, { class: "size-3.5" })
}

/**
 * 一个文件 / 文件夹的动作清单 —— 文件树行的 `⋯`、文件树行的右键菜单、编辑器标签的
 * 右键菜单**共用这一份**（ADR-0046）。三处各写一遍的话，改一个动作就得记着改三处，
 * 漏一处就是「同一个文件，右键和点 `⋯` 能做的事不一样」。
 *
 * 菜单本体是 naive-ui 的 `n-dropdown`：选项是一份数据（`DropdownOption[]`），
 * 动作由 `key` 分派回去。标签专有的那三条（「关闭其他 / 左侧 / 右侧」）排在文件那一套
 * 之前 —— 关标签是右键标签时最先想找的动作；左右邻居只有标签条知道，树上那一行没有。
 */
export function useFileMenuOptions() {
  const { target } = useFileMenu()
  const { fs, root, markdownOfNote, exportMarkdown, exportMarkdownTree, tabs, closeTabsBeside } = useWorkspace()
  const { notify } = useToast()
  const { requestRename, requestRemove } = useTreeDialogs()

  const current = computed(() => target.value)
  /** 桌面端才有磁盘路径与系统文件管理器，「复制路径 / 打开所在位置」据此显隐。 */
  const isDesktop = computed(() => root.value?.kind === "path")
  /** 只有 HTML 文件给「用浏览器打开」—— 其它扩展名的默认应用不一定是浏览器，菜单不撒谎。 */
  const isHtmlFile = computed(() => {
    const item = current.value
    return item !== null && item.kind !== "folder" && /\.html?$/i.test(item.name)
  })
  const isTab = computed(() => current.value?.fromTab === true)
  const tabIndex = computed(() => tabs.value.findIndex((tab) => tab.path === current.value?.path))
  /** 三条关闭动作开不开：左右两侧没有标签、或总共就开着一颗时，那一条无从下手。 */
  const canCloseOthers = computed(() => isTab.value && tabs.value.length > 1)
  const canCloseLeft = computed(() => isTab.value && tabIndex.value > 0)
  const canCloseRight = computed(() => isTab.value && tabIndex.value !== -1 && tabIndex.value < tabs.value.length - 1)

  const options = computed<DropdownOption[]>(() => {
    const item = current.value
    if (item === null) return []
    const list: DropdownOption[] = []
    if (isTab.value) {
      list.push(
        { key: "close-others", label: "关闭其他", icon: menuIcon(XIcon), disabled: !canCloseOthers.value },
        { key: "close-left", label: "关闭左侧", icon: menuIcon(ArrowLeftToLineIcon), disabled: !canCloseLeft.value },
        { key: "close-right", label: "关闭右侧", icon: menuIcon(ArrowRightToLineIcon), disabled: !canCloseRight.value },
        { type: "divider", key: "divider-tab" },
      )
    }
    if (item.kind === "folder") {
      if (isDesktop.value) {
        list.push(
          { key: "copy-path", label: "复制路径", icon: menuIcon(CopyIcon) },
          { key: "reveal", label: "打开所在位置", icon: menuIcon(FolderOpenIcon) },
          { type: "divider", key: "divider-desktop" },
        )
      }
      list.push(
        { key: "export-folder", label: "导出为 Markdown…", icon: menuIcon(FileDownIcon) },
        { type: "divider", key: "divider-rename" },
        { key: "rename", label: "重命名", icon: menuIcon(PencilIcon) },
        { key: "remove", label: "删除", icon: menuIcon(TrashIcon) },
      )
    } else {
      if (isDesktop.value) {
        list.push(
          { key: "copy-path", label: "复制路径", icon: menuIcon(CopyIcon) },
          { key: "reveal", label: "打开所在位置", icon: menuIcon(FolderOpenIcon) },
        )
        if (isHtmlFile.value) list.push({ key: "open-browser", label: "用浏览器打开", icon: menuIcon(GlobeIcon) })
        list.push({ type: "divider", key: "divider-desktop" })
      }
      if (isHtmlFile.value) {
        list.push({ key: "copy-markdown", label: "复制为 Markdown", icon: menuIcon(ClipboardCopyIcon) })
        list.push({ key: "export-file", label: "导出为 Markdown", icon: menuIcon(FileDownIcon) })
      }
      list.push(
        { key: "rename", label: "重命名", icon: menuIcon(PencilIcon) },
        { key: "remove", label: "删除", icon: menuIcon(TrashIcon) },
      )
    }
    return list
  })

  /**
   * 把这个节点的磁盘绝对路径放进剪贴板。
   *
   * 反馈走瞬态提示：菜单点完就关，行内无处显示 ✓，而剪贴板本身在系统里 ——
   * 不给一句「已复制」，用户只能靠再粘贴一次来确认。
   */
  async function copyPath(path: string): Promise<void> {
    const driver = fs.value
    const currentRoot = root.value
    if (driver === null || currentRoot === null) return
    const absolute = driver.absolutePath(currentRoot, path)
    if (absolute === null) return
    try {
      await navigator.clipboard.writeText(absolute)
    } catch (error) {
      // 剪贴板被拒（窗口无焦点、权限策略）时什么都没发生，菜单也已经关了 ——
      // 不说一声，用户会以为路径在剪贴板里。
      notify(`复制路径失败：${describeError(error)}`, "error")
      return
    }
    notify("路径已复制")
  }

  /** 在系统文件管理器里定位这个节点（选中呈现，不打开内容）。 */
  async function revealInFileManager(path: string): Promise<void> {
    const driver = fs.value
    const currentRoot = root.value
    if (driver === null || currentRoot === null) return
    await driver.revealInFileManager(currentRoot, path)
  }

  /** 用系统默认浏览器打开这个 HTML 文件（显式走浏览器，不交给 `.html` 的默认应用）。 */
  async function openInBrowser(path: string): Promise<void> {
    const driver = fs.value
    const currentRoot = root.value
    if (driver === null || currentRoot === null) return
    await driver.openInBrowser(currentRoot, path)
  }

  /**
   * 把这个文件夹（含子文件夹）整批导出成 Markdown。
   *
   * 与单篇导出不同，这里选的是**目标文件夹**而不是文件名：一篇一个「另存为」没人受得了。
   * 目录结构照搬，所以同名笔记各在各的层级里。
   */
  async function exportFolderAsMarkdown(path: string): Promise<void> {
    const summary = await exportMarkdownTree(path)
    if (summary === null) return
    notify(exportSummaryText(summary), summary.failed.length > 0 ? "error" : "success")
  }

  /** 三条关闭动作共用一次跳转：给哪一侧，就把锚点交给工作区那一份实现。 */
  async function closeBeside(side: "left" | "right" | "others"): Promise<void> {
    const item = current.value
    if (item === null) return
    await closeTabsBeside(item.path, side)
  }

  /**
   * 把这篇笔记的 Markdown 文本放进剪贴板。
   *
   * 转换与「导出为 Markdown」同一份口径（`markdownOfNote`），只是不出系统对话框 ——
   * 菜单点完就关，想贴到别处时先落剪贴板最快。读不出来时那边已经写了 `fsError`。
   */
  async function copyAsMarkdown(path: string): Promise<void> {
    const markdown = await markdownOfNote(path)
    if (markdown === null) return
    try {
      await navigator.clipboard.writeText(markdown)
    } catch (error) {
      // 剪贴板被拒（窗口无焦点、权限策略）时什么都没发生，菜单也已经关了 —— 不说一声，
      // 用户会以为 Markdown 在剪贴板里。
      notify(`复制为 Markdown 失败：${describeError(error)}`, "error")
      return
    }
    notify("已复制为 Markdown")
  }

  /** 选中某一项之后做什么。菜单已经关掉了，所以这里可以放心地做慢动作。 */
  async function run(key: string): Promise<void> {
    const item = current.value
    if (item === null) return
    switch (key) {
      case "close-others":
        await closeBeside("others")
        return
      case "close-left":
        await closeBeside("left")
        return
      case "close-right":
        await closeBeside("right")
        return
      case "copy-path":
        await copyPath(item.path)
        return
      case "reveal":
        await revealInFileManager(item.path)
        return
      case "open-browser":
        await openInBrowser(item.path)
        return
      case "copy-markdown":
        await copyAsMarkdown(item.path)
        return
      case "export-folder":
        await exportFolderAsMarkdown(item.path)
        return
      case "export-file": {
        // 把这篇笔记导出成 Markdown；取消（`false`）不提示。
        if (await exportMarkdown(item.path)) notify("已导出为 Markdown")
        return
      }
      case "rename":
        requestRename(item.path, item.kind)
        return
      case "remove":
        requestRemove(item.path, item.kind)
        return
    }
  }

  return { options, run }
}
