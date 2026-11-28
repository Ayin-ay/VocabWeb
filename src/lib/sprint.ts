import { LIBS, LIB_MIGRATION, WORD_BY_ID, allLibIds, libOf } from './lexicon'
import { shuffle } from './quiz'
import { nowKey } from './days'
import { hasMoves, isFull, newGame, spawnAt, WARN_LIMIT } from './game2048'
import type { GameState } from './game2048'
import type { Word } from './types'

/** 第一次遇见之后插到这个位置，第二次遇见（拼写）很快轮到，又不至于立刻重复 */
export const SECOND_WINDOW = 8
/** 拼错插回靠前的位置，马上再考一次 */
export const FRONT = 3
/** 词组与专有名词连对几次选择题算掌握 */
export const MASTERY_STREAK = 2

export interface ItemState {
  stage: 'choice' | 'spell'
  mastered: boolean
  streak: number
  right: number
  wrong: number
  /**
   * 玩家在判定卡上对「这个词要不要进沉淀」的裁决，覆盖默认判据（答过错就进）。
   * 'in' = 答对了也觉得自己没掌握；'out' = 答错了但认定是手滑。
   * 每次重新作答都会清回 null，让最新那一次的自评说话。
   */
  mark: 'in' | 'out' | null
  /**
   * 借过：玩家直接认定这个词不用再练。它从此不进冲刺队列、也不进沉淀名单，
   * 并且一个字都不计入当天的战绩（签到 therefore 也不算它）。
   * 刻意不动 mastered——答题挣来的掌握是另一回事，取消借过后要能原样还回去。
   */
  passed: boolean
  /**
   * 「不进沉淀」的改判记录，点回「进沉淀」照它原样撤回：
   * 'answer' = 这一问答错被改判成做对（对错计数与掌握一起改、词出队）；
   * 'early' = 答对了但连对没到位，玩家提前放行（只改掌握与队列）。
   */
  waived: 'answer' | 'early' | null
  /**
   * 上一次真正掌握它落在哪一天（北京时间的日期键），跨轮保留：「重新开始」清掉本轮的
   * 对错与掌握，但这份台账要留着，否则回顾复习永远抽不到词。
   * 撤销掌握时一起清空。回顾复习只抽「不是今天掌握的」词。
   */
  masteredDay: string | null
}

export interface SprintState {
  queue: string[]
  items: Record<string, ItemState>
  /** 这一轮选中的词库（单元号）。词库换了只影响可选范围，不重开正在跑的这轮 */
  scope: string[]
  /** 回顾复习开关，对应词库面板里那条「回顾复习」 */
  reviewOn: boolean
  /**
   * 哪一天已经抽查成功过一次。回顾复习一天只考一道：抽到的题答对就把这一天记在这里，
   * 当天不再抽；答错不记，第二天还能被抽到（那时它已经不在池子里，要等重新掌握）。
   */
  reviewDay: string | null
  /** 当前被抽上来那一道题的词，答完就清空——「答对当天收工」只认这一道，别把正常轮到的题也算成抽查 */
  reviewPick: string | null
  game: GameState
  /** 答对换来的一步：true 时玩家可以选方向移动 2048 */
  canMove: boolean
  startedAt: string
  finishedAt: string | null
}

const blank = (): ItemState => ({
  stage: 'choice',
  mastered: false,
  streak: 0,
  right: 0,
  wrong: 0,
  mark: null,
  passed: false,
  waived: null,
  masteredDay: null
})

/** 这个词算不算过：答题挣来的掌握，或者借过——两者都让队列不再拦它 */
export const isDone = (it: ItemState | undefined): boolean => Boolean(it && (it.mastered || it.passed))

/** 只有「单词」这一节会进到拼写关；词组和专有名词始终看英文选中文 */
export const stageFor = (w: Word): ItemState['stage'] => (w.section === 'words' ? 'spell' : 'choice')

/** 作用域内的词条：选了哪些词库，本轮的总数与掌握数就按哪些词库算 */
export const scopeIds = (state: Pick<SprintState, 'scope'>): string[] =>
  state.scope.flatMap((id) => LIBS.find((l) => l.id === id)?.ids ?? [])

