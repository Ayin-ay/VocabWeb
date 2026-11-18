export type SectionKey = 'words' | 'phrases' | 'names'

export interface LexEntry {
  id: string
  num: number
  en: string
  pos: string
  zh: string
}

export interface LexSection {
  key: SectionKey
  label: string
  title: string
  entries: LexEntry[]
}

export interface LexUnit {
  id: string
  book: number
  /** 这套教材只有一个册别，1/2 是同一个单元里的 Reading One / Reading Two；四级词库没有分 Reading，记 0 */
  reading: number
  unit: number
  label: string
  /** 词库全名太长，题卡与单词本那种窄位置用这个短名 */
  short: string
  sections: LexSection[]
}

export interface Lexicon {
  source: string
  builtAt: string
  total: number
  units: LexUnit[]
}

/** 词表条目 + 定位信息，站内一切交互都按 id 认，不依赖数组下标 */
export interface Word extends LexEntry {
  unitId: string
  unitLabel: string
  unitShort: string
  book: number
  /** 这个词来自单元里的第几张词表（Reading One / Two），四级词库为 0 */
  reading: number
  section: SectionKey
  sectionLabel: string
}

export type Grade = 'again' | 'hard' | 'good'

/** 一个词的复习档案：box 是记忆强度档位，due 是到期的「第几天」 */
export interface CardState {
  box: number
  due: number
  known: boolean
  lapses: number
  streak: number
  studiedAt?: string
}

export interface Settings {
  showZh: boolean
  ttsRate: number
  voiceURI: string
  /** 战绩图上显示的昵称，只存本机，空则图上写「一位同学」 */
  nick: string
  /** 签到判据：当天新增掌握到这个词数算签到成功，10–60 可调 */
  target: number
}

export interface LlmConfig {
  baseUrl: string
  apiKey: string
  model: string
  temperature: number
}

export interface AiNote {
  sentence: string
  translation: string
  collocations: string
  mnemonic: string
}

export interface QuizRecord {
  at: string
  kind: string
  units: string[]
  total: number
  correct: number
}

export type CorpusCat = 'word' | 'term' | 'phrase' | 'advanced' | 'sentence'

/** 作文语料卡片：正面中文，背面英文表达 */
export interface CorpusCard {
  id: string
  cat: CorpusCat
  zh: string
  en: string
  use?: string
  eg?: string
}

export interface CorpusUnit {
  id: string
  label: string
  theme: string
  cards: CorpusCard[]
}
