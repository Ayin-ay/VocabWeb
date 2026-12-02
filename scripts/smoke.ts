import { ALL, COUNT, CUSTOM_UNIT, LIB_BY_ID, LIB_MIGRATION, LIBS, SHARED_COUNT, WORD_BY_ID, allLibIds, libOf, libsOf, wordsOf } from '../src/lib/lexicon'
import { customAdd, customApply, customEdit, customItems, customRemove, customSnapshot, sectionOf } from '../src/lib/custom'
import { generate } from '../src/lib/quiz'
import type { QuizKind } from '../src/lib/quiz'
import { emptyBoard, hasMoves, isFull, move, newGame, spawn, WARN_LIMIT } from '../src/lib/game2048'
import type { MoveResult } from '../src/lib/game2048'
import { COMBO_MERGES, emptyFx, fxMemory, fxMove, fxPenalty } from '../src/lib/gamefx'
import { FRONT, REVIEW_RATE, addLib, answer, drawReview, dropWord, enqueueWord, front, initSprint, normalize, pass, removeLib, restage, restart, reviewPool, rewardOf, scopeIds, setMark, stats, unpass } from '../src/lib/sprint'
import type { ItemState, SprintState } from '../src/lib/sprint'
import { DriftError, lexiconFingerprint, libFingerprints, unwrapBackup, wrapBackup } from '../src/lib/backup'
import { DEPOSIT_STREAK, answer as depositAnswer, defaultMark, drop as depositDrop, newDeposit, normalize as normalizeDeposit, requeue, rosterOf, stats as depositStats } from '../src/lib/deposit'
import { readFileSync } from 'node:fs'
import { HOME_PAGE_COUNT, HOME_PAGES, pageOf } from '../src/lib/homes'
import { isSwap } from '../src/lib/pageswap'
import { speechText } from '../src/lib/ttstext'
import { CHECK3_FROM, DEFAULT_TARGET, TARGET_MAX, TARGETS, accuracy, add, checkIn, clampTarget, dayKey, normalize as normalizeDays, nowKey, signed, sum, targetsOf, weekKeys, weekRow, weekStart } from '../src/lib/days'
import type { Days } from '../src/lib/days'
import { SITE_HOST, drawPoster, posterModel } from '../src/lib/report'
import { POSTER_H, POSTER_W } from '../src/lib/report'
import { CAT_ORDER, CORPUS_TOTAL, CORPUS_UNITS, cardsOf, unitOfCard } from '../src/lib/composition'
import { KEYS } from '../src/lib/store'
import { GUIDE, NEWS, newest, unreadCount } from '../src/lib/notices'
import { inApp, isNewer, siteVersion } from '../src/lib/appshell'
import { backConsumed, registerBack } from '../src/lib/backstack'
import { INTERVALS, grade, isWrong, newCard, partition, reviewQueue, today, unitStats } from '../src/lib/srs'
import { FORMULAS, SHOW, buildQuestion, fill, pickParams } from '../src/lib/formulas'
import { FRONT as F_FRONT, REVIEW_RATE as F_RATE, STREAK, answer as fAnswer, drawReview as fDrawReview, newDrill, normalize as normalizeDrill, requeue as fRequeue, reviewPool as fReviewPool, setReview as fSetReview, skip as fSkip, stats as fStats } from '../src/lib/formuladrill'
import { agrees, evaluate, parse, pretty } from '../src/lib/expr'
import type { CardState } from '../src/lib/types'

const fails: string[] = []
const ok = (cond: boolean, msg: string) => {
  if (!cond) fails.push(msg)
}

// 教材那十一批拍照词表是基准，条数一动就说明解析出过问题；四级这类新词库只要求成库
const TEXTBOOK = ALL.filter((w) => w.unitId !== 'CET4' && w.unitId !== CUSTOM_UNIT)
ok(TEXTBOOK.length === 1027, `拍照录入的教材词条 ${TEXTBOOK.length} 条，应为 1027`)
// 教材是分本的：一个单元有 Reading One / Reading Two 两张词表，各自成一个可选词库
// 界面上说的「B2 Unit 6」是**第 2 本书的 Unit 6**；词条 id 前缀那套拍照批次号（B3U6）不再出现在任何显示串里，两者可以不一致
ok(
  ALL.every((w) => w.unitId === 'CET4' || w.unitId === CUSTOM_UNIT || /^B\d Unit \d$/.test(w.unitLabel)),
  `教材标签要写成「B几 Unit 几」，不许再露批次号：${ALL.find((w) => w.unitId !== 'CET4' && w.unitId !== CUSTOM_UNIT && !/^B\d Unit \d$/.test(w.unitLabel))?.id}`
)
ok(
  (() => {
    const books = LIBS.filter((l) => /^B\dU\d/.test(l.unitId)).map((l) => WORD_BY_ID.get(l.ids[0])!.book)
    return books.every((b, i) => i === 0 || b >= books[i - 1]) && new Set(books).size === 3
  })(),
  `词库面板要按书挨着排，不许穿插：${LIBS.map((l) => l.short).join(' ')}`
)
ok(ALL.every((w) => !/册/.test(w.unitLabel)), '教材标签里不许再出现「册」')
ok(ALL.every((w) => w.reading === 0 || w.reading === 1 || w.reading === 2), 'reading 只能是一、二或零（整批一库）')
ok(ALL.every((w) => w.libId && w.libShort), '每个词条都要认得出自己属于哪个词库、短名是什么')
ok(ALL.every((w) => LIB_BY_ID.has(w.libId)), '词条挂到了不存在的词库上')
ok(LIBS.every((l) => l.ids.every((id) => libOf(id) === l.id)), '词库名单和 libOf 的归属对不上')
ok(LIBS.every((l) => l.label && l.short), '每个词库都要有全名和短名')
ok(new Set(LIBS.map((l) => l.label)).size === LIBS.length, '词库全名互不撞号，窄位置上也分得清')
ok(COUNT.total === ALL.length && COUNT.words + COUNT.phrases + COUNT.names === ALL.length, '词条总数与分节数不一致')
ok(new Set(ALL.map((w) => w.id)).size === ALL.length, '存在重复 id')
ok(ALL.every((w) => w.en && w.zh), '有空字段')

{
  // Unit 5 是第一个真按 Reading 拆开的批次：p.137–142 的照片把 85 条分成 41 + 44，边界钉死
  const r1 = LIB_BY_ID.get('B2U5R1')
  const r2 = LIB_BY_ID.get('B2U5R2')
  ok(r1 && r2 && r1.ids.length === 41 && r2.ids.length === 44, `Unit 5 没拆成 41 + 44 两张词表（${r1?.ids.length ?? 0} + ${r2?.ids.length ?? 0}）`)
  ok(!LIB_BY_ID.has('B2U5'), '拆过表的批次不许再留一个整批词库')
  ok([...r1!.ids, ...r2!.ids].every((id) => id.startsWith('B2U5-')), '拆表只动归属，词条 id 一个都不许改')
  ok(libOf('B2U5-words-35') === 'B2U5R1' && libOf('B2U5-words-36') === 'B2U5R2', '单词节的边界要落在 optimistic / evolution 之间')
  ok(libOf('B2U5-phrases-2') === 'B2U5R1' && libOf('B2U5-phrases-3') === 'B2U5R2', '词语节的边界要落在 in the hope of / one\u2019s fair share 之间')
  ok(libOf('B2U5-names-4') === 'B2U5R1' && libOf('B2U5-names-5') === 'B2U5R2', '专名节的边界要落在 Dessaux / Bangor 之间')
  ok(r1!.label === 'B2 Unit 5 · Reading One' && r2!.label === 'B2 Unit 5 · Reading Two', 'Unit 5 两张词表的全名要带上本号')
  ok(LIB_MIGRATION.get('B2U5')?.join() === 'B2U5R1,B2U5R2', '旧 scope 里的批次号要能展开成这两张词表')
  const legacy = normalize({ ...initSprint(['B2U5R1', 'B2U5R2']), scope: ['B2U5'] })
  ok(legacy.scope.join() === 'B2U5R1,B2U5R2', `旧存档的 scope 展开成了 ${legacy.scope.join()}`)
  ok(legacy.queue.length === initSprint(['B2U5R1', 'B2U5R2']).queue.length, '展开 scope 不许改动正在跑的队列')
  // 还没归类的批次整批一库，标签要老实写着待归类，不许冒充某个 Reading
  const pending = LIBS.filter((l) => l.reading === 0 && l.unitId !== 'CET4' && !l.custom)
  ok(pending.length === 7 && pending.every((l) => /^B\d Unit \d · 待归类$/.test(l.label)),
    `待归类的批次要写成「B几 Unit 几 · 待归类」，不许再露拍照批次号：${pending.map((l) => l.label).join(' | ')}`)
  ok(SHARED_COUNT === 294, `共有词形判成 ${SHARED_COUNT} 个，应为 294`)
}

{
  // Unit 1 是第一个用「点名式」拆表的批次：raw 按字母序录，两张词表穿插，一刀切不开
  const r1 = LIB_BY_ID.get('B2U1R1')
  const r2 = LIB_BY_ID.get('B2U1R2')
  ok(r1 && r2 && r1.ids.length === 57 && r2.ids.length === 40, `Unit 1 没拆成 57 + 40 两张词表（${r1?.ids.length ?? 0} + ${r2?.ids.length ?? 0}）`)
  ok(!LIB_BY_ID.has('B2U1'), '拆过表的批次不许再留一个整批词库')
  ok([...r1!.ids, ...r2!.ids].every((id) => id.startsWith('B2U1-')), '点名拆表只动归属，词条 id 一个都不许改')
  // p.24–27 是 Reading 1，p.28–30 是 Reading 2：按书页上的归属逐节抽验
  ok(libOf('B2U1-words-2') === 'B2U1R2' && libOf('B2U1-words-3') === 'B2U1R1', 'amazement 在 Reading 2、artificial 在 Reading 1')
  ok(libOf('B2U1-words-46') === 'B2U1R2' && libOf('B2U1-words-25') === 'B2U1R1', 'millennial 在 Reading 2、entrepreneur 在 Reading 1')
  ok(libOf('B2U1-phrases-2') === 'B2U1R1' && libOf('B2U1-phrases-1') === 'B2U1R2', 'for now 在 Reading 1、as compared to 在 Reading 2')
  ok(libOf('B2U1-names-2') === 'B2U1R2' && libOf('B2U1-names-3') === 'B2U1R1', 'Melbourne 在 Reading 2、Silicon Valley 在 Reading 1')
  // 照片查出原批次漏了 3 条，补在批次末尾（新 id 不许挤动任何旧 id）
  ok(libOf('B2U1-words-82') === 'B2U1R1' && libOf('B2U1-words-84') === 'B2U1R1', 'amid / aerospace / dogged 要归 Reading 1')
  ok(WORD_BY_ID.get('B2U1-words-82')?.en === 'amid' && WORD_BY_ID.get('B2U1-words-84')?.en === 'dogged', '补进去的三条要落在 82 / 83 / 84 号上')
  // 穿插证明：字母序里两表交替出现，位置标记做不到，只有点名能拆
  const seq = ALL.filter((w) => w.unitId === 'B2U1' && w.section === 'words').map((w) => w.reading)
  ok(seq.indexOf(1) < seq.lastIndexOf(2) && seq.indexOf(2) < seq.lastIndexOf(1), 'Unit 1 两张词表在字母序里是穿插的，点名标记要照原样拆出来')
  ok(LIB_MIGRATION.get('B2U1')?.join() === 'B2U1R1,B2U1R2', '旧 scope 里的 B2U1 要能展开成这两张词表')
  const legacy = normalize({ ...initSprint(['B2U1R1', 'B2U1R2']), scope: ['B2U1'] })
  ok(legacy.scope.join() === 'B2U1R1,B2U1R2', `旧存档的 scope 展开成了 ${legacy.scope.join()}`)
  ok(legacy.queue.length === initSprint(['B2U1R1', 'B2U1R2']).queue.length, '展开 scope 不许改动正在跑的队列')
}

{
  // Unit 6（p.166–172）是第三批按书页直接分好 Reading 的照片：两张词表各自成节，用位置标记拆
  const r1 = LIB_BY_ID.get('B3U6R1')
  const r2 = LIB_BY_ID.get('B3U6R2')
  ok(r1 && r2 && r1.ids.length === 68 && r2.ids.length === 52, `Unit 6 没拆成 68 + 52 两张词表（${r1?.ids.length ?? 0} + ${r2?.ids.length ?? 0}）`)
  ok(!LIB_BY_ID.has('B3U6'), '拆过表的批次不许再留一个整批词库')
  ok([...r1!.ids, ...r2!.ids].every((id) => id.startsWith('B3U6-')), '新批次拆表只动归属，词条 id 前缀要照批次号写')
  // 边界落在书页上：p.168 左栏末是 expat，右栏起 confession；p.169 左栏末是 New England
  ok(libOf('B3U6-words-48') === 'B3U6R1' && libOf('B3U6-words-49') === 'B3U6R2', '单词节的边界要落在 expat / confession 之间')
  ok(libOf('B3U6-phrases-9') === 'B3U6R1' && libOf('B3U6-phrases-10') === 'B3U6R2', '词语节的边界要落在 thanks to / get (sb.) through 之间')
  ok(libOf('B3U6-names-11') === 'B3U6R1' && libOf('B3U6-names-12') === 'B3U6R2', '专名节的边界要落在 New England / Appalachia 之间')
  ok(r1!.label === 'B2 Unit 6 · Reading One' && r2!.label === 'B2 Unit 6 · Reading Two', 'Unit 6（吃的那个单元）全名要写成本号 B2，它跟 B2U* 是同一本书')
  ok(r1!.short === 'B2U6·R1' && r2!.short === 'B2U6·R2', '题卡上的短名要写成 B2U6·R1 / B2U6·R2')
  ok(r1!.unitId === 'B3U6' && !LIB_BY_ID.has('B3U6'), '本号只改显示：词库 id 仍是 B3U6R1 / B3U6R2，旧 scope 认得回')
  ok(LIB_MIGRATION.get('B3U6')?.join() === 'B3U6R1,B3U6R2', '旧 scope 里的 B3U6 要能展开成这两张词表')
  const legacy = normalize({ ...initSprint(['B3U6R1', 'B3U6R2']), scope: ['B3U6'] })
  ok(legacy.scope.join() === 'B3U6R1,B3U6R2', `旧存档的 scope 展开成了 ${legacy.scope.join()}`)
}

{
  // 第三本的 Unit 5（p.132–138，heritage 那篇）：跟 B2U5 是不同书的同号单元，全靠本号把两张词表分开
  const r1 = LIB_BY_ID.get('B3U5R1')
  const r2 = LIB_BY_ID.get('B3U5R2')
  ok(r1 && r2 && r1.ids.length === 58 && r2.ids.length === 38, `第三本 Unit 5 没拆成 58 + 38 两张词表（${r1?.ids.length ?? 0} + ${r2?.ids.length ?? 0}）`)
  ok([...r1!.ids, ...r2!.ids].every((id) => id.startsWith('B3U5-')), '新批次的词条 id 前缀要照批次号 B3U5 写')
  ok(r1!.label === 'B3 Unit 5 · Reading One' && LIB_BY_ID.get('B2U5R1')!.label !== r1!.label,
    '两本都有 Unit 5：全名必须带本号，面板上不许出现两个「Unit 5 · Reading One」')
  ok(r1!.short === 'B3U5·R1' && r2!.short === 'B3U5·R2', '题卡上的短名要写成 B3U5·R1 / B3U5·R2')
  // 边界落在书页上：p.136 右栏末 endurance（51），p.137 起 aviator（52）
  ok(libOf('B3U5-words-51') === 'B3U5R1' && libOf('B3U5-words-52') === 'B3U5R2', '单词节的边界要落在 endurance / aviator 之间')
  ok(libOf('B3U5-phrases-4') === 'B3U5R1' && libOf('B3U5-phrases-5') === 'B3U5R2', '词语节的边界要落在 contend with / in existence 之间')
  // 专名三条全在 Reading One：靠节末那一行 #Reading 2 声明两张表，解析器不许把它当成漏标
  ok(r2!.ids.every((id) => !id.includes('-names-')), '第三本 Unit 5 的专名只在 Reading One 出现')
  ok(LIB_MIGRATION.get('B3U5')?.join() === 'B3U5R1,B3U5R2', '新批次拆表后旧批次号也要能展开')
}