/** 新开一轮默认全库都在范围内，之后由玩家自己整库加减。词库表现取，刚加的自建词下一轮就带着 */
export function initSprint(
  scope: string[] = allLibIds(),
  best = 0,
  items: Record<string, ItemState> = {},
  reviewOn = false
): SprintState {
  return {
    // 借过的词连着新的一轮也不许回来，所以开局队列就把它剔掉
    queue: shuffle(scopeIds({ scope }).filter((id) => !items[id]?.passed)),
    items,
    scope: [...scope],
    reviewOn,
    reviewDay: null,
    reviewPick: null,
    game: newGame(best),
    canMove: false,
    startedAt: new Date().toISOString(),
    finishedAt: null
  }
}

export const front = (state: SprintState): Word | null => WORD_BY_ID.get(state.queue[0] ?? '') ?? null

export interface AnswerResult {
  state: SprintState
  /** 这次答题有没有换来一步 2048 */
  earnedMove: boolean
  /** 答错落进来的那个新数字在哪一格（动效要让它淡入） */
  spawned: number | null
  /** 这次答错是不是满格警示 */
  warned: boolean
}

export interface Reward {
  game: GameState
  canMove: boolean
  spawned: number | null
  warned: boolean
}

/**
 * 答对换一步可移动并把满格警示清零；答错落一个新数字并锁住。
 * 格子全满时落不进新数字，答错本来毫无代价，所以那种局面改成记一次满格警示，攒满判负。
 */
export function rewardOf(game: GameState, correct: boolean): Reward {
  if (correct) return { game: { ...game, warn: 0 }, canMove: !game.over, spawned: null, warned: false }
  if (isFull(game.board)) {
    const warn = game.warn + 1
    return { game: { ...game, warn, over: warn >= WARN_LIMIT }, canMove: false, spawned: null, warned: true }
  }
  const born = spawnAt(game.board)
  return { game: { ...game, board: born.board, over: !hasMoves(born.board) }, canMove: false, spawned: born.at, warned: false }
}

export function answer(state: SprintState, id: string, correct: boolean): AnswerResult {
  const w = WORD_BY_ID.get(id)
  if (!w || state.queue[0] !== id) return { state, earnedMove: false, spawned: null, warned: false }

  const queue = state.queue.slice(1)
  const items = { ...state.items }
  const item: ItemState = { ...(items[id] ?? blank()) }
  item.mark = null
  // 重新作答就把上一次的「不进沉淀」改判收回：这一问的结果由这次作答自己说话
  item.waived = null
  item.right += correct ? 1 : 0
  item.wrong += correct ? 0 : 1

  let insertAt: number
  if (item.stage === 'choice') {
    if (w.section === 'words') {
      // 失败无惩罚：不管对错，第二次遇见都改成拼写
      item.stage = 'spell'
      insertAt = Math.min(SECOND_WINDOW, queue.length)
    } else {
      item.streak = correct ? item.streak + 1 : 0
      item.mastered = item.streak >= MASTERY_STREAK
      insertAt = item.mastered ? queue.length : Math.min(SECOND_WINDOW, queue.length)
    }
  } else if (correct) {
    item.mastered = true
    item.streak += 1
    insertAt = queue.length
  } else {
    item.mastered = false
    item.streak = 0
    insertAt = Math.min(FRONT, queue.length)
  }

  queue.splice(insertAt, 0, id)
  // 掌握台账：这一问答完仍然掌握就记成今天掌握，被答错撤销的清空（回顾复习只抽非当天掌握的）
  item.masteredDay = item.mastered ? nowKey() : null
  items[id] = item
  // 抽查那一道答完就收工：答对把今天记进 reviewDay（当天不再抽），答错不记——它已经掉出池子了
  const reviewed = state.reviewPick === id

  // 沉淀模块共用这套奖惩：答对换一步可移动，答错立刻落新数字并锁住
  const reward = rewardOf(state.game, correct)

  const masteredAll = queue.every((qid) => isDone(items[qid]))
  return {
    state: {
      ...state,
      queue,
      items,
      game: reward.game,
      canMove: reward.canMove,
      reviewPick: reviewed ? null : state.reviewPick,
      reviewDay: reviewed && correct ? nowKey() : state.reviewDay,
      finishedAt: state.finishedAt ?? (masteredAll ? new Date().toISOString() : null)
    },
    earnedMove: reward.canMove,
    spawned: reward.spawned,
    warned: reward.warned
  }
}

