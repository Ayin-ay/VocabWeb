import { FORMULAS, buildQuestion, pickParams } from './formulas'
import type { P, Question } from './formulas'
import { shuffle } from './quiz'

/** 连对两次算这条背到位，移出本轮队列 */
export const STREAK = 2
/** 答错插回靠前的位置，马上再考一次 */
export const FRONT = 3
/** 每答完一题，按这个概率从早已背到的题里抽一道回炉 */
export const REVIEW_RATE = 1 / 5

export const DAY = 86_400_000
export const dayKey = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** 队列里排的是「某条公式 + 这一次代入的参数」，同一条公式每轮参数可以不同 */
export interface Slot {
  id: string
  p: P
}

export interface DrillItem {
  right: number
  wrong: number
  streak: number
  /** 「太简单，先跳过」按一次记，不影响连对 */
  skips: number
  masteredDay: string | null
}

export interface DrillState {
  roster: string[]
  queue: Slot[]
  items: Record<string, DrillItem>
  round: number
  reviewOn: boolean
  startedAt: string
  finishedAt: string | null
}

const blank = (): DrillItem => ({ right: 0, wrong: 0, streak: 0, skips: 0, masteredDay: null })

const ALL_IDS = FORMULAS.map((it) => it.id)

export function newDrill(round = 1): DrillState {
  const queue: Slot[] = shuffle(ALL_IDS.map((id) => ({ id, p: pickParams(id, Math.random) })))
  return {
    roster: ALL_IDS,
    queue,
    items: Object.fromEntries(ALL_IDS.map((id) => [id, blank()])),
    round,
    reviewOn: true,
    startedAt: new Date().toISOString(),
    finishedAt: null
  }
}

const done = (s: DrillState): DrillState => ({ ...s, finishedAt: s.queue.length ? null : s.finishedAt ?? new Date().toISOString() })

/**
 * 判分由玩家自己点（记住了 / 没记住），系统只按规则挪队列：
 * 记住 → 连对 +1，到两次出队并记掌握日；没记住 → 清零并插回队首三个之内。
 * 答完再按 1/5 概率抽一道早已背到的题回炉。
 */
export function answer(state: DrillState, id: string, correct: boolean, rate = REVIEW_RATE, rnd: () => number = Math.random): DrillState {
  const next = applyAnswer(state, id, correct)
  return done(next.reviewOn ? drawReview(next, rate, rnd) : next)
}

function applyAnswer(state: DrillState, id: string, correct: boolean): DrillState {
  if (!state.queue[0] || state.queue[0].id !== id) return state
  const queue = state.queue.slice(1)
  const items = { ...state.items }
  const it: DrillItem = { ...(items[id] ?? blank()) }

  if (correct) {
    it.right += 1
    it.streak += 1
    if (it.streak >= STREAK) it.masteredDay = dayKey()
  } else {
    it.wrong += 1
    it.streak = 0
    it.masteredDay = null
  }
  items[id] = it

  // 没背到位就还在队里：答错马上重考，答对排到队尾换个间隔
  if (it.streak < STREAK) queue.splice(correct ? queue.length : Math.min(FRONT, queue.length), 0, { id, p: state.queue[0]!.p })
  return { ...state, queue, items }
}

/** 早已背到位、今天没回炉过、这会儿也不在队列里的题 */
export function reviewPool(state: DrillState): string[] {
  const today = dayKey()
  const inQueue = new Set(state.queue.map((s) => s.id))
  return state.roster.filter((id) => {
    const it = state.items[id]
    return Boolean(it) && it!.streak >= STREAK && it!.masteredDay !== null && it!.masteredDay !== today && !inQueue.has(id)
  })
}

/** 抽一道旧题插到队首，参数重新随一次 */
export function drawReview(state: DrillState, rate = REVIEW_RATE, rnd: () => number = Math.random): DrillState {
  if (rnd() >= rate) return state
  const pool = reviewPool(state)
  if (!pool.length) return state
  const id = pool[Math.floor(rnd() * pool.length) % pool.length]!
  return { ...state, queue: [{ id, p: pickParams(id, rnd) }, ...state.queue] }
}

/**
 * 跳过 = 这题我嫌太简单，这轮不想判：连对不清零、也不算答对，
 * 只排到队尾让本轮还会再见到它，之后照样进回顾池。
 */
