import { useSyncExternalStore } from 'react'
import { CUSTOM_UNIT, formTaken, setCustomWords } from './lexicon'
import type { CustomSeed } from './lexicon'
import { KEYS, save } from './store'
import type { SectionKey } from './types'

/**
 * 我的词库：玩家自己写进去的词条，只存这台设备的 localStorage，一个字都不上云。
 * 存的是 { seq, items }，seq 是只增不减的序号发号器——删掉一个词也不回填号，
 * 否则新词会顶到旧词的 id 上，把那条进度、沉淀、借过的记录原样继承过来。
 */
export interface CustomEntry {
  id: string
  en: string
  zh: string
  num: number
  addedAt: string
}

export interface CustomState {
  seq: number
  items: CustomEntry[]
}

export type CustomResult = { ok: true; id: string } | { ok: false; error: string }

const MAX_EN = 40
const MAX_ZH = 40
/** 允许字母开头，中间可以有空格、连字符、撇号和括号：pick (sb.) up 这种也写得下来 */
const EN_OK = /^[A-Za-z][A-Za-z' .()-]*$/
/** 能靠键盘一个词一个词拼出来的才算单词，带空格或太长的只出选择题，不卡拼写关 */
const SPELLABLE = /^[A-Za-z]+(?:[-'][A-Za-z]+)*$/
const MAX_SPELL_LEN = 15

const cleanEn = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, MAX_EN)
const cleanZh = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, MAX_ZH)

/** 分节由拼写现算，所以把「apple」改成「apple pie」时词条 id 不用换 */
export const sectionOf = (en: string): SectionKey =>
  SPELLABLE.test(en) && en.length <= MAX_SPELL_LEN ? 'words' : 'phrases'

const idOf = (num: number) => `${CUSTOM_UNIT}-own-${num}`

/** 备份文件、localStorage 里的东西一律先过一遍这道闸：坏条目扔掉，id 按 num 重算 */
function adopt(raw: unknown): CustomState {
  let obj: unknown = raw
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw)
    } catch {
      obj = null
    }
  }
  if (!obj || typeof obj !== 'object') return { seq: 0, items: [] }
  const o = obj as Record<string, unknown>
  const list = Array.isArray(o.items) ? o.items : []
  const items: CustomEntry[] = []
  const seen = new Set<string>()
  for (const e of list) {
    if (!e || typeof e !== 'object') continue
    const i = e as Record<string, unknown>
    const en = cleanEn(String(i.en ?? ''))
    const zh = cleanZh(String(i.zh ?? ''))
    const num = Number(i.num)
    if (!en || !zh || !Number.isInteger(num) || num <= 0 || seen.has(en.toLowerCase())) continue
    seen.add(en.toLowerCase())
    items.push({ id: idOf(num), en, zh, num, addedAt: typeof i.addedAt === 'string' ? i.addedAt : '' })
  }
  const maxNum = items.reduce((m, i) => Math.max(m, i.num), 0)
  const seq = Number.isInteger(o.seq) ? Math.max(Number(o.seq), maxNum) : maxNum
  return { seq, items }
}

const seedsOf = (items: CustomEntry[]): CustomSeed[] =>
  items.map((i) => ({ id: i.id, en: i.en, zh: i.zh, num: i.num, section: sectionOf(i.en) }))

/** 无痕模式、微信内置浏览器下 localStorage 直接抛错：按没有自建词处理，会话内照样能加 */
function readStored(): CustomState {
  try {
    return adopt(localStorage.getItem(KEYS.custom))
  } catch {
    return { seq: 0, items: [] }
  }
}

let state: CustomState = readStored()

/** 快照引用必须稳定，否则 useSyncExternalStore 每帧都认为数据变了 */
let items = state.items
const subs = new Set<() => void>()

setCustomWords(seedsOf(items))

function commit(next: CustomState) {
  state = next
  items = next.items
  save(KEYS.custom, next)
  setCustomWords(seedsOf(next.items))
  for (const fn of [...subs]) fn()
}

const subscribe = (fn: () => void) => {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}

export const customItems = (): CustomEntry[] => items

/** 备份文件里那一段原样照这个形状存：{ seq, items } */
export const customSnapshot = (): CustomState => state

/** 词表索引变了要立刻反映到单词本、词库面板和顶栏计数上 */
export function useCustom(): CustomEntry[] {
  return useSyncExternalStore(subscribe, customItems, customItems)
}

const check = (en: string, zh: string): string => {
  if (!en) return '英文要填'
  if (!EN_OK.test(en)) return '英文要字母开头，中间可以有空格、连字符、撇号和括号'
  if (!zh) return '中文要填'
  return ''
}

export function customAdd(enRaw: string, zhRaw: string): CustomResult {
  const en = cleanEn(enRaw)
  const zh = cleanZh(zhRaw)
  const bad = check(en, zh)
  if (bad) return { ok: false, error: bad }
  if (formTaken(en)) return { ok: false, error: `「${en}」词库里已经有了` }
  const num = state.seq + 1
  const entry: CustomEntry = { id: idOf(num), en, zh, num, addedAt: new Date().toISOString() }
  commit({ seq: num, items: [...items, entry] })
  return { ok: true, id: entry.id }
}

/** 改拼写或释义，id 与序号都不动；分节可能变，出题那头的 stage 由调用方跟着修 */
export function customEdit(id: string, enRaw: string, zhRaw: string): CustomResult {
  if (!items.some((i) => i.id === id)) return { ok: false, error: '这个自建词已经不在了' }
  const en = cleanEn(enRaw)
  const zh = cleanZh(zhRaw)
  const bad = check(en, zh)
  if (bad) return { ok: false, error: bad }
  if (formTaken(en, id)) return { ok: false, error: `「${en}」词库里已经有了` }
  commit({ seq: state.seq, items: items.map((i) => (i.id === id ? { ...i, en, zh } : i)) })
  return { ok: true, id }
}

/** 删除只摘词条本身，进度账由调用方一并清掉，号头留着不发回去 */
export function customRemove(id: string): boolean {
  if (!items.some((i) => i.id === id)) return false
  commit({ seq: state.seq, items: items.filter((i) => i.id !== id) })
  return true
}

/**
 * 导入备份时先走这一步再校验词库指纹：别的设备上写的自建词在本机没有词条，
 * 不先登记进索引，那些词的进度会被当成「当前词库里找不到」直接拒掉整个文件。
 * 号头只增不减——一份没有自建词的旧备份不该把本机用过的号清零，那等于允许复用。
 */
export function customApply(raw: unknown): number {
  const next = adopt(raw)
  commit({ seq: Math.max(next.seq, state.seq), items: next.items })
  return next.items.length
}
