import { CORPUS_TOTAL, CORPUS_UNITS } from '../lib/composition'
import { TOTAL as CDRILL_TOTAL, stats as cdrillStats } from '../lib/cdrill'
import { posterModel, weekday } from '../lib/report'
import { signed, targetsOf, todayRow, weekKeys } from '../lib/days'
import { COUNT, LIB_BY_ID, SHARED_COUNT } from '../lib/lexicon'
import { FORMULAS } from '../lib/formulas'
import { stats as formulaStats } from '../lib/formuladrill'
import { moduleOf } from '../lib/modules'
import { front, scopeIds, stats } from '../lib/sprint'
import { inApp, siteVersion } from '../lib/appshell'
import type { ModuleId } from '../lib/nav'
import type { App } from '../state'
import type { CheckIn } from '../lib/days'
import type { ReactNode } from 'react'

/** 一格数：大数 + 这一格的名，小卡与整行卡都用它 */
const Stat = ({ n, label, sub }: { n: ReactNode; label: string; sub?: string }) => (
  <div className="stat">
    <b className="mono">{n}</b>
    <span>{label}</span>
    {sub ? <em className="mono">{sub}</em> : null}
  </div>
)

/** 战绩卡里替别的模块记的一行：名 + 进度条 + 已到手 / 总数 */
const Row = ({ name, n, total }: { name: string; n: number; total: number }) => (
  <div className="xrow">
    <span className="xname">{name}</span>
    <span className="xbar">
      <i style={{ width: `${total ? Math.round((n / total) * 100) : 0}%` }} />
    </span>
    <span className="xnum mono">
      {n} <em>/ {total}</em>
    </span>
  </div>
)

/** 打卡三项：当日已到 / 设的每日量，量设成 0 的那项写「不要求」。首页战绩卡与战绩页共用这一份措辞 */
export const CheckParts = ({ check }: { check: CheckIn }) => (
  <div className="ck3">
    {check.parts.map((p) => (
      <span key={p.kind} className="ck" data-hit={p.hit ? '1' : '0'} data-off={p.off ? '1' : '0'}>
        <span className="ckname">{p.label}</span>
        <b className="mono">
          {p.done}
          <em>{p.off ? '不要求' : `/${p.target} ${p.unit}`}</em>
        </b>
      </span>
    ))}
  </div>
)

/** 冲刺：mini 2048 盘 + 正在背的词库 + 下一个单词 + 本轮进度。中文一律不露——露了就是进屏前看见答案 */
function SprintBody({ app }: { app: App }) {
  const s = app.sprint
  if (!s) return <span className="mod-hint mono">还没开轮 · 点进去选词库</span>
  const st = stats(s)
  const total = scopeIds(s).length
  const word = front(s)
  const item = word ? s.items[word.id] : undefined
  const libs = s.scope.map((id) => LIB_BY_ID.get(id)?.short ?? id)
  const pct = total ? Math.round((st.mastered / total) * 100) : 0
  return (
    <div className="body-sprint">
      <div className="mini-board" data-warn={s.game.warn} data-over={s.game.over ? '1' : '0'}>
        {s.game.board.map((v, i) => (
          <div key={i} className={`tile${v ? ` t${Math.min(v, 2048)}` : ''}`}>
            {v || ''}
          </div>
        ))}
      </div>
      <div className="sprint-right">
        <div className="libs">
          {libs.slice(0, 3).map((t) => (
            <span key={t} className="lib-chip">
              {t}
            </span>
          ))}
          {libs.length > 3 && <span className="lib-chip more">+{libs.length - 3}</span>}
          {!libs.length && <span className="lib-chip">没选词库</span>}
        </div>
        {word ? (
          <div className="next-word">
            <b>{word.en}</b>
            <span className="mono">
              第 {(item?.right ?? 0) + (item?.wrong ?? 0) + 1} 次遇见 ·{' '}
              {item?.stage === 'spell' ? '拼写' : '选中文'} · {word.libShort}
            </span>
          </div>
        ) : (
          <div className="next-word">
            <b>这一轮练完</b>
            <span className="mono">点进去开新一轮</span>
          </div>
        )}
        <span className="sboard mono">
          2048 {s.game.score} 分 · 最高 {s.game.best}
        </span>
        <div className="pbar">
          <i style={{ width: `${pct}%` }} />
        </div>
        <span className="pnum mono">
          掌握 {st.mastered} / {total} · 队列剩 {s.queue.length}
        </span>
      </div>
    </div>
  )
}

