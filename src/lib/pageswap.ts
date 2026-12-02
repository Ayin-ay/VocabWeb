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
/** 松手补间的时长上下限（ms）：按手指当时的速度和剩下的距离算，夹在这两个数之间 */
export const SETTLE_MIN = 130
export const SETTLE_MAX = 320
/** 补间曲线，与 styles.css 里 .home-track 那条保持一致 */
export const EASE = 'cubic-bezier(0.22, 0.61, 0.36, 1)'
/** 曲线起步比匀速快，补间时长乘以它才不会看着比手指冲；取的是这条 bezier 在起点附近的斜率折算 */
export const EASE_FACTOR = 1.3

export const isSwap = (dx: number, dy: number) =>
  Math.abs(dx) > SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * SWIPE_RATIO

/**
 * 轨道那道位移。百分比照的是轨道自己的宽度，而轨道就是一屏——所以一格＝100%＝整屏。
 * 抽成函数是为了让无浏览器的自检能测到界面上真正写进 DOM 的那串值，而不是另算一遍。
 */
export const trackTransform = (page: number, dx = 0) =>
  `translate3d(calc(${-page * 100}% + ${dx}px), 0, 0)`

/**
 * 剩下这段路该补多久。拿不到布局宽度或速度（无浏览器自检里就是这样）返回 0，
 * 意思是「别写内联时长，交给 CSS 那段」。
 */
export function settleMs(remaining: number, v: number): number {
  if (!(remaining > 0) || !(v > 0.05)) return 0
  return Math.min(SETTLE_MAX, Math.max(SETTLE_MIN, Math.round((remaining / v) * EASE_FACTOR)))
}

interface Stroke {
  x: number
  y: number
  id: number
  mouse: boolean
  claimed: boolean
  dead: boolean
  dx: number
  /** 上一个采样的时间与横坐标，用它算松手瞬间手指有多快 */
  lastX: number
  lastT: number
  /** 平滑过的速度（px/ms） */
  v: number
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

  /** 一屏多宽：轨道的父级就是裁剪框，它的宽度就是翻页一格 */
  const pageW = (t: HTMLElement) => t.parentElement?.clientWidth ?? 0

  /**
   * 把过渡交还给 CSS，并且**当场逼一次样式重算**。
   * 拖动期间 transition 被写成 none；如果同一个任务里改掉它又改掉位移，
   * 浏览器算过渡用的是「上一次重算后的那套计算值」，里面 transition-property 还是 none，
   * 于是松手不是补间，是直接跳到下一页——看着就像被噎了一下。
   */
  const handBack = (t: HTMLElement, ms: number) => {
    t.style.transition = ms ? `transform ${ms}ms ${EASE}` : ''
    void t.offsetHeight
  }

  /** 抬手：remaining 是还要走的那段，ms 为 0 就用 CSS 那段固定时长 */
  const glide = (t: HTMLElement, remaining: number, v: number, transform: string) => {
    handBack(t, settleMs(remaining, v))
    t.style.transform = transform
  }

  /** 回到当前这一页 */
  const restore = (t: HTMLElement, dx: number, v: number) => glide(t, Math.abs(dx), v, trackTransform(page))

  const commit = (dx: number, v: number) => {
    const t = el()
    const next = dx < 0 ? page + 1 : page - 1
    if (!t) {
      if (next >= 0 && next < count) onPage(next)
      return
    }
    if (next < 0 || next >= count) {
      restore(t, dx, v)
      return
    }
    // 翻页那一下的位移由 React 写（style.transform 挂在轨道上），这里只负责把过渡打开
    const done = trackTransform(next)
    handBack(t, settleMs(Math.max(0, pageW(t) - Math.abs(dx)), v))
    t.style.transform = done
    onPage(next)
  }

  const sample = (s: Stroke, e: ReactPointerEvent<HTMLDivElement>) => {
    const now = typeof e.timeStamp === 'number' && e.timeStamp > 0 ? e.timeStamp : 0
    if (!now) return
    if (s.lastT) {
      const dt = now - s.lastT
      if (dt > 0) {
        const inst = Math.abs(e.clientX - s.lastX) / dt
        s.v = s.v ? s.v * 0.5 + inst * 0.5 : inst
      }
    }
    s.lastT = now
    s.lastX = e.clientX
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
        dx: 0,
        lastX: e.clientX,
        lastT: typeof e.timeStamp === 'number' ? e.timeStamp : 0,
        v: 0
      }
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => {
      const s = stroke.current
      if (!s || e.pointerId !== s.id || s.dead) return
      sample(s, e)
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
        const t = el()
        if (!t) return
        // 只在判成横滑的那一次写死 none：之后每个 move 只改位移
        t.style.transition = 'none'
      }
      s.dx = dx
      const t = el()
      if (!t) return
      const room = dx < 0 ? count - 1 - page : page
      t.style.transform = trackTransform(page, room > 0 ? dx : Math.round(dx * RUBBER))
    },
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => {
      const s = stroke.current
      stroke.current = null
      if (!s || e.pointerId !== s.id) return
      if (s.mouse) {
        // 鼠标不吃跟手，抬起那一下按总位移判——按下直接抬手也算一笔拖动
        const dx = e.clientX - s.x
        if (isSwap(dx, e.clientY - s.y)) commit(dx, s.v)
        return
      }
      if (!s.claimed) return
      const t = el()
      if (!t) return
      if (Math.abs(s.dx) < SWIPE_MIN) restore(t, s.dx, s.v)
      else commit(s.dx, s.v)
    },
    onPointerCancel: () => {
      const s = stroke.current
      stroke.current = null
      if (!s?.claimed) return
      const t = el()
      if (t) restore(t, s.dx, s.v)
    }
  }
}
