import raw from '../data/lexicon.json'
import type { LexEntry, LexUnit, Lexicon, SectionKey, Word } from './types'

export const LEX = raw as unknown as Lexicon

export const SECTION_LABELS: Record<SectionKey, string> = {
  words: '单词',
  phrases: '词语',
  names: '专有名词'
}

/** 词性缩写 → 中文，卡片上只在小标签里出现一次 */
export const POS_LABELS: Record<string, string> = {
  'n.': '名',
  'v.': '动',
  'vt.': '及物',
  'vi.': '不及物',
  'a.': '形',
  'ad.': '副',
  'prep.': '介'
}

/**
 * 自建词整库一条，词条只存在本机。批次号形状的 id 前缀留一个不跟任何拍照批次撞车的，
 * 免得旧存档里的进度串到自建词上。
 */
export const CUSTOM_UNIT = 'ME'
export const CUSTOM_LABEL = '我的词库'
export const CUSTOM_SHORT = '我的'

/**
 * 自建词条的最小形状：进度、沉淀、备份全按 id 认，所以分节由拼写现算，
 * 玩家把一个词改成词组时 id 不动，旧进度还挂在同一个号上。
 */
export interface CustomSeed {
  id: string
  en: string
  zh: string
  num: number
  section: SectionKey
}

function customWord(c: CustomSeed): Word {
  return {
    id: c.id,
    num: c.num,
    en: c.en,
    pos: '',
    zh: c.zh,
    reading: 0,
    unitId: CUSTOM_UNIT,
    unitLabel: CUSTOM_LABEL,
    unitShort: CUSTOM_SHORT,
    book: 0,
    libId: CUSTOM_UNIT,
    libShort: CUSTOM_SHORT,
    section: c.section,
    sectionLabel: SECTION_LABELS[c.section]
  }
}

function attach(u: LexUnit, lib: LibRef, section: SectionKey, e: LexEntry): Word {
  return {
    ...e,
    unitId: u.id,
    unitLabel: u.label,
    unitShort: u.short,
    book: u.book,
    libId: lib.id,
    libShort: lib.short,
    section,
    sectionLabel: SECTION_LABELS[section]
  }
}

/**
 * 一个可选词库 = 一张词表。一个教材批次要么整批一库（还没按 Reading 归类），
 * 要么拆成 Reading One / Reading Two 两库；四级整表一库。
 * 拆表只动词库归属，词条 id 一律冻结，所以旧存档里每一条进度都还在原词上。
 * 界面上说的是「第几本 Unit 几」（全名和短名都从 u.label / u.short 来），
 * 批次号 B 只活在词条 id 前缀里，不再出现在任何一处显示上。
 * 词库 id 仍然由批次号拼出来（B3U6R1），那是存档的 key，跟本号可以不一致。
 */
interface LibRef {
  id: string
  label: string
  short: string
}

const READING_EN: Record<number, string> = { 1: 'One', 2: 'Two' }

/** 批次号 → Reading 号 → 词库。Reading 0 表示这批只出一库。 */
function libsOfUnit(u: LexUnit): Map<number, LibRef> {
  const readings = new Set(u.sections.flatMap((s) => s.entries.map((e) => e.reading)))
  const map = new Map<number, LibRef>()
  for (const r of readings) {
    if (r === 0) {
      map.set(r, u.pending
        ? { id: u.id, label: `${u.label} · 待归类`, short: u.short }
        : { id: u.id, label: u.label, short: u.short })
    } else {
      map.set(r, { id: `${u.id}R${r}`, label: `${u.label} · Reading ${READING_EN[r] ?? r}`, short: `${u.short}·R${r}` })
    }
  }
  return map
}

const UNIT_LIBS = new Map<string, Map<number, LibRef>>(LEX.units.map((u) => [u.id, libsOfUnit(u)]))

/** 拍照词表解析出来的那一份，永远不变，重建时是它的底座 */
const STATIC_ALL: Word[] = LEX.units.flatMap((u) =>
  u.sections.flatMap((s) => s.entries.map((e) => attach(u, UNIT_LIBS.get(u.id)!.get(e.reading)!, s.key, e)))
)

/**
 * 冲刺按词库整取整放，所以切分口径以导入源为准，不在站内再拆。
 * 词库 id：未拆分的批次沿用批次号，拆过的批次是「批次号 + R + Reading 号」。
 */
export interface Library extends LibRef {
  unitId: string
  /** 0 = 整批一库，1 / 2 = Reading One / Two */
  reading: number
  ids: string[]
  /** 玩家自己写的词条挂在这一库下：词表换版、指纹核对、待归类统计都要绕开它 */
  custom?: boolean
}

/** 词库面板的次序按「同一本挨着」排：拍照批次号只决定词条 id，不决定显示顺序 */
const LIB_ORDER = new Map(LEX.units.map((u) => [u.id, u.book * 100 + u.unit]))

