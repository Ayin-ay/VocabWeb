import raw from '../data/cdrill.json'
import { shuffle } from './quiz'

/** 连对两次算这条背到位，移出本轮队列（沿用公式默写那套口径） */
export const STREAK = 2
/** 答错插回靠前的位置，马上再判一次 */
export const FRONT = 3
/** 每答完一题，按这个概率从早已背到的题里抽一道回炉 */
export const REVIEW_RATE = 1 / 5
/** 每轮题量：0 表示这个范围内全部 */
export const SIZES = [10, 20, 0] as const

export const DAY = 86_400_000
export const dayKey = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export type SrcId = 'full' | 'v1'

export interface Block {
  /** p = 题干文字，c = 代码段 */
  k: 'p' | 'c'
  s: string
}

export interface CItem {
  id: string
  no: number
  cl: string
  cn: string
  blocks: Block[]
  a: 'T' | 'F'
  why: string
  g: string
  src: SrcId
}

export interface Cluster {
  src: SrcId
  cl: string
  cn: string
}

export interface CDrillData {
  built: string
  src: string
  clusters: Cluster[]
  items: CItem[]
}

export interface CItemState {
  right: number
  wrong: number
  streak: number
  skips: number
  masteredDay: string | null
}

export interface LogEntry {
  id: string
  ok: boolean
}

/** 本轮范围：哪个版本、哪个考点簇、抽几题 */
export interface Scope {
  src: SrcId
  cl: string
  size: number
}

export interface CDrillState {
  scope: Scope
  roster: string[]
  queue: string[]
  items: Record<string, CItemState>
  log: LogEntry[]
  round: number
  reviewOn: boolean
  startedAt: string
  finishedAt: string | null
}

const DATA = raw as unknown as CDrillData
export const ITEMS: CItem[] = Array.isArray(DATA?.items) ? DATA.items : []
export const CLUSTERS: Cluster[] = Array.isArray(DATA?.clusters) ? DATA.clusters : []

const ITEM_BY_ID = new Map(ITEMS.map((it) => [it.id, it]))

export const itemOf = (id: string): CItem | undefined => ITEM_BY_ID.get(id)

export const SOURCES: { id: SrcId; name: string; count: number }[] = (['full', 'v1'] as SrcId[]).map((id) => ({
  id,
  name: id === 'full' ? '全面版' : '第一版',
  count: ITEMS.filter((it) => it.src === id).length
}))

export const TOTAL = ITEMS.length

export function clustersOf(src: SrcId): Cluster[] {
  return CLUSTERS.filter((c) => c.src === src && idsOf(src, c.cl).length > 0)
}

export function idsOf(src: SrcId, cl: string): string[] {
  return ITEMS.filter((it) => it.src === src && (!cl || it.cl === cl)).map((it) => it.id)
}

export const scopeText = (scope: Scope): string => {
  const src = SOURCES.find((s) => s.id === scope.src)
  const c = CLUSTERS.find((x) => x.src === scope.src && x.cl === scope.cl)
  return `${src ? src.name : scope.src}${c ? ' · ' + c.cn : ''}`
}

const blank = (): CItemState => ({ right: 0, wrong: 0, streak: 0, skips: 0, masteredDay: null })

const done = (s: CDrillState): CDrillState => ({
  ...s,
  finishedAt: s.queue.length ? null : s.finishedAt ?? new Date().toISOString()
})

function pick(ids: readonly string[], size: number): string[] {
  const all = shuffle(ids)
  if (!size || size >= all.length) return all
  return all.slice(0, size)
}

export function newDrill(scope: Scope, round = 1): CDrillState {
  const roster = pick(idsOf(scope.src, scope.cl), scope.size)
  return {
    scope,
    roster,
    queue: shuffle(roster),
    items: Object.fromEntries(roster.map((id) => [id, blank()])),
    log: [],
    round,
    reviewOn: true,
    startedAt: new Date().toISOString(),
    finishedAt: null
  }
}

const DEFAULT_SCOPE: Scope = { src: 'full', cl: '', size: 20 }

/** 首次进入：有档就用档里的范围，没有就全面版抽 20 题 */
export function ensure(state: CDrillState | null | undefined): CDrillState {
  const n = normalize(state)
  return n ?? newDrill(DEFAULT_SCOPE)
}

/**
 * 判分是点 T/F 自动完成的：对 → 连对 +1，到两次出队并记掌握日；
 * 错 → 连对清零、插回队首三个之内，本轮还会再考。答完按 1/5 抽旧题回炉。
 */
