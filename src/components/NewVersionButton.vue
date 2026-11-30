<script setup lang="ts">
import { ArrowUpRightIcon } from "@lucide/vue"
import { useUpdateCheck } from "@/composables/useUpdateCheck"

/**
 * 「新版本」提示。有更新才渲染 —— chrome 上不养一颗常亮的按钮，那会让人每次开机
 * 都去点一次不会有结果的东西。
 *
 * 用文字而不是图标：它说的是「有新东西可以拿」，这件事和撤销、重做、设置那几颗
 * 按钮不是一类，图标讲不清楚。品牌色是唯一的强调手段，块与按钮的形态跟旁边保持一致。
 *
 * 点击直接把那个 release 的页面交给系统浏览器 —— 应用内不下载、不安装。
 */
const { latest, open } = useUpdateCheck()

/**
 * 品牌色的一颗按钮。naive-ui 的 quaternary 悬停底是中性灰，这里逐颗换成品牌色的淡底 ——
 * 内联变量压得住主题给的默认（见 `lib/naive-theme.ts` 里关于内联变量的那段）。
 */
const STYLE =
  "--n-text-color: var(--color-brand); --n-text-color-hover: var(--color-brand); --n-color-hover: color-mix(in srgb, var(--color-brand) 12%, transparent)"
</script>

<template>
  <n-tooltip v-if="latest !== null" :delay="0" placement="bottom">
    <template #trigger>
      <n-button
        quaternary
        size="tiny"
        icon-placement="right"
        :style="STYLE"
        :native-focus-behavior="false"
        :aria-label="`新版本 ${latest.version}，打开下载页面`"
        @click="open"
      >
        新版本
        <template #icon><ArrowUpRightIcon class="size-3" /></template>
      </n-button>
    </template>
    v{{ latest.version }} 已发布 · 打开下载页面
  </n-tooltip>
</template>
