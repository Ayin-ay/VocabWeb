import type { App } from '../state'

/** 模块 id。加一屏就是在这里加一个名字，再在 modules.ts 的表里加一行 */
export type ModuleId =
  | 'sprint'
  | 'report'
  | 'wordbook'
  | 'deposit'
  | 'composition'
  | 'formula'
  | 'cdrill'
  | 'settings'

/** 站内一共两态：首页，或者某个模块里 */
export type Screen = 'home' | ModuleId

/** 首页那一屏分成左右三页，滑动切换。页号只有这三个值 */
export type HomeTab = 0 | 1 | 2

/**
 * 每个模块视图拿到的一样多：存档 + 切屏 + 顶栏那个开关开没开。
 * 跨屏跳转一律走 go，视图自己不许留第二份路由状态。
 */
export interface ModuleProps {
  app: App
  go: (screen: Screen) => void
  /** 顶栏右侧挂了开关的模块才有值：展开＝把其余面板铺出来 */
  panels?: boolean
}