export function skip(state: DrillState, id: string): DrillState {
  if (!state.queue[0] || state.queue[0].id !== id) return state
  const slot = state.queue[0]
  const queue = [...state.queue.slice(1), slot]
  const it: DrillItem = { ...(state.items[id] ?? blank()) }
  return done({ ...state, queue, items: { ...state.items, [id]: { ...it, skips: it.skips + 1 } } })
}

/** 本轮练完后再来一轮：全部重洗，连对清零，历史计数与原样留着 */
export function requeue(state: DrillState): DrillState {
  const items: Record<string, DrillItem> = {}
  for (const id of state.roster) {
    const it = state.items[id] ?? blank()
    items[id] = { ...it, streak: 0 }
  }
  return {
    roster: state.roster,
    queue: shuffle(state.roster.map((id) => ({ id, p: pickParams(id, Math.random) }))),
    items,
    round: state.round + 1,
    reviewOn: state.reviewOn,
    startedAt: new Date().toISOString(),
    finishedAt: null
  }
}

/** 只重排还没到位的那些，已背到位的不回来捣乱 */
export function resetProgress(state: DrillState): DrillState {
  return { ...newDrill(1), reviewOn: state.reviewOn }
}

export function setReview(state: DrillState, on: boolean): DrillState {
  return state.reviewOn === on ? state : { ...state, reviewOn: on }
}

export const frontQuestion = (state: DrillState): Question | null => {
  const slot = state.queue[0]
  return slot ? buildQuestion(slot.id, slot.p) : null
}

export interface DrillStats {
  total: number
  pending: number
  mastered: number
  right: number
  wrong: number
  skips: number
  accuracy: number
  review: number
}

export function stats(state: DrillState): DrillStats {
  let right = 0
  let wrong = 0
  let skips = 0
  let mastered = 0
  for (const id of state.roster) {
    const it = state.items[id]
    if (!it) continue
    right += it.right
    wrong += it.wrong
    skips += it.skips
    if (it.streak >= STREAK) mastered += 1
  }
  const asked = right + wrong
  return {
    total: state.roster.length,
    pending: state.queue.length,
    mastered,
    right,
    wrong,
    skips,
    accuracy: asked ? Math.round((right / asked) * 100) : 0,
    review: reviewPool(state).length
  }
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0
const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)
const isSlot = (x: unknown): x is Slot => Boolean(x) && typeof (x as Slot).id === 'string' && !!FORMULAS.find((it) => it.id === (x as Slot).id)

/** 存档可能来自旧版本或手改过的 localStorage，读进来先洗一遍 */
export function normalize(state: DrillState | null | undefined): DrillState | null {
  if (!state || !Array.isArray(state.roster) || !Array.isArray(state.queue) || !state.items) return null
  const roster = state.roster.filter((id, i) => FORMULAS.some((it) => it.id === id) && state.roster.indexOf(id) === i)
  if (!roster.length) return null
  const items: Record<string, DrillItem> = {}
  for (const id of roster) {
    const s = state.items[id] as DrillItem | undefined
    items[id] = s && isNum(s.right) && isNum(s.wrong) && isNum(s.streak)
      ? {
          right: s.right,
          wrong: s.wrong,
          streak: s.streak,
          skips: isNum(s.skips) ? s.skips : 0,
          masteredDay: isDay(s.masteredDay) ? s.masteredDay : null
        }
      : blank()
  }
  // 队列只留还没背到位的，顺序照存档原样；想当然重排等于把正在默写的那题换掉
  const pending = new Set(roster.filter((id) => (items[id]?.streak ?? 0) < STREAK))
  const seen = new Set<string>()
  const kept: Slot[] = []
  for (const slot of state.queue) {
    if (!isSlot(slot) || !pending.has(slot.id) || seen.has(slot.id)) continue
    seen.add(slot.id)
    kept.push(slot)
  }
  const queue = [...kept, ...shuffle([...pending].filter((id) => !seen.has(id)).map((id) => ({ id, p: pickParams(id, Math.random) })))]
  return {
    roster,
    queue,
    items,
    round: Number.isInteger(state.round) && state.round > 0 ? state.round : 1,
    reviewOn: state.reviewOn !== false,
    startedAt: typeof state.startedAt === 'string' ? state.startedAt : new Date().toISOString(),
    finishedAt: queue.length ? null : typeof state.finishedAt === 'string' ? state.finishedAt : new Date().toISOString()
  }
}
