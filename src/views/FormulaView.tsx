import { useMemo, useRef, useState } from 'react'
import { Bar } from '../components/Bits'
import { MathExpr } from '../components/Math'
import { agrees, parse, pretty } from '../lib/expr'
import type { ExprError } from '../lib/expr'
import { FORMULAS, GROUP_LABEL, SHOW, paramText } from '../lib/formulas'
import type { Question } from '../lib/formulas'
import { frontQuestion, STREAK, stats } from '../lib/formuladrill'
import type { App } from '../state'

/** 显示一条线性写法：读不出来就原样给回，不让一个错字符把整题挤没 */
const show = (src: string): string => {
  try {
    return pretty(parse(src))
  } catch {
    return src
  }
}

const KEYPAD: { label: string; insert: string; title?: string }[][] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '.'].map((d) => ({ label: d, insert: d })),
  [...['x', 'a', 'b', 'k', 'e'].map((v) => ({ label: v, insert: v })), { label: 'π', insert: 'π', title: '圆周率，打 pi 也认' }],
  [
    { label: '+', insert: '+' },
    { label: '−', insert: '-' },
    { label: '*', insert: '*' },
    { label: '/', insert: '/' },
    { label: '^', insert: '^' },
    { label: '(', insert: '(' },
    { label: ')', insert: ')' },
    { label: '|', insert: '|', title: '绝对值竖线：|cos(x)|' },
    { label: '退格', insert: '' }
  ],
  ['ln(', 'sqrt(', 'abs(', 'sin(', 'cos(', 'tan('].map((fn) => ({ label: fn, insert: fn })),
  ['cot(', 'sec(', 'csc(', 'asin(', 'atan('].map((fn) => ({ label: fn, insert: fn }))
]

