import { moduleOf } from '../lib/modules'
import { pageRows } from '../lib/homes'
import { cardBody } from './HomeCards'
import type { HomePage } from '../lib/homes'
import type { Screen } from '../lib/nav'
import type { CSSProperties } from 'react'
import type { App } from '../state'

/**
 * 首页的一页：按 homes.ts 写下的格位把卡片铺满这一屏，点哪张进哪屏。
 * 名字来自 lib/modules.ts 那张表，卡里的内容来自 HomeCards.tsx，这里不加说明句。
 */
export function HomeView({
  app,
  go,
  page
}: {
  app: App
  go: (screen: Screen) => void
  page: HomePage
}) {
  const rows = pageRows(page)
  return (
    <div className="mods" style={{ '--cols': page.cols, '--rows': rows } as CSSProperties}>
      {page.cells.map((c) => {
        const m = moduleOf(c.id)
        if (!m) return null
        return (
          <button
            key={c.id}
            type="button"
            className="mod-card"
            data-tone={c.id}
            style={{ gridColumn: `span ${c.w}`, gridRow: `span ${c.h}` }}
            onClick={() => go(m.id)}
          >
            <span className="mod-name">{m.name}</span>
            {cardBody(c.id, app)}
          </button>
        )
      })}
    </div>
  )
}
