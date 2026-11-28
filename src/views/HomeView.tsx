import { MODULES } from '../lib/modules'
import type { Screen } from '../lib/nav'
import type { App } from '../state'

/** 主界面：一屏模块卡，点哪张进哪屏。数字来自 lib/modules.ts 的表，这里不加任何说明句 */
export function HomeView({ app, go }: { app: App; go: (screen: Screen) => void }) {
  return (
    <div className="mods">
      {MODULES.map((m) => (
        <button key={m.id} type="button" className="mod-card" onClick={() => go(m.id)}>
          <span className="mod-name">{m.name}</span>
          <span className="mod-hint mono">{m.hint(app)}</span>
        </button>
      ))}
    </div>
  )
}
