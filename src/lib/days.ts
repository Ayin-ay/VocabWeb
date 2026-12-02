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
  /**
   * 当天在 C 程速刷里做了几题：判对判错都算一笔，重复练同一题也算。
   * 打卡这两项只量练没练，不看正确率——正确率在各模块自己的台账里。
   */
  cdrill: number
  /** 当天默了几条公式（同上，答一次记一笔） */
  formula: number
  /** 当天见过的最高那局 2048 分数 */
  best: number
}

export type Days = Record<string, DayRow>

export const CN_OFFSET_MS = 8 * 60 * 60 * 1000
/** 只留最近这些天：够了算本周，也够榜上做趋势，不让存档无限涨 */
export const KEEP_DAYS = 120

export const blankDay = (): DayRow => ({ answered: 0, right: 0, wrong: 0, mastered: 0, deposited: 0, passed: 0, cdrill: 0, formula: 0, best: 0 })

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
      cdrill: cur.cdrill + (d.cdrill ?? 0),
      formula: cur.formula + (d.formula ?? 0),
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
      cdrill: acc.cdrill + r.cdrill,
      formula: acc.formula + r.formula,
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
    passed: Math.max(0, r.passed),
    cdrill: Math.max(0, r.cdrill),
    formula: Math.max(0, r.formula)
  }
}

export const accuracy = (r: DayRow): number => (r.answered ? Math.round((r.right / r.answered) * 100) : 0)

/**
 * 打卡看三项：单词算当天新增掌握，C 程速刷与公式只算当天做了多少题、默了多少条，不管对错。
 * min/max 是设置页滑杆的范围，存档里存了个离谱的数也要夹回来。
 */
export type TargetKind = 'words' | 'cdrill' | 'formula'

export interface TargetSpec {
  def: number
  min: number
  max: number
  /** 界面上写的那个名 */
  label: string
  /** 单位：词 / 题 / 条 */
  unit: string
  /** DayRow 里对应的那一格 */
  field: 'mastered' | 'cdrill' | 'formula'
}

export const TARGETS: Record<TargetKind, TargetSpec> = {
  /** 单词这项不许关（下限 10）：三项都能关掉时签到就成了摆设。另外两项 0 = 不查 */
  words: { def: 30, min: 10, max: 60, label: '单词', unit: '词', field: 'mastered' },
  cdrill: { def: 0, min: 0, max: 60, label: 'C 程速刷', unit: '题', field: 'cdrill' },
  formula: { def: 0, min: 0, max: 23, label: '公式', unit: '条', field: 'formula' }
}

export const KINDS: TargetKind[] = ['words', 'cdrill', 'formula']

/** 预制目标与上下限：设置里那一格仍叫 target，只指单词 */
export const DEFAULT_TARGET = TARGETS.words.def
export const TARGET_MIN = TARGETS.words.min
export const TARGET_MAX = TARGETS.words.max

export interface Targets {
  words: number
  cdrill: number
  formula: number
}

/** 0 是合法值（＝这一项不查）；只有负数、NaN 这种坏值才退回预制 */
export const clampTarget = (n: number, kind: TargetKind = 'words'): number => {
  const s = TARGETS[kind]
  const v = Math.trunc(n)
  if (!Number.isFinite(v) || v < 0) return s.def
  return Math.min(s.max, Math.max(s.min, v))
}

/** 这一项目前要不要查 */
export const required = (target: number): boolean => target > 0

/** 三项目标在设置档里各自的那把键（单词那把沿用旧的 target） */
export const SETTING_KEYS: Record<TargetKind, 'target' | 'cdrillTarget' | 'formulaTarget'> = {
  words: 'target',
  cdrill: 'cdrillTarget',
  formula: 'formulaTarget'
}

