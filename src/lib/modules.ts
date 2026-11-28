import type { ComponentType } from 'react'
import { CompositionView } from '../views/CompositionView'
import { CdrillView } from '../views/CdrillView'
import { DepositView } from '../views/DepositView'
import { FormulaView } from '../views/FormulaView'
import { ReportView } from '../views/ReportView'
import { SettingsView } from '../views/SettingsView'
import { SprintView } from '../views/SprintView'
import { WordbookView } from '../views/WordbookView'
import { CORPUS_TOTAL } from './composition'
import { TOTAL as CDRILL_TOTAL } from './cdrill'
import { inApp, siteVersion } from './appshell'
import { COUNT } from './lexicon'
import { stats as sprintStats } from './sprint'
import type { App } from '../state'
import type { ModuleId, ModuleProps, Screen } from './nav'

export interface ModuleDef {
  id: ModuleId
  /** 顶栏面包屑与首页卡标题 */
  name: string
  /** 首页卡副标题：只写这一屏此刻该看的数 */
  hint: (app: App) => string
  View: ComponentType<ModuleProps>
  /** 顶栏右侧要不要挂一个「换范围」开关，把这屏其余面板收起来 */
  bar?: (panels: boolean) => string
}

/**
 * 站内模块的唯一真值：顺序＝首页卡的顺序，App.tsx 只遍历它来渲染和切屏。
 * 加新模块＝写一个 view 文件 + 这里加一行，顶栏、首页、返回逻辑都不用再改。
 */
export const MODULES: ModuleDef[] = [
  {
    id: 'sprint',
    name: '冲刺',
    hint: (a) =>
      a.sprint ? `剩 ${a.sprint.queue.length} · 掌握 ${sprintStats(a.sprint).mastered}` : '还没开轮',
    View: SprintView
  },
  {
    id: 'report',
    name: '战绩',
    hint: (a) => `本周 ${a.dayWeek.answered} 题 · 掌握 ${a.dayWeek.mastered}`,
    View: ReportView
  },
  {
    id: 'wordbook',
    name: '单词本',
    hint: () => `${COUNT.total} 条 · ${COUNT.units} 个词库`,
    View: WordbookView
  },
  {
    id: 'deposit',
    name: '沉淀',
    hint: (a) =>
      a.deposit ? `待练 ${a.deposit.queue.length}` : a.missed ? `可收 ${a.missed}` : '没有错题',
    View: DepositView
  },
  {
    id: 'composition',
    name: '作文',
    hint: () => `${CORPUS_TOTAL} 张翻卡`,
    View: CompositionView
  },
  {
    id: 'formula',
    name: '公式',
    hint: (a) => (a.formula?.queue.length ? `待练 ${a.formula.queue.length}` : '没开'),
    View: FormulaView
  },
  {
    id: 'cdrill',
    name: 'C 程速刷',
    hint: (a) => (a.cdrill?.queue.length ? `待判 ${a.cdrill.queue.length} · 共 ${CDRILL_TOTAL} 条` : `没开 · 共 ${CDRILL_TOTAL} 条`),
    View: CdrillView,
    bar: (panels) => (panels ? '收起' : '换范围')
  },
  {
    id: 'settings',
    name: '设置',
    hint: () => `${inApp() ? 'App' : '网页'} v${siteVersion}`,
    View: SettingsView
  }
]

export const moduleOf = (screen: Screen): ModuleDef | undefined =>
  MODULES.find((m) => m.id === screen)

export const isModuleId = (v: string | null): v is ModuleId =>
  Boolean(v) && MODULES.some((m) => m.id === v)
