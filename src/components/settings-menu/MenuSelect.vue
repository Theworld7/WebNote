<script setup lang="ts">
import type { HTMLAttributes } from "vue"
import { computed } from "vue"
import { cn } from "@/lib/utils"

/**
 * 设置菜单里的下拉控件。
 *
 * 选项一律以 `{ value, label }` 的数组进来 —— 列名、月份、枚举都由调用方映射好，
 * 控件只管画。`emptyLabel` 是那第一项「未设置 / 不分组 / 不限」：值恒为空串，
 * 因为块字段的缺省表示就是空串。
 *
 * 写回只走 `update:modelValue`，事件里已经是字符串 —— 原来每个调用点各自
 * `(event.target as HTMLSelectElement)`，取一次值断言一次。
 *
 * **本体是 naive-ui 的 `n-select`**（ADR-0064）：原生 `<select>` 的弹层由系统画，
 * 项目只能靠元素底色与 `option` 的显式色去迁就它（ADR-0020）。这一层换成
 * `n-select` 之后，弹层也是应用自己的 DOM —— 颜色、圆角、层级都走同一套 token。
 */
const props = withDefaults(
  defineProps<{
    modelValue: string
    options: readonly { value: string; label: string }[]
    /** 第一项「未选」的文案。不给就不加这一项。 */
    emptyLabel?: string
    /** 禁用（比如排序方向那支在没选排序列时）。 */
    disabled?: boolean
    class?: HTMLAttributes["class"]
  }>(),
  { emptyLabel: undefined, disabled: false, class: undefined },
)

const emit = defineEmits<{ (event: "update:modelValue", value: string): void }>()

/** 「未选」那支恒是空串。 */
const items = computed(() => [
  ...(props.emptyLabel !== undefined ? [{ label: props.emptyLabel, value: "" }] : []),
  ...props.options.map((option) => ({ label: option.label, value: option.value })),
])
</script>

<template>
  <!--
    调用方的宽度 / flex 类挂在包装 div 上而不是 `n-select` 根上：naive 给 `.n-select` 写的
    `width: 100%` 在运行时后注入样式表，与 `w-[3.875rem]` 同优先级却排在后面，直接挂在根上会压掉定宽。
    包装层拿定宽，内层 `n-select` 恒 `w-full` 填满包装层。
  -->
  <div :class="cn('w-full', props.class)">
    <n-select
      size="small"
      class="w-full"
      :value="props.modelValue"
      :options="items"
      :disabled="props.disabled"
      :consistent-menu-width="false"
      @update:value="(value: string) => emit('update:modelValue', value)"
    />
  </div>
</template>
