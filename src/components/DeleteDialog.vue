<script setup lang="ts">
import type { TreeTarget } from "@/types/workspace"
import { computed } from "vue"
import { useWorkspace } from "@/composables/useWorkspace"
import { fileName, isUnder } from "@/lib/paths"

/**
 * 删除确认框。
 *
 * 删除是不可逆的盘上操作，且没有回收站 —— 确认框是唯一的拦截点。两类追加说明：
 * 文件夹要说「连同全部内容」；受影响的打开标签里有脏的，要说未保存的修改会一并丢弃。
 * 有未落盘改动的**数据表**不在这里警告 —— 那种情况 `deleteFile` 会直接拒绝（改动若
 * 放行，之后任何一次保存都可能把删掉的文件写回来）。
 */
const props = defineProps<{
  /** 待删除的目标。null 表示对话框关着。 */
  target: TreeTarget | null
}>()

const emit = defineEmits<{ close: [] }>()

const { tabs, deleteFile, tabHasUnsaved } = useWorkspace()

const isFolder = computed(() => props.target?.kind === "folder")

/** 目标（或其之下）有没有开着且未保存的标签 —— 有就必须先说清楚。 */
const hasDirtyTabs = computed(() => {
  const target = props.target
  if (target === null) return false
  return tabs.value.some((tab) => tabHasUnsaved(tab) && isUnder(tab.path, target.path))
})

async function confirm() {
  const target = props.target
  if (target === null) return
  const ok = await deleteFile(target.path)
  if (ok) emit("close")
}
</script>

<template>
  <n-modal
    preset="dialog"
    :show="target !== null"
    :title="target === null ? '删除' : `删除「${fileName(target.path)}」`"
    :closable="false"
    :mask-closable="false"
    :close-on-esc="false"
    style="max-width: 24rem"
    @update:show="(value: boolean) => { if (!value) emit('close') }"
  >
    <p class="text-12 text-muted-foreground">
      {{ isFolder ? "文件夹及其全部内容将从磁盘删除，此操作不可恢复。" : "文件将从磁盘删除，此操作不可恢复。" }}
      <span v-if="hasDirtyTabs">其中打开的标签有未保存的修改，将一并丢弃。</span>
    </p>
    <template #action>
      <div class="flex justify-end gap-2">
        <n-button quaternary @click="emit('close')">取消</n-button>
        <!-- 不跟着对话框一起关：删除失败（脏数据表被拦）时要让人能重试。 -->
        <n-button type="error" @click="confirm">删除</n-button>
      </div>
    </template>
  </n-modal>
</template>
