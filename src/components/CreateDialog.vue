<script setup lang="ts">
import type { CreateTarget } from "@/types/workspace"
import { computed, nextTick, ref, watch } from "vue"
import { useWorkspace } from "@/composables/useWorkspace"

/**
 * 新建命名对话框。
 *
 * 名字一次性问清、确认后才碰磁盘 —— 行内输入需要往树里塞一个与 `FileNode` 平行的
 * 临时节点，是这份代码里最大的复杂度增量，而这里两条路径都不必碰树。
 *
 * 失败**不关闭**：冲突与非法名字都只在盘上检查得出来（`exists`），关掉对话框等于让
 * 用户重开一次、重新输一遍。
 *
 * 对话框本体是 naive-ui 的 `n-modal`（卡片形态）。Esc 不关它 —— 名字输到一半被 Esc
 * 弄没了，比多按一次「取消」更气人。
 */
const props = defineProps<{
  /** 待新建项的目标。null 表示对话框关着。 */
  target: CreateTarget | null
}>()

const emit = defineEmits<{ close: [] }>()

const { createNoteIn, createFolderIn, createTableIn } = useWorkspace()

const name = ref("")

/** 标题与占位符都跟着 kind 走 —— 三处各写一套三元就是漂移的开始。 */
const title = computed(() => {
  const kind = props.target?.kind
  if (kind === "folder") return "新建文件夹"
  if (kind === "table") return "新建数据表"
  return "新建笔记"
})

const placeholder = computed(() => {
  const kind = props.target?.kind
  if (kind === "folder") return "文件夹名"
  if (kind === "table") return "数据表名（不必写 .tbl）"
  return "笔记名（不必写 .html）"
})

/** 位置说明：父目录为空串就是工作区根目录。 */
const where = computed(() => (props.target?.parentPath === "" ? "位置：工作区根目录" : `位置：${props.target?.parentPath}`))

watch(
  () => props.target,
  async (target) => {
    if (target === null) return
    name.value = ""
    await nextTick()
  },
)

/** 确认。成功才关 —— 失败时 `createInto` 已经把原因写进 `fsError`，对话框留着让人改。 */
async function confirm() {
  const target = props.target
  if (target === null) return
  const ok = target.kind === "folder"
    ? await createFolderIn(target.parentPath, name.value)
    : target.kind === "table"
      ? await createTableIn(target.parentPath, name.value)
      : await createNoteIn(target.parentPath, name.value)
  if (ok) emit("close")
}
</script>

<template>
  <n-modal
    preset="dialog"
    :show="target !== null"
    :title="title"
    :closable="false"
    :mask-closable="false"
    :close-on-esc="false"
    style="max-width: 24rem"
    @update:show="(value: boolean) => { if (!value) emit('close') }"
  >
    <p class="mb-3 text-12 text-muted-foreground">{{ where }}</p>
    <n-input
      v-model:value="name"
      :placeholder="placeholder"
      :style="'--n-height: 2rem'"
      @keydown.enter.prevent="confirm"
    />
    <template #action>
      <div class="flex justify-end gap-2">
        <n-button quaternary @click="emit('close')">取消</n-button>
        <n-button type="primary" @click="confirm">创建</n-button>
      </div>
    </template>
  </n-modal>
</template>
