import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { KEYS, loadMap, probeStorage, save, useJson, useMap, useObject } from './lib/store'
import { DEFAULT_LLM } from './lib/llm'
import { move as move2048, newGame } from './lib/game2048'
import type { Dir } from './lib/game2048'
import { fxMemory, fxMove, fxPenalty } from './lib/gamefx'
import type { FxMemory, GameFx } from './lib/gamefx'
import {
  addLib,
  answer as sprintAnswerOf,
  drawReview,
  dropWord,
  enqueueWord,
  initSprint,
  normalize as normalizeSprint,
  pass as passSprint,
  removeLib,
  restage,
  restart as sprintRestartOf,
  reviewPool,
  rewardOf,
  setMark,
  unpass as unpassSprint
} from './lib/sprint'
import type { SprintState } from './lib/sprint'
import {
  answer as depositAnswerOf,
  DEPOSIT_STREAK,
  drop as depositDrop,
  newDeposit,
  normalize as normalizeDeposit,
  requeue as depositRequeue,
  rosterOf
} from './lib/deposit'
import type { DepositState } from './lib/deposit'
import {
  answer as formulaAnswerOf,
  newDrill,
  normalize as normalizeDrill,
  requeue as formulaRequeue,
  setReview as formulaSetReview,
  skip as formulaSkipOf,
  STREAK as FORMULA_STREAK
} from './lib/formuladrill'
import type { DrillState } from './lib/formuladrill'
import {
  answer as cdrillAnswerOf,
  emptyAsks,
  ensure as cdrillEnsure,
  newDrill as cdrillNewDrill,
  normalize as normalizeCdrill,
  normalizeAsks,
  redrawWrong as cdrillRedrawWrong,
  requeue as cdrillRequeue,
  setReview as cdrillSetReview,
  setScope as cdrillSetScope,
  skip as cdrillSkipOf,
  STREAK as CDRILL_STREAK,
  toggleAsk
} from './lib/cdrill'
import type { Asks, CDrillState, Scope as CdrillScope } from './lib/cdrill'
import {
  answer as gardenAnswer,
  ensure as gardenEnsure,
  newGarden as gardenNew,
  normalize as normalizeGarden,
  tap as gardenTapOf
} from './lib/garden'
import type { GardenState } from './lib/garden'
import { add as addDay, dayKey, DEFAULT_TARGET, normalize as normalizeDays, TARGETS, todayRow, weekRow } from './lib/days'
import type { Days } from './lib/days'
import { DriftError, wrapBackup, unwrapBackup } from './lib/backup'
import { customAdd, customApply, customEdit, customRemove, useCustom } from './lib/custom'
import { grade as srsGrade, newCard } from './lib/srs'
import type { AiNote, CardState, Grade, LlmConfig, QuizRecord, Settings } from './lib/types'

export const DEFAULT_SETTINGS: Settings = {
  showZh: true,
  ttsRate: 0.9,
  voiceURI: '',
  nick: '',
  target: DEFAULT_TARGET,
  cdrillTarget: TARGETS.cdrill.def,
  formulaTarget: TARGETS.formula.def
}

