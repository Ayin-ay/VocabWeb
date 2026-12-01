import { moduleOf } from '../lib/modules'
import type { ModuleId, Screen } from '../lib/nav'
import type { App } from '../state'

/**
 * 首页的一页：一屏模块卡，点哪张进哪屏。
 * 数字来自 lib/modules.ts 那张表，这里不加任何说明句；页与页的分配在 lib/homes.ts。
 */
export function HomeView({ app, go, ids }: { app: App; go: (screen: Screen) => void; ids: ModuleId[] }) {
  return (
    <div className="mods">
      {ids.map((id) => {
        const m = moduleOf(id)
        if (!m) return null
        return (
          <button
            key={id}
            type="button"
            className="mod-card"
            data-wide={m.id === 'sprint' ? '1' : undefined}
            onClick={() => go(m.id)}
          >
            <span className="mod-name">{m.name}</span>
            <span className="mod-hint mono">{m.hint(app)}</span>
          </button>
        )
      })}
    </div>
  )
}
