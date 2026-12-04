<script setup lang="ts">
import { computed } from "vue"
import { injectContextMenuRootContext } from "reka-ui"
import { ContextMenuContent } from "@/components/ui/context-menu"
import { menuAnchor } from "@/lib/floating"

/**
 * 文件菜单的浮层：位置钉在那个文件上，不跟着鼠标走（ADR-0061）。
 *
 * reka 的右键菜单默认贴着鼠标落点弹出 —— 同一个文件，右键落在行首还是行尾，菜单就在
 * 两个地方。这里把锚点换成触发元素（树行 / 标签）本身：菜单的位置由文件决定，鼠标只
 * 负责「叫醒」它。
 *
 * 触发元素从 reka 的 root 上下文里取（`triggerElement` 就是那个 trigger 渲染出来的
 * 元素），所以树行与标签共用这一份壳，不必各自再算一遍位置。
 */
const root = injectContextMenuRootContext()

const anchor = computed(() => {
  const trigger = root.triggerElement.value
  if (trigger === undefined) return undefined
  return menuAnchor(trigger)
})
</script>

<template>
  <ContextMenuContent :reference="anchor">
    <slot />
  </ContextMenuContent>
</template>