export function useAppState() {
  const [progress, setProgress] = useMap<CardState>(KEYS.progress)
  const [settings, setSettings] = useObject<Settings>(KEYS.settings, DEFAULT_SETTINGS)
  const [llm, setLlm] = useObject<LlmConfig>(KEYS.llm, DEFAULT_LLM)
  const [ai, setAi] = useMap<AiNote>(KEYS.ai)
  const [records, setRecords] = useObject<{ items: QuizRecord[] }>(KEYS.records, { items: [] })

  const bump = useCallback(
    (id: string, g: Grade) => setProgress((p) => ({ ...p, [id]: srsGrade(p[id] ?? newCard(), g) })),
    [setProgress]
  )

  const setKnown = useCallback(
    (id: string, known: boolean) => setProgress((p) => ({ ...p, [id]: { ...(p[id] ?? newCard()), known } })),
    [setProgress]
  )

  const mergeAi = useCallback((chunk: Record<string, AiNote>) => setAi((prev) => ({ ...prev, ...chunk })), [setAi])

  const addRecord = useCallback(
    (r: QuizRecord) => setRecords((prev) => ({ items: [r, ...prev.items].slice(0, 200) })),
    [setRecords]
  )

  const [sprintRaw, setSprintRaw] = useJson<SprintState | null>(KEYS.sprint, null)

  useEffect(() => {
    if (!sprintRaw) setSprintRaw(initSprint())
  }, [sprintRaw, setSprintRaw])

  const sprint = sprintRaw ? normalizeSprint(sprintRaw) : null

  /**
   * 2048 的动效信号：只活在内存里，一个字都不进存档，所以刷新页面最多丢掉连击计数。
   * seq 每发生一次就加一，Game2048 拿它当 key 让动画重新起播。
   */
  const [gameFx, setGameFx] = useState<GameFx | null>(null)
  const fxMem = useRef<FxMemory | null>(null)

  const fxBump = useCallback((step: (mem: FxMemory) => { fx: GameFx; mem: FxMemory }, board: number[]) => {
    const r = step(fxMem.current ?? fxMemory(board))
    fxMem.current = r.mem
    setGameFx(r.fx)
  }, [])

  const fxReset = useCallback((board: number[]) => {
    fxMem.current = fxMemory(board)
    setGameFx(null)
  }, [])

  /** 按天计数：卷王榜的数据源，先从今天起记 */
  const [daysRaw, setDaysRaw] = useJson<Days>(KEYS.days, {})
  const days = useMemo(() => normalizeDays(daysRaw), [daysRaw])
  const dayToday = useMemo(() => todayRow(days), [days])
  const dayWeek = useMemo(() => weekRow(days), [days])
  const bumpDay = useCallback(
    (d: Parameters<typeof addDay>[2]) => setDaysRaw((prev) => addDay(normalizeDays(prev), dayKey(), d)),
    [setDaysRaw]
  )

  const sprintAnswer = useCallback(
    (id: string, correct: boolean) => {
      if (!sprint) return
      const res = sprintAnswerOf(sprint, id, correct)
      // 回顾复习：答完这题按概率把一个早先掌握的老词提到队首，抽题本身不另记一笔账
      const next = drawReview(res.state, reviewPool(res.state))
      setSprintRaw(next)
      if (!correct) fxBump((mem) => fxPenalty(mem, res.spawned, res.warned), next.game.board)
      const before = sprint.items[id]?.mastered ?? false
      const after = next.items[id]?.mastered ?? false
      bumpDay({
        answered: 1,
        right: correct ? 1 : 0,
        wrong: correct ? 0 : 1,
        mastered: (after ? 1 : 0) - (before ? 1 : 0),
        best: next.game.score,
      })
    },
    [sprint, setSprintRaw, bumpDay, fxBump]
  )

  /** 答对换来的那一步；方向无效则不消耗 */
  const sprintMove = useCallback(
    (dir: Dir) => {
      if (!sprint || !sprint.canMove) return
      const r = move2048(sprint.game, dir)
      if (!r.moved) return
      setSprintRaw({ ...sprint, game: r.state, canMove: false })
      fxBump((mem) => fxMove(mem, r), r.state.board)
      bumpDay({ best: r.state.score })
    },
    [sprint, setSprintRaw, bumpDay, fxBump]
  )

  /** 词库整取整放：加进来的排到队尾，撤掉的只取消还没轮到的那些，已答记录一律保留 */
  const sprintSetLib = useCallback(
    (libId: string, on: boolean) => {
      setSprintRaw((s) => {
        if (!s) return s
        const next = normalizeSprint(s)
        return on ? addLib(next, libId) : removeLib(next, libId)
      })
    },
    [setSprintRaw]
  )

  /** 回顾复习开关：词库面板里那条「回顾」，只影响之后每答完一题要不要插一道旧词，不动队列已有顺序 */
  const sprintSetReview = useCallback(
    (on: boolean) => {
      setSprintRaw((s) => {
        if (!s) return s
        const next = normalizeSprint(s)
        return next.reviewOn === on ? next : { ...next, reviewOn: on }
      })
    },
    [setSprintRaw]
  )

  /**
   * 判定卡上的「进沉淀 / 不进沉淀」。「不进沉淀」是放行：这一问答错过的改判成做对、词标掌握出队，
   * 所以今日战绩要跟着这笔改判一起动；点回「进沉淀」原样撤回，账也一起倒回去。
   */
  const sprintMark = useCallback(
    (id: string, mark: 'in' | 'out', correct = true) => {
      if (!sprint) return
      const next = setMark(sprint, id, mark, correct)
      if (next === sprint) return
      const before = sprint.items[id]
      const after = next.items[id]
      setSprintRaw(next)
      if (before && after) {
        bumpDay({
          right: after.right - before.right,
          wrong: after.wrong - before.wrong,
          mastered: (after.mastered ? 1 : 0) - (before.mastered ? 1 : 0)
        })
      }
    },
    [sprint, setSprintRaw, bumpDay]
  )

  const sprintNewBoard = useCallback(() => {
    if (!sprint) return
    const game = newGame(sprint.game.best)
    setSprintRaw({ ...sprint, game })
    fxReset(game.board)
  }, [sprint, setSprintRaw, fxReset])

  const [depositRaw, setDepositRaw] = useJson<DepositState | null>(KEYS.deposit, null)

  const deposit = depositRaw ? normalizeDeposit(depositRaw) : null

  const missed = useMemo(() => (sprint ? rosterOf(sprint).length : 0), [sprint])

  /** 名单从当前这轮冲刺里现收，收进来之后冲刺再怎么变动都不影响已经在练的这批 */
  const depositCollect = useCallback(() => {
    if (!sprint) return 0
    const ids = rosterOf(sprint)
    if (!ids.length) return 0
    setDepositRaw(newDeposit(ids))
    return ids.length
  }, [sprint, setDepositRaw])

  /**
   * 重新开始只重洗当前选中的词库：一个都没选就留空，不许偷偷把全库塞回去。
   * 答错记录只存在冲刺这一份档里，重洗就把本轮的错题来源一起抹掉，所以先替它收进沉淀；
   * 沉淀里已经有一批在练时不动那批，免得把正在做的名单换掉。
   */
  const sprintRestart = useCallback(() => {
    if (!deposit) depositCollect()
    const next = sprintRestartOf(sprint, sprintRaw?.game.best ?? 0)
    setSprintRaw(next)
    fxReset(next.game.board)
  }, [deposit, depositCollect, setSprintRaw, sprintRaw, sprint, fxReset])

  /**
   * 借过：这题从此不进冲刺也不进沉淀，当天的战绩一个数都不加（签到也不算它）。
   * pass 对已经借过的词返回同一个对象，所以连点两下不会记两笔账。
   */
  const sprintPass = useCallback(
    (id: string) => {
      if (!sprint) return
      const next = passSprint(sprint, id)
      if (next === sprint) return
      setSprintRaw(next)
      if (deposit) {
        const kept = depositDrop(deposit, id)
        if (kept !== deposit) setDepositRaw(kept)
      }
      bumpDay({ passed: 1 })
    },
    [sprint, deposit, setSprintRaw, setDepositRaw, bumpDay]
  )

  /** 取消借过：词回到队尾，靠答题挣来的掌握原样还在；沉淀名单不追溯补回，下次收名单自然收进来 */
  const sprintUnpass = useCallback(
    (id: string) => {
      if (!sprint) return
      const next = unpassSprint(sprint, id)
      if (next === sprint) return
      setSprintRaw(next)
      bumpDay({ passed: -1 })
    },
    [sprint, setSprintRaw, bumpDay]
  )

  /** 棋盘仍然归冲刺那份档管，沉淀只负责自己的名单与计数 */
  const depositAnswer = useCallback(
    (id: string, correct: boolean) => {
      if (!deposit) return
      const next = depositAnswerOf(deposit, id, correct)
      setDepositRaw(next)
      const reward = sprint ? rewardOf(sprint.game, correct) : null
      setSprintRaw((s) => {
        if (!s) return s
        const r = rewardOf(s.game, correct)
        return { ...s, game: r.game, canMove: r.canMove }
      })
      if (reward && !correct) fxBump((mem) => fxPenalty(mem, reward.spawned, reward.warned), reward.game.board)
      bumpDay({
        answered: 1,
        right: correct ? 1 : 0,
        wrong: correct ? 0 : 1,
        deposited: (next.items[id]?.streak ?? 0) >= DEPOSIT_STREAK ? 1 : 0,
        best: reward ? reward.game.score : 0
      })
    },
    [deposit, sprint, setDepositRaw, setSprintRaw, bumpDay, fxBump]
  )

  const depositAgain = useCallback(() => setDepositRaw((d) => (d ? depositRequeue(d) : d)), [setDepositRaw])

  const depositClear = useCallback(() => setDepositRaw(null), [setDepositRaw])

  /**
   * 公式默写只用自己的那一份档：不动单词进度，卷王榜也就混不进默写题数。
   * 当天默到位的条数单独记一格，那是打卡的第三项。
   */
  const [formulaRaw, setFormulaRaw] = useJson<DrillState | null>(KEYS.formula, null)

  useEffect(() => {
    if (!formulaRaw) setFormulaRaw(newDrill())
  }, [formulaRaw, setFormulaRaw])

  const formula = formulaRaw ? normalizeDrill(formulaRaw) : null

  /** 到位只按「连对两次」那一格算净增：同一题反复判不出第二条，后面判错撤销会减回去 */
  const formulaAnswer = useCallback(
    (id: string, correct: boolean) => {
      if (!formula) return
      const next = formulaAnswerOf(formula, id, correct)
      setFormulaRaw(next)
      const was = (formula.items[id]?.streak ?? 0) >= FORMULA_STREAK ? 1 : 0
      const now = (next.items[id]?.streak ?? 0) >= FORMULA_STREAK ? 1 : 0
      if (now !== was) bumpDay({ formula: now - was })
    },
    [formula, setFormulaRaw, bumpDay]
  )

  const formulaSkip = useCallback(
    (id: string) =>
      setFormulaRaw((s) => {
        const n = normalizeDrill(s)
        return n ? formulaSkipOf(n, id) : s
      }),
    [setFormulaRaw]
  )

  const formulaAgain = useCallback(
    () =>
      setFormulaRaw((s) => {
        const n = normalizeDrill(s)
        return n ? formulaRequeue(n) : newDrill()
      }),
    [setFormulaRaw]
  )

  const formulaReviewSet = useCallback(
    (on: boolean) =>
      setFormulaRaw((s) => {
        const n = normalizeDrill(s)
        return n ? formulaSetReview(n, on) : s
      }),
    [setFormulaRaw]
  )

  const formulaReset = useCallback(() => setFormulaRaw(newDrill()), [setFormulaRaw])

  /**
   * C 程速刷同公式一样只用自己那一份档：不写单词进度，卷王榜照旧只看单词。
   * 当天判到位的题数单独记一格，那是打卡的第二项。题库只读 cdrill.json，判分与连对全部留在本机。
   */
  const [cdrillRaw, setCdrillRaw] = useJson<CDrillState | null>(KEYS.cdrill, null)

  useEffect(() => {
    if (!cdrillRaw) setCdrillRaw(cdrillEnsure(null))
  }, [cdrillRaw, setCdrillRaw])

  const cdrill = cdrillRaw ? normalizeCdrill(cdrillRaw) ?? cdrillEnsure(null) : cdrillEnsure(null)

  /**
   * 花圃战嵌在速刷中间：答一题就走一个回合，答对另外攒一次行动。
   * 只用自己那份档，不碰单词进度、卷王榜和签到。
   */
  const [gardenRaw, setGardenRaw] = useJson<GardenState | null>(KEYS.garden, null)
  const gardenBoot = useRef<GardenState | null>(null)
  if (!gardenBoot.current) gardenBoot.current = gardenNew()

  useEffect(() => {
    if (!gardenRaw) setGardenRaw(gardenBoot.current ?? gardenNew())
  }, [gardenRaw, setGardenRaw])

  const garden = (gardenRaw ? normalizeGarden(gardenRaw) : null) ?? gardenBoot.current ?? gardenNew()

  const cdrillAnswer = useCallback(
    (id: string, ok: boolean) => {
      const prev = cdrill
      const next = cdrillAnswerOf(prev, id, ok)
      setCdrillRaw(next)
      setGardenRaw((g) => gardenAnswer(gardenEnsure(g ?? gardenBoot.current), ok))
      const was = (prev.items[id]?.streak ?? 0) >= CDRILL_STREAK ? 1 : 0
      const now = (next.items[id]?.streak ?? 0) >= CDRILL_STREAK ? 1 : 0
      if (now !== was) bumpDay({ cdrill: now - was })
    },
    [cdrill, setCdrillRaw, setGardenRaw, bumpDay]
  )

  const cdrillSkip = useCallback(
    (id: string) =>
      setCdrillRaw((s) => {
        const n = normalizeCdrill(s)
        return n ? cdrillSkipOf(n, id) : s
      }),
    [setCdrillRaw]
  )

  const cdrillScope = useCallback(
    (scope: CdrillScope) =>
      setCdrillRaw((s) => {
        const n = normalizeCdrill(s)
        return n ? cdrillSetScope(n, scope) : cdrillNewDrill(scope)
      }),
    [setCdrillRaw]
  )

  const cdrillAgain = useCallback(
    () =>
      setCdrillRaw((s) => {
        const n = normalizeCdrill(s)
        return n ? cdrillRequeue(n) : cdrillEnsure(null)
      }),
    [setCdrillRaw]
  )

  const cdrillWrong = useCallback(
    () =>
      setCdrillRaw((s) => {
        const n = normalizeCdrill(s)
        return n ? cdrillRedrawWrong(n) : s
      }),
    [setCdrillRaw]
  )

  const cdrillReviewSet = useCallback(
    (on: boolean) =>
      setCdrillRaw((s) => {
        const n = normalizeCdrill(s)
        return n ? cdrillSetReview(n, on) : s
      }),
    [setCdrillRaw]
  )

  const cdrillReset = useCallback(
    () =>
      setCdrillRaw((s) => {
        const n = normalizeCdrill(s)
        return n ? cdrillNewDrill(n.scope) : cdrillEnsure(null)
      }),
    [setCdrillRaw]
  )

  /** 疑问集：判完那一屏自己点的钩子，只存题号，纯回看，不进队列、不改任何台账 */
  const [asksRaw, setAsksRaw] = useJson<Asks>(KEYS.cdrillAsks, emptyAsks())
  const cdrillAsks = normalizeAsks(asksRaw)

  const cdrillAsk = useCallback(
    (id: string) => setAsksRaw((a) => toggleAsk(normalizeAsks(a), id)),
    [setAsksRaw]
  )

  const gardenCell = useCallback(
    (r: number, c: number) => setGardenRaw((g) => gardenTapOf(gardenEnsure(g ?? gardenBoot.current), r, c)),
    [setGardenRaw]
  )

  const gardenPot = useCallback(() => setGardenRaw((g) => gardenTapOf(gardenEnsure(g ?? gardenBoot.current), -1, -1)), [setGardenRaw])

  const gardenAgain = useCallback(() => setGardenRaw(gardenNew()), [setGardenRaw])

  /**
   * 我的词库：词条只落本机这一个键，改完顺手把这一轮对齐——
   * 已经选中「我的词库」时新词立刻排到队尾，不然它得等下一次重开才进得来。
   */
  const custom = useCustom()

  const customAddWord = useCallback(
    (en: string, zh: string) => {
      const r = customAdd(en, zh)
      if (r.ok) setSprintRaw((s) => (s ? enqueueWord(s, r.id) : s))
      return r
    },
    [setSprintRaw]
  )

  /** 改拼写可能把单词变成词组，那一格的关卡类型跟着改，其余进度原样留着 */
  const customEditWord = useCallback(
    (id: string, en: string, zh: string) => {
      const r = customEdit(id, en, zh)
      if (r.ok) setSprintRaw((s) => (s ? restage(s, id) : s))
      return r
    },
    [setSprintRaw]
  )

  /** 删一个自建词 = 这个词的全部痕迹一起走：队列、判定、沉淀名单、复习档案、AI 例句 */
  const customRemoveWord = useCallback(
    (id: string) => {
      if (!customRemove(id)) return false
      setSprintRaw((s) => (s ? dropWord(s, id) : s))
      setDepositRaw((d) => (d ? depositDrop(d, id) : d))
      setProgress((p) => {
        if (!p[id]) return p
        const next = { ...p }
        delete next[id]
        return next
      })
      setAi((a) => {
        if (!a[id]) return a
        const next = { ...a }
        delete next[id]
        return next
      })
      return true
    },
    [setSprintRaw, setDepositRaw, setProgress, setAi]
  )

  /** 备份文件里不许带 apiKey，所以模型通道整段排除在导出之外 */
  const exportAll = useCallback(
    () =>
      wrapBackup(
        Object.fromEntries(
          Object.entries(KEYS)
            .filter(([name]) => name !== 'llm')
            .map(([name, key]) => [name, loadMap<unknown>(key)])
        )
      ),
    []
  )

  const importAll = useCallback((text: string) => {
    let parsed: Record<string, unknown>
    try {
      const head = JSON.parse(text) as Record<string, unknown> | null
      if (head && typeof head === 'object' && head.custom !== undefined) customApply(head.custom)
    } catch {
      /* 读不出来的文件由下面 unwrapBackup 报原因 */
    }
    try {
      parsed = unwrapBackup(text)
    } catch (e) {
      if (!(e instanceof DriftError)) throw e
      if (!confirm(`${e.message}？`)) throw new Error('已取消，进度没动')
      parsed = unwrapBackup(text, true)
    }
    // custom 段在上面已经过一遍清洗写进本机，这里原样落盘会把没洗过的字段带进去
    for (const [k, key] of Object.entries(KEYS)) if (k !== 'custom' && parsed[k] !== undefined) save(key, parsed[k])
    location.reload()
  }, [])

  const storageOk = useMemo(probeStorage, [])

  return {
    progress, setProgress, bump, setKnown,
    settings, setSettings,
    llm, setLlm,
    ai, mergeAi, setAi,
    records, setRecords, addRecord,
    sprint, sprintAnswer, sprintMove, sprintRestart, sprintNewBoard, sprintSetLib, sprintSetReview, sprintMark, sprintPass, sprintUnpass, gameFx,
    deposit, missed, depositCollect, depositAnswer, depositAgain, depositClear,
    formula, formulaAnswer, formulaSkip, formulaAgain, formulaReviewSet, formulaReset,
    cdrill, cdrillAnswer, cdrillSkip, cdrillScope, cdrillAgain, cdrillWrong, cdrillReviewSet, cdrillReset,
    cdrillAsks, cdrillAsk,
    garden, gardenCell, gardenPot, gardenAgain,
    custom, customAddWord, customEditWord, customRemoveWord,
    days, dayToday, dayWeek,
    exportAll, importAll,
    storageOk
  }
}

export type App = ReturnType<typeof useAppState>
