<script setup lang="ts">
import { useFileMenu, useFileMenuOptions } from "@/composables/useFileMenu"

/**
 * 文件菜单本体 —— 一处 naive-ui 的 `n-dropdown`，两处入口共用：
 *
 * - 文件树行的 `⋯`（贴着按钮右缘弹）；
 * - 文件树行与编辑器标签的右键（树行贴着行的右缘弹，标签仍从光标处弹）。
 *
 * **手动触发**（`trigger="manual"`）：位置由我们自己给（`useFileMenu` 里的 x / y），
 * 所以「贴着哪一行」与「从光标处」这两种落位都能用同一份菜单。选中、点外面、
 * 按 Esc 都收起 —— 前两件由 `n-dropdown` 通知，最后一件它自己处理。
 *
 * 挂在应用根上（`App.vue`）而不是侧栏里：侧栏可以收起，而标签的右键菜单照样要能用。
 */
const { show, x, y, placement, close } = useFileMenu()
const { options, run } = useFileMenuOptions()

/** 选中即关：手动触发的下拉不会自己收起，选完这一项就该消失。 */
function select(key: string | number) {
  close()
  void run(String(key))
}
</script>

<template>
  <n-dropdown
    trigger="manual"
    :show="show"
    :x="x"
    :y="y"
    :placement="placement"
    :options="options"
    :flip="true"
    :on-clickoutside="close"
    @update:show="close"
    @select="select"
  />
</template>
