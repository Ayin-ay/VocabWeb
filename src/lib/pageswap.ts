import { useRef } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'

/** 松手要翻页的最小横向位移 */
export const SWIPE_MIN = 56
/** 鼠标那一笔的横纵比：桌面拖一下会选中卡片文字，所以鼠标只吃抬起那一下 */
export const SWIPE_RATIO = 1.6
/** 手指走出这几像素先定方向：横向就立刻跟手，纵向这一笔就不再管 */
export const AXIS_LOCK = 8
/** 已经到头那一页的跟手折扣，抬手照旧回弹 */
export const RUBBER = 0.35

export const isSwap = (dx: number, dy: number) =>
  Math.abs(dx) > SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * SWIPE_RATIO

/**
 * 轨道那道位移。百分比照的是轨道自己的宽度，而轨道就是一屏——所以一格＝100%＝整屏。
 * 抽成函数是为了让无浏览器的自检能测到界面上真正写进 DOM 的那串值，而不是另算一遍。
 */
export const trackTransform = (page: number, dx = 0) =>
  `translate3d(calc(${-page * 100}% + ${dx}px), 0, 0)`

interface Stroke {
  x: number
  y: number
  id: number
  mouse: boolean
  claimed: boolean
  dead: boolean
  dx: number
}

/**
 * 首页三页之间的左右滑动：按住就走，轨道跟着手指逐像素移，不再等攒够阈值才开始动。
 * 位移是直接写进轨道元素的 style 的——拖动期间一次 React 重渲染都不发生，
 * 卡片里那些 2048 盘、本周柱、下一个词才不会跟着手指抖。翻页只在松手那一下改页号。
 */
export function usePageSwap(
  track: RefObject<HTMLDivElement | null>,
  count: number,
  page: number,
  onPage: (next: number) => void
) {
  const stroke = useRef<Stroke | null>(null)

  const el = () => track.current

  /** 松手回到当前这一页：交还给 CSS 那段 300ms 过渡 */
  const restore = () => {
    const t = el()
    if (!t) return
    t.style.transition = ''
    t.style.transform = trackTransform(page)
  }

  const commit = (dx: number) => {
    const t = el()
    // 交还给 CSS 那段 300ms：React 只管 transform，transition 是这里写上去的，不清掉就一直是 none
    if (t) t.style.transition = ''
    const next = dx < 0 ? page + 1 : page - 1
    if (next >= 0 && next < count) onPage(next)
    else restore()
  }

  return {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (count < 2) return
      stroke.current = {
        x: e.clientX,
        y: e.clientY,
        id: e.pointerId,
        mouse: e.pointerType === 'mouse',
        claimed: false,
        dead: false,
        dx: 0
      }
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => {
      const s = stroke.current
      if (!s || e.pointerId !== s.id || s.dead) return
      const dx = e.clientX - s.x
      const dy = e.clientY - s.y
      if (s.mouse) {
        s.dx = dx
        return
      }
      if (!s.claimed) {
        // 先动的是竖的：这一笔就此放弃，不许抢纵向滚页面
        if (Math.abs(dy) > AXIS_LOCK && Math.abs(dy) >= Math.abs(dx)) {
          s.dead = true
          return
        }
        if (Math.abs(dx) <= AXIS_LOCK || Math.abs(dx) <= Math.abs(dy)) return
        s.claimed = true
      }
      s.dx = dx
      const room = dx < 0 ? count - 1 - page : page
      const t = el()
      if (!t) return
      t.style.transition = 'none'
      t.style.transform = trackTransform(page, room > 0 ? dx : Math.round(dx * RUBBER))
    },
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => {
      const s = stroke.current
      stroke.current = null
      if (!s || e.pointerId !== s.id) return
      if (s.mouse) {
        // 鼠标不吃跟手，抬起那一下按总位移判——按下直接抬手也算一笔拖动
        const dx = e.clientX - s.x
        if (isSwap(dx, e.clientY - s.y)) commit(dx)
        return
      }
      if (!s.claimed) return
      if (Math.abs(s.dx) < SWIPE_MIN) restore()
      else commit(s.dx)
    },
    onPointerCancel: () => {
      const moved = stroke.current?.claimed
      stroke.current = null
      if (moved) restore()
    }
  }
}
