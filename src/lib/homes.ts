import type { HomeTab, ModuleId } from './nav'

/** 一张卡在这一页网格里占的格位：w 占几列，h 占几行 */
export interface HomeCell {
  id: ModuleId
  w: number
  h: number
}

export interface HomePage {
  cols: number
  cells: HomeCell[]
}

/**
 * 首页三页，左右滑切换。这里只存 id 与格位——名字和卡上的数字仍从 modules.ts 那张表取，不许抄第二份。
 * 每页的面积要正好铺满 cols × rows：整页不许上下滚，剩下空白就等于卡片没做大。
 */
export const HOME_PAGES: HomePage[] = [
  { cols: 1, cells: [{ id: 'report', w: 1, h: 1 }] },
  {
    cols: 3,
    cells: [
      { id: 'sprint', w: 3, h: 2 },
      { id: 'deposit', w: 1, h: 1 },
      { id: 'formula', w: 1, h: 1 },
      { id: 'cdrill', w: 1, h: 1 }
    ]
  },
  {
    cols: 1,
    cells: [
      { id: 'wordbook', w: 1, h: 1 },
      { id: 'composition', w: 1, h: 1 },
      { id: 'settings', w: 1, h: 1 }
    ]
  }
]

export const HOME_PAGE_COUNT = HOME_PAGES.length

/** 某一页的排版 */
export const layoutOf = (tab: HomeTab): HomePage => HOME_PAGES[tab] ?? HOME_PAGES[0]!

/** 这一页要渲染哪些模块（按这里写下的次序） */
export const pageIds = (tab: HomeTab): ModuleId[] => layoutOf(tab).cells.map((c) => c.id)

/** 行数从面积推：面积除以列数，除不尽就是格位写错了 */
export const pageRows = (p: HomePage): number =>
  p.cells.reduce((n, c) => n + c.w * c.h, 0) / p.cols

/** 模块落在哪一页：不在任何一页就退回第一页，别让它从首页上消失 */
export function pageOf(id: ModuleId): HomeTab {
  const i = HOME_PAGES.findIndex((p) => p.cells.some((c) => c.id === id))
  return i < 0 ? 0 : ((i > 2 ? 2 : i) as HomeTab)
}
