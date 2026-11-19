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
        ? { id: u.id, label: `${u.id} · 待归类`, short: u.id }
        : { id: u.id, label: u.label, short: u.short })
    } else {
      map.set(r, { id: `${u.id}R${r}`, label: `${u.label} · Reading ${READING_EN[r] ?? r}`, short: `${u.short}·R${r}` })
    }
  }
  return map
}

const UNIT_LIBS = new Map<string, Map<number, LibRef>>(LEX.units.map((u) => [u.id, libsOfUnit(u)]))

export const ALL: Word[] = LEX.units.flatMap((u) =>
  u.sections.flatMap((s) => s.entries.map((e) => attach(u, UNIT_LIBS.get(u.id)!.get(e.reading)!, s.key, e)))
)

export const WORD_BY_ID = new Map<string, Word>(ALL.map((w) => [w.id, w]))

export function wordsOf(unitId: string, section?: SectionKey): Word[] {
  return ALL.filter((w) => w.unitId === unitId && (!section || w.section === section))
}

export const COUNT = {
  total: ALL.length,
  words: ALL.filter((w) => w.section === 'words').length,
  phrases: ALL.filter((w) => w.section === 'phrases').length,
  names: ALL.filter((w) => w.section === 'names').length,
  units: LEX.units.length
}

/**
 * 冲刺按词库整取整放，所以切分口径以导入源为准，不在站内再拆。
 * 词库 id：未拆分的批次沿用批次号，拆过的批次是「批次号 + R + Reading 号」。
 */
export interface Library extends LibRef {
  unitId: string
  /** 0 = 整批一库，1 / 2 = Reading One / Two */
  reading: number
  ids: string[]
}

export const LIBS: Library[] = LEX.units.flatMap((u) => {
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

export const LIB_BY_ID = new Map<string, Library>(LIBS.map((l) => [l.id, l]))

const LIB_BY_ENTRY = new Map<string, string>(ALL.map((w) => [w.id, w.libId]))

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

/**
 * 词形 → 出现过的词库。同一个词既在教材单元又在四级里时，
 * 两边筛选都要查得到它，所以归属按词形算而不是按那一条 id 算。
 */
const FORM_KEY = (en: string) => en.toLowerCase().replace(/[^a-z'-]/g, '')
const FORM_LIBS = new Map<string, Set<string>>()
for (const w of ALL) {
  const key = FORM_KEY(w.en)
  if (!key) continue
  const set = FORM_LIBS.get(key)
  if (set) set.add(w.libId)
  else FORM_LIBS.set(key, new Set([w.libId]))
}

/** 这个词形在哪些词库里出现（含同名异写的其它条目） */
export const libsOf = (w: Word): string[] => [...(FORM_LIBS.get(FORM_KEY(w.en)) ?? [w.libId])]

/** 教材单元与四级都收了的词形，单词本里单独可筛 */
export const SHARED_COUNT = [...FORM_LIBS.values()].filter((s) => s.size > 1).length
