import { useEffect, useMemo, useRef, useState } from 'react'
import { Game2048 } from '../components/Game2048'
import { Keyboard } from '../components/Keyboard'
import { ALL, LIBS, POS_LABELS, allLibIds } from '../lib/lexicon'
import { generate, sameSpelling } from '../lib/quiz'
import type { Question } from '../lib/quiz'
import { REVIEW_RATE, front, isDone, reviewPool, stats } from '../lib/sprint'
import { nowKey } from '../lib/days'
import { defaultMark } from '../lib/deposit'
import { speechDone, speak } from '../lib/tts'
import { registerBack } from '../lib/backstack'
import { useSwipeNext } from '../lib/swipe'
import type { App } from '../state'
import type { Word } from '../lib/types'

interface Verdict {
  word: Word
  stage: 'choice' | 'spell'
  correct: boolean
  given: string
}

const elapsed = (from: string, to: string) => {
  const ms = new Date(to).getTime() - new Date(from).getTime()
  const min = Math.floor(ms / 60000)
  return `${min} 分 ${Math.round((ms % 60000) / 1000)} 秒`
}

export function SprintView({ app }: { app: App }) {
  const sprint = app.sprint
  const [given, setGiven] = useState('')
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [kbOpen, setKbOpen] = useState(false)
  const [reportSeen, setReportSeen] = useState(false)
  const [libOpen, setLibOpen] = useState(false)
  // 上一词的判定结果只活在内存里：回看用，不进存档
  const [last, setLast] = useState<Verdict | null>(null)
  const [rollback, setRollback] = useState(false)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState({ en: '', zh: '' })
  const [addErr, setAddErr] = useState('')
  const [spoken, setSpoken] = useState<Promise<void>>(Promise.resolve())
  const verdictRef = useRef<Verdict | null>(null)
  verdictRef.current = verdict
  const libRef = useRef(libOpen)
  libRef.current = libOpen
  const swipe = useSwipeNext(() => setVerdict(null), Boolean(verdict))

  /** 判定卡、词库面板还挂着时，返回键先把它们关掉而不是退到别的屏 */
  useEffect(
    () =>
      registerBack(() => {
        if (verdictRef.current) {
          setVerdict(null)
          return true
        }
        if (libRef.current) {
          setLibOpen(false)
          return true
        }
        return false
      }),
    []
  )

  /**
   * 答对就自动下一题；答错留着看正确拼写。进沉淀的自评不在这里点也行——顶上「回看上一词」还能翻出来。
   * 起点是这句念完的时刻：写死 900ms 的话长词条和词组的读音会被跳没。
   * 念不完（引擎卡住、网络断在半路）最迟 6 秒放行，判定卡不许永远挂着。
   */
  useEffect(() => {
    if (!verdict || !verdict.correct || rollback) return
    const from = Date.now()
    let t = 0
    void spoken.then(() => {
      window.clearTimeout(t)
      t = window.setTimeout(() => setVerdict(null), Math.max(900 - (Date.now() - from), 400))
    })
    const cap = window.setTimeout(() => setVerdict(null), 6000)
    return () => {
      window.clearTimeout(t)
      window.clearTimeout(cap)
    }
  }, [verdict, rollback, spoken])

  const word = sprint && !verdict && !libOpen ? front(sprint) : null
  const item = word && sprint ? sprint.items[word.id] : undefined
  const stage = item?.stage ?? 'choice'

  const choice: Question | null = useMemo(
    () => (word && stage === 'choice' ? generate([word], { kinds: ['en2cn'], count: 1, all: ALL })[0] ?? null : null),
    [word?.id, stage]
  )

  const s = sprint ? stats(sprint) : null

  if (!sprint || !s) return <section className="panel">正在准备冲刺队列…</section>

  const say = (text: string) => {
    const r = speak(text, { rate: app.settings.ttsRate, voiceURI: app.settings.voiceURI })
    setSpoken(speechDone())
    return r
  }

  const answer = (correct: boolean, text: string) => {
    if (!word) return
    app.sprintAnswer(word.id, correct)
    const v = { word, stage, correct, given: text }
    setVerdict(v)
    setLast(v)
    setRollback(false)
    setGiven('')
    // 不管对错都念一遍：答错时更需要听到正确读音，光看拼写纠不过来
    say(word.en)
  }

  const submitSpell = () => {
    if (!word || !given.trim()) return
    answer(sameSpelling(given, word.en), given.trim())
  }

  /** 借过：这题从此不再出现，今天也不算进战绩。点下去队列直接换下一词 */
  const passWord = () => {
    if (!word) return
    app.sprintPass(word.id)
    setGiven('')
  }

  const finished = Boolean(sprint.finishedAt) && !reportSeen
  const canRollback = Boolean(last && !verdict && sprint.items[last.word.id])

  const queued = new Set(sprint.queue)
  const reviewIds = reviewPool(sprint)
  const reviewedToday = sprint.reviewDay === nowKey()
  const libRows = [
    {
      id: 'REVIEW',
      label: '回顾复习',
      total: reviewIds.length,
      mastered: 0,
      inQueue: 0,
      on: sprint.reviewOn,
      custom: false,
      hint: reviewedToday ? '今日已回顾' : `概率 ${Math.round(REVIEW_RATE * 100)}%`
    },
    ...LIBS.map((l) => {
      let mastered = 0
      let inQueue = 0
      for (const id of l.ids) {
        if (isDone(sprint.items[id])) mastered += 1
        if (queued.has(id)) inQueue += 1
      }
      return { id: l.id, label: l.label, total: l.ids.length, mastered, inQueue, on: sprint.scope.includes(l.id), custom: Boolean(l.custom), hint: '' }
    })
  ]

  return (
    <div className="sprint" data-stage={verdict ? 'verdict' : stage}>
      <div className="panel sprint-head">
        <div className="row-between">
          <div className="row">
            <span className="kpi">
              {s.mastered}
              <small>/ {s.total} 已掌握</small>
            </span>
            <span className="sprint-extra">
              <span className="tag">待攻 {s.pending}</span>
              <span className="tag">正确率 {s.accuracy}%</span>
              <span className="tag">队列 {sprint.queue.length}</span>
              {sprint.reviewOn ? <span className="tag" data-tone={reviewedToday ? 'ok' : reviewIds.length ? undefined : 'warn'}>回顾 {reviewedToday ? '今日完成' : reviewIds.length}</span> : null}
            </span>
          </div>
          {!app.storageOk && <span className="tag" data-tone="warn">存储不可写</span>}
          <button type="button" data-on={libOpen ? '1' : '0'} onClick={() => setLibOpen((v) => !v)}>
            词库 {sprint.scope.length}/{LIBS.length}
          </button>
          <button
            type="button"
            onClick={() => {
              const tip =
                '重新开始会把选中的词库重新洗牌、清掉这一轮的掌握标记，2048 最高分与词库选择保留。' +
                (app.missed && !app.deposit ? `本轮错过还没沉淀的 ${app.missed} 个词会先自动收进沉淀。` : '')
              if (!confirm(tip)) return
              app.sprintRestart()
              setVerdict(null)
              setReportSeen(false)
            }}
          >
            重新开始
          </button>
        </div>
        <div className="bar">
          <i style={{ width: `${s.total ? (s.mastered / s.total) * 100 : 0}%` }} />
        </div>
      </div>

      {libOpen && (
        <section className="panel lib-panel">
          <div className="row-between">
            <span className="muted">选中即加入本轮：新加的词排到队尾，取消只是撤掉还没轮到它的</span>
            <div className="row">
              <button type="button" className="chip" onClick={() => allLibIds().forEach((id) => app.sprintSetLib(id, true))}>
                全选
              </button>
              <button type="button" className="chip" onClick={() => [...sprint.scope].forEach((id) => app.sprintSetLib(id, false))}>
                全不选
              </button>
            </div>
          </div>
          <div className="lib-list">
            {libRows.map((l) => (
              <button
                key={l.id}
                type="button"
                className="lib-item"
                data-on={l.on ? '1' : '0'}
                onClick={() => (l.id === 'REVIEW' ? app.sprintSetReview(!l.on) : app.sprintSetLib(l.id, !l.on))}
              >
                <span className="lib-name">
                  {l.label}
                  {!l.custom && l.id !== 'REVIEW' && <small className="mono">{l.id}</small>}
                </span>
                <span className="muted mono">{l.total} 词</span>
                {l.id === 'REVIEW' ? (
                  <span className="muted">{l.hint}</span>
                ) : l.custom && !l.total ? (
                  <span className="muted">还没写词</span>
                ) : (
                  <span className="tag" data-tone={l.mastered === l.total ? 'ok' : undefined}>
                    掌握 {l.mastered}
                  </span>
                )}
                {l.on && l.id !== 'REVIEW' ? <span className="muted">在队 {l.inQueue}</span> : null}
              </button>
            ))}
          </div>
          <div className="lib-add">
            {adding ? (
              <>
                <input
                  className="wb-q"
                  value={draft.en}
                  placeholder="英文"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, en: e.target.value }))
                    setAddErr('')
                  }}
                />
                <input
                  className="wb-q"
                  value={draft.zh}
                  placeholder="中文"
                  autoComplete="off"
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, zh: e.target.value }))
                    setAddErr('')
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    const r = app.customAddWord(draft.en, draft.zh)
                    if (r.ok) setDraft({ en: '', zh: '' })
                    else setAddErr(r.error)
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const r = app.customAddWord(draft.en, draft.zh)
                    if (r.ok) setDraft({ en: '', zh: '' })
                    else setAddErr(r.error)
                  }}
                >
                  保存
                </button>
                <button
                  type="button"
                  className="chip"
                  data-on="0"
                  onClick={() => {
                    setAdding(false)
                    setDraft({ en: '', zh: '' })
                    setAddErr('')
                  }}
                >
                  收起
                </button>
                {addErr ? <span className="tag" data-tone="warn">{addErr}</span> : null}
              </>
            ) : (
              <button type="button" className="chip" onClick={() => setAdding(true)}>
                + 加词
              </button>
            )}
          </div>
        </section>
      )}

      {!libOpen && finished && s.total > 0 && (
        <section className="panel">
          <h3>本轮冲刺完成</h3>
          <div className="row">
            <span className="kpi">
              {s.accuracy}%<small>正确率</small>
            </span>
            <span className="tag">本轮 {s.total} 词</span>
            <span className="tag">用时 {elapsed(sprint.startedAt, sprint.finishedAt!)}</span>
            <span className="tag">拼写关通过 {s.spellDone}</span>
            <span className="tag">2048 最高 {sprint.game.best}</span>
          </div>
          <div className="row sprint-actions">
            <button type="button" className="btn-primary" onClick={() => setReportSeen(true)}>
              继续练
            </button>
            <button type="button" onClick={() => setLibOpen(true)}>
              换词库
            </button>
            <button type="button" onClick={() => { app.sprintRestart(); setReportSeen(false); setVerdict(null) }}>
              再来一轮
            </button>
          </div>
        </section>
      )}

      {/* 一个词库都不选时 removeLib 会把这一轮标成完成，那种「完成」是 0 词，该提示选词库而不是出报告 */}
      {!libOpen && !word && !verdict && (!finished || s.total === 0) && (
        <section className="panel sprint-q">
          <div className="muted">本轮队列空了：这一轮取消的词库还没补回来，去「词库」里选一批就能继续。</div>
          <div className="row sprint-actions">
            <button type="button" className="btn-primary" onClick={() => setLibOpen(true)}>
              选词库
            </button>
          </div>
        </section>
      )}

      {!finished && word && !verdict && (
        <section className="panel sprint-q">
          <div className="row-between">
            <span className="tag">
              第 {item ? item.right + item.wrong + 1 : 1} 次遇见 · {stage === 'spell' ? '拼写' : '选中文'}
            </span>
            <span className="muted">
              {word.libShort} · {word.sectionLabel}
            </span>
          </div>

          {canRollback && last && (
            <div className="row">
              <button
                type="button"
                className="chip"
                onClick={() => {
                  setVerdict(last)
                  setRollback(true)
                }}
              >
                回看上一词 · {last.word.en}
              </button>
            </div>
          )}

          {stage === 'choice' && choice ? (
            <>
              <div className="sprint-word">
                {word.en}
                {word.pos && <span className="sprint-pos">{word.pos} {POS_LABELS[word.pos] ?? ''}</span>}
              </div>
              <div className="row sprint-tools">
                <button type="button" onClick={() => say(word.en)}>
                  朗读
                </button>
                <button type="button" className="pass-btn" onClick={passWord}>
                  借过
                </button>
                {item?.wrong ? <span className="tag" data-tone="warn">错过 {item.wrong} 次</span> : null}
                {item?.mastered ? <span className="tag">已掌握</span> : null}
              </div>
              {(choice.options ?? []).map((o) => (
                <button key={o} type="button" className="option" onClick={() => answer(o === choice.answer, o)}>
                  {o}
                </button>
              ))}
            </>
          ) : (
            <>
              <div className="sprint-zh">{word.zh}</div>
              <div className="row sprint-tools">
                <span className="muted mono">
                  {word.pos || '—'} · {word.en.length} 个字母 · 首字母 {word.en.slice(0, 1)}
                </span>
                <button type="button" className="pass-btn" onClick={passWord}>
                  借过
                </button>
                {item?.wrong ? <span className="tag" data-tone="warn">错过 {item.wrong} 次</span> : null}
                {item?.mastered ? <span className="tag">已掌握</span> : null}
              </div>
              <button type="button" className="sprint-typed" data-empty={given ? undefined : '1'} onClick={() => setKbOpen(true)}>
                {given || (kbOpen ? '用下面的键盘拼写' : '点这里打开键盘')}
              </button>
            </>
          )}
        </section>
      )}

      {word && stage === 'spell' && !verdict && (
        <div className="kb-wrap">
          <div className="kb-bar">
            <button type="button" className="chip" onClick={() => setKbOpen((v) => !v)}>
              {kbOpen ? '收起键盘' : '展开键盘'}
            </button>
          </div>
          {kbOpen && (
            <Keyboard
              onKey={(ch) => setGiven((g) => (g + ch).slice(0, 40))}
              onBack={() => setGiven((g) => g.slice(0, -1))}
              onSubmit={submitSpell}
              onSkip={() => answer(false, given)}
              canSubmit={Boolean(given.trim())}
            />
          )}
        </div>
      )}

      {verdict && !libOpen && (
        <section className="panel sprint-q" {...swipe}>
          <div className="row-between">
            <span className="tag" data-tone={verdict.correct ? undefined : 'warn'}>
              {verdict.correct ? '答对' : '答错'}
            </span>
            <span className="muted">
              {verdict.word.libShort} · {verdict.stage === 'spell' ? '拼写' : '选中文'}
            </span>
          </div>
          <div className="sprint-word">{verdict.word.en}</div>
          <div className="sprint-zh">{verdict.word.zh}</div>
          {verdict.stage === 'spell' && !verdict.correct && (
            <div className="row">
              <span className="mono" style={{ color: 'var(--warn)' }}>{verdict.given || '（未作答）'}</span>
              <span className="mono" style={{ color: 'var(--ok)' }}>{verdict.word.en}</span>
            </div>
          )}
          {app.ai[verdict.word.id]?.sentence && (
            <div className="card-ai">
              <div>{app.ai[verdict.word.id]?.sentence}</div>
              <div className="muted">{app.ai[verdict.word.id]?.translation}</div>
            </div>
          )}
          <div className="row mark-row">
            {(['in', 'out'] as const).map((m) => {
              const cur = sprint.items[verdict.word.id]
              const on = (cur?.mark ?? defaultMark(cur)) === m
              return (
                <button
                  key={m}
                  type="button"
                  className="chip"
                  data-on={on ? '1' : '0'}
                  onClick={() => app.sprintMark(verdict.word.id, m, verdict.correct)}
                >
                  {m === 'in' ? '进沉淀' : '不进沉淀'}
                </button>
              )
            })}
            {sprint.items[verdict.word.id]?.waived ? <span className="tag" data-tone="ok">已算掌握</span> : null}
          </div>
          <div className="row sprint-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setVerdict(null)
                setRollback(false)
              }}
            >
              {rollback ? '返回当前题' : '下一题'}
            </button>
            <button
              type="button"
              className="pass-btn"
              onClick={() => {
                app.sprintPass(verdict.word.id)
                setVerdict(null)
                setRollback(false)
                setLast(null)
                setGiven('')
              }}
            >
              借过
            </button>
            <button type="button" onClick={() => say(verdict.word.en)}>
              朗读
            </button>
          </div>
        </section>
      )}

      <Game2048 game={sprint.game} canMove={sprint.canMove} fx={app.gameFx} onMove={app.sprintMove} onNewBoard={app.sprintNewBoard} />
    </div>
  )
}