/**
 * 判定卡上的自评。「进沉淀」只改名单去向；「不进沉淀」是放行：
 * 这一问答错过的直接改判成做对（对错计数一起改），词标成已掌握并出队，
 * 于是下一次轮到它的填词题根本不再出现。点回「进沉淀」按 waived 原样撤回。
 */
export function setMark(state: SprintState, id: string, mark: ItemState['mark'], correct = true): SprintState {
  const item = state.items[id]
  if (!item || item.mark === mark) return state
  const items = { ...state.items, [id]: { ...item, mark } }
  if (mark === 'out' && !item.passed && !item.mastered && !item.waived) {
    const next: ItemState = { ...item, mark, mastered: true, waived: correct ? 'early' : 'answer', masteredDay: nowKey() }
    if (!correct) {
      next.right += 1
      next.wrong -= 1
    }
    items[id] = next
    const queue = state.queue.filter((qid) => qid !== id)
    return { ...state, items, queue, finishedAt: done(state, items, queue) }
  }
  if (mark === 'in' && item.waived) {
    const next: ItemState = { ...item, mark, mastered: false, waived: null, masteredDay: null }
    if (item.waived === 'answer') {
      next.right -= 1
      next.wrong += 1
    }
    items[id] = next
    // 改判撤回的词回队尾重练；不在当前作用域里的（单词本对未选词库放行过）不塞进这一轮
    const queue = state.queue.includes(id) || !state.scope.includes(libOf(id)) ? state.queue : [...state.queue, id]
    return { ...state, items, queue, finishedAt: done(state, items, queue) }
  }
  return { ...state, items }
}

/** 队列里的词是不是全过完了：过完才有「本轮完成」，改判与撤回都可能把它翻回来 */
const done = (state: SprintState, items: Record<string, ItemState>, queue: string[]): string | null =>
  state.finishedAt ?? (queue.every((id) => isDone(items[id])) ? new Date().toISOString() : null)

/**
 * 借过：把这题从队列里永久摘掉，之后不进冲刺也不进沉淀。
 * 重复点按原样返回同一个对象，状态层靠这一点决定要不要记账。
 */
export function pass(state: SprintState, id: string): SprintState {
  if (state.items[id]?.passed) return state
  const items = { ...state.items, [id]: { ...(state.items[id] ?? blank()), passed: true } }
  const queue = state.queue.filter((qid) => qid !== id)
  return {
    ...state,
    items,
    queue,
    finishedAt: state.finishedAt ?? (queue.every((qid) => isDone(items[qid])) ? new Date().toISOString() : null)
  }
}

/** 取消借过：词回到队尾。mastered 一个字节都没被借过动过，所以答题挣来的掌握原样还在 */
export function unpass(state: SprintState, id: string): SprintState {
  const item = state.items[id]
  if (!item?.passed) return state
  const items = { ...state.items, [id]: { ...item, passed: false } }
  if (state.queue.includes(id)) return { ...state, items }
  // 单词本可以对没选中的词库借过，取消时也不能把它塞进当前这一轮的队列
  if (!state.scope.includes(libOf(id))) return { ...state, items }
  const queue = [...state.queue, id]
  const allDone = queue.every((qid) => isDone(items[qid]))
  return {
    ...state,
    items,
    queue,
    finishedAt: allDone ? state.finishedAt ?? new Date().toISOString() : null
  }
}

/** 回顾复习：每答完一题，这么多概率从旧词里提一题到队首。刻意压得低，别盖过新词的节奏 */
export const REVIEW_RATE = 1 / 5

/**
 * 回顾池：以前某天掌握过、但不是今天掌握的词。跨轮算——「重新开始」只清本轮的对错，
 * masteredDay 那份台账留着，否则每天重开一轮就永远抽不到词。借过的不算。
 */
export function reviewPool(state: SprintState): string[] {
  const today = nowKey()
  return Object.entries(state.items)
    .filter(([id, it]) =>
      Boolean(it?.masteredDay) && it.masteredDay !== today && !it.passed &&
      WORD_BY_ID.has(id) && state.scope.includes(libOf(id))
    )
    .map(([id]) => id)
}