export function answer(
  state: CDrillState,
  id: string,
  ok: boolean,
  rate = REVIEW_RATE,
  rnd: () => number = Math.random
): CDrillState {
  if (!state.queue[0] || state.queue[0] !== id) return state
  const queue = state.queue.slice(1)
  const it: CItemState = { ...(state.items[id] ?? blank()) }
  if (ok) {
    it.right += 1
    it.streak += 1
    if (it.streak >= STREAK) it.masteredDay = dayKey()
  } else {
    it.wrong += 1
    it.streak = 0
    it.masteredDay = null
  }
  const items = { ...state.items, [id]: it }
  const log = [...state.log, { id, ok }]
  if (it.streak < STREAK) queue.splice(ok ? queue.length : Math.min(FRONT, queue.length), 0, id)
  const next: CDrillState = { ...state, queue, items, log }
  return done(next.reviewOn ? drawReview(next, rate, rnd) : next)
}

/** 早已背到位、今天没回炉过、这会儿不在队列里的题 */
export function reviewPool(state: CDrillState): string[] {
  const today = dayKey()
  const inQueue = new Set(state.queue)
  return Object.keys(state.items).filter((id) => {
    const it = state.items[id]
    return Boolean(it) && it!.streak >= STREAK && it!.masteredDay !== null && it!.masteredDay !== today && !inQueue.has(id)
  })
}

export function drawReview(state: CDrillState, rate = REVIEW_RATE, rnd: () => number = Math.random): CDrillState {
  if (rnd() >= rate) return state
  const pool = reviewPool(state)
  if (!pool.length) return state
  const id = pool[Math.floor(rnd() * pool.length) % pool.length]!
  return { ...state, queue: [id, ...state.queue] }
}

/** 跳过 = 这题我认得，这轮不想判：连对不清零，只排到队尾，之后照样进回炉池 */
export function skip(state: CDrillState, id: string): CDrillState {
  if (!state.queue[0] || state.queue[0] !== id) return state
  const queue = [...state.queue.slice(1), id]
  const it: CItemState = { ...(state.items[id] ?? blank()) }
  return done({ ...state, queue, items: { ...state.items, [id]: { ...it, skips: it.skips + 1 } } })
}

/** 改范围＝按新范围重开一轮，跨轮的连对记录留着 */
export function setScope(state: CDrillState, scope: Scope): CDrillState {
  if (state.scope.src === scope.src && state.scope.cl === scope.cl && state.scope.size === scope.size) return state
  const roster = pick(idsOf(scope.src, scope.cl), scope.size)
  const items = { ...state.items }
  for (const id of roster) if (!items[id]) items[id] = blank()
  return {
    ...state,
    scope,
    roster,
    queue: shuffle(roster),
    items,
    log: [],
    startedAt: new Date().toISOString(),
    finishedAt: null
  }
}

/** 本轮练完再来一轮：范围不变重抽样，连对清零，历史计数原样留着 */
export function requeue(state: CDrillState): CDrillState {
  const items = { ...state.items }
  for (const id of state.roster) items[id] = { ...(items[id] ?? blank()), streak: 0 }
  const queue = shuffle(state.roster)
  return {
    ...state,
    items,
    queue,
    log: [],
    round: state.round + 1,
    startedAt: new Date().toISOString(),
    finishedAt: queue.length ? null : new Date().toISOString()
  }
}

/** 只把这轮判错的题重新排一遍，判对的不回来捣乱 */
export function redrawWrong(state: CDrillState): CDrillState {
  const ids = [...new Set(state.log.filter((l) => !l.ok).map((l) => l.id))]
  if (!ids.length) return state
  const items = { ...state.items }
  for (const id of ids) items[id] = { ...(items[id] ?? blank()), streak: 0 }
  return { ...state, roster: ids, items, queue: shuffle(ids), log: [], round: state.round + 1, finishedAt: null }
}

export function setReview(state: CDrillState, on: boolean): CDrillState {
  return state.reviewOn === on ? state : { ...state, reviewOn: on }
}

export interface CStats {
  total: number
  pending: number
  masteredRound: number
  masteredAll: number
  right: number
  wrong: number
  skips: number
  accuracy: number
  review: number
}

export function stats(state: CDrillState): CStats {
  let right = 0
  let wrong = 0
  let skips = 0
  let masteredRound = 0
  for (const id of state.roster) {
    const it = state.items[id]
    if (!it) continue
    right += it.right
    wrong += it.wrong
    skips += it.skips
    if (it.streak >= STREAK) masteredRound += 1
  }
  const asked = right + wrong
  let masteredAll = 0
  for (const it of Object.values(state.items)) if (it.streak >= STREAK) masteredAll += 1
  return {
    total: state.roster.length,
    pending: state.queue.length,
    masteredRound,
    masteredAll,
    right,
    wrong,
    skips,
    accuracy: asked ? Math.round((right / asked) * 100) : 0,
    review: reviewPool(state).length
  }
}