/** 战绩：六项指标 + 今日打卡三项 + 本周七天柱 */
function ReportBody({ app }: { app: App }) {
  const targets = targetsOf(app.settings)
  const m = posterModel(app.days, app.settings.nick, undefined, targets)
  const keys = weekKeys()
  const rows = keys.map((k) => ({ k, d: todayRow(app.days, k) }))
  const peak = Math.max(1, ...rows.map((r) => r.d.answered))
  return (
    <div className="body-report">
      <div className="metrics">
        {m.rows.map((r) => (
          <div key={r.label} className="metric">
            <b className="mono">
              {r.today}
              <i>{r.unit}</i>
            </b>
            <span>{r.label}</span>
            <em className="mono">本周 {r.week}</em>
          </div>
        ))}
      </div>
      <div className="checkin" data-on={m.check.hit ? '1' : '0'}>
        {m.badge.top}
        <span className="mono">{m.badge.sub}</span>
      </div>
      <CheckParts check={m.check} />
      <div className="week">
        {rows.map(({ k, d }) => (
          <div key={k} className="wbar" data-hit={signed(app.days, targets, k) ? '1' : '0'}>
            <span className="wnum mono">{d.answered}</span>
            <i style={{ height: `${Math.max(4, Math.round((d.answered / peak) * 100))}%` }} />
            <span className="wday">{weekday(k)}</span>
          </div>
        ))}
      </div>
      <span className="weekrange mono">{m.weekLabel}</span>
      <div className="extra">
        <Row
          name={moduleOf('sprint')!.name}
          n={app.sprint ? stats(app.sprint).mastered : 0}
          total={app.sprint ? scopeIds(app.sprint).length : 0}
        />
        <Row
          name={moduleOf('formula')!.name}
          n={app.formula ? formulaStats(app.formula).mastered : 0}
          total={FORMULAS.length}
        />
        <Row
          name={moduleOf('cdrill')!.name}
          n={cdrillStats(app.cdrill).masteredAll}
          total={CDRILL_TOTAL}
        />
      </div>
    </div>
  )
}

/** 一页卡片的正文。名字仍由 modules.ts 出，这里只补那一屏此刻看得见的数 */
export function cardBody(id: ModuleId, app: App): ReactNode {
  switch (id) {
    case 'sprint':
      return <SprintBody app={app} />
    case 'report':
      return <ReportBody app={app} />
    case 'deposit': {
      const d = app.deposit
      return (
        <div className="stats">
          <Stat n={d ? d.queue.length : 0} label="待练" />
          <Stat n={d ? d.roster.length : 0} label="名单" />
          <Stat n={app.missed} label="可收" />
        </div>
      )
    }
    case 'formula': {
      const f = app.formula
      return (
        <div className="stats">
          <Stat n={f ? f.queue.length : '没开'} label="待练" />
          <Stat n={f ? formulaStats(f).mastered : 0} label="掌握" sub={`共 ${FORMULAS.length} 条`} />
        </div>
      )
    }
    case 'cdrill': {
      const c = app.cdrill
      return (
        <div className="stats">
          <Stat n={c.queue.length} label="待判" />
          <Stat n={cdrillStats(c).masteredAll} label="判对" sub={`共 ${CDRILL_TOTAL} 条`} />
        </div>
      )
    }
    case 'wordbook':
      return (
        <div className="stats">
          <Stat n={COUNT.total} label="词条" sub={`${COUNT.units} 个词库 · 共有词形 ${SHARED_COUNT}`} />
          <Stat n={app.custom.length} label="我的词库" />
          <Stat n={Object.keys(app.progress).length} label="有档案的词" />
        </div>
      )
    case 'composition':
      return (
        <div className="stats">
          <Stat n={CORPUS_TOTAL} label="张翻卡" sub={`${CORPUS_UNITS.length} 个单元`} />
        </div>
      )
    case 'settings': {
      const t = targetsOf(app.settings)
      return (
        <div className="stats">
          <Stat n={`${inApp() ? 'App' : '网页'} v${siteVersion}`} label="版本" />
          <Stat n={`${t.words} / ${t.cdrill || '不查'} / ${t.formula || '不查'}`} label="每日打卡量" sub="词 / 题 / 条" />
          <Stat n={app.storageOk ? '可用' : '不可用'} label="本机存档" />
        </div>
      )
    }
  }
}