/**
 * 抽一道旧题提到队首：开关关着、今天已经抽查成功过、按概率没抽中、池子空、
 * 抽到的正是当前这题，都原样返回同一个对象。
 * 抽到的题直接按这个词最难的那一关出：单词出拼写填空，词组与专名出选择题。
 */
export function drawReview(state: SprintState, pool: string[], rate = REVIEW_RATE): SprintState {
  if (!state.reviewOn || state.reviewDay === nowKey()) return state
  const cands = pool.filter((id) => id !== state.queue[0] && !state.items[id]?.passed && state.scope.includes(libOf(id)))
  if (!cands.length || Math.random() >= rate) return state
  const pick = cands[Math.floor(Math.random() * cands.length)]!
  const word = WORD_BY_ID.get(pick)
  if (!word) return state
  const items = { ...state.items, [pick]: { ...(state.items[pick] ?? blank()), stage: stageFor(word) } }
  // 池子里的词可能还排在队列后段，提到队首要把它原来那一份摘掉，否则 id 会出现两次
  return {
    ...state,
    items,
    queue: [pick, ...state.queue.filter((id) => id !== pick)],
    reviewPick: pick,
    finishedAt: null
  }
}

/**
 * 重开一轮：重新洗牌、把这一轮的答题与掌握记录全部清零，
 * 但借过和「哪天掌握过」是跨轮的台账，不许被一次「重新开始」冲掉——回顾复习全靠后者才有词可抽。
 */
export function restart(state: SprintState | null, best = 0): SprintState {
  const items: Record<string, ItemState> = {}
  for (const [id, it] of Object.entries(state?.items ?? {})) {
    if (it.passed || it.masteredDay) items[id] = { ...blank(), passed: it.passed, masteredDay: it.masteredDay }
  }
  // 抽查开关与「今天已经考过一道」都跨轮留着，重开一轮不该替他关掉，也不该让他一天被考两道
  return { ...initSprint(state ? state.scope : allLibIds(), best, items, state?.reviewOn ?? false), reviewDay: state?.reviewDay ?? null }
}

/** 选中一个词库：没答过的词一律排到队尾，当前这道题和已答记录都不动 */
export function addLib(state: SprintState, libId: string): SprintState {
  const lib = LIBS.find((l) => l.id === libId)
  if (!lib || state.scope.includes(libId)) return state
  const queued = new Set(state.queue)
  const fresh = shuffle(lib.ids.filter((id) => !queued.has(id) && !isDone(state.items[id])))
  return {
    ...state,
    scope: [...state.scope, libId],
    queue: [...state.queue, ...fresh],
    finishedAt: fresh.length ? null : state.finishedAt
  }
}

/** 取消一个词库：队列里还没轮到它的词全部撤掉，答过的记录留着（沉淀要按它收词） */
export function removeLib(state: SprintState, libId: string): SprintState {
  if (!state.scope.includes(libId)) return state
  const queue = state.queue.filter((id) => libOf(id) !== libId)
  const done = queue.every((id) => isDone(state.items[id]))
  return {
    ...state,
    scope: state.scope.filter((id) => id !== libId),
    queue,
    finishedAt: done ? state.finishedAt ?? new Date().toISOString() : null
  }
}

/**
 * 自建词删掉之后把这一轮的痕迹一并摘走：队列位置、判定状态、正在抽的那道抽查题。
 * 剩下的队列原样不动——删个词不许把玩家正在做的那题换掉。
 */
export function dropWord(state: SprintState, id: string): SprintState {
  if (!state.queue.includes(id) && !state.items[id]) return state
  const items = { ...state.items }
  delete items[id]
  const queue = state.queue.filter((x) => x !== id)
  const done = queue.every((x) => isDone(items[x]))
  return {
    ...state,
    items,
    queue,
    reviewPick: state.reviewPick === id ? null : state.reviewPick,
    finishedAt: done ? state.finishedAt ?? new Date().toISOString() : null
  }
}

/** 往已经选中的词库里新加一个词：排到队尾，当前这道题不动 */
export function enqueueWord(state: SprintState, id: string): SprintState {
  if (state.queue.includes(id) || isDone(state.items[id]) || !state.scope.includes(libOf(id))) return state
  return { ...state, queue: [...state.queue, id], finishedAt: null }
}

