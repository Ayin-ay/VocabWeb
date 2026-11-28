import { useEffect, useMemo, useRef, useState } from 'react'
import { Bar } from '../components/Bits'
import { GardenBoard } from '../components/GardenBoard'
import {
  SIZES,
  SOURCES,
  STREAK,
  TOTAL,
  byCluster,
  clustersOf,
  frontId,
  itemOf,
  stats,
  wrongList,
} from '../lib/cdrill'
import type { Block, CDrillState, Scope } from '../lib/cdrill'
import type { App } from '../state'

/** 题干与判据里的 `代码` 反引号渲染成等宽，其余原样 */
function inline(text: string) {
  return text.split(/`([^`]+)`/g).map((seg, i) =>
    i % 2 ? <code key={i}>{seg}</code> : <span key={i}>{seg}</span>
  )
}

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="cd-stem">
      {blocks.map((b, i) =>
        b.k === 'c' ? (
          <pre className="cd-pre" key={i}>{b.s}</pre>
        ) : (
          <p className="cd-p" key={i}>{inline(b.s)}</p>
        )
      )}
    </div>
  )
}

export function CdrillView({ app, panels = false }: { app: App; panels?: boolean }) {
  const s: CDrillState = app.cdrill
  const [shown, setShown] = useState<{ id: string; ok: boolean } | null>(null)
  const [table, setTable] = useState(false)
  const [asksOpen, setAsksOpen] = useState(false)
  const scopeKey = `${s.scope.src}:${s.scope.cl}:${s.scope.size}`
  const lastScope = useRef(scopeKey)
  if (lastScope.current !== scopeKey) {
    lastScope.current = scopeKey
    setShown(null)
  }

  const st = useMemo(() => stats(s), [s])
  const groups = useMemo(() => clustersOf(s.scope.src), [s.scope.src])
  const scopeCl = groups.find((c) => c.cl === s.scope.cl)?.cn ?? ''
  const pick = (next: Scope) => app.cdrillScope(next)

  useEffect(() => {
    if (shown && !itemOf(shown.id)) setShown(null)
  }, [shown])

  if (!TOTAL) {
    return (
      <section className="panel">
        <h3>C 程速刷 <small>题库还没导进来</small></h3>
        <div className="muted">这台机器还没同步过题库，在电脑上同步一次再刷新这页就有了。</div>
      </section>
    )
  }

  const cur = shown ? itemOf(shown.id) : frontId(s) ? itemOf(frontId(s)!) : null
  const doneRound = !shown && !s.queue.length
  const asksIds = app.cdrillAsks.ids
  const asked = Boolean(cur && asksIds.includes(cur.id))

  const judge = (pickT: boolean) => {
    if (!cur || shown) return
    setShown({ id: cur.id, ok: cur.a === (pickT ? 'T' : 'F') })
    app.cdrillAnswer(cur.id, cur.a === (pickT ? 'T' : 'F'))
  }

  const masteredPercent = TOTAL ? Math.round((st.masteredAll / TOTAL) * 100) : 0
  /** 判错时题卡抖一下：靠这个数在 a/b 之间换，动画才会每次判错都重新触发 */
  const wrongs = s.log.reduce((n, l) => n + (l.ok ? 0 : 1), 0)

  return (
    <div className="cdrill" data-panels={panels ? '1' : '0'}>
      {panels ? (
        <section className="panel cd-head">
          <div className="row-between">
            <div className="row">
              <span className="kpi">
                {st.masteredAll} / {TOTAL}<small>条背到位</small>
              </span>
              <span className="tag">本轮第 {s.round} 遍</span>
              <span className="tag">队列 {st.pending}</span>
              {s.reviewOn ? <span className="tag" data-tone={st.review ? undefined : 'warn'}>可回炉 {st.review}</span> : null}
              <span className="tag" data-tone={st.skips ? 'warn' : undefined}>跳过 {st.skips}</span>
            </div>
            {!app.storageOk && <span className="tag" data-tone="warn">存储不可写</span>}
          </div>
          <Bar percent={masteredPercent} />
        </section>
      ) : null}

      {panels ? (
        <section className="panel cd-scope">
          <div className="cd-now">
            {SOURCES.find((v) => v.id === s.scope.src)?.name}
            {scopeCl ? <span> · {scopeCl}</span> : null}
            <span className="muted"> · {s.scope.size ? `每轮 ${s.scope.size} 题` : '整卷'}</span>
          </div>
          <div className="row cd-chips">
            {SOURCES.map((v) => (
              <button key={v.id} type="button" className="chip" data-on={s.scope.src === v.id ? '1' : '0'}
                onClick={() => pick({ ...s.scope, src: v.id, cl: '' })}>
                {v.name} {v.count}
              </button>
            ))}
            {SIZES.map((n) => (
              <button key={n} type="button" className="chip" data-on={s.scope.size === n ? '1' : '0'}
                onClick={() => pick({ ...s.scope, size: n })}>
                {n ? `每轮 ${n} 题` : '整卷'}
              </button>
            ))}
            <button type="button" className="chip" data-on={s.scope.cl === '' ? '1' : '0'}
              onClick={() => pick({ ...s.scope, cl: '' })}>
              全部考点
            </button>
          </div>
          <div className="row cd-chips">
            {groups.map((c) => (
              <button key={c.cl} type="button" className="chip" data-on={s.scope.cl === c.cl ? '1' : '0'}
                onClick={() => pick({ ...s.scope, cl: c.cl })}>
                {c.cl} {c.cn}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {cur ? (
        <section
          className="panel cd-q"
          data-shake={shown && !shown.ok ? (wrongs % 2 === 1 ? 'a' : 'b') : undefined}
        >
          <div className="row-between cd-meta">
            <span className="tag">{cur.id}</span>
            <span className="muted">{cur.cn}</span>
          </div>
          <Blocks blocks={cur.blocks} />
          <div className="cd-foot">
            {shown ? (
              <div className="cd-reveal">
                <div className="cd-answer">
                  <span className="cd-verdict" data-ok={shown.ok ? '1' : '0'}>
                    {shown.ok ? '判对' : '判错'}
                  </span>
                  答案 <span className="cd-tf" data-a={cur.a}>{cur.a === 'T' ? '对 T' : '错 F'}</span>
                  {cur.g ? <span className="tag">错因 {cur.g}</span> : null}
                </div>
                <div className="cd-why">{inline(cur.why)}</div>
                <div className="row">
                  <button type="button" className="btn-primary" onClick={() => setShown(null)}>
                    {s.queue.length ? '下一题' : '本轮练完了'}
                  </button>
                  <button type="button" className="chip" onClick={() => app.cdrillAsk(cur.id)}>
                    {asked ? '移出疑问集' : '加入疑问集'}
                  </button>
                  <span className="muted">这条连对 {s.items[cur.id]?.streak ?? 0}/{STREAK}</span>
                </div>
              </div>
            ) : (
              <div className="row cd-judge">
                <button type="button" className="tf" data-t="T" onClick={() => judge(true)}>对 · T</button>
                <button type="button" className="tf" data-t="F" onClick={() => judge(false)}>错 · F</button>
                <button type="button" className="chip" onClick={() => app.cdrillSkip(cur.id)}>跳过</button>
              </div>
            )}
          </div>

          <div className="cd-slot">
            <GardenBoard garden={app.garden} onCell={app.gardenCell} onPot={app.gardenPot} onNew={app.gardenAgain} />
          </div>
        </section>
      ) : doneRound ? (
        <section className="panel">
          <h3>本轮练完了 <small>{st.total} 条里判对 {st.right} · 判错 {st.wrong} · 连对 {STREAK} 次才算到位</small></h3>
          <Bar percent={st.total ? Math.round((st.right / st.total) * 100) : 0} />
          {byCluster(s).length > 1 ? (
            <div className="cd-split">
              {byCluster(s).map((r) => (
                <div className="muted" key={r.cl}>
                  {r.cl} {r.cn}：{r.right}/{r.asked}
                </div>
              ))}
            </div>
          ) : null}
          {wrongList(s).length ? (
            <div className="entry-list">
              {wrongList(s).map((it) => (
                <div className="entry" key={it.id}>
                  <span className="num">{it.id}</span>
                  <span className="en">{inline(it.blocks.map((b) => b.s).join(' '))}</span>
                  <span className="zh">答案 {it.a}{it.g ? ` · 错因 ${it.g}` : ''}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="notice" data-tone="ok">这轮全判对</div>
          )}
          <div className="row">
            <button type="button" className="btn-primary" onClick={() => app.cdrillAgain()}>再来一轮</button>
            <button type="button" onClick={() => app.cdrillWrong()} disabled={!wrongList(s).length}>只练这轮判错的</button>
            <button type="button" className="chip" onClick={() => app.cdrillReset()}>清空记录，从头来</button>
          </div>
          <div className="muted">整轮 {st.right + st.wrong} 次判定 · 自己的对率 {st.accuracy}%</div>
        </section>
      ) : null}

      {asksIds.length ? (
        <section className="panel">
          <div className="row-between">
            <h3>疑问集 <small>{asksIds.length} 条 · 题号抄给 AI 就能对上</small></h3>
            <button type="button" className="link-btn" onClick={() => setAsksOpen((v) => !v)}>
              {asksOpen ? '收起' : `展开这 ${asksIds.length} 条`}
            </button>
          </div>
          {asksOpen ? (
            <div className="entry-list">
              {asksIds.map((id) => {
                const it = itemOf(id)
                return (
                  <div className="entry" key={id}>
                    <span className="num">{id}</span>
                    <span className="en">{it ? inline(it.blocks.map((b) => b.s).join(' ')) : '这条不在当前题库里，题号照旧留着'}</span>
                    <span className="zh">
                      {it ? `答案 ${it.a}${it.g ? ` · 错因 ${it.g}` : ''}` : ''}
                      <button type="button" className="chip" onClick={() => app.cdrillAsk(id)}>移出</button>
                    </span>
                  </div>
                )
              })}
            </div>
          ) : null}
        </section>
      ) : null}

      {panels ? (
        <section className="panel">
          <div className="row-between">
            <div className="row">
              <button type="button" className="chip" data-on={s.reviewOn ? '1' : '0'} onClick={() => app.cdrillReviewSet(!s.reviewOn)}>
                回炉抽查 {s.reviewOn ? '开' : '关'}
              </button>
              {s.reviewOn ? <span className="muted">每答完一题按 1/5 概率抽一道早已背到的，答对今天收工，答错打回没记住</span> : null}
            </div>
            <button type="button" className="link-btn" onClick={() => setTable((v) => !v)}>
              {table ? `收起这轮 ${s.roster.length} 题` : '本轮题表'}
            </button>
          </div>
          {table ? (
            <div className="entry-list">
              {s.roster.map((id) => {
                const it = itemOf(id)
                if (!it) return null
                const one = s.items[id]
                return (
                  <div className="entry" key={id} data-known={one && one.streak >= STREAK ? '1' : '0'}>
                    <span className="num">{it.id}</span>
                    <span className="en">{inline(it.blocks.map((b) => b.s).join(' '))}</span>
                    <span className="zh">连对 {one?.streak ?? 0}/{STREAK} · 错 {one?.wrong ?? 0} · 跳过 {one?.skips ?? 0}</span>
                  </div>
                )
              })}
            </div>
          ) : null}
      </section>
      ) : null}
    </div>
  )
}

