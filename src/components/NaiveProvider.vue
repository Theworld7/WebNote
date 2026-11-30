<script setup lang="ts">
import { computed } from "vue"
import { useTheme } from "@/composables/useTheme"
import { naiveThemeOverrides } from "@/lib/naive-theme"

/**
 * Naive UI 的那层壳：主题、字体栈与语言包都从这里进（ADR-0061）。
 *
 * **挂一次，全应用生效** —— naive-ui 的主题是 provide 下来的，组件自己 inject；
 * 每块区域各挂一份会出现「这块是深色、那块是浅色」的分裂，所以这里只此一处。
 *
 * 三件事在这里定下来：
 *
 * 1. **基底主题跟着应用外观走**：浅色 / 深色两套由 `useTheme()` 推出来（那才是界面
 *    外观的真源）。token 本身不需要跟着变 —— 覆盖里写的都是 `var(--token)`，深浅由
 *    CSS 解析（见 `lib/naive-theme.ts`）。基底主题只管 naive-ui 自己派生的那些量。
 * 2. **字体栈用我们的**：naive-ui 自带一套，全项目只有一份字体栈（ADR-0027）。
 * 3. **不挂 naive-ui 的全局样式**（`preflight-style-disabled`）：那份样式会改写
 *    `body` 的字号、字体与行高，而本项目的 `body` 由 `style.css` 管着（根字号跟着
 *    「基础字号」偏好缩放）。让 naive-ui 改写它等于把排版规格劈成两半。
 *
 * `abstract` 让它不套任何元素 —— 否则应用根节点外面会多一层 `div`。
 */
const { theme } = useTheme()

/** naive-ui 的基底主题。深浅之外的一切都在覆盖里，不在这里。 */
const naiveTheme = computed(() => (theme.value === "dark" ? darkTheme : lightTheme))

/**
 * 语言包。自动引入只作用于 **script**（`unplugin-auto-import` 往脚本里插 import），
 * 模板里要用它得先在脚本里落到一个变量上。
 */
const locale = zhCN
</script>

<template>
  <n-config-provider
    abstract
    preflight-style-disabled
    :theme="naiveTheme"
    :theme-overrides="naiveThemeOverrides"
    :locale="locale"
  >
    <slot />
  </n-config-provider>
</template>