/** 结算页按簇拆开看：每簇这轮判了几题、对几题 */
export function byCluster(state: CDrillState): { cl: string; cn: string; asked: number; right: number }[] {
  const agg = new Map<string, { cl: string; cn: string; asked: number; right: number }>()
  for (const l of state.log) {
    const it = ITEM_BY_ID.get(l.id)
    if (!it) continue
    const row = agg.get(it.cl) ?? { cl: it.cl, cn: it.cn, asked: 0, right: 0 }
    row.asked += 1
    if (l.ok) row.right += 1
    agg.set(it.cl, row)
  }
  return [...agg.values()].sort((a, b) => a.cl.localeCompare(b.cl))
}

export function wrongList(state: CDrillState): CItem[] {
  const ids = new Set(state.log.filter((l) => !l.ok).map((l) => l.id))
  return ITEMS.filter((it) => ids.has(it.id))
}

export function frontId(state: CDrillState): string | null {
  return state.queue[0] ?? null
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0
const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)
const isSrc = (x: unknown): x is SrcId => x === 'full' || x === 'v1'

/** 题库换版或手改过 localStorage 都可能留下对不上的 id，读进来先洗一遍 */
export function normalize(state: CDrillState | null | undefined): CDrillState | null {
  if (!state || !Array.isArray(state.roster) || !Array.isArray(state.queue) || !state.items) return null
  const src: SrcId = isSrc(state.scope?.src) ? state.scope.src : 'full'
  const cl = typeof state.scope?.cl === 'string' && CLUSTERS.some((c) => c.src === src && c.cl === state.scope.cl) ? state.scope.cl : ''
  const size = state.scope?.size === 0 || state.scope?.size === 10 ? state.scope.size : 20
  const roster = state.roster.filter((id, i) => ITEM_BY_ID.has(id) && state.roster.indexOf(id) === i)
  const pool = new Set(idsOf(src, cl))
  const kept = roster.filter((id) => pool.has(id))
  const ids = kept.length ? kept : pick(idsOf(src, cl), size)
  if (!ids.length) return null
  const items: Record<string, CItemState> = {}
  for (const id of ids) {
    const s = state.items[id] as CItemState | undefined
    items[id] =
      s && isNum(s.right) && isNum(s.wrong) && isNum(s.streak)
        ? { right: s.right, wrong: s.wrong, streak: s.streak, skips: isNum(s.skips) ? s.skips : 0, masteredDay: isDay(s.masteredDay) ? s.masteredDay : null }
        : blank()
  }
  const pending = new Set(ids.filter((id) => (items[id]?.streak ?? 0) < STREAK))
  const seen = new Set<string>()
  const queue: string[] = []
  for (const id of state.queue) {
    if (typeof id !== 'string' || !pending.has(id) || seen.has(id)) continue
    seen.add(id)
    queue.push(id)
  }
  const rest = [...pending].filter((id) => !seen.has(id))
  return {
    scope: { src, cl, size },
    roster: ids,
    queue: [...queue, ...shuffle(rest)],
    items,
    log: Array.isArray(state.log) ? state.log.filter((l) => l && ITEM_BY_ID.has(l.id) && typeof l.ok === 'boolean') : [],
    round: Number.isInteger(state.round) && state.round > 0 ? state.round : 1,
    reviewOn: state.reviewOn !== false,
    startedAt: typeof state.startedAt === 'string' ? state.startedAt : new Date().toISOString(),
    finishedAt: queue.length || rest.length ? null : new Date().toISOString()
  }
}

/**
 * 疑问集：他自己点的钩子，只存题号，原文/答案/判据现从 ITEMS 取。
 * 单独一份档（vocab.cdrill.asks.v1），不进冲刺队列、不影响出题，也不进卷王榜与签到。
 */
export interface Asks {
  ids: string[]
}

export const emptyAsks = (): Asks => ({ ids: [] })

/** 新加的排最前，再点一次就移出 */
export function toggleAsk(asks: Asks, id: string): Asks {
  return asks.ids.includes(id) ? { ids: asks.ids.filter((x) => x !== id) } : { ids: [id, ...asks.ids] }
}

/** 去重去空，但对不上的题号照样留着——他要看的是题号本身 */
export function normalizeAsks(x: unknown): Asks {
  const ids = (x as Asks | null)?.ids
  if (!Array.isArray(ids)) return emptyAsks()
  return { ids: ids.filter((id, i) => typeof id === 'string' && id && ids.indexOf(id) === i) }
}