/** 自建词从单词改成词组：拼写关退回选择题，其余进度不动 */
export function restage(state: SprintState, id: string): SprintState {
  const w = WORD_BY_ID.get(id)
  const it = state.items[id]
  if (!w || !it) return state
  const want = w.section === 'words' ? it.stage : 'choice'
  return it.stage === want ? state : { ...state, items: { ...state.items, [id]: { ...it, stage: want } } }
}

export interface SprintStats {
  total: number
  mastered: number
  pending: number
  right: number
  wrong: number
  accuracy: number
  spelling: number
  /** 本轮作用域里拼写关过关的词数（报告用） */
  spellDone: number
}

export function stats(state: SprintState): SprintStats {
  let mastered = 0
  let right = 0
  let wrong = 0
  let spelling = 0
  const ids = scopeIds(state)
  for (const id of ids) {
    const s = state.items[id]
    if (!s) continue
    right += s.right
    wrong += s.wrong
    if (isDone(s)) mastered += 1
    if (s.stage === 'spell') spelling += 1
  }
  const asked = right + wrong
  return {
    total: ids.length,
    mastered,
    pending: ids.length - mastered,
    right,
    wrong,
    accuracy: asked ? Math.round((right / asked) * 100) : 0,
    spelling,
    spellDone: ids.filter((id) => WORD_BY_ID.get(id)?.section === 'words' && state.items[id]?.mastered).length
  }
}

/**
 * 只修存档里认不出的部分，绝不重开一局：
 * 加词库、删词库、词表换版之后，正在跑的这轮必须接着跑，
 * 否则一次内容更新就把玩家攒的掌握记录清空了。
 */
export function normalize(state: SprintState | null | undefined, best = 0): SprintState {
  if (!state || !Array.isArray(state.queue) || !state.items || !state.game?.board) return initSprint(allLibIds(), best)
  const isLib = (id: string) => LIBS.some((l) => l.id === id)
  // 日期键只认 YYYY-MM-DD：存档里冒出别的东西就当没掌握过任何一天
  const isDay = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  const items: Record<string, ItemState> = {}
  for (const [id, s] of Object.entries(state.items)) {
    // passed / waived / masteredDay 是老存档可能没有的字段：一律当没借过、没改判、不是哪天掌握的，缺了不许算成有
    if (WORD_BY_ID.has(id) && s && typeof s === 'object') {
      items[id] = {
        ...blank(),
        ...s,
        passed: Boolean(s.passed),
        waived: s.waived === 'answer' || s.waived === 'early' ? s.waived : null,
        masteredDay: isDay(s.masteredDay) ? s.masteredDay : null
      }
    }
  }
  const queue = state.queue.filter((id, i) => WORD_BY_ID.has(id) && state.queue.indexOf(id) === i && !items[id]?.passed)
  // 只有老存档根本没有 scope 字段时才反推词库：按这一轮实际碰过的词补一份，
  // 否则一轮练完之后作用域变成 0，报告就成了「本轮 0 词」。
  // 存档里写了 scope 却是个空数组，那是玩家真的一个词库都没选，绝不许拿已答记录把它塞回去。
  const infer = () =>
    [...new Set((queue.length ? queue : Object.keys(items)).map(libOf))].filter(isLib)
  // 批次拆成两张词表之后，旧 scope 里那个批次号认不出了：按迁移表展开，
  // 否则一次归类就把玩家正在跑的这一轮凭空少掉一个词库。
  const expand = (sel: string[]) => [...new Set(sel.flatMap((id) => LIB_MIGRATION.get(id) ?? [id]))].filter(isLib)
  const scope = Array.isArray(state.scope) ? expand(state.scope) : infer()
  return {
    ...state,
    queue,
    items,
    scope,
    // 回顾复习这三个字段是这轮新加的：老存档里根本没有（旧版叫 wrongOn），一律按没开、没抽过处理
    reviewOn: Boolean(state.reviewOn),
    reviewDay: isDay(state.reviewDay) ? state.reviewDay : null,
    reviewPick: typeof state.reviewPick === 'string' && WORD_BY_ID.has(state.reviewPick) ? state.reviewPick : null,
    // 满格警示是这轮新加的字段，旧存档里没有，一律当 0 次
    game: { ...state.game, best: state.game.best ?? best, warn: state.game.warn ?? 0 },
    startedAt: typeof state.startedAt === 'string' ? state.startedAt : new Date().toISOString()
  }
}