/** 从 settings 现算三项目标：老存档没那两个键就退回预制值 */
export const targetsOf = (s: Partial<Record<'target' | 'cdrillTarget' | 'formulaTarget', number>> | null | undefined): Targets => ({
  words: clampTarget(s?.[SETTING_KEYS.words] ?? TARGETS.words.def, 'words'),
  cdrill: clampTarget(s?.[SETTING_KEYS.cdrill] ?? TARGETS.cdrill.def, 'cdrill'),
  formula: clampTarget(s?.[SETTING_KEYS.formula] ?? TARGETS.formula.def, 'formula')
})

/** 三项一起算从今天起记：之前的日子根本没存速刷与公式的数，那批老日子只按单词判，别把已有的连签追溯成断签 */
export const CHECK3_FROM = '2026-12-02'

/** 目标为 0 的那项直接算到位；但那天连一行记录都没有仍算没签到，别靠关掉两项凭空签到 */
const hitOn = (row: DayRow | undefined, kind: TargetKind, target: number): boolean =>
  Boolean(row) && (!required(target) || (row![TARGETS[kind].field] ?? 0) >= target)

/** 这一天到没到位：CHECK3_FROM 起三项都要齐，之前的老日子只看单词 */
export function signed(days: Days, targets: Targets, key: string): boolean {
  const row = days[key]
  if (!row) return false
  if (!hitOn(row, 'words', targets.words)) return false
  if (key < CHECK3_FROM) return true
  return hitOn(row, 'cdrill', targets.cdrill) && hitOn(row, 'formula', targets.formula)
}

export interface CheckPart {
  kind: TargetKind
  label: string
  unit: string
  done: number
  target: number
  /** 目标设成 0：这一项今天不查，界面写「不要求」而不是「/0 题」 */
  off: boolean
  hit: boolean
}

export interface CheckIn {
  /** 今天设了量的那几项都到位了没 */
  hit: boolean
  /** 还差几项（关掉的那项不算），hit 时 0 */
  miss: number
  /** 三项各自的当日数与目标，界面和海报都读这一份 */
  parts: CheckPart[]
  /** 单词那一栏今天到手的新增掌握数 */
  done: number
  /** 单词这一栏还差几个 */
  need: number
  /** 已连续签到天数 */
  streak: number
  /** 存档留得住的范围内最长连签 */
  best: number
  /** 单词目标，留给旧显示 */
  target: number
  targets: Targets
  /** 这一天是不是只按单词判的那批老日子 */
  legacy: boolean
}

/**
 * 连续签到：断一天就归零。今天还没到位时，连签算的是截至昨天那一串，
 * 免得早上打开显示连签 0、练到位又变成 1，同一天里跳两次。
 * 只能回看 KEEP_DAYS 天，存档之外的老历史追不到。
 */
export function checkIn(days: Days, targets: Targets, key: string = nowKey()): CheckIn {
  const row = days[key]
  const parts: CheckPart[] = KINDS.map((kind) => {
    const spec = TARGETS[kind]
    const done = Math.max(0, row?.[spec.field] ?? 0)
    const target = targets[kind]
    const off = !required(target)
    return { kind, label: spec.label, unit: spec.unit, done, target, off, hit: off || done >= target }
  })
  const hit = signed(days, targets, key)
  const words = parts[0]!
  let streak = 0
  const from = hit ? 0 : 1
  while (streak < KEEP_DAYS && signed(days, targets, shift(key, -(from + streak)))) streak += 1
  let best = 0
  let run = 0
  for (let i = 0; i < KEEP_DAYS; i += 1) {
    if (signed(days, targets, shift(key, -i))) {
      run += 1
      if (run > best) best = run
    } else run = 0
  }
  return {
    hit,
    miss: hit ? 0 : parts.filter((p) => !p.hit).length,
    parts,
    done: words.done,
    need: Math.max(0, words.target - words.done),
    streak,
    best,
    target: words.target,
    targets,
    legacy: key < CHECK3_FROM
  }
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
      cdrill: isNum(r.cdrill) ? Math.trunc(r.cdrill) : 0,
      formula: isNum(r.formula) ? Math.trunc(r.formula) : 0,
      best: isNum(r.best) ? Math.max(0, Math.trunc(r.best)) : 0,
    }
  }
  return out
}
