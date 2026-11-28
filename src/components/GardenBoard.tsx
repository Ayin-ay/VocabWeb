import { COLS, GRASS, HP_MAX, ROWS, plantAt, seedAt, zombieAt } from '../lib/garden'
import type { GardenState } from '../lib/garden'

/**
 * C 程速刷中间那块空档里的花圃战。
 * 答一题走一个回合（答对才开火、答对另攒一次行动），点两格只花行动次数、不推回合。
 */
export function GardenBoard({ garden, onCell, onPot, onNew }: {
  garden: GardenState
  onCell: (r: number, c: number) => void
  onPot: () => void
  onNew: () => void
}) {
  const g = garden
  const cells = []
  for (let r = 0; r < ROWS; r += 1) {
    const row = []
    for (let c = 0; c < COLS; c += 1) {
      const p = plantAt(g, r, c)
      const z = zombieAt(g, r, c)
      const s = seedAt(g, r, c)
      const on = g.sel !== null && g.sel !== 'pot' && g.sel.r === r && g.sel.c === c
      row.push(
        <button
          key={c}
          type="button"
          className="gc"
          data-zone={r < GRASS ? 'grass' : 'soil'}
          data-what={z ? 'zombie' : p ? 'plant' : s ? 'seed' : 'air'}
          data-on={on ? '1' : '0'}
          disabled={g.status !== 'ready'}
          onClick={() => onCell(r, c)}
        >
          {z ? <span className="gz">{z.hp}</span> : null}
          {z && z.every > 1 ? (
            <span className="gz-every" title={`每 ${z.every} 回合才动一次`}>{z.every}</span>
          ) : null}
          {p ? <span className="gp">{p.v}</span> : null}
          {s && !z && !p ? <span className="gs">{s.v}</span> : null}
        </button>
      )
    }
    cells.push(
      <div className="gc-row" key={r}>
        {row}
      </div>
    )
  }

  return (
    <div className="garden" data-status={g.status}>
      <div className="row-between gd-head">
        <div className="row">
          <span className="tag">行动 {g.energy}</span>
          <span className="tag" data-tone={g.hp <= 1 ? 'warn' : undefined}>
            生命 {g.hp}/{HP_MAX}
          </span>
        </div>
        <div className="row">
          <span className="muted">第 {g.turn} 回合</span>
          {g.status === 'ready' ? (
            <button type="button" className="chip" onClick={onNew}>
              重开
            </button>
          ) : null}
        </div>
      </div>
      <div className="gd-grid">
        {cells}
        <div className="gd-soil">
          <button type="button" className="gc gp-pot" data-on={g.sel === 'pot' ? '1' : '0'} disabled={g.status !== 'ready'} onClick={onPot}>
            {g.pot === null ? <span className="muted">空盆</span> : <span className="gp">{g.pot}</span>}
          </button>
          <span className="muted">花盆</span>
        </div>
      </div>
      {g.status === 'ready' ? (
        <div className="muted gd-log">{g.log[0] ?? '答一题走一回合，答对攒一次行动，点两格花一次'}</div>
      ) : (
        <div className="row gd-end">
          <span className="notice" data-tone="warn">生命耗尽 · 撑到第 {g.turn} 回合</span>
          <button type="button" className="chip" onClick={onNew}>再来一局</button>
        </div>
      )}
    </div>
  )
}
