/**
 * Naive UI 的全局组件声明。
 *
 * 真源是 naive-ui 自己的导出表：这里不手抄组件清单，而是用映射类型从
 * `typeof import("naive-ui")` 里挑出 `N` 开头的那些，逐个登记进 Vue 的
 * `GlobalComponents` —— 模板里写 `<n-button>` 就能拿到 NButton 的属性类型。
 *
 * 为什么不用 unplugin-vue-components 生成的 `components.d.ts`：那份声明是**构建时**
 * 写的，只收录「这一轮构建里真正用到的组件」。于是新引入一个组件时，第一次类型检查
 * 看不到它的属性（要等构建跑完补上声明），第二次才查得到。声明从导出表现推则没有这个差。
 */
type NaiveGlobalComponents = {
  [K in keyof typeof import("naive-ui") as K extends `N${string}` ? K : never]: (typeof import("naive-ui"))[K]
}

declare module "vue" {
  export interface GlobalComponents extends NaiveGlobalComponents {}
}

// 这个文件要是个模块，`declare module "vue"` 才是「给 vue 加成员」而不是「另起一个 vue 模块」。
export {}
