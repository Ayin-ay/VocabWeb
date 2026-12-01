import { useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'

/** 判定为「一次滑动」的最小横向位移与横纵比，跟判定卡那条同一套 */
export const SWIPE_MIN = 56
export const SWIPE_RATIO = 1.6

export const isSwap = (dx: number, dy: number) =>
  Math.abs(dx) > SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * SWIPE_RATIO

/**
 * 轨道那道位移：页号 + 手指实时位移 → transform 字符串。
 * 抽成函数是为了让无浏览器的自检能测到界面上真正用的那串值，而不是另算一遍。
 * 百分比照的是轨道自己的宽度，而轨道就是一屏——所以一格就是一屏，不许再除以页数。
 */
export const trackTransform = (page: number, dx: number) =>
  `translate3d(calc(${-page * 100}% + ${dx}px), 0, 0)`

/**
 * 首页两页之间的左右滑动。手指没抬起时把位移实时交回调用方，让轨道跟手；
 * 鼠标只吃抬起那一下——不然在桌面拖一下会把卡片文字选中。
 * 竖着滚页面时不抢手势：横向没能压倒纵向之前，一律当没发生。
 */
export function usePageSwap(
  count: number,
  page: number,
  onPage: (next: number) => void,
  onDrag: (dx: number) => void
) {
  const start = useRef<{ x: number; y: number; id: number; mouse: boolean } | null>(null)
  const moved = useRef(0)

  const drop = () => {
    start.current = null
    if (moved.current) {
      moved.current = 0
      onDrag(0)
    }
  }

  return {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (count < 2) return
      start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, mouse: e.pointerType === 'mouse' }
      moved.current = 0
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => {
      const s = start.current
      if (!s || s.mouse || e.pointerId !== s.id) return
      const dx = e.clientX - s.x
      if (!moved.current && !isSwap(dx, e.clientY - s.y)) return
      // 已经到头那一页不许硬拉出去：只给三成跟手感，抬手照旧回弹
      const room = dx < 0 ? count - 1 - page : page
      moved.current = dx
      onDrag(room > 0 ? dx : Math.round(dx * 0.35))
    },
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => {
      const s = start.current
      const dx = moved.current
      drop()
      if (!s || e.pointerId !== s.id) return
      const total = s.mouse ? e.clientX - s.x : dx
      if (!isSwap(total, e.clientY - s.y)) return
      const next = total < 0 ? page + 1 : page - 1
      if (next >= 0 && next < count) onPage(next)
    },
    onPointerCancel: drop
  }
}
