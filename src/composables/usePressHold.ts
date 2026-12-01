import { onBeforeUnmount, ref } from "vue"
import { LONG_PRESS_MS } from "@/lib/touch"

/** 手指移动超过这个距离就当「不是按住」—— 滚动列表时不该一路留着按压底色。 */
const MOVE_TOLERANCE = 8

export interface PressHoldOptions {
  /**
   * 按住到点（长按）时调用一次，参数是按下的位置。
   *
   * 触摸端的菜单由它弹出 —— 右键菜单组件只认鼠标右键，长按那一路得自己算（ADR-0049）。
   */
  onLongPress?: (x: number, y: number) => void
  /** 到点时长，默认 `LONG_PRESS_MS`（与样式里那圈蓄力过渡同一个数）。 */
  delay?: number
}

/**
 * 按住不放的视觉状态，外加长按到点的时机。
 *
 * 不用 CSS 的 `:active`：触摸端它靠不住。Chrome 在可滚动容器里要等到确认这不是滚动手势
 * 才给 `:active`，实测在树行上按住整整 580ms，`matches(":active")` 全程是 false，底色
 * 一动不动；iOS Safari 另外还要求元素自己挂着 touch 监听。长按本来就是我们自己的交互，
 * 按压态也自己算。
 *
 * 计时也在自己手里：菜单换成 naive-ui 的 `n-dropdown` 之后没有「按多久弹菜单」这个概念，
 * 到点弹菜单由这里的定时器决定（时长仍是 `LONG_PRESS_MS`，与样式表里那圈蓄力过渡同点）。
 * 指针设备不参与：鼠标那边有 `hover:` 那一层，再叠一层按压反而让点击显得拖泥带水。
 */
export function usePressHold(options: PressHoldOptions = {}) {
  const pressed = ref(false)
  /**
   * 本次按压已经到过点 —— 随后的 click 是长按的余波，不该当成「点了一下」。
   *
   * 菜单弹出后手指抬起，浏览器仍可能补一个 click；不拦就会顺手打开那一行。
   */
  const longPressed = ref(false)
  let origin: { x: number; y: number } | null = null
  let timer: number | null = null

  function clearTimer() {
    if (timer === null) return
    window.clearTimeout(timer)
    timer = null
  }

  function down(event: PointerEvent) {
    if (event.pointerType === "mouse") return
    origin = { x: event.clientX, y: event.clientY }
    pressed.value = true
    longPressed.value = false
    clearTimer()
    timer = window.setTimeout(() => {
      timer = null
      if (origin === null) return
      longPressed.value = true
      options.onLongPress?.(origin.x, origin.y)
    }, options.delay ?? LONG_PRESS_MS)
  }

  function move(event: PointerEvent) {
    if (origin === null) return
    if (Math.abs(event.clientX - origin.x) > MOVE_TOLERANCE || Math.abs(event.clientY - origin.y) > MOVE_TOLERANCE) {
      release()
    }
  }

  function release() {
    clearTimer()
    origin = null
    pressed.value = false
  }

  onBeforeUnmount(release)

  return { pressed, longPressed, down, move, release }
}
