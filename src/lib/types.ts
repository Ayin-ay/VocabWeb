export type SectionKey = 'words' | 'phrases' | 'names'

export interface LexEntry {
  id: string
  num: number
  en: string
  pos: string
  zh: string
  /** 这条来自单元里的第几张词表：1 = Reading One，2 = Reading Two，0 = 整批一库（四级，或还没归类的教材批次） */
  reading: number
}

export interface LexSection {
  key: SectionKey
  label: string
  title: string
  entries: LexEntry[]
}

export interface LexUnit {
  /** 拍照批次号：词条 id 的前缀，冻结不动，跟 book 可以不一致 */
  id: string
  /** 这批词表真正属于第几本书（raw 里 `#Book` 标的），只用于显示和同书干扰项 */
  book: number
  unit: number
  label: string
  /** 词库全名太长，题卡与单词本那种窄位置用这个短名 */
  short: string
  /** 这批拍照词表还没按 Reading 归类：整批先当一个词库，界面上要标出来 */
  pending: boolean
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
  /** 这个词属于哪个可选词库：一个批次拆成两张词表时，词条 id 不变、词库 id 变 */
  libId: string
  /** 题卡与单词本上的短名，跟着词库走 */
  libShort: string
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
  /** 签到判据之一：当天新增掌握到这个词数算单词那项到位，10–60 可调 */
  target: number
  /** 签到判据之二：当天在 C 程速刷做掉的题数（不管对错），0–60 可调，0＝这项不查（预制 0） */
  cdrillTarget: number
  /** 签到判据之三：当天默过的公式条数（不管对错），0–23 可调，0＝这项不查（预制 0） */
  formulaTarget: number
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
