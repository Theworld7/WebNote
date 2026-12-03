<script setup lang="ts">
import { computed } from "vue"

/**
 * 块内对话框 —— naive-ui 的 `n-modal`（卡片形态）的一层薄封装（ADR-0064）。
 *
 * **为什么自己包一层**：块内共有八处对话框 —— 书签的编辑与删除、歌单的加歌与新建、
 * 画册的选表、密码本的配置图标、数据表与账目的删行确认。它们共用一副骨架：标题、
 * 下面一句说明、内容区、底部一条分隔线上的按钮组。骨架只此一份，各处只声明自己
 * 的标题、宽度与按钮。
 *
 * **为什么不用 `preset="dialog"`**：那个预设自带标题栏与确认/取消按钮，位置与文案都由
 * naive-ui 定；本项目这几处的按钮有主次、有禁用、有「删除」那一档红，且对话框正文
 * 常常要滚动（表单可能很长）。卡片形态 + 自绘 footer 才是这些框本来的样子。
 *
 * **Card 的内边距归零**：内容区与按钮组都由下面两段自绘，Card 自己只留外壳
 * （面、描边、圆角、阴影）—— 见 `lib/naive-theme.ts` 里的 `Card` 覆盖。
 *
 * **Esc 照旧能关**：naive-ui 的 Esc 收在文档上，与焦点在容器里还是在输入框里无关。
 */
const props = withDefaults(
  defineProps<{
    /** 是否打开。 */
    open: boolean
    /** 标题。空串表示这一处不要标题。 */
    title?: string
    /** 标题下面那句说明。空串表示不��。 */
    description?: string
    /** 宽度，单位 rem（ADR-0043：尺寸走 rem）。 */
    width?: number
    /** 点遮罩是否关闭。默认否 —— 删行确认框不该被误点关掉。 */
    maskClosable?: boolean
  }>(),
  { title: "", description: "", width: 24, maskClosable: false },
)

const emit = defineEmits<{ (event: "update:open", value: boolean): void }>()

/**
 * 宽度上限写 rem，另留一档「窄屏不撑破」：`max-width: 100vw - 2rem`。
 * 那是视口尺寸不是固定尺寸，所以用 calc 而不是 rem 换算。
 */
const style = computed(() => ({ maxWidth: `min(${props.width}rem, calc(100vw - 2rem))` }))
</script>

<template>
  <n-modal
    preset="card"
    :show="props.open"
    :mask-closable="props.maskClosable"
    :close-on-esc="true"
    :style="style"
    @update:show="(value: boolean) => emit('update:open', value)"
  >
    <div class="flex flex-col gap-3 p-5">
      <div v-if="props.title !== '' || props.description !== ''">
        <p class="text-14 font-semibold">{{ props.title }}</p>
        <p v-if="props.description !== ''" class="mt-1 text-12 text-muted-foreground">
          {{ props.description }}
        </p>
      </div>
      <slot />
    </div>
    <template #footer>
      <div class="flex justify-end gap-2 border-t border-line px-5 py-3">
        <slot name="action" />
      </div>
    </template>
  </n-modal>
</template>