export function FormulaView({ app }: { app: App }) {
  const s = app.formula
  const [typed, setTyped] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [howto, setHowto] = useState(false)
  const [table, setTable] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const [anchor, setAnchor] = useState(0)

  const q: Question | null = useMemo(() => (s ? frontQuestion(s) : null), [s])
  // 题面变了就换一张白卷，别把上一题打的东西留下来
  const key = q ? `${q.id}:${JSON.stringify(q.p)}` : ''
  const lastKey = useRef(key)
  if (lastKey.current !== key) {
    lastKey.current = key
    setTyped('')
    setRevealed(false)
    setAnchor(0)
  }

  const st = useMemo(() => (s ? stats(s) : null), [s])

  const read = useMemo(() => {
    if (!q || !typed.trim()) return null
    try {
      return { text: pretty(parse(typed)), err: null as string | null }
    } catch (e) {
      return { text: '', err: (e as ExprError).message }
    }
  }, [typed, q])

  const check = useMemo(() => {
    if (!q || !revealed || !typed.trim()) return null
    if (!read || read.err) return null
    return agrees(typed, q.F, { ...q.p }, q.xs)
  }, [q, revealed, typed, read])

  /** 光标只在输入框本来就聚焦时挪：按键板一去 focus，手机的外接键盘就被顶出来了 */
  const place = (at: number) => {
    const el = inputRef.current
    if (el && document.activeElement === el) el.setSelectionRange(at, at)
  }

  const caret = (): number => inputRef.current?.selectionStart ?? anchor

  const insert = (text: string) => {
    if (!text) return
    const at = caret()
    setTyped(typed.slice(0, at) + text + typed.slice(at))
    setAnchor(at + text.length)
    requestAnimationFrame(() => place(at + text.length))
  }

  const backspace = () => {
    const at = caret()
    if (at <= 0) return
    setTyped(typed.slice(0, at - 1) + typed.slice(at))
    setAnchor(at - 1)
    requestAnimationFrame(() => place(at - 1))
  }

  const judge = (correct: boolean) => {
    if (!q) return
    app.formulaAnswer(q.id, correct)
  }

  if (!s || !st) return <section className="panel">公式默写台账正在准备…</section>

  const masteredPercent = st.total ? Math.round((st.mastered / st.total) * 100) : 0

  return (
    <div className="formula">
      <section className="panel formula-head">
        <div className="row-between">
          <div className="row">
            <span className="kpi">
              {st.mastered} / {st.total}<small>条背到位</small>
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

      {q ? (
        <section className="panel formula-q">
          <div className="formula-face">
            <span className="formula-int">∫</span>
            <span className="formula-f"><MathExpr src={q.f} /></span>
            <span className="formula-dx">dx</span>
            <span className="formula-eq">=</span>
            <span className="formula-blank">?</span>
          </div>
          {paramText(q.p) && <div className="muted">这题代入 {paramText(q.p)}</div>}

          <div className="field">
            <label htmlFor="fx">照计算器那样打出来，不用写 +C</label>
            <input
              id="fx"
              ref={inputRef}
              className="fill mono"
              value={typed}
              spellCheck={false}
              autoComplete="off"
              inputMode="none"
              enterKeyHint="done"
              /** 手机上一旦把焦点交给这个框，系统输入法就盖住按键板；触屏点击一律不给它焦点 */
              onPointerDown={(e) => {
                if (e.pointerType !== 'mouse') e.preventDefault()
              }}
              placeholder="例如 x/2*sqrt(4-x^2)+2*asin(x/2)"
              onChange={(e) => {
                setTyped(e.target.value)
                setAnchor(e.target.selectionStart ?? 0)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (!revealed) setRevealed(true)
                }
              }}
              onSelect={(e) => setAnchor(e.currentTarget.selectionStart ?? 0)}
            />
          </div>

          {read && !read.text && read.err ? <div className="notice" data-tone="warn">{read.err}</div> : null}
          {read && read.text ? <div className="formula-typed mono"><MathExpr src={typed} /></div> : null}

          <div className="kb formula-kb">
            {KEYPAD.map((row, i) => (
              <div className="kb-row" key={i} style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
                {row.map((k) => (
                  <button
                    type="button"
                    className="kb-key"
                    key={k.label}
                    title={k.title}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => (k.insert ? insert(k.insert) : backspace())}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
            ))}
          </div>

          {revealed ? (
            <>
              <div className="formula-a">
                <div className="formula-face">
                  <span className="formula-int">∫</span>
                  <span className="formula-f"><MathExpr src={q.f} /></span>
                  <span className="formula-dx">dx</span>
                  <span className="formula-eq">=</span>
                  <span className="formula-good"><MathExpr src={q.F} /></span>
                </div>
                {q.alt.length ? (
                  <div className="muted">
                    这么写也算对：{q.alt.map((a) => <span key={a} className="mono"><MathExpr src={a} /></span>)}
                  </div>
                ) : null}
                <div className="muted">{q.note}</div>
              </div>
              {check === 'same' ? <div className="notice" data-tone="ok">数值核对：你打的和标准答案在几个点上一样（写法不同也算）</div> : null}
              {check === 'diff' ? <div className="notice" data-tone="warn">数值核对：你打的和标准答案对不上，是不是括号或系数打错了</div> : null}
              {check === 'unknown' ? <div className="muted">取值点落不到定义域里，数值核对没做成，按你自己判</div> : null}
              {typed.trim() ? null : <div className="muted">这题没打东西，直接判就行</div>}
              <div className="row mark-row">
                <button type="button" className="btn-primary" onClick={() => judge(true)}>
                  记住了
                </button>
                <button type="button" onClick={() => judge(false)}>没记住</button>
                <button type="button" className="chip" onClick={() => q && app.formulaSkip(q.id)}>
                  跳过
                </button>
              </div>
            </>
          ) : (
            <div className="row sprint-actions">
              <button type="button" className="btn-primary" onClick={() => setRevealed(true)}>
                看答案
              </button>
              <button type="button" className="chip" onClick={() => q && app.formulaSkip(q.id)}>
                太简单，跳过
              </button>
              <button type="button" className="link-btn" onClick={() => setHowto((v) => !v)}>
                {howto ? '收起写法' : '怎么打'}
              </button>
            </div>
          )}

          {howto && !revealed ? (
            <div className="formula-howto">
              <div className="muted">乘号可以省：2*x、2x、x ln(x) 都认</div>
              <div className="muted">函数一律带括号：ln(x)、sqrt(a^2-x^2)、asin(x/a)，sin x 会当场提示</div>
              <div className="muted">优先级照计算器：1/2*a 是 ½a，想写 1/(2a) 必须加括号</div>
              <div className="muted">绝对值两种都收：abs(cos(x)) 或 |cos(x)|</div>
              <div className="muted">不用写 +C，也不用写 dx</div>
            </div>
          ) : null}
        </section>
      ) : (
        <section className="panel">
          <h3>本轮练完了 <small>{st.total} 条里背到位 {st.mastered} 个</small></h3>
          <div className="row">
            <button type="button" className="btn-primary" onClick={() => app.formulaAgain()}>
              再来一轮
            </button>
            <button type="button" onClick={() => app.formulaReset()}>
              清空记录，从头来
            </button>
          </div>
          <div className="muted">
            判对 {st.right} 次 · 判没记住 {st.wrong} 次 · 自己判的对率 {st.accuracy}% · 连对 {STREAK} 次才算到位
          </div>
        </section>
      )}

      <section className="panel">
        <div className="row-between">
          <div className="row">
            <button type="button" className="chip" data-on={s.reviewOn ? '1' : '0'} onClick={() => app.formulaReviewSet(!s.reviewOn)}>
              回炉抽查 {s.reviewOn ? '开' : '关'}
            </button>
            {s.reviewOn ? <span className="muted">每答完一题按 1/5 概率抽一道早已背到的，答对今天收工，答错打回没记住</span> : null}
          </div>
          <button type="button" className="link-btn" onClick={() => setTable((v) => !v)}>
            {table ? '收起背诵表' : '背功对照表 23 条'}
          </button>
        </div>
        {table ? (
          <>
            <div className="muted">左边是要积的东西，中间是要默写的答案——默写中途别看，看了这轮就不算默写</div>
            <div className="entry-list">
              {(['A', 'B', 'C'] as const).map((g) => (
                <div key={g} className="formula-group">
                  <div className="muted">{GROUP_LABEL[g]}</div>
                  {FORMULAS.filter((it) => it.group === g).map((it) => {
                    const it0 = s.items[it.id]
                    const sh = SHOW[it.id]!
                    return (
                      <div className="entry formula-entry" key={it.id} data-known={it0 && it0.streak >= STREAK ? '1' : '0'}>
                        <span className="num">{show(sh.f)}</span>
                        <span className="en mono">{show(sh.F)}</span>
                        <span className="zh">
                          连对 {it0?.streak ?? 0}/{STREAK} · 错 {it0?.wrong ?? 0} · 跳过 {it0?.skips ?? 0}
                          {it0?.masteredDay ? ` · ${it0.masteredDay} 背到` : ''}
                        </span>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          </>
        ) : null}
      </section>
    </div>
  )
}