{
  // 第三本的 Unit 6（Live longer，p.160–162）只拍到 Reading One 那一整张，Reading Two 的页他没打算补拍，先按现状成库
  const r1 = LIB_BY_ID.get('B4U6R1')
  ok(r1 && r1.reading === 1 && r1.ids.length === 44, `第三本 Unit 6 该是一张 44 条的 Reading One 词表（${r1?.ids.length ?? 0}）`)
  ok(!LIB_BY_ID.has('B4U6R2') && !LIB_BY_ID.has('B4U6'), '只有一张词表时不许冒出空的 Reading Two，也不许退回整批一库')
  ok(r1!.label === 'B3 Unit 6 · Reading One' && r1!.short === 'B3U6·R1', `要跟 B2 Unit 6 分开：${r1!.label} / ${r1!.short}`)
  ok(r1!.ids.every((id) => id.startsWith('B4U6-')), '词条 id 前缀照拍照批次号 B4U6 写，跟显示的本号无关')
  ok(wordsOf('B4U6', 'words').length === 33 && wordsOf('B4U6', 'phrases').length === 11, 'B3 Unit 6 是单词 33 + 词语 11')
  ok(WORD_BY_ID.get('B4U6-words-1')?.en === 'disclose' && WORD_BY_ID.get('B4U6-words-33')?.en === 'bucket list',
    '序号要落在 disclose … bucket list 上，补拍 Reading Two 时从 34 号往后接')
}

const KINDS: QuizKind[] = ['en2cn', 'cn2en', 'spelling', 'dictation', 'matching']
const progress: Record<string, CardState> = {}

for (const kind of KINDS) {
  for (const unit of ['B1U1', 'B1U3', 'B2U2', 'B2U4']) {
    for (let round = 0; round < 40; round += 1) {
      const qs = generate(wordsOf(unit), { kinds: [kind], count: 10, all: ALL, progress: round % 2 ? progress : undefined })
      ok(qs.length > 0, `${unit}/${kind} 出不了题`)
      for (const q of qs) {
        ok(q.ids.every((id) => WORD_BY_ID.has(id)), `${kind} 出了库外的 id`)
        if (q.options) {
          ok(new Set(q.options).size === q.options.length, `${kind} 选项重复`)
          ok(q.options.length >= 2 && q.options.length <= 4, `${kind} 选项数 ${q.options.length}`)
          ok(q.options.includes(q.answer ?? ''), `${kind} 正确项不在选项里`)
          ok(q.options.every((o) => o && o !== q.prompt), `${kind} 干扰项与题干同文`)
        }
        if (q.kind === 'spelling' || q.kind === 'dictation') {
          ok(WORD_BY_ID.get(q.ids[0]!)?.section !== 'names', '专有名词进了拼写/听写题')
          ok(Boolean(q.audio), '拼写题没有朗读文本')
        }
        if (q.kind === 'matching') {
          ok((q.pairs?.length ?? 0) >= 3, `配对题只有 ${q.pairs?.length} 组`)
          ok(new Set(q.pairs?.map((p) => p.id)).size === q.pairs?.length, '配对题词条重复')
        }
      }
    }
  }
}