const STATIC_LIBS: Library[] = LEX.units
  .flatMap((u) => {
    const byReading = new Map<number, string[]>()
    for (const s of u.sections) for (const e of s.entries) {
      const bucket = byReading.get(e.reading)
      if (bucket) bucket.push(e.id)
      else byReading.set(e.reading, [e.id])
    }
    const refs = UNIT_LIBS.get(u.id)!
    return [...byReading]
      .sort((a, b) => a[0] - b[0])
      .map(([reading, ids]) => ({ ...refs.get(reading)!, unitId: u.id, reading, ids }))
  })
  .sort((a, b) => (LIB_ORDER.get(a.unitId)! - LIB_ORDER.get(b.unitId)!) || a.reading - b.reading)

/**
 * 运行时索引。自建词是能在会话中途增减的，所以这些容器只建一次、原地重建内容：
 * 视图里到处直接引着 ALL / LIBS，换成新对象就等于界面上还挂着旧词表。
 */
export const ALL: Word[] = []
export const WORD_BY_ID = new Map<string, Word>()
export const LIBS: Library[] = []
export const LIB_BY_ID = new Map<string, Library>()
const LIB_BY_ENTRY = new Map<string, string>()
const FORM_LIBS = new Map<string, Set<string>>()

export const COUNT = { total: 0, words: 0, phrases: 0, names: 0, units: 0 }

/** 教材单元与四级都收了的词形，单词本里单独可筛 */
export let SHARED_COUNT = 0

/** 词形相同的算同一个：同一个词既在教材单元又在四级里时，两边筛选都要查得到它 */
const FORM_KEY = (en: string) => en.toLowerCase().replace(/[^a-z'-]/g, '')

/** 把自建词条并进运行时索引，一次并完，视图拿到的永远是同一批容器 */
export function setCustomWords(seeds: CustomSeed[]): void {
  const words = seeds.map(customWord)

  ALL.length = 0
  ALL.push(...STATIC_ALL, ...words)

  WORD_BY_ID.clear()
  LIB_BY_ENTRY.clear()
  for (const w of ALL) {
    WORD_BY_ID.set(w.id, w)
    LIB_BY_ENTRY.set(w.id, w.libId)
  }

  LIBS.length = 0
  LIBS.push(...STATIC_LIBS)
  // 一条都没有也挂着这个库：词库面板里那一行「我的词库」是加词的入口，
  // 空库选进作用域不影响本轮总数，加完词立刻按选中的库排进队列
  LIBS.push({
    id: CUSTOM_UNIT,
    unitId: CUSTOM_UNIT,
    reading: 0,
    label: CUSTOM_LABEL,
    short: CUSTOM_SHORT,
    ids: words.map((w) => w.id),
    custom: true
  })
  LIB_BY_ID.clear()
  for (const l of LIBS) LIB_BY_ID.set(l.id, l)

  FORM_LIBS.clear()
  for (const w of ALL) {
    const key = FORM_KEY(w.en)
    if (!key) continue
    const set = FORM_LIBS.get(key)
    if (set) set.add(w.libId)
    else FORM_LIBS.set(key, new Set([w.libId]))
  }

  COUNT.total = ALL.length
  COUNT.words = ALL.filter((w) => w.section === 'words').length
  COUNT.phrases = ALL.filter((w) => w.section === 'phrases').length
  COUNT.names = ALL.filter((w) => w.section === 'names').length
  // 顶栏写的是「几个词库」，口径要和词库面板一致，所以数词库不数拍照批次
  COUNT.units = LIBS.length

  SHARED_COUNT = [...FORM_LIBS.values()].filter((s) => s.size > 1).length
}

/** 没有自建词的设备：开机就是拍照词表那一套，一个字节都不差 */
setCustomWords([])

export function wordsOf(unitId: string, section?: SectionKey): Word[] {
  return ALL.filter((w) => w.unitId === unitId && (!section || w.section === section))
}

/** 当前所有词库 id：自建词加进来之后新开一轮要能带上它，所以现取不快照 */
export const allLibIds = (): string[] => LIBS.map((l) => l.id)

/** 这个词形库里有没有（自建词也算）：加词时挡住重复，exceptId 留给改词时放行自己 */
export function formTaken(en: string, exceptId = ''): boolean {
  const key = FORM_KEY(en)
  if (!key) return false
  return ALL.some((w) => w.id !== exceptId && FORM_KEY(w.en) === key)
}

/**
 * 词条属于哪个词库。拆表之后词库 id 不再等于 id 前缀（B2U5R1 的前缀是 B2U5），
 * 所以必须查表；前缀只留给查不到的历史 id 兜底。
 */
export const libOf = (id: string): string => LIB_BY_ENTRY.get(id) ?? id.slice(0, id.indexOf('-'))

/**
 * 旧存档的 scope 记的是批次号：一个批次拆成两张词表后，那个号就不再是任何词库了。
 * 载入时按这张表展开，正在跑的这轮才不会莫名少掉一个词库。
 */
export const LIB_MIGRATION = new Map<string, string[]>(
  LEX.units
    .filter((u) => u.sections.some((s) => s.entries.some((e) => e.reading > 0)))
    .map((u) => [u.id, LIBS.filter((l) => l.unitId === u.id).map((l) => l.id)])
)

/** 这个词形在哪些词库里出现（含同名异写的其它条目） */
export const libsOf = (w: Word): string[] => [...(FORM_LIBS.get(FORM_KEY(w.en)) ?? [w.libId])]
