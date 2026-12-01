import type { HomeTab, ModuleId } from './nav'

/**
 * 首页分两页，左右滑切换：左页是每天要用的那几屏，右页放查词与低频的两屏。
 * 这里只存 id——名字和卡上的数字仍从 modules.ts 那张表取，不许抄第二份。
 */
export const HOME_PAGES: ModuleId[][] = [
  ['sprint', 'report', 'deposit', 'formula', 'cdrill'],
  ['wordbook', 'composition', 'settings']
]

export const HOME_PAGE_COUNT = HOME_PAGES.length

/** 某一页要渲染哪些模块（按这一页自己写下的次序） */
export function pageIds(tab: HomeTab): ModuleId[] {
  return HOME_PAGES[tab] ?? HOME_PAGES[0]!
}

/** 模块落在哪一页：不在任何一页就退回第一页，别让它从首页上消失 */
export function pageOf(id: ModuleId): HomeTab {
  return HOME_PAGES.findIndex((p) => p.includes(id)) === 1 ? 1 : 0
}