// ---- 词库切分与单词本归属 ----
const libIds = LIBS.flatMap((l) => l.ids)
ok(new Set(libIds).size === libIds.length && libIds.length === ALL.length, '词库必须把全库不重不漏地切一遍')
ok(ALL.every((w) => libOf(w.id) === w.libId && LIB_BY_ID.get(w.libId)?.unitId === w.unitId), `id 反查词库跟归属对不上：${ALL.find((w) => libOf(w.id) !== w.libId)?.id}`)
ok(LIBS.every((l) => (l.custom || l.ids.length > 0) && l.label), '有词库是空的或缺名字')
ok(wordsOf('CET4', 'words').length >= 4000, `四级单词只有 ${wordsOf('CET4', 'words').length} 条`)
ok(wordsOf('CET4', 'names').length >= 1, '四级专名要单独成节，跟教材一样走选择题')
// 四级单词和教材单词一样要能用页面内键盘敲出来（字母 / 撇号 / 连字符 / 空格，上限 40 字符）
const TYPABLE = /^[A-Za-z' -]{1,40}$/
const untypable = ALL.filter((w) => w.section === 'words' && !TYPABLE.test(w.en))
ok(untypable.length === 0, `拼写关卡敲不出来：${untypable.slice(0, 5).map((w) => w.id + ' ' + w.en).join(' | ')}`)

const sharedRows = ALL.filter((w) => libsOf(w).length > 1)
ok(SHARED_COUNT > 0 && sharedRows.length > 0, '教材单元与四级没有判出任何共有词，单词本的「共有」筛选会空')
const sharedProbe = sharedRows.find((w) => w.unitId === 'CET4') ?? sharedRows[0]!
ok(
  Boolean(sharedProbe) && libsOf(sharedProbe).includes(sharedProbe.unitId) && libsOf(sharedProbe).some((id) => id !== sharedProbe.unitId),
  '共有词必须在两边筛选里都查得到'
)
// 单词本按词形归库：一个词形被判成共有时，教材和四级各自那条都要带上两份归属
const formRows = new Map<string, number>()
for (const w of ALL) {
  const key = w.en.toLowerCase()
  formRows.set(key, (formRows.get(key) ?? 0) + 1)
}
ok(
  sharedRows.every((w) => (formRows.get(w.en.toLowerCase()) ?? 0) >= 2),
  '共有词形底下不足两条条目，归属算漏了'
)

// 只有拼写类题型时，纯专名池应出不了题而不是崩掉
ok(generate(wordsOf('B1U4', 'names'), { kinds: ['spelling'], count: 10, all: ALL }).length === 0, '纯专名池不该出拼写题')
ok(generate([], { kinds: ['en2cn'], count: 10, all: ALL }).length === 0, '空池应返回空题集')

// 间隔复习数学
let s = newCard()
const d0 = today()
s = grade(s, 'good')
ok(s.box === 1 && s.due === d0 + INTERVALS[1], `首答记得：box=${s.box} due=${s.due}`)
s = grade(s, 'again')
ok(s.box === 0 && s.lapses === 1 && s.streak === 0, `答错应归零并计一次 lapse：${JSON.stringify(s)}`)
ok(isWrong(s), 'lapses=1 且 streak=0 时必须在错题本')
s = grade(s, 'good')
s = grade(s, 'good')
ok(s.streak === 2 && !isWrong(s), `连续答对两次要移出错题本：${JSON.stringify(s)}`)
for (let i = 0; i < 10; i += 1) s = grade(s, 'good')
ok(s.box === INTERVALS.length - 1 && s.due <= d0 + INTERVALS[INTERVALS.length - 1] + 1, `档位封顶：${JSON.stringify(s)}`)

const p2: Record<string, CardState> = {}
for (const w of wordsOf('B1U1')) p2[w.id] = newCard()
p2['B1U1-words-1'] = { box: 3, due: today() - 1, known: false, lapses: 2, streak: 0, studiedAt: 'x' }
const parts = partition(wordsOf('B1U1'), p2)
ok(parts.wrong[0]?.id === 'B1U1-words-1', '错题必须进 wrong 组')
ok(reviewQueue(wordsOf('B1U1'), p2, 5)[0]?.id === 'B1U1-words-1', '复习队列首位应是错题')
ok(unitStats(wordsOf('B1U1'), p2).total === wordsOf('B1U1').length, '单元统计分母不对')

// ---- 2048 ----
const g0 = newGame(0)
ok(g0.board.filter((v) => v !== 0).length === 2, `新开局应有 2 个数字，实际 ${g0.board.filter((v) => v !== 0).length}`)
ok(g0.board.every((v) => v === 0 || v === 2 || v === 4), '新开局只该出现 2 和 4')
const seeded = spawn(emptyBoard(), () => 0)
ok(seeded.filter((v) => v === 2).length === 1, 'spawn 应落一个 2')
const row = [2, 2, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
const mv = move({ board: row, score: 0, best: 0, over: false, warn: 0 }, 'left', () => 0.99)
ok(mv.moved && mv.state.board[0] === 4 && mv.state.board[1] === 4, `向左合并应得 4,4：${mv.state.board.slice(0, 4)}`)
ok(mv.gained === 4 && mv.state.score === 4, `合并得分应是 4，实际 ${mv.gained}`)
ok(mv.state.board.filter((v) => v !== 0).length === 3, '移动后应补一个新数字')
const stuck = move({ board: row, score: 0, best: 0, over: false, warn: 0 }, 'left', () => 0)
ok(move({ board: [2, 4, 8, 16, 32, 64, 128, 256, 2, 4, 8, 16, 32, 64, 128, 256], score: 0, best: 0, over: false, warn: 0 }, 'left').moved === false, '没有可合并的满盘不该移动')
ok(!hasMoves([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2]), '棋盘死局判定失败')
ok(stuck.moved, '对照：可移动的盘必须报 moved')

// 满格警示：格子全满时答错落不进新数字，本来毫无代价，改成记一次警示，攒满判负，答对清零
const fullWarn = [2, 2, 4, 8, 16, 32, 64, 128, 2, 4, 8, 16, 32, 64, 128, 256]
ok(isFull(fullWarn) && hasMoves(fullWarn), '警示用例要一张满格但还能合并的盘')
const w1 = rewardOf({ board: fullWarn, score: 0, best: 0, over: false, warn: 0 }, false)
ok(w1.game.warn === 1 && !w1.game.over && !w1.canMove, `第一次满格警示不该判负：${w1.game.warn}/${w1.game.over}`)
const w2 = rewardOf(w1.game, false)
const w3 = rewardOf(w2.game, false)
ok(w3.game.warn === WARN_LIMIT && w3.game.over, `第三次满格警示应直接判负：warn=${w3.game.warn} over=${w3.game.over}`)
const cleared = rewardOf(w2.game, true)
ok(cleared.game.warn === 0 && cleared.canMove, '答对必须把警示清零并放出这一步')
const holed = rewardOf({ board: [2, 0, 4, 8, 16, 32, 64, 128, 2, 4, 8, 16, 32, 64, 128, 256], score: 0, best: 0, over: false, warn: 2 }, false)
ok(holed.game.warn === 2 && holed.game.board.every((v) => v !== 0), '不满格时答错落新数字、警示不涨')
const movedKeeps = move({ board: fullWarn, score: 0, best: 0, over: false, warn: 2 }, 'left', () => 0.99)
ok(movedKeeps.state.warn === 2, '移动本身不该清掉警示，只有答对才清')

// ---- 动效判定层：合并落在哪几格、补的新数字在哪一格、连击与里程碑 ----
ok(mv.fx.merged.length === 1 && mv.fx.merged[0]!.at === 0 && mv.fx.merged[0]!.value === 4, `横向合并的落点应是 0 格：${JSON.stringify(mv.fx.merged)}`)
ok(mv.fx.spawnAt === 15, `rand 恒为 0.99 时新数字应落 15 格，实际 ${mv.fx.spawnAt}`)
const up2 = move({ board: [2, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], score: 0, best: 0, over: false, warn: 0 }, 'up', () => 0)
ok(up2.fx.merged.length === 1 && up2.fx.merged[0]!.at === 0, `纵向合并的下标要按方向映射回棋盘：${JSON.stringify(up2.fx.merged)}`)

const fake = (merged: { at: number; value: number }[], at: number | null, board: number[]): MoveResult => ({
  state: { board, score: 0, best: 0, over: false, warn: 0 },
  moved: true,
  gained: merged.reduce((s, m) => s + m.value, 0),
  fx: { merged, spawnAt: at }
})
const B128 = [128, 2, 4, 8, 16, 32, 64, 8, 2, 4, 8, 16, 32, 64, 128, 64]
const B256 = [128, 2, 4, 8, 16, 256, 64, 8, 2, 4, 8, 16, 32, 64, 128, 64]
const f1 = fxMove(emptyFx(), fake([{ at: 0, value: 128 }, { at: 7, value: 8 }], 3, B128))
ok(f1.fx.combo === COMBO_MERGES && f1.fx.streak === 1 && f1.fx.milestone === 128 && f1.fx.pop[0] === 0 && f1.fx.spawn === 3, `双合并应报连击和 128 里程碑：${JSON.stringify(f1.fx)}`)
const f2 = fxMove(f1.mem, fake([{ at: 5, value: 256 }], 9, B256))
ok(f2.fx.streak === 2 && f2.fx.milestone === 256, `第二步又合并就该续上连击：${f2.fx.streak}/${f2.fx.milestone}`)
const f3 = fxMove(f2.mem, fake([], 1, B256))
ok(f3.fx.streak === 0 && f3.fx.combo === 0 && f3.fx.milestone === null, '这一步没合并，连击必须断')
const f4 = fxMove(f3.mem, fake([{ at: 0, value: 128 }], 2, B256))
ok(f4.fx.milestone === null, '128 这一轮已经摸过，不许再报一次里程碑')
const f5 = fxPenalty(f4.mem, null, true)
ok(f5.fx.warned && f5.fx.spawn === null && f5.fx.streak === f4.mem.streak, `满格警示不该带落子、也不该断连击：${JSON.stringify(f5.fx)}`)
const f6 = fxPenalty(f4.mem, 6, false)
ok(f6.fx.spawn === 6 && !f6.fx.warned, '不满格答错的 fx 应指向落子那一格')
const loaded = fxMemory(B256)
ok(loaded.seenMax === 256, `读档初始化要把盘面最大值当作已摸过，实际 ${loaded.seenMax}`)
ok(fxMove(loaded, fake([{ at: 1, value: 128 }], 5, B256)).fx.milestone === null, '读档后重复合成同一个大数不该再报里程碑')

// ---- 冲刺队列 ----
/** 长局只跑两个单元：全库五千条在 node 里从头点一遍太慢，全库口径由下面两条单独钉住 */
const SCOPE = ['B1U1', 'B2U2']
const TOTAL = scopeIds({ scope: SCOPE }).length
ok(TOTAL > 100 && TOTAL < ALL.length, `作用域词条数 ${TOTAL} 不对劲`)

const freshAll = initSprint()
ok(freshAll.queue.length === ALL.length && new Set(freshAll.queue).size === ALL.length, `默认开局队列应装下全库 ${ALL.length} 条`)
ok(freshAll.scope.length === LIBS.length, '默认开局应把所有词库都选上')

const nonWordsNeverSpell = (items: Record<string, ItemState>) =>
  scopeIds({ scope: SCOPE }).every((id) => WORD_BY_ID.get(id)!.section === 'words' || items[id]?.stage !== 'spell')

// 全对：必须走到完成，且每个词都经过拼写关
let perfect = initSprint(SCOPE)
let guard = 0
while (!perfect.finishedAt && guard < 200000) {
  const w = front(perfect)!
  perfect = answer(perfect, w.id, true).state
  guard += 1
}
ok(Boolean(perfect.finishedAt), `全对局没走到完成（${guard} 步）`)
ok(stats(perfect).mastered === TOTAL, `全对局掌握数 ${stats(perfect).mastered}，应为 ${TOTAL}`)
ok(perfect.queue.length === TOTAL && new Set(perfect.queue).size === TOTAL, '全对局队列长度/去重被破坏')
ok(scopeIds(perfect).filter((id) => WORD_BY_ID.get(id)!.section === 'words').every((id) => perfect.items[id]?.right >= 2), '单词至少要被考两次（选择 + 拼写）')
ok(nonWordsNeverSpell(perfect.items), '词组或专名不该进拼写关')
ok(stats(perfect).spellDone === scopeIds(perfect).filter((id) => WORD_BY_ID.get(id)!.section === 'words').length, '报告里的拼写过关数应等于作用域内单词数')
ok(perfect.canMove, '答对后应拿到一步 2048')

// 全错：永远不完成，队列不丢条目，2048 被锁死
let wrongRun = initSprint(SCOPE)
const boardBefore = wrongRun.game.board.filter((v) => v !== 0).length
for (let i = 0; i < 500; i += 1) {
  const w = front(wrongRun)!
  const res = answer(wrongRun, w.id, false)
  wrongRun = res.state
  ok(!res.earnedMove, '答错不该给移动机会')
}
ok(!wrongRun.finishedAt, '全错局不该完成')
ok(stats(wrongRun).mastered === 0, '全错局不该有任何掌握')
ok(wrongRun.queue.length === TOTAL && new Set(wrongRun.queue).size === TOTAL, '全错局队列被破坏')
ok(!wrongRun.canMove, '答错后应禁止移动')
ok(wrongRun.game.board.filter((v) => v !== 0).length > boardBefore, '答错应生成新数字')

// 随机局：不变量始终成立
let random = initSprint(SCOPE)
for (let i = 0; i < 5000; i += 1) {
  const w = front(random)!
  random = answer(random, w.id, Math.random() < 0.7).state
  if (random.queue.length !== TOTAL || new Set(random.queue).size !== TOTAL) {
    fails.push(`随机局第 ${i} 步队列不合法`)
    break
  }
  if (!nonWordsNeverSpell(random.items)) {
    fails.push(`随机局第 ${i} 步有词组进了拼写关`)
    break
  }
}

// 拼错插前、拼对插尾
const seededRun = (() => {
  let st = initSprint(SCOPE)
  const target = ALL.find((w) => w.section === 'words')!
  st = { ...st, queue: [target.id, ...st.queue.filter((x) => x !== target.id)], items: { [target.id]: { stage: 'spell', mastered: false, streak: 0, right: 1, wrong: 0 } } }
  const afterWrong = answer(st, target.id, false).state
  const wrongIdx = afterWrong.queue.indexOf(target.id)
  const afterRight = answer({ ...afterWrong, queue: [target.id, ...afterWrong.queue.filter((x) => x !== target.id)], items: { ...afterWrong.items, [target.id]: { ...afterWrong.items[target.id]!, stage: 'spell' } } }, target.id, true).state
  return { wrongIdx, rightIdx: afterRight.queue.indexOf(target.id), len: afterRight.queue.length, mastered: afterRight.items[target.id]?.mastered }
})()
ok(seededRun.wrongIdx <= FRONT, `拼错应插到靠前位置，实际第 ${seededRun.wrongIdx} 位`)
ok(seededRun.rightIdx === seededRun.len - 1, `拼对应放到队尾，实际第 ${seededRun.rightIdx}/${seededRun.len}`)
ok(seededRun.mastered === true, '拼对应标记已掌握')

// 已掌握后再答错要撤销掌握
const revoke = (() => {
  const target = ALL.find((w) => w.section === 'words')!
  let st = initSprint(SCOPE)
  st = { ...st, queue: [target.id, ...st.queue.filter((x) => x !== target.id)], items: { [target.id]: { stage: 'spell', mastered: true, streak: 1, right: 2, wrong: 0 } } }
  return answer(st, target.id, false).state.items[target.id]?.mastered
})()
ok(revoke === false, '已掌握的词再答错必须撤销掌握')

// ---- 冲刺中途整库加减：当前这题不许被换掉，答过的记录不许丢 ----
const libOps = (() => {
  let st = initSprint(['B1U1'])
  for (let i = 0; i < 20; i += 1) st = answer(st, st.queue[0]!, i % 2 === 0).state
  const head = st.queue[0]!
  const answered = Object.keys(st.items).length
  const before = st.queue.join()
  const withCet = addLib(st, 'CET4')
  const tail = st.queue.length
  const dropped = removeLib(withCet, 'CET4')
  const emptyScope = removeLib(st, 'B1U1')
  return {
    headKept: withCet.queue[0] === head,
    appended: withCet.queue.slice(0, tail).join() === before,
    added: withCet.queue.length - tail,
    tailIsCet: withCet.queue.slice(tail).every((id) => libOf(id) === 'CET4'),
    scopeGrew: withCet.scope.join() === 'B1U1,CET4',
    restored: dropped.queue.join() === before,
    itemsKept: Object.keys(dropped.items).length === answered,
    scopeShrank: dropped.scope.join() === 'B1U1',
    statsScoped: stats(withCet).total === wordsOf('B1U1').length + wordsOf('CET4').length && stats(dropped).total === wordsOf('B1U1').length,
    clearedAll: emptyScope.queue.length === 0 && emptyScope.scope.length === 0
  }
})()
ok(libOps.headKept && libOps.appended && libOps.added > 0 && libOps.tailIsCet && libOps.scopeGrew, '添加词库要整批接在现有队列后面，不能动当前这题')
ok(libOps.restored && libOps.itemsKept && libOps.scopeShrank, '移除词库只撤掉还没轮到它的词，已答记录保留')
ok(libOps.statsScoped, '本轮总数的口径应当跟着选中的词库走')
ok(libOps.clearedAll, '把唯一选中的词库撤掉后队列应清空，而不是偷偷塞回全库')

// 手机端实测到的 bug：4 个词库全点掉，下一次渲染又被已答记录反推回 4 个。
// 存档里写了 scope 且是空数组＝玩家真的一个都没选，normalize 不许拿 items 把它塞回去。
const keptOff = normalize({ ...perfect, scope: [], queue: [] })
ok(keptOff.scope.length === 0, `全不选的那轮 normalize 不许反推词库：${keptOff.scope}`)
const legacyGame: Record<string, unknown> = { ...perfect.game }
delete legacyGame.warn
const noWarn = normalize({ ...perfect, game: legacyGame as unknown as SprintState['game'] })
ok(noWarn.game.warn === 0, `旧存档没有 warn 字段必须补 0，实际 ${noWarn.game.warn}`)

// normalize 只修认不出的部分：一次词库更新绝不能把正在跑的这轮重开
ok(normalize(null).queue.length === ALL.length, '没有存档时该按全库开新一轮')
const truncated = normalize({ ...perfect, queue: perfect.queue.slice(0, 10) })
ok(
  truncated.queue.length === 10 && JSON.stringify(truncated.queue) === JSON.stringify(perfect.queue.slice(0, 10)),
  '存档被截断也只是截断，normalize 不许重排或补满队列'
)
const { scope: _legacyScope, ...legacyBase } = perfect
// 老存档没有 scope 字段：按这一轮实际碰过的词反推，跑空的那一轮要退到已答记录
const legacy = normalize({ ...legacyBase, queue: perfect.queue.slice(0, 10) } as SprintState)
ok(legacy.scope.length > 0 && legacy.scope.every((id) => SCOPE.includes(id)), `老存档应按队列反推出词库：${legacy.scope}`)
const legacyDone = normalize({ ...legacyBase, queue: [] } as SprintState)
ok(
  [...legacyDone.scope].sort().join() === [...SCOPE].sort().join() && stats(legacyDone).total === TOTAL,
  `跑空的一轮也要认得出原来选了哪些词库：${legacyDone.scope}`
)
const dirty = normalize({ ...perfect, queue: ['不存在-words-1', ...perfect.queue] } as unknown as SprintState)
ok(dirty.queue[0] === perfect.queue[0] && !dirty.queue.includes('不存在-words-1'), '库外 id 要剔掉，其余顺序不动')
ok(JSON.stringify(normalize(truncated).queue) === JSON.stringify(truncated.queue), 'normalize 反复跑要稳定')

// 词头里不许残留词性或间隔号，否则拼写关卡要敲进中文才能过
const HEAD_POS = /(?:^|[\s(（])(?:modal v|nan|abbr|prep|conj|pron|aux|adv|adj|num|int|vt|vi|a|ad|n|v)\./i
ok(ALL.every((w) => !HEAD_POS.test(w.en)), `词头残留词性：${ALL.filter((w) => HEAD_POS.test(w.en)).map((w) => w.id).join(',')}`)
ok(ALL.every((w) => !/[·・]/.test(w.en)), `词头残留间隔号：${ALL.filter((w) => /[·]/.test(w.en)).map((w) => w.id).join(',')}`)
ok(ALL.every((w) => w.section !== 'words' || w.pos), '有单词没有词性')

// 备份文件：指纹必须认，坏文件必须拒（放在沉淀数据齐了之后一起测）
const settings = { showZh: true, ttsRate: 0.9, voiceURI: 'Google US English', nick: '阿离' }

// 半程局跨教材单元与四级：备份与沉淀都要在混合词库下跑一遍
const midway = (() => {
  let st = initSprint([...SCOPE, 'CET4'], 7)
  for (let i = 0; i < 120; i += 1) st = answer(st, st.queue[0]!, i % 3 !== 0).state
  return st
})()
ok(Object.keys(midway.items).some((id) => libOf(id) === 'CET4'), '混合词库的半程局里一个四级词都没碰到')

// ---- 沉淀名单 ----
const missedIds = rosterOf(midway)
ok(missedIds.length > 0, '每三题错一次的半程局必然留下错过的词')
ok(missedIds.every((id) => (midway.items[id]?.wrong ?? 0) > 0), '名单里混进了没答错过的词')
ok(new Set(missedIds).size === missedIds.length, '名单里有重复条目')

// 沉淀名单只按当前勾选的词库收：没勾的库（比如取消掉的四级）里答错过的词不许混进来，勾回来重收又会在
{
  const lib = LIBS.find((l) => l.id === 'B2U1R1')!
  const unitId = lib.ids.find((x) => WORD_BY_ID.get(x)!.section === 'words')!
  const seededQueue = initSprint([lib.id])
  const focused = { ...seededQueue, queue: [unitId, ...seededQueue.queue.filter((x) => x !== unitId)] }
  const missedOne = answer(focused, unitId, false).state
  const cetId = ALL.find((w) => w.unitId === 'CET4' && w.section === 'words')!.id
  const withForeign: SprintState = {
    ...missedOne,
    items: { ...missedOne.items, [cetId]: { ...missedOne.items[unitId]!, wrong: 1, mastered: false, mark: null } }
  }
  const narrow = rosterOf(withForeign)
  const wide = rosterOf({ ...withForeign, scope: [...withForeign.scope, 'CET4'] })
  ok(narrow.includes(unitId) && !narrow.includes(cetId), `没勾选的词库里的错词不该进沉淀名单：${narrow.join(',')}`)
  ok(wide.includes(cetId), '勾回四级再重收，那个错词要能回到名单里')
}

// ---- 借过：永久摘出冲刺与沉淀，当天战绩一个数都不加 ----
const passOps = (() => {
  const id = missedIds[0]!
  const lib = initSprint([libOf(id)])
  const rest = lib.queue.filter((x) => x !== id)
  const seeded: SprintState = {
    ...lib,
    queue: [...rest, id],
    items: { [id]: { stage: 'choice', mastered: false, streak: 0, right: 0, wrong: 1, mark: null, passed: false, waived: null } }
  }
  const done = pass(seeded, id)
  const back = unpass(done, id)
  return {
    before: rosterOf(seeded).includes(id),
    queueHas: done.queue.includes(id),
    queueLen: done.queue.length,
    seededLen: seeded.queue.length,
    rosterAfter: rosterOf(done).includes(id),
    mastered: stats(done).mastered,
    finished: Boolean(done.finishedAt),
    twice: pass(done, id) === done,
    answered: answer(done, id, true).state === done,
    backHas: back.queue.includes(id),
    backPassed: back.items[id]!.passed,
    backMastered: back.items[id]!.mastered,
    backWrong: back.items[id]!.wrong
  }
})()
ok(passOps.before, '借过用例的前提：答错过的那个词本来该在沉淀名单里')
ok(!passOps.queueHas && passOps.queueLen === passOps.seededLen - 1, `借过要把词从队列里摘掉：${passOps.queueLen}/${passOps.seededLen}`)
ok(!passOps.rosterAfter, '借过的词不该再进沉淀名单')
ok(passOps.mastered === 1, `借过要在掌握数里算一个：实际 ${passOps.mastered}`)
ok(!passOps.finished, '借过一个词不该把整轮判成完成')
ok(passOps.twice, '重复点借过要返回同一个对象，不然战绩会记两笔')
ok(passOps.answered, '借过的词已经不在队首，作答必须完全无效')
ok(
  passOps.backHas && !passOps.backPassed && !passOps.backMastered && passOps.backWrong === 1,
  '取消借过要回队尾，答错过的记录一个字都不动'
)

// 借过是对「词」的永久账，跟当前选没选那个词库无关：
// 单词本里能挑到任何词库的词，取消借过绝不能把一个没选中的词塞进正在跑的这一轮。
{
  const only = initSprint(['B1U1'])
  const foreign = WORD_BY_ID.has('CET4-words-1') ? 'CET4-words-1' : ALL.find((w) => w.unitId === 'CET4')!.id
  const passed = pass(only, foreign)
  const back = unpass(passed, foreign)
  ok(
    passed.queue.length === only.queue.length && back.queue.length === only.queue.length,
    '给没选中的词库借过或取消借过，都不许改动当前这一轮的队列'
  )
  const wide = initSprint(['B1U1', 'CET4'])
  const wPassed = pass(wide, foreign)
  const wBack = unpass(wPassed, foreign)
  ok(
    wPassed.queue.length === wide.queue.length - 1 && wBack.queue.length === wide.queue.length,
    '选中了那个词库时，借过要摘掉一个、取消要放回一个'
  )
}

const passKeep = (() => {
  const base = initSprint(['B1U1'])
  const id = base.queue[0]!
  const done = pass(base, id)
  const again = restart(done, 0)
  const outside = LIBS.find((l) => l.id === 'B1U2')!.ids[0]!
  const widened = addLib(pass(done, outside), 'B1U2')
  const stale = normalize({ ...done, queue: [id, ...done.queue] })
  return {
    againHas: again.queue.includes(id),
    againPassed: again.items[id]?.passed === true,
    againScope: again.scope.join(),
    outsideHas: widened.queue.includes(outside),
    outsideOn: widened.scope.includes('B1U2'),
    staleHas: stale.queue.includes(id)
  }
})()
ok(!passKeep.againHas && passKeep.againPassed, '重开一轮不许把借过冲掉')
ok(passKeep.againScope === 'B1U1', '重开一轮仍按原来选中的词库')
ok(!passKeep.outsideHas && passKeep.outsideOn, '后加的词库里借过的词不许排回队列')
ok(!passKeep.staleHas, '存档里借过的词还挂在队列上时，读档直接摘掉')

const depositPass = (() => {
  const ids = missedIds.slice(0, 3)
  const dropped = depositDrop(newDeposit(ids), ids[0]!)
  return {
    roster: dropped?.roster.length ?? -1,
    queue: dropped?.queue.length ?? -1,
    kept: dropped?.items[ids[0]!] !== undefined,
    empty: depositDrop(newDeposit([ids[0]!]), ids[0]!)
  }
})()
ok(depositPass.roster === 2 && depositPass.queue === 2 && !depositPass.kept, '借过一个已收进沉淀的词要名单和队列一起缩')
ok(depositPass.empty === null, '沉淀名单被借过清空后这一轮就该结束')

// ---- 判定卡上的自评：答对也能判不熟，答错也能判手滑 ----
const cleanId = Object.keys(midway.items).find((id) => midway.items[id]!.wrong === 0)!
// 放行只作用在「还没掌握、正排在队列里」的词上，用例必须挑一个这样的错过词，否则随机局会忽成忽不成
const rustyId = missedIds.find((id) => !midway.items[id]!.mastered)!
ok(Boolean(rustyId), '测试前提：半程局里要有错过又没掌握到的词')
ok(defaultMark(midway.items[cleanId]) === 'out', '没答错过的词默认不该进沉淀')
ok(defaultMark(midway.items[rustyId]) === 'in', '答错过的词默认该进沉淀')
const selfReport = setMark(setMark(midway, cleanId, 'in', true), rustyId, 'out', false)
const selfRoster = rosterOf(selfReport)
ok(selfRoster.includes(cleanId), '自评「进沉淀」要把只答对过的词也收进名单')
ok(!selfRoster.includes(rustyId), '自评「不进沉淀」要把答错过的词判成手滑')
ok(selfRoster.length === missedIds.length, '一进一出之后名单总数不该变')
// 自评不动 2048，也不动别人的排队位置：只有被判「不进沉淀」的那一个词出队
ok(selfReport.game.board === midway.game.board && selfReport.canMove === midway.canMove, '自评改动了 2048')
ok(
  selfReport.queue.length === midway.queue.length - 1 && !selfReport.queue.includes(rustyId) &&
    selfReport.queue.filter((id) => id !== rustyId).join() === midway.queue.filter((id) => id !== rustyId).join(),
  '「不进沉淀」只许把那一个词从队列里摘掉，其余顺序一个字都不动'
)
ok(selfReport.queue.includes(cleanId), '「进沉淀」的词不该被顺手挪出队列')

// 「不进沉淀」＝这一问算做对：错过的计数翻回来、词直接标掌握，于是下一次填词题根本不再出现
const waiver = (() => {
  const id = ALL.find((w) => w.section === 'words')!.id
  let st = initSprint([libOf(id)])
  st = { ...st, queue: [id, ...st.queue.filter((x) => x !== id)] }
  const before = st.items[id]
  const wrongOne = answer(st, id, false).state // 第一题是选择题，答错：转拼写关、插回队列
  const out = setMark(wrongOne, id, 'out', false)
  const back = setMark(out, id, 'in', false)
  return {
    turned: wrongOne.items[id]!.stage === 'spell' && wrongOne.items[id]!.wrong === 1,
    first: before === undefined,
    it: out.items[id]!,
    queued: out.queue.includes(id),
    stats: stats(out).mastered - stats(wrongOne).mastered,
    inRoster: rosterOf(out).includes(id),
    twice: setMark(out, id, 'out', false) === out,
    back: back.items[id]!,
    backQueued: back.queue.includes(id),
    backLen: back.queue.length,
    wrongLen: wrongOne.queue.length
  }
})()
ok(waiver.first && waiver.turned, '测试前提：这题要刚在选择题上答错过一次')
ok(waiver.it.right === 1 && waiver.it.wrong === 0, '答错改成不进沉淀要把这一问改判成做对')
ok(waiver.it.mastered && waiver.it.waived === 'answer' && !waiver.queued, '改判后词要标成已掌握并出队，下一次填词题不再出现')
ok(waiver.stats === 1, `改判要在掌握数里算一个：实际多 ${waiver.stats}`)
ok(!waiver.inRoster, '改判过的词不许进沉淀名单')
ok(waiver.twice, '重复点同一个自评要返回同一个对象，不然战绩会记两笔')
ok(
  waiver.back.right === 0 && waiver.back.wrong === 1 && !waiver.back.mastered && waiver.back.waived === null,
  '点回「进沉淀」要把改判原样撤回，计数与掌握一起还原'
)
ok(waiver.backQueued && waiver.backLen === waiver.wrongLen, '撤回改判要把词放回队列，队列总数回到原样')

// 答对了但连对没到位时，「不进沉淀」只提前放行，不许偷改对错计数
const earlyOut = (() => {
  const id = ALL.find((w) => w.section === 'phrases')!.id
  let st = initSprint([libOf(id)])
  st = { ...st, queue: [id, ...st.queue.filter((x) => x !== id)], items: { [id]: { stage: 'choice', mastered: false, streak: 1, right: 1, wrong: 0, mark: null, passed: false, waived: null } } }
  const out = setMark(st, id, 'out', true)
  return { it: out.items[id]!, queued: out.queue.includes(id), back: setMark(out, id, 'in', true).items[id]! }
})()
ok(earlyOut.it.right === 1 && earlyOut.it.wrong === 0 && earlyOut.it.mastered && earlyOut.it.waived === 'early', '答对时的放行只改掌握，不动对错计数')
ok(!earlyOut.queued, '答对时放行也要把词从队列里摘掉')
ok(!earlyOut.back.mastered && earlyOut.back.right === 1 && earlyOut.back.waived === null, '撤回放行只还掌握，不还那一问的对')

// 重新作答必须把上一次的自评清掉，让最新那一次的说法说话
let selfRun = initSprint(SCOPE, 5)
const selfId = selfRun.queue[0]!
selfRun = answer(selfRun, selfId, true).state
let selfSteps = 0
while (selfRun.queue[0] !== selfId && selfSteps < 20) {
  selfRun = answer(selfRun, selfRun.queue[0]!, true).state
  selfSteps += 1
}
ok(selfRun.queue[0] === selfId && selfRun.items[selfId] !== undefined, `测试前提没成立：${selfSteps} 步内没轮回这道题`)
const selfMarked = setMark(selfRun, selfId, 'in')
ok(selfMarked.items[selfId]!.mark === 'in', '自评要写在条目的 mark 上')
ok(answer(selfMarked, selfId, true).state.items[selfId]!.mark === null, '重新作答必须清掉上一次的自评')

// ---- 回顾复习：答完一题按概率从「以前某天掌握、今天没掌握」的词里抽一道提到队首 ----
const PAST = '2026-01-05'
const reviewRun = (() => {
  let st = initSprint(['B1U1'])
  for (let i = 0; i < 20; i += 1) st = answer(st, st.queue[0]!, true).state
  // 把这一轮攒下的掌握全部推回「以前的某一天」，模拟昨天练完、今天重开一局
  const items: Record<string, ItemState> = { ...st.items }
  for (const [id, it] of Object.entries(items)) if (it.mastered) items[id] = { ...it, masteredDay: PAST }
  const base = { ...st, items, reviewOn: true }
  const pool = reviewPool(base)
  const asked = base.queue[0]!
  const drawn = drawReview(base, pool, 1)
  const pick = drawn.queue[0]!
  const word = WORD_BY_ID.get(pick)!
  const off = { ...base, reviewOn: false }
  const doneToday = { ...base, reviewDay: nowKey() }
  const none = drawReview(base, [], 1)
  const outside = ALL.find((w) => libOf(w.id) === 'B1U2')!.id
  const foreign = drawReview(base, [outside], 1)
  const borrowed = pass(base, pool[0]!)
  const afterBorrow = drawReview(borrowed, reviewPool(borrowed), 1)
  return {
    poolLen: pool.length,
    // 掌握就记在今天，当天绝不回头抽自己
    todayOnly: reviewPool({ ...base, items: Object.fromEntries(Object.entries(base.items).map(([id, it]) => [id, { ...it, masteredDay: nowKey() }])) }).length,
    offSame: drawReview(off, pool, 1) === off,
    doneSame: drawReview(doneToday, pool, 1) === doneToday,
    lowRate: drawReview(base, pool, 0) === base,
    noneSame: none === base,
    skipsForeign: foreign === base,
    front: pick,
    inPool: pool.includes(pick),
    notAsked: pick !== asked,
    dup: new Set(drawn.queue).size === drawn.queue.length,
    sameLen: drawn.queue.length === base.queue.length,
    spellFirst: drawn.items[pick]!.stage === (word.section === 'words' ? 'spell' : 'choice'),
    picked: drawn.reviewPick === pick,
    reopened: drawn.finishedAt === null,
    skipsBorrowed: afterBorrow.queue[0] !== pool[0]!,
    poolClean: !reviewPool(borrowed).includes(pool[0]!)
  }
})()
ok(reviewRun.poolLen > 0, '昨天掌握的词今天得在回顾池里')
ok(reviewRun.todayOnly === 0, '当天掌握的词不许进回顾池')
ok(reviewRun.offSame, '回顾开关关掉时一题都不许插')
ok(reviewRun.doneSame, '当天已经回顾成功过一次，就不许再抽第二道')
ok(reviewRun.lowRate && reviewRun.noneSame && reviewRun.skipsForeign, '概率为 0、池子空、词不在选中词库里都要原样返回')
ok(reviewRun.inPool && reviewRun.notAsked && reviewRun.dup && reviewRun.sameLen, `抽到的旧词要提到队首且不许重复排队：${reviewRun.front}`)
ok(reviewRun.spellFirst && reviewRun.picked, '回顾题要从填空查起，并记下抽的是哪一道')
ok(reviewRun.skipsBorrowed && reviewRun.poolClean, '借过的词要立刻退出回顾池，也不许被抽回队首')

// 抽查那一道答对：当天收工；答错：打回未掌握、重新排队，当天还能再抽
const reviewAnswer = (() => {
  let st = initSprint(['B1U1'])
  for (let i = 0; i < 20; i += 1) st = answer(st, st.queue[0]!, true).state
  const items: Record<string, ItemState> = { ...st.items }
  for (const [id, it] of Object.entries(items)) if (it.mastered) items[id] = { ...it, masteredDay: PAST }
  const base = { ...st, items, reviewOn: true }
  // 拿单词开刀：填空答错固定回炉到队首附近，好把「打回未掌握」和重排位置一起钉死
  const pool = reviewPool(base).filter((x) => WORD_BY_ID.get(x)?.section === 'words')
  const hit = drawReview(base, pool, 1)
  const id = hit.queue[0]!
  const wrong = answer(hit, id, false).state
  const miss = { ...hit, reviewPick: null }
  const normal = answer(miss, miss.queue[0]!, true).state
  const okDraw = drawReview(base, pool, 1)
  const id2 = okDraw.queue[0]!
  const right = answer(okDraw, id2, true).state
  return {
    revoked: wrong.items[id]!.mastered === false && wrong.items[id]!.masteredDay === null,
    requeued: wrong.queue.indexOf(id) <= FRONT && wrong.queue.indexOf(id) !== -1,
    cleared: wrong.reviewPick === null,
    stillOpen: wrong.reviewDay === null,
    // 普通那一问答对不算回顾：当天的名额只能被抽查那道用掉
    normalKeepsDay: normal.reviewDay === null,
    rightDay: right.reviewDay === nowKey(),
    rightMastered: right.items[id2]!.mastered === true && right.items[id2]!.masteredDay === nowKey(),
    rightPick: right.reviewPick === null,
    nextBlocked: drawReview(right, reviewPool(right), 1) === right
  }
})()
ok(reviewAnswer.revoked && reviewAnswer.requeued, '回顾答错要把词打回未掌握并重排')
ok(reviewAnswer.cleared && reviewAnswer.stillOpen, '回顾答错要腾出这一道的记号，当天还能再抽')
ok(reviewAnswer.normalKeepsDay, '没抽到回顾题时，普通那一问答对不许占用当天的回顾名额')
ok(reviewAnswer.rightDay && reviewAnswer.rightMastered && reviewAnswer.rightPick, '回顾答对要把今天记进回顾台账并收工')
ok(reviewAnswer.nextBlocked, '回顾收工之后当天不再抽第二道')

// 回顾全靠跨轮台账：重开一轮清零本轮掌握，池子必须有词，开关也不许被替他关掉
const reviewRestart = (() => {
  let st = initSprint(['B1U1'])
  for (let i = 0; i < 20; i += 1) st = answer(st, st.queue[0]!, true).state
  const items: Record<string, ItemState> = { ...st.items }
  for (const [id, it] of Object.entries(items)) if (it.mastered) items[id] = { ...it, masteredDay: PAST }
  const base = { ...st, items, reviewOn: true }
  const next = restart(base, 0)
  return {
    flag: next.reviewOn,
    pool: reviewPool(next).length,
    same: reviewPool(next).sort().join() === reviewPool(base).sort().join(),
    clean: Object.values(next.items).every((it) => !it.mastered && it.masteredDay === PAST),
    rate: REVIEW_RATE <= 0.2
  }
})()
ok(reviewRestart.flag, '重开一轮不许替玩家关掉回顾复习')
ok(reviewRestart.pool > 0 && reviewRestart.same, '重开一轮不许把回顾池清空，否则每天重开就永远抽不到词')
ok(reviewRestart.clean, '重开只清本轮的对错，掌握台账要留着')
ok(reviewRestart.rate, '回顾概率不许高过五分之一，别盖过新词')

// 回顾开关与改判标记都是新字段：旧存档缺了只能当「没开、没改判」，绝不许报错
const { reviewOn: _noFlag, reviewDay: _noDay, reviewPick: _noPick, ...noFlagState } = initSprint(['B1U1'])
const legacyReview = normalize(noFlagState as unknown as SprintState)
ok(legacyReview.reviewOn === false && legacyReview.reviewDay === null && legacyReview.reviewPick === null, '旧存档没写回顾那三个字段时要当没开、没抽过')
const legacyItem = normalize({
  ...initSprint(['B1U1']),
  items: { [ALL[0]!.id]: { stage: 'spell', mastered: true, streak: 2, right: 2, wrong: 0, mark: 'out', masteredDay: 'not-a-day' } }
} as unknown as SprintState)
ok(legacyItem.items[ALL[0]!.id]?.waived === null, '旧存档没写 waived 时要当没改判过')
ok(legacyItem.items[ALL[0]!.id]?.masteredDay === null, '掌握台账认不出的日期要当没有，别让它进回顾池')
ok(reviewPool(legacyItem).length === 0, '日期被打假的旧存档不该有词可抽')
const keptDay = normalize({
  ...initSprint(['B1U1']),
  items: { [ALL[0]!.id]: { stage: 'spell', mastered: true, streak: 2, right: 2, wrong: 0, mark: null, masteredDay: PAST } }
} as unknown as SprintState)
ok(keptDay.items[ALL[0]!.id]?.masteredDay === PAST, '存档里写得好好的掌握日期不许被 normalize 抹掉')
ok(restart({ ...initSprint(['B1U1']), reviewOn: true }, 0).reviewOn === true, '重开一轮不许替玩家关掉回顾复习')

// 单元素名单把「连对两次才出名单」的节奏钉死
const soloId = ALL.find((w) => w.section === 'words')!.id
const solo1 = newDeposit([soloId])
const solo2 = depositAnswer(solo1, soloId, false)
ok(solo2.queue[0] === soloId && solo2.items[soloId]!.wrong === 1, '答错要留在队首马上重考')
const solo3 = depositAnswer(solo2, soloId, true)
ok(solo3.queue.length === 1 && solo3.items[soloId]!.streak === 1, `连对 ${DEPOSIT_STREAK - 1} 次还不该移出`)
ok(!solo3.finishedAt, '没连对到位不该记完成')
const solo4 = depositAnswer(solo3, soloId, true)
ok(solo4.queue.length === 0 && Boolean(solo4.finishedAt), `连对 ${DEPOSIT_STREAK} 次应移出并记完成`)
ok(solo4.items[soloId]!.streak === DEPOSIT_STREAK && solo4.items[soloId]!.right === 2, '移出后这条词的计数要留下')
// 中途答错一次，连对清零、重新数
const solo5 = depositAnswer(solo1, soloId, true)
const solo6 = depositAnswer(solo5, soloId, false)
ok(solo6.items[soloId]!.streak === 0 && solo6.queue[0] === soloId, '答错要把连对清零并插回队首')
const solo7 = requeue(solo4)
ok(solo7.round === 2 && solo7.queue.length === 1 && !solo7.finishedAt, '再练一轮要重新排队')
ok(solo7.items[soloId]!.streak === 0 && solo7.items[soloId]!.right === 2, '新一轮清连对、留累计')

// 整批全对：每个词恰好一题，队列必须练空
const firstPass = (() => {
  let d = newDeposit(missedIds)
  let steps = 0
  while (d.queue.length && steps < 20000) {
    d = depositAnswer(d, d.queue[0]!, true)
    steps += 1
  }
  return { d, steps }
})()
ok(firstPass.d.queue.length === 0, `全对应该把名单练空，还剩 ${firstPass.d.queue.length}`)
ok(firstPass.steps === DEPOSIT_STREAK * missedIds.length, `全对局每词恰好 ${DEPOSIT_STREAK} 题，实际 ${firstPass.steps} / ${missedIds.length}`)
const fs = depositStats(firstPass.d)
ok(fs.done === missedIds.length && fs.pending === 0 && fs.total === missedIds.length, `沉淀统计口径不对：${JSON.stringify(fs)}`)

// 答错的词要插回靠前，且总题量随错误次数上升
const partial = (() => {
  let d = newDeposit(missedIds)
  for (let i = 0; i < 30; i += 1) d = depositAnswer(d, d.queue[0]!, i % 4 === 0)
  return d
})()
const ps = depositStats(partial)
ok(ps.right + ps.wrong === 30, `沉淀计数应等于出题数：${ps.right}+${ps.wrong}`)
ok(partial.queue.length + ps.done === partial.roster.length, '待过 + 已完成必须等于名单总数')
ok(partial.queue.every((id) => partial.roster.includes(id)), '沉淀队列跑出了名单')
ok(new Set(partial.queue).size === partial.queue.length, '沉淀队列出现重复')

const backup = wrapBackup({ sprint: midway, settings, deposit: partial })
const restored = unwrapBackup(backup)
ok(JSON.stringify(restored.sprint) === JSON.stringify(midway), '备份往返后冲刺进度变了样')
ok(JSON.stringify(restored.deposit) === JSON.stringify(partial), '备份往返后沉淀进度变了样')
ok(JSON.stringify(restored.settings) === JSON.stringify(settings), '备份往返后设置变了样')
ok((JSON.parse(backup) as { k: string }).k === lexiconFingerprint(), '备份里要带上当前词库指纹')

ok(normalizeDeposit(null) === null, '没名单时不该凭空造一份')
ok(normalizeDeposit({ roster: ['不存在'], queue: ['不存在'], items: {}, round: 1, startedAt: 'x', finishedAt: null }) === null, '库外名单应判空')
const repaired = normalizeDeposit({ roster: [missedIds[0]!, missedIds[1]!], queue: [], items: {}, round: 0, startedAt: 'x', finishedAt: 'y' })
ok(repaired?.queue.length === 2 && repaired.round === 1 && !repaired.finishedAt, '队列丢了要把没完成的重新排上')

// normalize 是每次渲染都跑的，绝不能换题，也绝不能把已经移出的词捞回来
const two = newDeposit([missedIds[0]!, missedIds[1]!])
const goneId = two.queue[0]!
let twiceRight = depositAnswer(two, goneId, true)
ok(twiceRight.queue.length === 2 && !twiceRight.finishedAt, `连对 ${DEPOSIT_STREAK - 1} 次不该把人放走`)
while (twiceRight.queue[0] !== goneId) twiceRight = depositAnswer(twiceRight, twiceRight.queue[0]!, true)
const oneOut = depositAnswer(twiceRight, goneId, true)
ok(oneOut.queue.length === 1 && !oneOut.queue.includes(goneId), '移出后队列要少一个，且剩下的必须是别的词')
ok(depositStats(oneOut).done === 1, '移出之后「已沉淀」计数要跟上')
const steady = normalizeDeposit(oneOut)
ok(steady?.queue.length === 1 && !steady?.queue.includes(goneId), 'normalize 把已沉淀的词又捞回队列了')
ok(JSON.stringify(steady?.queue) === JSON.stringify(oneOut.queue), 'normalize 重排了队列，等于换掉当前这道题')
ok(JSON.stringify(normalizeDeposit(steady)?.queue) === JSON.stringify(oneOut.queue), 'normalize 反复跑要稳定')
ok(normalizeDeposit(firstPass.d)?.queue.length === 0, '练空的名单 normalize 之后不该再冒出词')

// ---- 朗读文本清洗 ----
const SAY = (t: string): string => speechText(t)
ok(SAY('in advance (of sth.)') === 'in advance of something', `括号里的 sth. 要展开：${SAY('in advance (of sth.)')}`)
ok(SAY('be / get / feel burned out') === 'be, get, feel burned out', `并列斜杠要念成停顿：${SAY('be / get / feel burned out')}`)
ok(SAY('no more ... than') === 'no more than', `省略号要当成没写过：${SAY('no more ... than')}`)
ok(SAY('rise to prominence / fame / power, etc.') === 'rise to prominence, fame, power, et cetera', `etc. 要念全称：${SAY('rise to prominence / fame / power, etc.')}`)
ok(SAY('') === '' && SAY('   ') === '', '空白别交给引擎')
// 全库过一遍：清洗后不许再留下任何引擎会念崩的排版符号
const HAZARD = /[()[\]{}]|\/|\bsb\.|\bsth\.|etc\.|\.{2,}|\d|,,/
const dirtySay = ALL.filter((w) => HAZARD.test(SAY(w.en)))
ok(dirtySay.length === 0, `朗读文本还有排版符号：${dirtySay.slice(0, 5).map((w) => w.id + ' ' + w.en).join(' | ')}`)

// ---- 按天计数：今日榜与本周榜的口径 ----
const CN = (iso: string): number => Date.parse(iso)
ok(dayKey(CN('2026-11-15T23:30:00+08:00')) === '2026-11-15', '北京 23:30 还在今天，不许算成明天')
ok(dayKey(CN('2026-11-16T00:10:00+08:00')) === '2026-11-16', '北京 00:10 已经是新的一天')
ok(dayKey(CN('2026-11-15T16:30:00Z')) === '2026-11-16', 'UTC 16:30 换算是北京次日')
ok(weekStart('2026-11-15') === '2026-11-09', `周日要归到上一个周一：${weekStart('2026-11-15')}`)
ok(weekStart('2026-11-16') === '2026-11-16', '周一自己就是本周第一天')
ok(weekStart('2027-01-01') === '2026-12-28', `跨年的一周要连着去年：${weekStart('2027-01-01')}`)
ok(weekKeys('2026-11-16').length === 1, '周一当天本周只有一天')
ok(weekKeys('2026-11-22').length === 7 && weekKeys('2026-11-22')[6] === '2026-11-22', '周日应该攒满七天')
ok(weekKeys('2026-11-17').join(',') === '2026-11-16,2026-11-17', `本周的键要连着排：${weekKeys('2026-11-17')}`)

let dd: Days = {}
dd = add(dd, '2026-11-16', { answered: 1, right: 1, best: 40 })
dd = add(dd, '2026-11-16', { answered: 1, wrong: 1, mastered: 1, best: 12 })
dd = add(dd, '2026-11-16', { answered: 1, right: 1, mastered: -1, best: 96 })
const drow = dd['2026-11-16']!
ok(drow.answered === 3 && drow.right === 2 && drow.wrong === 1, `答题计数没按次累加：${JSON.stringify(drow)}`)
ok(drow.best === 96, `2048 要取当天峰值：${drow.best}`)
ok(drow.mastered === 0, '拼错撤销再拼对不该重复计一次掌握')
ok(accuracy(drow) === 67, `正确率按作答数算：${accuracy(drow)}`)
ok(sum(dd, ['2026-11-16', '2026-11-17']).answered === 3, '求和把没记录的日期当 0')
const wk = add(add({}, '2026-11-16', { answered: 5, deposited: 2, mastered: 3 }), '2026-11-17', { answered: 4, deposited: 1, mastered: -1 })
ok(weekRow(wk, '2026-11-17').answered === 9, `本周答题数应是两天之和：${weekRow(wk, '2026-11-17').answered}`)
ok(weekRow(wk, '2026-11-17').mastered === 2 && weekRow(wk, '2026-11-17').deposited === 3, '本周掌握与沉淀通关口径不对')
ok(weekRow(wk, '2026-11-18').answered === 9, '本周还没走到的那几天不该多算')
// 借过单独一格：绝不并进掌握数，也绝不参与签到判据
const passDay = add(add({}, '2026-11-17', { passed: 3 }), '2026-11-17', { passed: -1 })
ok(passDay['2026-11-17']!.passed === 2 && passDay['2026-11-17']!.mastered === 0, '借过只记自己那一格，不许碰新增掌握')
ok(normalizeDays({ '2026-11-17': { answered: 2, right: 2 } })['2026-11-17']!.passed === 0, '老存档没有 passed 字段时要读成 0')
const T = targetsOf({ target: 30 })
ok(checkIn(add({}, '2026-11-17', { passed: 99 }), T, '2026-11-17').hit === false, '借再多过也不算签到')
ok(weekRow(add({}, '2026-11-17', { passed: -4 }), '2026-11-17').passed === 0, '取消借过把那格压成负数时本周要当 0 显示')

const junk = normalizeDays({ '2026-11-16': { answered: 3 }, '2026/11/16': { answered: 9 }, '1999-01-01': { answered: 7 }, nothing: 1, '2026-11-17': { answered: 'x', best: 5 } } as unknown)
ok(junk['2026-11-16']?.answered === 3, '合法的那一格要留下')
ok(!('2026/11/16' in junk) && !('nothing' in junk), '日期格式不对或来路不明的键要丢掉')
ok(junk['1999-01-01'] === undefined, '太老的格子直接剪掉，别跟着存档一起搬')
ok(junk['2026-11-17']?.answered === 0 && junk['2026-11-17']?.best === 5, '格子里坏掉的字段退化成 0，别把整格扔了')
ok(Object.keys(normalizeDays(null)).length === 0 && Object.keys(normalizeDays([])).length === 0, '没存档时按天空对象')
ok(KEYS.days === 'vocab.days.v1', '按天计数的存档键名不能改，改了老计数就丢')

// ---- 战绩海报：图上六个数都要跟按天计数对得上 ----
const pDays = add(
  add({}, '2026-11-16', { answered: 4, right: 3, mastered: 2, best: 300 }),
  '2026-11-17',
  { answered: 6, right: 5, wrong: 1, mastered: 1, deposited: 3, passed: 2, best: 1200 }
)
const pm = posterModel(pDays, '  阿离  ', '2026-11-17')
const cell = (i: number): string => `${pm.rows[i]!.today}/${pm.rows[i]!.week}`
ok(pm.nick === '阿离', `昵称要 trim 掉空白：${pm.nick}`)
ok(pm.dateLabel === '2026-11-17 周二', `日期串不对：${pm.dateLabel}`)
ok(pm.weekLabel === '本周 11-16 周一 ~ 11-17 周二', `周区间不对：${pm.weekLabel}`)
ok(pm.site === SITE_HOST, `落款网址必须是下载入口那个域名：${pm.site}`)
ok(pm.rows[0]!.today === 6 && pm.rows[0]!.week === 10, `作答题数不对：${cell(0)}`)
ok(pm.rows[1]!.today === 83 && pm.rows[1]!.week === 80, `正确率要跟站内口径一致：${cell(1)}`)
ok(pm.rows[2]!.today === 1 && pm.rows[2]!.week === 3, `新增掌握不对：${cell(2)}`)
ok(pm.rows[3]!.today === 3 && pm.rows[3]!.week === 3, `沉淀通关不对：${cell(3)}`)
ok(pm.rows[4]!.today === 2 && pm.rows[4]!.week === 2, `借过不对：${cell(4)}`)
ok(pm.rows[5]!.today === 1200 && pm.rows[5]!.week === 1200, `2048 要取本周峰值：${cell(5)}`)
ok(pm.rows.length === 6, `海报的小字栏现在排 ${pm.rows.length} 项，栏宽平分与自检都要跟着改`)
ok(pm.rows.every((r) => r.label && r.unit), '海报上每行都要有名有单位')
ok(posterModel({}, '', '2026-11-17').nick === '一位同学', '没填昵称时图上要有个说法')
ok(posterModel({}, '   ', '2026-11-17').nick === '一位同学', '全是空白的昵称也算没填')
ok(posterModel({}, 'x'.repeat(30), '2026-11-17').nick.length === 12, '昵称再长也要截进图里')
ok(posterModel({}, 'a', '2026-11-17').rows.every((r) => !r.today && !r.week), '没存档时六个数都该是 0')
const pNeg = posterModel(add(add({}, '2026-11-17', { answered: 2, right: 2, mastered: -3, deposited: -1, passed: -2 }), '2026-11-16', { mastered: -2 }), 'a', '2026-11-17').rows
ok(pNeg[2]!.today === 0 && pNeg[3]!.today === 0 && pNeg[2]!.week === 0, `撤销多了也不许在图上写负数：${pNeg[2]!.today}/${pNeg[2]!.week}`)
ok(pNeg[4]!.today === 0, '取消借过把那格压成负数时图上不许写负数')
ok(posterModel(pDays, 'a', '2026-11-16').weekLabel === '本周首日 11-16 周一', '周一当天区间里不许出现还没到的日子')

// ---- 每日签到：判据是当天净新增掌握，断签归零，最长只回看留存窗口 ----
const back = (n: number): string => new Date(Date.parse('2026-11-17T00:00:00Z') - n * 86400000).toISOString().slice(0, 10)
ok(DEFAULT_TARGET === 30, `预制目标应是 30，实际 ${DEFAULT_TARGET}`)
ok(clampTarget(0) === 10 && clampTarget(-1) === DEFAULT_TARGET && clampTarget(7) === 10 && clampTarget(999) === 60, '单词这项夹在 10–60：拉到最左也只到下限，坏值才退回预制 30')
const ci0 = checkIn(pDays, T, '2026-11-17')
ok(!ci0.hit && ci0.done === 1 && ci0.need === 29, `当天只掌握 1 词不该算签到：${JSON.stringify(ci0)}`)
ok(ci0.streak === 0 && ci0.best === 0, '一天都没到位时连签与最长都该是 0')
ok(checkIn(add({}, '2026-11-17', { answered: 40, right: 39, mastered: 30 }), T, '2026-11-17').hit === true, '刚好踩到目标就算签到')
ok(checkIn(add({}, '2026-11-17', { mastered: 29 }), T, '2026-11-17').hit === false, '差一个词就是没签到')
ok(checkIn(add({}, '2026-11-17', { mastered: -40 }), T, '2026-11-17').hit === false, '撤销把那格压成负数时绝不许算签到')
ok(checkIn(add({}, '2026-11-17', { mastered: 20 }), targetsOf({ target: 10 }), '2026-11-17').hit === true, '把目标调到 10 就该按 10 判')
// 今天还没到位时，连签数的是截至昨天那一串：早上打开不许显示 0，练完又跳成 1
const twoDays = add(add({}, '2026-11-15', { mastered: 31 }), '2026-11-16', { mastered: 45 })
const ciTwo = checkIn(twoDays, T, '2026-11-17')
ok(!ciTwo.hit && ciTwo.streak === 2 && ciTwo.best === 2, `截至昨天的连签要数得出来：${JSON.stringify(ciTwo)}`)
const gapDays = add(add(add({}, '2026-11-13', { mastered: 30 }), '2026-11-14', { mastered: 30 }), '2026-11-16', { mastered: 30 })
const ciGap = checkIn(gapDays, T, '2026-11-17')
ok(ciGap.streak === 1 && ciGap.best === 2, `11-15 断了一天就该归零重数，最长留 2：${JSON.stringify(ciGap)}`)
const longDays = Object.fromEntries(Array.from({ length: 130 }, (_, i) => [back(i), { answered: 40, right: 40, mastered: 40, deposited: 0, best: 0 }])) as unknown as Days
const ciLong = checkIn(longDays, T, '2026-11-17')
ok(ciLong.hit && ciLong.streak === 120 && ciLong.best === 120, `存档只留 120 天，连签也要封顶在这里：${ciLong.streak}/${ciLong.best}`)
ok(signed(longDays, T, back(129)) && !signed(longDays, T, back(130)), '签到判定只认存档里留得住的那些天')
const badgeOff = posterModel(twoDays, 'a', '2026-11-17').badge
ok(badgeOff.top === '还差 30 词签到' && badgeOff.sub === '连签 2 天 · 最长 2 天', `没签到时徽章要说清差几个：${JSON.stringify(badgeOff)}`)
const badgeOn = posterModel(add({}, '2026-11-17', { mastered: 33 }), 'a', '2026-11-17').badge
ok(badgeOn.top === '今日已签到' && badgeOn.sub === '连签 1 天 · 最长 1 天', `签到后徽章换成庆祝口径：${JSON.stringify(badgeOn)}`)

// ---- 每日打卡三项：单词 / C 程速刷 / 公式各自可调、各自记一格；量设成 0 就是这一项不查 ----
const T3 = targetsOf({ target: 30, cdrillTarget: 20, formulaTarget: 8 })
const T0 = targetsOf({ target: 30 })
ok(CHECK3_FROM === '2026-12-02', `三项一起算的起算日写死在 ${CHECK3_FROM}`)
ok(TARGETS.words.def === 30 && TARGETS.cdrill.def === 0 && TARGETS.formula.def === 0, `预制是 30 / 0 / 0，别人不用那两个模块不该被卡住：${JSON.stringify(targetsOf({}))}`)
ok(TARGETS.formula.max === FORMULAS.length, '公式滑杆的上限就是题库总条数，不许调出够不着的数')
ok(TARGETS.cdrill.min === 0 && TARGETS.formula.min === 0 && TARGETS.words.min > 0, '速刷与公式能拉到 0，单词这一项不许关')
ok(clampTarget(999, 'cdrill') === 60 && clampTarget(7, 'cdrill') === 7 && clampTarget(0, 'cdrill') === 0, '速刷夹在 0–60，0 是合法值不是坏值')
ok(clampTarget(99, 'formula') === 23 && clampTarget(-4, 'formula') === TARGETS.formula.def, '公式越界只夹上界，负数才退回预制')
ok(clampTarget(0, 'words') === TARGETS.words.min, '单词那项拉到最左也只到下限')
ok(JSON.stringify(T0) === JSON.stringify({ words: 30, cdrill: 0, formula: 0 }), `老存档缺那两个键时按预制补：${JSON.stringify(T0)}`)
const q3 = add(add({}, CHECK3_FROM, { mastered: 31, cdrill: 7 }), CHECK3_FROM, { cdrill: 13, formula: 8 })
ok(q3[CHECK3_FROM]!.cdrill === 20 && q3[CHECK3_FROM]!.formula === 8, `速刷与公式各加各的：${JSON.stringify(q3[CHECK3_FROM])}`)
ok(sum(q3, [CHECK3_FROM]).cdrill === 20, '求和要把速刷那格一起带上')
ok(normalizeDays({ [CHECK3_FROM]: { answered: 3, mastered: 31 } })[CHECK3_FROM]!.cdrill === 0, '老格子里没有这两格时读成 0')
ok(checkIn(q3, T3, CHECK3_FROM).hit === true, '三项都设了量又都踩到位，就该算签到')
const ci3 = checkIn(add({}, CHECK3_FROM, { mastered: 99, cdrill: 0, formula: 0 }), T3, CHECK3_FROM)
ok(!ci3.hit && ci3.miss === 2 && ci3.done === 99, `单词再多也不许顶掉设了量的另两项：${JSON.stringify({ hit: ci3.hit, miss: ci3.miss })}`)
ok(ci3.parts.filter((p) => !p.hit).map((p) => p.kind).join(',') === 'cdrill,formula', `缺的要指出来：${ci3.parts.map((p) => p.hit).join(',')}`)
// 量设成 0：这一项直接算到位，miss 也不数它
const ciOff = checkIn(add({}, CHECK3_FROM, { mastered: 31 }), T0, CHECK3_FROM)
ok(ciOff.hit && ciOff.miss === 0, '默认那档只查单词：练够 31 词就签到，别拿没开的模块卡人')
ok(ciOff.parts.filter((p) => p.off).map((p) => p.kind).join(',') === 'cdrill,formula', `关掉的那两项要标出来：${ciOff.parts.map((p) => p.off).join(',')}`)
ok(ciOff.parts[1]!.hit && ciOff.parts[1]!.off, '关掉的项算到位，界面才不会把它画成红色缺勤')
const offDone = add({}, CHECK3_FROM, { mastered: 31, cdrill: 3 })
ok(checkIn(offDone, T0, CHECK3_FROM).parts[1]!.done === 3, '关掉的那项照样记当日数，只是不拿去判签到')
ok(!signed({}, T0, CHECK3_FROM), '那天一行记录都没有，关掉两项也不许凭空签到')
const bOff = posterModel(add({}, CHECK3_FROM, { mastered: 5 }), 'a', CHECK3_FROM, T0).badge
ok(bOff.top === '还差 单词 25 词', `只查单词时徽章就该点单词：${bOff.top}`)
// 那两格量的是做没做：同一题反复练就反复计一笔，差一题仍算没到位
const twice = add(add(add({}, CHECK3_FROM, { cdrill: 1 }), CHECK3_FROM, { cdrill: 1 }), CHECK3_FROM, { formula: 1 })
ok(twice[CHECK3_FROM]!.cdrill === 2 && twice[CHECK3_FROM]!.formula === 1, `速刷与公式按做题笔数累加：${twice[CHECK3_FROM]!.cdrill}/${twice[CHECK3_FROM]!.formula}`)
ok(checkIn(add({}, CHECK3_FROM, { mastered: 31, cdrill: 19, formula: 7 }), T3, CHECK3_FROM).miss === 2, '题数差一题就算那项没到位，别做一半就放行')
// 起算日以前那些天只按单词判：已经攒下的连签不许被新规则追溯成断签
const across = add(add({}, '2026-12-01', { mastered: 40 }), '2026-12-02', { mastered: 40, cdrill: 20, formula: 8 })
const ciAcross = checkIn(across, T3, '2026-12-02')
ok(ciAcross.hit && ciAcross.streak === 2 && ciAcross.legacy === false, `跨过起算日的连签要接得上：${ciAcross.streak}`)
const ciBefore = checkIn(across, T3, '2026-12-01')
ok(ciBefore.legacy === true && ciBefore.hit && ciBefore.miss === 0, '起算日之前的那些天只看单词：那两项没记过不等于没签到')
const bOne = posterModel(add({}, CHECK3_FROM, { mastered: 31, cdrill: 5, formula: 8 }), 'a', CHECK3_FROM, T3).badge
ok(bOne.top === '还差 C 程速刷 15 题', `只剩一项没到位要说清是哪项：${bOne.top}`)
const bTwo = posterModel(add({}, CHECK3_FROM, { mastered: 31, formula: 2 }), 'a', CHECK3_FROM, T3).badge
ok(bTwo.top === '还差 2 项签到', `两项都没到位就报项数：${bTwo.top}`)

/**
 * 海报是 canvas 画的，本机没有浏览器可看，就用一支记录笔把整张假画一遍。
 * 钉的是肉眼才会发现的三类事：坐标算成 NaN、字出画布安全边、同一行两栏撞在一起。
 * 字宽按「数字 0.62em、汉字 1em、其他 0.55em」估，比浏览器略宽，宁可错杀。
 */
type Ink = { t: string; x: number; y: number; font: string; align: string }
const pen = { font: '', align: 'left', drawn: [] as Ink[] }
const glyphW = (t: string, font: string): number => {
  const px = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 32)
  let w = 0
  for (const ch of t) w += /[0-9,.%]/.test(ch) ? px * 0.62 : /\s/.test(ch) ? px * 0.3 : ch.charCodeAt(0) > 0x2e80 ? px : px * 0.55
  return w
}
const stubCtx = {
  set font(v: string) { pen.font = v },
  get font(): string { return pen.font },
  set textAlign(v: string) { pen.align = v },
  get textAlign(): string { return pen.align },
  fillStyle: '',
  strokeStyle: '',
  lineWidth: 1,
  textBaseline: 'alphabetic',
  save: () => {},
  restore: () => {},
  beginPath: () => {},
  closePath: () => {},
  moveTo: () => {},
  lineTo: () => {},
  arcTo: () => {},
  fill: () => {},
  stroke: () => {},
  fillRect: () => {},
  fillText: (t: string, x: number, y: number) => { pen.drawn.push({ t, x, y, font: pen.font, align: pen.align }) },
  measureText: (t: string) => ({ width: glyphW(t, pen.font) })
} as unknown as CanvasRenderingContext2D

/** 一行字的左右边界：fillText 的 x 是起点、中点还是终点，取决于当时的 textAlign */
const spanOf = (d: Ink): [number, number] => {
  const w = glyphW(d.t, d.font)
  const left = d.align === 'center' ? d.x - w / 2 : d.align === 'right' ? d.x - w : d.x
  return [left, left + w]
}

const audit = (m: ReturnType<typeof posterModel>, tag: string): void => {
  pen.drawn.length = 0
  drawPoster(stubCtx, m)
  ok(pen.drawn.length >= 20, `${tag}：海报只落了 ${pen.drawn.length} 处文字，画漏了`)
  const inks = pen.drawn
    .map((d) => {
      const [l, r] = spanOf(d)
      ok(Number.isFinite(d.x) && Number.isFinite(d.y), `${tag}：「${d.t}」坐标算出了 NaN`)
      ok(l >= 40 && r <= POSTER_W - 40, `${tag}：「${d.t}」出安全边距 ${Math.round(l)} ~ ${Math.round(r)}`)
      ok(d.y > 40 && d.y <= POSTER_H - 20, `${tag}：「${d.t}」贴着上下沿 y=${d.y}`)
      return { t: d.t, y: d.y, l, r }
    })
    .sort((a, b) => a.y - b.y || a.l - b.l)
  // 同一行按基线差不到 8px 判，不是按 y 完全相等：标题在 112、徽章在 114，只认整数就会漏掉这一对
  for (let i = 0; i < inks.length; i += 1) {
    for (let j = i + 1; j < inks.length && inks[j]!.y - inks[i]!.y < 8; j += 1) {
      ok(inks[j]!.l >= inks[i]!.r + 2 || inks[i]!.l >= inks[j]!.r + 2, `${tag}：「${inks[i]!.t}」和「${inks[j]!.t}」挤在同一行还叠了`)
    }
  }
}

audit(pm, '常规局')
for (const r of pm.rows) {
  ok(pen.drawn.filter((d) => d.t === r.label).length === 2, `指标「${r.label}」应在今天和本周各出现一次`)
}
ok(pen.drawn.some((d) => d.t === pm.nick), '昵称没上到海报上')
ok(pen.drawn.some((d) => d.t === SITE_HOST), '落款网址没上到海报上')
ok(pen.drawn.some((d) => d.t === '1,200'), '2048 分数要按千分位写进图')
// 极限档：12 字昵称 + 五位数分数 + 四位数题量，按这个尺寸留的栏宽，不许撞版
const worst = posterModel(add({}, '2026-11-17', { answered: 9999, right: 9999, mastered: 9999, deposited: 9999, passed: 9999, best: 99999 }), '一二三四五六七八九十甲乙', '2026-11-17')
audit(worst, '极限档')

// 徽章撑满的一档：目标拉到 60、当天一个词没掌握、昨天起连签满留存窗口
// 标题和徽章在同一色带的上下两行，这两行字的横向间距只有这里测得出来
const noToday = Object.fromEntries(
  Array.from({ length: 130 }, (_, i) => [back(i + 1), { answered: 40, right: 40, mastered: 400, deposited: 0, best: 0 }])
) as unknown as Days
const badgeWorst = posterModel(noToday, '一二三四五六七八九十甲乙', '2026-11-17', targetsOf({ target: TARGET_MAX }))
ok(badgeWorst.badge.top === '还差 60 词签到' && badgeWorst.badge.sub === '连签 120 天 · 最长 119 天', `最宽徽章措辞没了：${JSON.stringify(badgeWorst.badge)}`)
audit(badgeWorst, '满徽章')

// 打卡那一横条：三项的「当日已到 / 每日量」都要落笔，四位数与最长项名都不许撞版
const now3 = add(add({}, '2026-12-01', { mastered: 40, cdrill: 20, formula: 8 }), '2026-12-02', {
  answered: 999,
  right: 999,
  mastered: 999,
  deposited: 999,
  passed: 999,
  cdrill: 99,
  formula: 99,
  best: 99999
})
const pmNow = posterModel(now3, '一二三四五六七八九十甲乙', '2026-12-02', targetsOf({ target: TARGET_MAX, cdrillTarget: TARGETS.cdrill.max, formulaTarget: TARGETS.formula.max }))
ok(pmNow.check.hit && pmNow.check.parts.every((p) => p.hit), '这一档三项都该到位')
audit(pmNow, '打卡条')
ok(pen.drawn.some((d) => d.t === '今日打卡'), '打卡那横条的标题没画上')
for (const p of pmNow.check.parts) {
  ok(pen.drawn.some((d) => d.t === `${p.done}/${p.target}`), `打卡条上缺了「${p.label}」的当日数与目标`)
  ok(pen.drawn.some((d) => d.t === `${p.label} 已到`), `到位那项要在图上标出来：${p.label}`)
}
ok(pen.drawn.some((d) => d.t === '三项已齐'), '到位之后横条右侧要给个说法')
const pmOff = posterModel(now3, '一二三四五六七八九十甲乙', '2026-12-02', T0)
ok(pmOff.check.hit && pmOff.check.parts.some((p) => p.off), '默认那档该有关掉的两项')
audit(pmOff, '默认档打卡条')
ok(pen.drawn.some((d) => d.t === 'C 程速刷 不要求') && pen.drawn.some((d) => d.t === '公式 不要求'), '关掉的两项在图上要写明不要求，别摆个 0/0 让人以为差 0 个')
ok(pen.drawn.some((d) => d.t === '今日已到位'), '没查满三项时右侧别说「三项已齐」')
ok(pen.drawn.some((d) => /^99$/.test(d.t)), '关掉那两项照样把当日数画出来')


const rejects: Array<[string, () => void]> = [
  ['不是备份文件', () => unwrapBackup('hello world')],
  ['空对象', () => unwrapBackup('{}')],
  ['被截断', () => unwrapBackup(backup.slice(0, backup.length - 20))],
  ['中间多出一个字符', () => unwrapBackup(backup.replace('{', '{,'))],
  ['词库换版', () => unwrapBackup(JSON.stringify({ ...(JSON.parse(backup) as object), k: 'zzzzzz' }))],
  ['有指纹但没学习数据', () => unwrapBackup(JSON.stringify({ k: lexiconFingerprint() }))],
  ['没有指纹的 AI 资料', () => unwrapBackup(JSON.stringify({ [ALL[0]!.id]: { eg: 'x', note: 'y' } }))]
]
for (const [label, fn] of rejects) {
  let threw = false
  try {
    fn()
  } catch {
    threw = true
  }
  ok(threw, `备份文件「${label}」应该被拒收`)
}

// 词库换版分两档：有认不出的词条就硬拒，只是版本不同则让玩家确认一次再收
ok(Object.keys(libFingerprints()).length === LIBS.filter((l) => !l.custom).length, '逐库指纹要一个词库一条')
const ghostId = 'B9U9-words-1'
const ghostBackup = JSON.stringify({ settings, ai: { [ghostId]: { eg: 'x' } }, k: 'stale', libs: libFingerprints() })
let ghostErr: unknown = null
try {
  unwrapBackup(ghostBackup)
} catch (e) {
  ghostErr = e
}
ok(
  ghostErr instanceof Error && !(ghostErr instanceof DriftError) && ghostErr.message.includes('1 个词条'),
  `备份里混进库外词条时必须硬拒，不许只是问一句：${ghostErr}`
)
const movedBackup = JSON.stringify({ ...(JSON.parse(backup) as object), k: 'stale', libs: { ...libFingerprints(), B2U5R1: 'old' } })
let drift: unknown = null
try {
  unwrapBackup(movedBackup)
} catch (e) {
  drift = e
}
ok(drift instanceof DriftError, '词条都认得、只是词库换过版：应是确认一次就能放行的 DriftError')
ok(
  drift instanceof DriftError && drift.message.includes('B2 Unit 5 · Reading One'),
  `换版提示要点名是哪个词库动的：${drift instanceof Error ? drift.message : String(drift)}`
)
ok(unwrapBackup(movedBackup, true).settings !== undefined, '确认之后要原样收下这份备份')

// ---- App 壳：版本比较、返回键、桥缺失时的退化，以及存储 key 不许漂 ----
ok(siteVersion === 'dev' || /^\d+\.\d+\.\d+$/.test(siteVersion), `站点版本号不像版本号：${siteVersion}`)
ok(isNewer('1.10.0', '1.9.0') && !isNewer('1.0.1', '1.0.10'), '版本按点位比，不该按字符串比')
ok(!isNewer('1.0.0', '1.0.0') && !isNewer('1.0.0', '1.0.1'), '同版本或更旧都不该提醒有新包')
ok(isNewer('2', '1.9.9'), '缺位数的版本也要比得出来')
ok(inApp() === false, 'node 里没有 Capacitor 桥，inApp 必须为 false')

const order: string[] = []
const offA = registerBack(() => (order.push('a'), false))
const offB = registerBack(() => (order.push('b'), false))
backConsumed()
ok(order.join('') === 'ba', '返回键要先问最后注册的那个处理者')
offB()
order.length = 0
backConsumed()
ok(order.join('') === 'a', '注销掉的处理者不该再被调用')
offA()
order.length = 0
ok(!backConsumed(), '全部注销后返回键该交还给 App')

ok(
  JSON.stringify(KEYS) ===
    JSON.stringify({
      progress: 'vocab.progress.v1',
      settings: 'vocab.settings.v1',
      llm: 'vocab.llm.v1',
      ai: 'vocab.ai.v1',
      records: 'vocab.records.v1',
      sprint: 'vocab.sprint.v1',
      deposit: 'vocab.deposit.v1',
      days: 'vocab.days.v1',
      custom: 'vocab.custom.v1',
      formula: 'vocab.formula.v1',
      cdrill: 'vocab.cdrill.v1',
      cdrillAsks: 'vocab.cdrill.asks.v1',
      garden: 'vocab.garden.v1'
    }),
  `存储 key 漂了，旧存档会被当成空档：${JSON.stringify(KEYS)}`
)

// ---- 作文语料 ----
ok(CORPUS_UNITS.length === 4 && CORPUS_TOTAL === 272, `语料单元 ${CORPUS_UNITS.length} / 卡片 ${CORPUS_TOTAL}，应为 4 / 272`)
ok(CORPUS_UNITS.every((u) => u.cards.length === 68), '每个单元应有 68 张卡')
const corpusIds = CORPUS_UNITS.flatMap((u) => u.cards.map((c) => c.id))
ok(new Set(corpusIds).size === corpusIds.length, '语料卡片有重复 id')
ok(CORPUS_UNITS.every((u) => u.cards.every((c) => c.id.startsWith(u.id))), '卡片 id 对不上所在单元')
ok(CORPUS_UNITS.every((u) => u.theme && unitOfCard(u.cards[0]!.id) === u.id), '单元主题缺失或反查失败')

const CJK = /[\u4e00-\u9fff]/
const CARD_POS = /(?:^|[\s(])(?:abbr|prep|conj|pron|aux|adv|adj|int|vt|vi|a|ad|n|v)\./i
for (const c of CORPUS_UNITS.flatMap((u) => u.cards)) {
  ok(CJK.test(c.zh), `中文面不是中文：${c.id} ${c.zh}`)
  ok(c.en && !/[^\x20-\x7e]/.test(c.en), `英文面混进非 ASCII：${c.id} ${c.en}`)
  ok(!CARD_POS.test(c.en), `英文面带词性：${c.id} ${c.en}`)
  if (c.cat === 'sentence') ok(/[.!?]["']?$/.test(c.en) && !c.eg, `例句面不是一句话：${c.id} ${c.en}`)
}
ok(new Set(CORPUS_UNITS.flatMap((u) => u.cards.map((c) => c.en.toLowerCase()))).size === CORPUS_TOTAL, '语料里有同文卡片')

// 五类都在时按类分组排列，筛掉一类后剩下的顺序不乱
const full = cardsOf('B2U2', CAT_ORDER)
ok(full.length === 68, `全类筛选应得 68 张，实际 ${full.length}`)
const catSeq = full.map((c) => CAT_ORDER.indexOf(c.cat))
ok(catSeq.every((v, i) => i === 0 || v >= catSeq[i - 1]!), '语料列表没有按类聚拢')
const noSent = cardsOf('B2U2', CAT_ORDER.filter((c) => c !== 'sentence'))
ok(noSent.length === 56 && noSent.every((c) => c.cat !== 'sentence'), '筛掉例句类没生效')
ok(cardsOf('不存在', CAT_ORDER).length === 0, '库外单元应返回空列表')

// ---- 我的词库：玩家自己写的词只落本机，但要从头到尾当正常词条跑一遍 ----
{
  const before = ALL.length
  const fpBefore = lexiconFingerprint()
  const single = customAdd('  quokka ', '短尾矮袋鼠')
  const sid = single.ok ? single.id : ''
  ok(single.ok && WORD_BY_ID.get(sid)?.en === 'quokka', `自建词没能并进索引：${single.ok ? sid : single.error}`)
  ok(libOf(sid) === CUSTOM_UNIT && LIB_BY_ID.get(CUSTOM_UNIT)?.ids.includes(sid), '自建词没挂到「我的词库」上')
  ok(allLibIds().includes(CUSTOM_UNIT), '新开一轮的词库名单里没有「我的词库」')
  ok(WORD_BY_ID.get(sid)?.section === 'words', '单个短词该判成单词，走选择题 + 拼写两关')
  const spaced = customAdd('in a nutshell', '简而言之')
  const pid = spaced.ok ? spaced.id : ''
  ok(WORD_BY_ID.get(pid)?.section === 'phrases', '带空格的自建词该只出选择题')
  ok(sectionOf('well-known') === 'words' && sectionOf('a long English phrase') === 'phrases', '拼写关卡的判据不像会说谎的口径')
  const parens = customAdd('look (sth.) up', '查找')
  ok(parens.ok && WORD_BY_ID.get(parens.ok ? parens.id : '')?.section === 'phrases', '带括号的自建词该收进来，并且只出选择题')
  const dup = ALL.find((w) => w.unitId !== CUSTOM_UNIT && /^[A-Za-z]+$/.test(w.en))!
  ok(!customAdd(dup.en, '撞车').ok, '词库里已有的词形不该再收一遍')
  ok(!customAdd('3 blind mice', 'x').ok, '数字开头的英文不该收')
  ok(!customAdd('', '中文').ok && !customAdd('hello', '').ok, '空着的一边不该收')
  ok(COUNT.total === ALL.length && COUNT.units === LIBS.length, '顶栏计数没跟着自建词走')

  // 新开一轮：选中「我的词库」就该带上这两个词
  const pick = initSprint([CUSTOM_UNIT])
  ok(pick.queue.includes(sid) && pick.queue.includes(pid) && scopeIds(pick).length === customItems().length, '自建词没进新开一轮的队列')

  // 正在跑的这一轮中途加词：排到队尾，当前那题一个字都不动
  const running = initSprint([CUSTOM_UNIT, 'CET4'])
  const head = running.queue[0]
  const later = customAdd('smokewhistle', '自造的词')
  const lid = later.ok ? later.id : ''
  const queued = enqueueWord(running, lid)
  ok(later.ok && queued.queue[queued.queue.length - 1] === lid && queued.queue[0] === head, '新词没排到队尾，还动了正在做的那题')
  ok(enqueueWord(queued, lid) === queued, '同一个自建词在队列里出现了两次')
  const passed = pass(queued, sid)
  ok(!passed.queue.includes(sid) && passed.items[sid]?.passed, '自建词借过没生效')

  // 出题：自建词自己出得来题，别人那道题的干扰项里不许有它
  const mine = generate([WORD_BY_ID.get(sid)!], { kinds: ['en2cn'], count: 1, all: ALL })
  ok(mine.length === 1 && (mine[0]?.options ?? []).includes('短尾矮袋鼠'), '自建词出不来选择题')
  const glosses = new Set([sid, pid, lid].map((id) => WORD_BY_ID.get(id)?.zh))
  const leak = ALL.filter((w) => w.unitId !== CUSTOM_UNIT && w.zh).slice(0, 200).some(
    (w) => (generate([w], { kinds: ['en2cn'], count: 1, all: ALL })[0]?.options ?? []).some((o) => glosses.has(o))
  )
  ok(!leak, '自建词的释义漏进了别人那道题的干扰项')

  // 改词：id 不动、答过的数不动，单词改词组时那一格从拼写关退回选择题
  const renamed = customEdit(sid, 'quokka republic', '袋鼠国')
  ok(renamed.ok && WORD_BY_ID.get(sid)?.section === 'phrases', '改成词组之后分节没跟着变')
  const spelled: ItemState = { stage: 'spell', mastered: false, streak: 1, right: 4, wrong: 1, mark: null, passed: false, waived: null, masteredDay: null }
  const kept: SprintState = { ...queued, items: { ...queued.items, [sid]: spelled } }
  const retuned = restage(kept, sid)
  ok(retuned.items[sid]?.stage === 'choice', '自建词改成词组之后那一格还卡在拼写关')
  ok(retuned.items[sid]?.right === 4 && retuned.items[sid]?.wrong === 1, '改词动到了已经答过的数')
  ok(!customEdit(pid, 'quokka republic', '撞名').ok, '改词时撞了库里已有的词形没挡住')

  // 沉淀：自建词正常进名单、正常摘除
  const dep = newDeposit([sid, pid])
  ok(normalizeDeposit(dep)?.roster.length === 2, '自建词进不了沉淀名单')
  const thinned = depositDrop(dep, sid)
  ok(thinned !== null && !thinned.roster.includes(sid) && thinned.roster.length === 1, '删词时沉淀名单没摘干净')

  // 删词：冲刺里那一份痕迹一并走，号头不许退回去复用
  const purged = dropWord(retuned, lid)
  ok(!purged.items[lid] && !purged.queue.includes(lid), '删词之后冲刺里还留着它的队列位置和记录')
  ok(customRemove(lid) && !WORD_BY_ID.has(lid) && ALL.length === before + 3, '删掉的自建词没从索引里摘干净')
  const again = customAdd('quokka', '又写一遍')
  ok(again.ok && again.id !== sid, '删过的号被复用，新词会顶掉旧词的进度')

  // 备份：没登记过的自建词形状要硬拒，本机登记过之后只是问一句
  const ghost = JSON.stringify({ settings, ai: { 'ME-own-900': { eg: 'x' } }, k: 'stale', libs: libFingerprints() })
  let gErr: unknown = null
  try {
    unwrapBackup(ghost)
  } catch (e) {
    gErr = e
  }
  ok(gErr instanceof Error && !(gErr instanceof DriftError), `备份里的库外自建词必须硬拒：${String(gErr)}`)
  const own = JSON.stringify({ ...customSnapshot(), settings, ai: { [sid]: { eg: 'x' } }, k: 'stale', libs: libFingerprints() })
  let oErr: unknown = null
  try {
    unwrapBackup(own)
  } catch (e) {
    oErr = e
  }
  ok(oErr instanceof DriftError, `本机自建词的备份不该硬拒：${String(oErr)}`)

  // 换设备：先登记这一段，再校验指纹，否则整份文件会被当成错位拒收
  const foreign = JSON.stringify({ settings, custom: { seq: 77, items: [{ id: 'ME-own-77', en: 'huzza', zh: '欢呼', num: 77, addedAt: '' }] }, ai: { 'ME-own-77': { eg: 'x' } }, k: 'stale', libs: libFingerprints() })
  customApply((JSON.parse(foreign) as Record<string, unknown>).custom)
  let fErr: unknown = null
  try {
    unwrapBackup(foreign)
  } catch (e) {
    fErr = e
  }
  ok(fErr instanceof DriftError, `别的设备写的自建词没被认下，整份备份被硬拒：${String(fErr)}`)
  ok(WORD_BY_ID.has('ME-own-77') && customItems().length === 1, 'customApply 没把外来自建词并进索引')
  const afterImport = customAdd('hygge', '惬意')
  ok(afterImport.ok && Number(afterImport.id.slice('ME-own-'.length)) > 77, '导入之后号头退回去了，会复用别人的词条')

  // 收尾：自建词全清掉之后，静态词库的指纹和条数要回到原样
  customApply({ items: [] })
  ok(customItems().length === 0 && ALL.length === before, '收尾没把自建词清干净')
  ok(lexiconFingerprint() === fpBefore, '自建词进出过一遍，静态词库的指纹变了：旧备份会被误判错位')
  ok(LIB_BY_ID.get(CUSTOM_UNIT)?.ids.length === 0, '清空之后「我的词库」还挂着旧词条')
}

// ---------- 公式默写：不定积分背诵表 23 条 ----------
let fChecks = 0
ok(FORMULAS.length === 23, `公式默写应有 23 条，实际 ${FORMULAS.length}`)
ok(new Set(FORMULAS.map((it) => it.id)).size === FORMULAS.length, '公式条目 id 撞号')
ok(
  (['A', 'B', 'C'] as const).every((g, i) => FORMULAS.filter((it) => it.group === g).length === [8, 9, 6][i]),
  '公式分组的条数变了：表 A 8 条、表 B 9 条、表 C 6 条'
)
ok(FORMULAS.every((it) => Boolean(SHOW[it.id]?.f && SHOW[it.id]?.F)), '每条公式都得有背诵表对照版')

const fv = (src: string, env: Record<string, number>): number => evaluate(parse(src), env)
for (const it of FORMULAS) {
  for (const p of it.opts) {
    const r = fill(p)
    const env = (xx: number): Record<string, number> => ({ a: r.a, b: r.b, k: r.k, x: xx })
    for (const x of it.xs(r)) {
      const h = 1e-5 * Math.max(1, Math.abs(x))
      const d = (fv(it.F(r), env(x + h)) - fv(it.F(r), env(x - h))) / (2 * h)
      const f = fv(it.f(r), env(x))
      ok(
        Number.isFinite(d) && Number.isFinite(f) && Math.abs(d - f) <= 5e-5 * Math.max(1, Math.abs(f)),
        `${it.id} 参数 ${JSON.stringify(p)} x=${x}：答案求得 ${d?.toFixed?.(6)}，题面是 ${f?.toFixed?.(6)}`
      )
      const Fv = fv(it.F(r), env(x))
      for (const alt of it.alt?.(r) ?? []) {
        const av = fv(alt, env(x))
        ok(Math.abs(av - Fv) <= 1e-6 * Math.max(1, Math.abs(Fv)), `${it.id} 等价写法 ${alt} 在 x=${x} 和标准答案不吻合`)
      }
      fChecks += 1
    }
  }
}

// 解析器：乘号可以省，但优先级不能骗人；读不出来必须报错，不许静默当 0
ok(fv('2x', { x: 3 }) === 6, '2x 该当成 2*x')
ok(Math.abs(fv('x ln(x)', { x: 2 }) - 2 * Math.log(2)) < 1e-12, 'x ln(x) 该当成 x*ln(x)')
ok(fv('1/2*a', { a: 4 }) === 2 && fv('1/(2*a)', { a: 4 }) === 0.125, '1/2*a 与 1/(2*a) 必须按优先级分开')
ok(fv('-x^2', { x: 3 }) === -9, '−x² 是 −(x²)，不该等于 9')
ok(Math.abs(fv('|cos(x)|', { x: 2 }) - fv('abs(cos(x))', { x: 2 })) < 1e-12, '两种绝对值写法该同值')
ok(Math.abs(fv('log(2,8)', {}) - 3) < 1e-12, 'log(底, 真数) 该是 3')
ok(Math.abs(fv('arctan(1)', {}) - Math.PI / 4) < 1e-12, 'arctan 别名没接上')
const readable = (src: string): boolean => {
  try {
    parse(src)
    return true
  } catch {
    return false
  }
}
ok(!readable('sin x'), 'sin x 少了括号必须报错，不许当成别的')
ok(!readable('y+1'), '白名单外的字母必须挡住')
ok(agrees('-ln(abs(cos(x)))', 'ln(abs(sec(x)))', {}, [0.4, 1.1, -0.7]) === 'same', '同值不同写法该核对成一致')
// 显示层不许骗人：分母是加减就必须带着括号显示
ok(pretty(parse('1/(2*a)*ln(abs((x-2)/(x+2)))')) === '1 / (2 · a) · ln(|(x − 2) / (x + 2)|)', `除法显示漏括号：${pretty(parse('1/(2*a)*ln(abs((x-2)/(x+2)))'))}`)
ok(pretty(parse('1/2*a')) === '1 / 2 · a', '1/2*a 该显示成 (1/2)·a，不能显示成 1/(2a)')
ok(pretty(parse('-x^2')) === '−x²' && pretty(parse('(x+1)^2')) === '(x + 1)²', '负号与平方的上标显示不对')
ok(pretty(parse('sqrt(a^2-x^2)')) === '√(a² − x²)', '根号里的减法不该再套一层括号')
ok(pretty(parse('e^(2*x)')) === 'e^(2 · x)', `e 被打成了常数：${pretty(parse('e^(2*x)'))}`)
// π 是显示写法，打 pi 或 π 都得认，且显示出来的东西要能再读回去
ok(evaluate(parse('2*pi'), {}) === 2 * Math.PI && evaluate(parse('2π'), {}) === 2 * Math.PI, 'pi 与 π 的值不对')
ok(pretty(parse('pi*x')) === 'π · x' && evaluate(parse(pretty(parse('pi*x'))), { x: 2 }) === 2 * Math.PI, `π 的显示或回读坏了：${pretty(parse('pi*x'))}`)
// 题面与答案绝不能出现 e 的小数形式，否则 40 组代入里有一组显示成乱码就算坏了
const uglyFace = FORMULAS.flatMap((it) => it.opts.flatMap((p) => { const q = buildQuestion(it.id, p); return [pretty(parse(q.f)), pretty(parse(q.F))].filter((s) => /2\.718/.test(s)) }))
ok(uglyFace.length === 0, `显示层漏出常数小数：${uglyFace.slice(0, 2).join(' | ')}`)
ok(agrees('tan(x)+x', 'tan(x)-x', {}, [0.3, 0.9, -0.5]) === 'diff', '差个符号还核不出来一致性')
ok(agrees('sqrt(x-5)', 'sqrt(x-9)', {}, [0, 1, 2]) === 'unknown', '取值点全在定义域外应判为没法核对')
ok(agrees('???', 'x', {}, [1, 2, 3]) === 'unknown', '读不懂的输入不该崩，只说没法核对')
ok(buildQuestion('tan', {}).alt.length === 1 && buildQuestion('sqrt-x2ma2', { a: 3 }).F.includes('-9/2'), '摊平题目时的等价写法与代入系数不对')

/** 三条题号手搓一份档，队列规则才测得准 */
const fDrill = (ids: string[]) =>
  normalizeDrill({
    roster: ids,
    queue: ids.map((id) => ({ id, p: {} })),
    items: Object.fromEntries(ids.map((id) => [id, { right: 0, wrong: 0, streak: 0, skips: 0, masteredDay: null }])),
    round: 1,
    reviewOn: true,
    startedAt: new Date().toISOString(),
    finishedAt: null
  })!

const fd0 = newDrill()
ok(fd0.roster.length === 23 && fd0.queue.length === 23, `开新一轮该把 23 条全铺进队列，实际 ${fd0.queue.length}`)
ok(
  fd0.queue.every((slot) => {
    const it = FORMULAS.find((x) => x.id === slot.id)!
    const keys = Object.keys(slot.p)
    return (it.opts.length === 1 ? keys.length === 0 : keys.length > 0) && keys.every((k) => ['a', 'b', 'k'].includes(k))
  }),
  '出题的参数代错了：无参数的条不许带字母，带参数的必须代上'
)
ok(fd0.queue.every((slot) => FORMULAS.find((x) => x.id === slot.id)!.opts.some((o) => JSON.stringify(o) === JSON.stringify(slot.p))), '抽到了 opts 里没有的参数组合')

let fSolo = fDrill(['tan'])
fSolo = fAnswer(fSolo, 'tan', true, 0)
ok(fSolo.items.tan!.streak === 1 && fSolo.queue.length === 1, '第一次记住：连对到 1，题还该在队里')
fSolo = fAnswer(fSolo, 'tan', true, 0)
ok(fSolo.items.tan!.streak >= STREAK && !fSolo.queue.length && fSolo.finishedAt !== null, `连对 ${STREAK} 次不出队，或本轮没收尾`)
ok(fSolo.items.tan!.masteredDay === dayKey(), '出队那天没记上掌握日')

let fMiss = fDrill(['tan', 'cot', 'sec', 'csc', 'ln'])
fMiss = fAnswer(fMiss, 'tan', false, 0)
ok(fMiss.queue[3]?.id === 'tan' && fMiss.items.tan!.streak === 0 && fMiss.items.tan!.masteredDay === null, `答错没插回前 ${F_FRONT} 个之内，或没打回原形`)

let fSkipState = fDrill(['cot'])
fSkipState = fSkip(fSkipState, 'cot')
ok(
  fSkipState.queue.some((s) => s.id === 'cot') && fSkipState.items.cot!.skips === 1 && fSkipState.items.cot!.streak === 0,
  '跳过该留在队里、只加跳过计数，别动连对'
)
fSkipState = fAnswer(fSkipState, 'cot', true, 0)
ok(fSkipState.items.cot!.streak === 1, '跳过的题回来照样能挣连对，跳过不算惩罚')

/** 回炉池只认「已经出队、又不是今天背到的」，tan 得真的不在队列里 */
const fOld = {
  ...fDrill(['tan', 'cot']),
  queue: [{ id: 'cot', p: {} }],
  items: {
    tan: { right: 3, wrong: 0, streak: STREAK, skips: 0, masteredDay: '2000-01-01' },
    cot: { right: 0, wrong: 0, streak: 0, skips: 0, masteredDay: null }
  }
}
ok(fReviewPool(fOld).includes('tan'), '早已背到的题进不了回炉池')
const fDrew = fDrawReview(fOld, 1, () => 0)
ok(fDrew.queue[0]?.id === 'tan', '按 100% 概率抽旧题，却没抽到')
ok(fDrawReview(fOld, 0, () => 0).queue.length === fOld.queue.length, '不抽旧题时队列长度不该变')
const fToday = { ...fOld, items: { ...fOld.items, tan: { ...fOld.items.tan!, masteredDay: dayKey() } } }
ok(!fReviewPool(fToday).includes('tan'), '今天刚背到的不该当天回炉')
const fNoReview = fSetReview(fOld, false)
ok(fAnswer(fNoReview, fNoReview.queue[0]!.id, true, 1, () => 0).queue[0]?.id !== 'tan', '关了回炉抽查还抽旧题')

const fAgain = fRequeue(fDrill(['tan', 'cot']))
ok(fAgain.round === 2 && fAgain.queue.length === 2 && fAgain.items.tan!.streak === 0, '再来一轮没重洗或没清零连对')
ok(normalizeDrill({ ...fDrill(['tan']), roster: ['tan', '不存在的条'] })!.roster.length === 1, '存档里的未知公式条号没被丢掉')
const fHalf = normalizeDrill(fDrill(['tan', 'cot', 'sec']))!
ok(JSON.stringify(normalizeDrill(fHalf)?.queue) === JSON.stringify(fHalf.queue), 'normalize 重排了队列，正在默写的那题会跳走')
ok(fStats(fSolo).mastered === 1 && fStats(fSolo).total === 1, '台账里的背到位数不对')
ok(pickParams('ln', () => 0.5).a === undefined, '没有参数的条不该被塞进参数')

// ---- 首页分三页（左右滑切换）：每一屏都得有个家，且不重复；每页面积要正好铺满 ----
{
  const flat = HOME_PAGES.flatMap((p) => p.cells.map((c) => c.id))
  const table = [...readFileSync('src/lib/modules.ts', 'utf8').matchAll(/^\s+id: '([a-z]+)',\s*$/gm)].map((m) => m[1])
  ok(HOME_PAGE_COUNT === 3, `首页固定三页：${HOME_PAGE_COUNT}`)
  ok(
    new Set(flat).size === flat.length && flat.length === table.length && table.every((x) => flat.includes(x!)),
    `首页三页要把模块表里每一屏各放一次：表 ${table.join(',')} / 页 ${flat.join(',')}`
  )
  ok(pageOf('report') === 0, '战绩独占第一页')
  ok(
    pageOf('sprint') === 1 && pageOf('deposit') === 1 && pageOf('formula') === 1 && pageOf('cdrill') === 1,
    '冲刺、沉淀、公式、速刷都在第二页'
  )
  ok(pageOf('wordbook') === 2 && pageOf('composition') === 2 && pageOf('settings') === 2, '单词本、作文、设置在第三页')
  ok(HOME_PAGES.every((p) => p.cells.length <= 4), `一页别超过四张卡：${HOME_PAGES.map((p) => p.cells.length).join('/')}`)
  ok(HOME_PAGES.every((p) => (p.cells.reduce((n, c) => n + c.w * c.h, 0) % p.cols) === 0), '某一页的格位面积除不尽列数，页面会留白或溢出')
  ok(HOME_PAGES.every((p) => p.cells.every((c) => c.w <= p.cols)), '有卡片的占位宽超过这一页的列数')
}

// ---- 滑动手势的判定：过 56px 且横向压倒纵向才算滑，否则算竖着滚页面 ----
ok(isSwap(-60, 0) && isSwap(120, 40), '明显的横向滑动要认')
ok(!isSwap(-50, 0), '差 6px 的短滑不算，否则轻轻一碰就换页')
ok(!isSwap(-90, 80), '斜着往下滑是在滚页面，不许抢成翻页')

// ---- 三项打卡要真的接到界面上：设置页三道滑杆、卡片与战绩页共用同一条判据 ----
{
  const settings = readFileSync('src/views/SettingsView.tsx', 'utf8')
  const cards = readFileSync('src/views/HomeCards.tsx', 'utf8')
  const report = readFileSync('src/views/ReportView.tsx', 'utf8')
  const state = readFileSync('src/state.ts', 'utf8')
  const types = readFileSync('src/lib/types.ts', 'utf8')
  const css = readFileSync('src/styles.css', 'utf8')
  ok(/cdrillTarget: number/.test(types) && /formulaTarget: number/.test(types), '设置档里那两个新键没了，滑杆调了不落地')
  ok(/cdrillTarget: TARGETS\.cdrill\.def/.test(state) && /formulaTarget: TARGETS\.formula\.def/.test(state), '默认设置要照 TARGETS 那张表取，别写第二份常数')
  ok(/KINDS\.map\(\(k\)/.test(settings), '设置页那三道滑杆不是按三项生成的，加一项就会漏一项')
  ok(settings.includes('writeTarget(s, k,') && settings.includes('readTarget(app.settings, k)'), '设置页读写目标的地方被改掉了')
  ok(cards.includes('targetsOf(app.settings)') && cards.includes('<CheckParts check={m.check} />'), '首页战绩卡没接上三项')
  ok(cards.includes('signed(app.days, targets, k)'), '首页七天柱还只按单词判到位，得跟签到用同一条判据')
  ok(report.includes('<CheckParts check={check} />') && report.includes('targetsOf(app.settings)'), '战绩页没接上三项')
  const posterSrc = readFileSync('src/lib/report.ts', 'utf8')
  ok(cards.includes('data-off={p.off') && cards.includes("'不要求'"), '首页那格没接不要求，关掉的项会显示成 /0 题')
  ok(css.includes(".ck[data-off='1']"), '样式里没给关掉那格留一条，它会跟到位那格一样染绿')
  ok(posterSrc.includes('p.off ? ') && posterSrc.includes('今日已到位'), '海报打卡条没处理关掉的那两项')
  ok(settings.includes("v === 0 ? '不要求'"), '设置页滑杆拉到 0 时没说人话')
  ok(/\.ck3\s*\{[^}]*repeat\(3, *minmax\(0, *1fr\)/.test(css), '打卡三项没排成三栏')
  ok(/\.ck\[data-hit='1'\]/.test(css), '到位那一格没有单独的显示态')
  ok(state.includes('bumpDay({ formula: 1 })') && state.includes('bumpDay({ cdrill: 1 })'), '判一题没往当日那格加一笔，打卡永远差两项')
  ok(!state.includes('FORMULA_STREAK') && !state.includes('CDRILL_STREAK') && !state.includes('now - was'), '速刷与公式那两格要按做题量算，别再拿连对到位的净增当数')
}

// ---- 首页右上角的指南与消息：条目得按新→旧排、id 跟日期对得上，每一屏在指南里都有交代 ----
{
  const appSrc = readFileSync('src/App.tsx', 'utf8')
  const sheetSrc = readFileSync('src/views/Notices.tsx', 'utf8')
  const storeSrc = readFileSync('src/lib/store.ts', 'utf8')
  const css = readFileSync('src/styles.css', 'utf8')
  const names = [...readFileSync('src/lib/modules.ts', 'utf8').matchAll(/^\s+name: '([^']+)',\s*$/gm)].map((m) => m[1])
  const guideText = GUIDE.map((g) => [g.title, ...g.lines].join(' ')).join(' ')
  ok(GUIDE.length >= 6 && NEWS.length >= 8, `指南 ${GUIDE.length} 节 / 消息 ${NEWS.length} 条，历史不该只剩最近那一次`)
  ok(new Set(GUIDE.map((g) => g.id)).size === GUIDE.length, '指南分节 id 重了，React 会撞 key')
  ok(GUIDE.every((g) => g.title && g.lines.length && g.lines.every((l) => l.trim())), '指南有空节')
  for (const n of names) ok(guideText.includes(n), `指南漏了「${n}」这一屏`)
  const seenIds = new Set<string>()
  for (const n of NEWS) {
    ok(!seenIds.has(n.id), `消息 id 重复：${n.id}（id 永不复用，重复会让未读算错）`)
    seenIds.add(n.id)
    ok(/^\d{4}-\d{2}-\d{2}$/.test(n.date), `${n.id} 的日期要写成 2026-12-02 这样：${n.date}`)
    ok(`n-${n.date.slice(5).replace('-', '')}` === n.id.slice(0, 6), `${n.id} 里的月日和 date ${n.date} 对不上`)
    ok(n.title.trim() !== '' && n.lines.length > 0 && n.lines.every((l) => l.trim() !== ''), `${n.id} 缺标题或正文`)
  }
  ok(NEWS.every((n, i) => i === 0 || NEWS[i - 1]!.date >= n.date), '消息没按新→旧排，「本次更新」会标到旧条目上')
  ok(unreadCount('') === NEWS.length && unreadCount(newest()) === 0, '未读数没从最新那条往下数')
  ok(unreadCount(NEWS[2]?.id ?? '') === 2, '看到第三条时该剩两条未读')
  ok(unreadCount('n-查无此条') === NEWS.length, '存档里的 id 认不出来要当全没读过，别显示成 0')
  ok(appSrc.includes('<HomeTop onFirstPage={homeTab === 0} />'), '首页第一屏右上角那两个入口没了')
  ok(sheetSrc.includes('registerBack'), '弹层没接返回键，安卓按返回会连首页一起退掉')
  ok(!storeSrc.includes('news'), '已读位置不该进 KEYS 表：它只是界面偏好，不进备份文件')
  ok(css.includes('.sheet-card') && css.includes('.nbubble') && css.includes('.home-top'), '弹层或红点缺样式')
  ok(/\.sheet\s*\{[^}]*position: *fixed/.test(css), '弹层不是整屏盖住，底下那屏还会被点到')
}

// ---- 桌宠（测试版）：安卓那条悬浮窗链得真的接上，缺任一环就是「点了没东西」----
{
  const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8')
  const service = readFileSync('android/app/src/main/java/com/vocab/sprint/PetService.java', 'utf8')
  const plugin = readFileSync('android/app/src/main/java/com/vocab/sprint/PetPlugin.java', 'utf8')
  const launch = readFileSync('android/app/src/main/java/com/vocab/sprint/MainActivity.java', 'utf8')
  const bridge = readFileSync('src/lib/pet.ts', 'utf8')
  const settings = readFileSync('src/views/SettingsView.tsx', 'utf8')
  const gradle = readFileSync('android/app/build.gradle', 'utf8')
  ok(manifest.includes('SYSTEM_ALERT_WINDOW') && manifest.includes('".PetService"'), '清单里没悬浮窗权限或没注册桌宠服务')
  ok(manifest.includes('FOREGROUND_SERVICE_SPECIAL_USE') && manifest.includes('foregroundServiceType="specialUse"'), '安卓 14 起前台服务要单独声明 specialUse，缺了 startForeground 直接抛')
  ok(plugin.includes('@CapacitorPlugin(name = "Pet")') && bridge.includes("registerPlugin<PetBridge>('Pet')"), '原生桥名和网页两边对不上，调用打到空气')
  ok(launch.includes('registerPlugin(PetPlugin.class)'), '插件没在 MainActivity 里注册')
  ok(service.includes('TYPE_APPLICATION_OVERLAY') && service.includes('addView'), '没用悬浮窗窗口类型，那只是 App 里的一个 view，出不了屏幕')
  // 这两条是 CI 用真 javac 抓出来的：本机没 JDK，只能把结论钉在自检里
  ok(!plugin.includes('getBridge().getHandler()'), 'Capacitor 7 的 Bridge 没有 getHandler()，写了就是 cannot find symbol')
  ok(service.includes('new NotificationChannelCompat.Builder('), 'Builder 是内部类，Java 侧漏了 new 就编译不过')
  ok(bridge.includes('not implemented'), '没桥的包（网页、旧 APK）要能识别出来，别摆一排死按钮')
  ok(settings.includes("petCall('status')") && settings.includes('{pet &&'), '桌宠那一屏没按「有没有桥」收着')
  ok(gradle.includes('APK_VERSION_SUFFIX'), '测试包没有能认出来的版本号，会当成正式包发出去')
}

// ---------- 汇总 ----------
console.log(fails.length ? `FAIL ${fails.length}\n${fails.slice(0, 12).join('\n')}` : `PASS 词条 ${ALL.length} · 词库 ${LIBS.length}（共有词形 ${SHARED_COUNT}）· 题型 ${KINDS.length} · 单元 ${new Set(ALL.map((w) => w.unitId)).size} · 冲刺全对 ${guard} 步完成 · 沉淀 ${missedIds.length} 词 ${firstPass.steps} 题 · 语料 ${CORPUS_UNITS.length} 单元 ${CORPUS_TOTAL} 卡 · 公式默写 ${FORMULAS.length} 条 ${fChecks} 点求导核对 · 备份文件 ${(backup.length / 1024).toFixed(1)} KB`)
process.exitCode = fails.length ? 1 : 0
