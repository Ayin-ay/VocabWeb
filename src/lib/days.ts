/**
 * 按天学习计数：冲刺与沉淀的每一次作答都往「今天」这一格上加一笔。
 * 存档里原本只有累计对错，没有任何时间戳，今日榜和本周榜只能从今天开始记。
 * 日界与周界一律按北京时间（UTC+8）算，跨设备才不会各说各话。
 */

/** 一格一天的计数 */
export interface DayRow {
  /** 作答次数，对错都算，冲刺与沉淀合在一起 */
  answered: number
  right: number
  wrong: number
  /** 当天净新增的「已掌握」：拼错撤销再拼对不会重复计一次 */
  mastered: number
  /** 当天从沉淀名单里通关移出的词数 */
  deposited: number
  /**
   * 当天借过的词数（净：取消借过会减回去）。
   * 单独一格记，绝不并进 mastered——借过不算今日战绩，也就不算签到。
   */
  passed: number
  /** 当天见过的最高那局 2048 分数 */
  best: number
}

export type Days = Record<string, DayRow>

export const CN_OFFSET_MS = 8 * 60 * 60 * 1000
/** 只留最近这些天：够了算本周，也够榜上做趋势，不让存档无限涨 */
export const KEEP_DAYS = 120

export const blankDay = (): DayRow => ({ answered: 0, right: 0, wrong: 0, mastered: 0, deposited: 0, passed: 0, best: 0 })

const pad = (n: number): string => String(n).padStart(2, '0')

const fmt = (ms: number): string => {
  const d = new Date(ms + CN_OFFSET_MS)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

/** 北京时间的日历日，键形如 2026-11-16 */
export const dayKey = (ts: number = Date.now()): string => fmt(ts)

/** 昼夜交界按北京时间判：夜里十一点半答题，别算成明天 */
export const nowKey = (): string => dayKey(Date.now())

const parse = (key: string): number => {
  const [y, m, d] = key.split('-').map(Number)
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}

/** 往前或往后挪几个日历日，跨年跨月都走这一条 */
const shift = (key: string, n: number): string => fmt(parse(key) + n * 86400000)

/** 这一周周一的日期键：D1 口径，周一 00:00（北京时间）归零 */
export function weekStart(key: string): string {
  const ms = parse(key)
  const shift = (new Date(ms).getUTCDay() + 6) % 7
  return fmt(ms - shift * 86400000)
}

/** 本周已经走过的七天键（含今天，未来的那几天不算进来） */
export function weekKeys(key: string = nowKey()): string[] {
  const start = parse(weekStart(key))
  const today = parse(key)
  const out: string[] = []
  for (let i = 0; i < 7 && start + i * 86400000 <= today; i += 1) out.push(fmt(start + i * 86400000))
  return out
}

/** 一条事件落到某一天：计数相加，最高分取峰值 */
export function add(days: Days, key: string, d: Partial<DayRow>): Days {
  const cur = days[key] ?? blankDay()
  return {
    ...days,
    [key]: {
      answered: cur.answered + (d.answered ?? 0),
      right: cur.right + (d.right ?? 0),
      wrong: cur.wrong + (d.wrong ?? 0),
      mastered: cur.mastered + (d.mastered ?? 0),
      deposited: cur.deposited + (d.deposited ?? 0),
      passed: cur.passed + (d.passed ?? 0),
      best: Math.max(cur.best, d.best ?? 0),
    },
  }
}

export function sum(days: Days, keys: string[]): DayRow {
  return keys.reduce<DayRow>((acc, k) => {
    const r = days[k]
    if (!r) return acc
    return {
      answered: acc.answered + r.answered,
      right: acc.right + r.right,
      wrong: acc.wrong + r.wrong,
      mastered: acc.mastered + r.mastered,
      deposited: acc.deposited + r.deposited,
      passed: acc.passed + r.passed,
      best: Math.max(acc.best, r.best),
    }
  }, blankDay())
}

export const todayRow = (days: Days, key: string = nowKey()): DayRow => sum(days, [key])

/** 本周行：mastered/deposited/passed 用 max(0, …) 兜一下，避免哪天撤销多了显示成负数 */
export function weekRow(days: Days, key: string = nowKey()): DayRow {
  const r = sum(days, weekKeys(key))
  return {
    ...r,
    mastered: Math.max(0, r.mastered),
    deposited: Math.max(0, r.deposited),
    passed: Math.max(0, r.passed)
  }
}

export const accuracy = (r: DayRow): number => (r.answered ? Math.round((r.right / r.answered) * 100) : 0)

/** 预制目标：每天新增掌握到这个词数算签到成功 */
export const DEFAULT_TARGET = 30
/** 设置里能调的上下限，存档里存了个离谱的数也要夹回来 */
export const TARGET_MIN = 10
export const TARGET_MAX = 60

export const clampTarget = (n: number): number => Math.min(TARGET_MAX, Math.max(TARGET_MIN, Math.trunc(n) || DEFAULT_TARGET))

/** 这一天到没到位：看当天净新增掌握，负数一律当没签到 */
export const signed = (days: Days, target: number, key: string): boolean =>
  (days[key]?.mastered ?? 0) >= clampTarget(target)

export interface CheckIn {
  /** 今天到位了没 */
  hit: boolean
  /** 今天到手的新增掌握词数 */
  done: number
  /** 还差几个词（hit 时 0） */
  need: number
  /** 已连续签到天数 */
  streak: number
  /** 存档留得住的范围内最长连签 */
  best: number
  target: number
}

/**
 * 连续签到：断一天就归零。今天还没到位时，连签算的是截至昨天那一串，
 * 免得早上打开显示连签 0、练到位又变成 1，同一天里跳两次。
 * 只能回看 KEEP_DAYS 天，存档之外的老历史追不到。
 */
export function checkIn(days: Days, target = DEFAULT_TARGET, key: string = nowKey()): CheckIn {
  const t = clampTarget(target)
  const hit = signed(days, t, key)
  const done = Math.max(0, days[key]?.mastered ?? 0)
  let streak = 0
  const from = hit ? 0 : 1
  while (streak < KEEP_DAYS && signed(days, t, shift(key, -(from + streak)))) streak += 1
  let best = 0
  let run = 0
  for (let i = 0; i < KEEP_DAYS; i += 1) {
    if (signed(days, t, shift(key, -i))) {
      run += 1
      if (run > best) best = run
    } else run = 0
  }
  return { hit, done, need: Math.max(0, t - done), streak, best, target: t }
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)

/** 存储里的东西一律先验一遍再用：坏格丢掉，别让它把榜算成 NaN */
export function normalize(raw: unknown): Days {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const cutoff = fmt(Date.now() - KEEP_DAYS * 86400000)
  const out: Days = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key < cutoff) continue
    const r = value as Partial<DayRow> | null
    if (!r || typeof r !== 'object') continue
    out[key] = {
      answered: isNum(r.answered) ? Math.max(0, Math.trunc(r.answered)) : 0,
      right: isNum(r.right) ? Math.max(0, Math.trunc(r.right)) : 0,
      wrong: isNum(r.wrong) ? Math.max(0, Math.trunc(r.wrong)) : 0,
      mastered: isNum(r.mastered) ? Math.trunc(r.mastered) : 0,
      deposited: isNum(r.deposited) ? Math.trunc(r.deposited) : 0,
      passed: isNum(r.passed) ? Math.trunc(r.passed) : 0,
      best: isNum(r.best) ? Math.max(0, Math.trunc(r.best)) : 0,
    }
  }
  return out
}
