import type { Ref } from "vue"
import { ref, watch } from "vue"

/**
 * 表内横向滚动条吸底：表底超出笔记视口时，横向滚动条钉在笔记底部；表底回到视口内时落回表尾。
 *
 * 靠外层普通容器 + `position: sticky; bottom: …` 实现（不去 JS 算 fixed 坐标）。表容器自身
 * 的原生横向滚动条隐藏（挂 `tab-scrollbar`），统一用这条代理条，避免表底露出双滚动条；
 * 两侧 `scrollLeft` 互相同步，占位层宽度对齐 `scrollWidth`。
 */
export function useTableStickyScrollbar(
  scrollerEl: Ref<HTMLElement | null>,
  barEl: Ref<HTMLElement | null>,
) {
  const barWidth = ref(0)
  const hasOverflow = ref(false)

  watch([scrollerEl, barEl], ([table, bar], _prev, onCleanup) => {
    if (table === null || bar === null) return

    const onTableScroll = () => {
      if (bar.scrollLeft !== table.scrollLeft) bar.scrollLeft = table.scrollLeft
    }
    const onBarScroll = () => {
      if (table.scrollLeft !== bar.scrollLeft) table.scrollLeft = bar.scrollLeft
    }
    const measure = () => {
      barWidth.value = table.scrollWidth
      hasOverflow.value = table.scrollWidth > table.clientWidth + 1
    }

    table.addEventListener("scroll", onTableScroll, { passive: true })
    bar.addEventListener("scroll", onBarScroll, { passive: true })
    const observer = new ResizeObserver(measure)
    observer.observe(table)
    if (table.firstElementChild !== null) observer.observe(table.firstElementChild)
    measure()

    onCleanup(() => {
      table.removeEventListener("scroll", onTableScroll)
      bar.removeEventListener("scroll", onBarScroll)
      observer.disconnect()
    })
  }, { immediate: true })

  return { barWidth, hasOverflow }
}
