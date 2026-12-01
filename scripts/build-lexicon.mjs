/**
 * 词表 PDF 文本 → src/data/lexicon.json
 *
 * PDF 是硬换行的：一条释义可能跨两三行，个别专有名词被拆成一行一个单词。
 * 拼接规则：相邻两行首尾都是 ASCII 时补空格（还原因字母换行被拆开的英文），
 * 否则直接相接（中文按字断行，补空格会留空洞）。
 *
 * 词头切分要处理三种排版：
 *   gut n.（做困难……所需要的）勇气        —— 词性紧贴全角括号
 *   aboard ad./prep. 在船……上             —— 一个词位写成两个词性
 *   grasp n.（……）理解力，领悟力vt. 抓牢    —— 第二个词性块混在释义里
 *
 * 用法：node scripts/build-lexicon.mjs [--raw scripts/wordlist_raw.txt,scripts/cet4_raw.txt]
 * 自检：每个分节的序号必须递增且不超过 4 位，每条必须有英文和释义，词头不许残留词性或间隔号，否则退出码 1。
 * 拆 Reading：在批次内插一行 `#Reading 1` / `#Reading 2`，从这行往后的条目归到那张词表；
 *               每个分节都要各自标一遍，一节都没标就整批当一个词库（界面上写「待归类」）。
 *               字母序批次里两张词表穿插、一刀切不开时改用点名式：`#Reading 2: 词头, 词头, …`
 *               一行点完本节的 Reading 2，其余条目自动归 Reading 1（每个分节各写一行）。
 * 标本号：批次号那一行下面写一行 `#Book 2`，界面上这批就叫「第2本 Unit 6」。批次号只是 id 前缀，
 *         跟本号可以不一致（第 10 批那本「吃」的单元是第二本的 Unit 6，号却叫 B3U6），不改标就默认按批次号当本号。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const argv = process.argv.slice(2)
const rawPaths = (argv[argv.indexOf('--raw') + 1] || 'scripts/wordlist_raw.txt,scripts/cet4_raw.txt')
  .split(',')
  .map((p) => resolve(ROOT, p.trim()))

// 词性 token 必须按长度降序排，否则 n\. 会抢在 nan\. 前面命中
const POS_ALT = 'modal v|nan|abbr|prep|art|conj|pron|aux|adv|adj|num|int|vt|vi|a|ad|n|v'
// abbr. 不算词性分界：它只会以 (abbr. AI) 的括注出现，切开会破坏释义
const POS_ALT_NO_ABBR = 'modal v|nan|prep|art|conj|pron|aux|adv|adj|num|int|vt|vi|a|ad|n|v'
const posTok = (alt) => `(?:${alt})\\.`
/** 一整串词性：n. / ad./prep. / a. & ad. */
const posRun = (alt) => `(?:${posTok(alt)}(?:\\s*(?:&|/)\\s*${posTok(alt)})*)`
/** 词头后的第一个词性串，边界只认行首、空白和左括号 */
const HEAD_POS_RE = new RegExp(`(^|[\\s(（])(${posRun(POS_ALT)})`, 'i')
/** 释义里残留的第二个词性串，边界额外允许汉字（「领悟力vt. 抓牢」） */
const TAIL_POS_RE = new RegExp(`(^|[\\s(（一-鿿])(${posRun(POS_ALT_NO_ABBR)})(?=[^A-Za-z0-9]|$)`, 'i')

const PLACEHOLDER_RE = /^[（(][^）)]*(原图无|缺|跳过)[^）)]*[）)]?$/
// 一套教材，没有分册：B 后面的数字只是拍照批次号，U 后面才是单元号。
// 一个批次通常把同一个单元的 Reading One / Reading Two 两张词表合在一起录（多数按字母序），
// 只有显式标了 `#Reading 2` 的批次才拆成两张词表。批次号继续当词条 id 的前缀，
// 所以序号一动就等于旧存档错位；要拆表只能加标记，不许重排。
const UNIT_RE = /^(?:B(\d)U(\d)|CET(\d))$/
const LEVEL_CN = { 4: '四', 6: '六' }
/**
 * 本号标记，写在批次号那一行下面：`#Book 2` = 这批词表是第二本的。
 * 批次号 `B` 从此只是词条 id 的前缀（老存档的 key，动不得），界面上说的永远是「第几本 Unit 几」。
 * 不标就退回按批次号当本号。
 */
const BOOK_RE = /^#Book\s*(\d)$/
const SECTION_RE = /^[一二三四五六]、\s*(.+)$/
const ENTRY_RE = /^(\d{1,4})[.、]\s*(.*)$/
/** 批次内的分表标记：从这一行往后的条目属于 Reading 2 */
const READING_RE = /^#Reading\s*([12])$/
/**
 * 点名式分表标记：把属于 Reading 2 的词头逐个列出来，没点到的归 Reading 1。
 * 字母序录入的批次里两张词表是穿插的（accomplish→R2、artificial→R1、aspiration→R2…），
 * 「往后切一刀」的位置标记切不开，只能逐个点名。词头照 lexicon.json 里的 en 原样写。
 */
const READING_NAMES_RE = /^#Reading\s*(\d)\s*[:：]\s*(.+)$/
const CJK_RE = /[　-〿一-鿿＀-￯]/

const SECTION_KEYS = [
  { match: /new\s*word/i, key: 'words', label: '单词' },
  { match: /phrase|expression/i, key: 'phrases', label: '词语' },
  { match: /proper/i, key: 'names', label: '专有名词' }
]

/** 界面上的本号直接写成 B几（B2 = 第二本），批次号那套码不再出现在任何显示串里 */
const unitLabel = (b, n) => `B${b} Unit ${n}`
const unitShort = (b, n) => `B${b}U${n}`

function sectionOf(title) {
  for (const s of SECTION_KEYS) if (s.match.test(title)) return s
  return { key: 'extra', label: title }
}

/** ASCII 结尾 + ASCII 开头 → 补空格；其余直接相接 */
function joinLine(prev, cur) {
  if (!prev) return cur
  const glueSpace = /[\x21-\x7e]$/.test(prev) && /^[\x21-\x7e]/.test(cur)
  return prev + (glueSpace ? ' ' : '') + cur
}

/** PDF 把复合词的连字符抽成了间隔号，拼写关卡要能敲出来才认 */
const headWord = (s) => s.replace(/[·・]/g, '-').replace(/\s+/g, ' ').trim()

/** ad./prep. 保持紧凑，a.&ad. 补回空格 */
const normPos = (s) => s.replace(/\s*&\s*/g, ' & ').replace(/\s*\/\s*/g, '/')

/**
 * 词性标记不一定紧贴中文，也不止一个，所以先取词头后的第一个词性串，
 * 再从释义里继续摘后面的词性串，词性合并、释义用分号相接。
 * 完全没有词性时退化为「ASCII 前缀 = 词头」。
 */
function splitHead(text) {
  const m = text.match(HEAD_POS_RE)
  if (!m) {
    const cut = text.search(CJK_RE)
    return { en: headWord(cut === -1 ? text : text.slice(0, cut)), pos: '', zh: cut === -1 ? '' : text.slice(cut).trim() }
  }
  const posStart = m.index + m[1].length
  const en = text.slice(0, posStart)
  const posList = []
  const addPos = (raw) => { const p = normPos(raw); if (!posList.includes(p)) posList.push(p) }
  addPos(m[2])
  const zhParts = []
  let rest = text.slice(posStart + m[2].length).trim()

  for (let guard = 0; guard < 3; guard += 1) {
    const t = rest.match(TAIL_POS_RE)
    if (!t) break
    const at = t.index + t[1].length
    const zhPart = rest.slice(0, at).trim()
    if (zhPart) zhParts.push(zhPart)
    addPos(t[2])
    rest = rest.slice(at + t[2].length).trim()
  }

  return { en: headWord(en), pos: posList.join(' / '), zh: [...zhParts, rest].filter(Boolean).join('；') }
}

const lines = rawPaths
  .flatMap((p) =>
    readFileSync(p, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
  )

const units = []
let unit = null
let section = null
let entry = null
/** 当前条目属于哪张词表：0 = 整批一库（四级，或还没归类的教材批次） */
let reading = 0
const problems = []
const skipped = []

const flush = () => {
  if (!unit || !section || !entry) return
  // 原表里有个别条目是「(原图无，跳过)」占位，不收进站点
  if (/原图无/.test(entry.text)) {
    skipped.push(`${unit.id} ${section.key} #${entry.num}：${entry.text}`)
    entry = null
    return
  }
  const { en, pos, zh } = splitHead(entry.text)
  if (!en) problems.push(`${unit.id} ${section.key} #${entry.num}：没解析出英文词头 —— ${entry.text}`)
  if (!zh) problems.push(`${unit.id} ${section.key} #${entry.num}：没有释义 —— ${entry.text}`)
  if (CJK_RE.test(en)) problems.push(`${unit.id} ${section.key} #${entry.num}：英文词头混进了中文 —— ${entry.text}`)
  if (HEAD_POS_RE.test(en) || /[·]/.test(en)) problems.push(`${unit.id} ${section.key} #${entry.num}：英文词头残留词性或间隔号 —— ${entry.text}`)
  if (TAIL_POS_RE.test(zh)) problems.push(`${unit.id} ${section.key} #${entry.num}：释义里残留词性 —— ${entry.text}`)
  // 点名式分节：列出来的归 Reading 2，其余归 Reading 1；位置标记照旧走 reading
  const rd = section.named ? (section.named.has(en) ? 2 : 1) : reading
  if (section.named && rd === 2) section.hits.add(en)
  section.entries.push({ id: `${unit.id}-${section.key}-${entry.num}`, num: entry.num, reading: rd, en, pos, zh })
  entry = null
}

for (const line of lines) {
  const u = line.match(UNIT_RE)
  if (u) {
    flush()
    section = null
    // 单元号是全库 id 的前缀，两份 raw 撞号会让词条 id 重复、进度互相顶掉
    if (units.some((x) => x.id === line)) problems.push(`单元号重复：${line}`)
    unit = u[1]
      ? { id: line, book: Number(u[1]), unit: Number(u[2]), label: unitLabel(Number(u[1]), Number(u[2])), short: unitShort(Number(u[1]), Number(u[2])), sections: [] }
      : { id: line, book: Number(u[3]), unit: Number(u[3]), label: `${LEVEL_CN[u[3]] ?? u[3]}级词汇`, short: `CET${u[3]}`, sections: [] }
    units.push(unit)
    reading = 0
    continue
  }
  const bk = line.match(BOOK_RE)
  if (bk) {
    if (!unit) { problems.push(`出现本号标记却在批次之前：${line}`); continue }
    const want = Number(bk[1])
    if (/^CET/.test(unit.id)) problems.push(`四级整表不是教材批次，不许标本号：${unit.id} ${line}`)
    else if (unit.sections.length) problems.push(`${unit.id}：#Book 要写在批次号那一行下面，分节已经开始了`)
    else if (unit.namedBook) problems.push(`${unit.id}：本号标了两次`)
    else {
      unit.book = want
      unit.label = unitLabel(want, unit.unit)
      unit.short = unitShort(want, unit.unit)
      unit.namedBook = true
    }
    continue
  }
  const s = line.match(SECTION_RE)
  if (s) {
    flush()
    if (!unit) { problems.push(`出现分节标题却在单元之前：${line}`); continue }
    const meta = sectionOf(s[1])
    section = { ...meta, title: s[1], entries: [], named: null, hits: new Set(), declared: [] }
    unit.sections.push(section)
    // 分表标记只在本分节内有效：两张词表各自带自己的单词 / 词语 / 专名三节，
    // 所以每个分节标题都要重新从 #Reading 1 开始标。
    reading = 0
    continue
  }
  const r = line.match(READING_RE)
  if (r) {
    flush()
    if (!unit || !section) { problems.push(`出现分表标记却没有分节上下文：${line}`); continue }
    const next = Number(r[1])
    if (/^CET/.test(unit.id)) problems.push(`四级整表不许标分表：${unit.id} ${line}`)
    else if (section.named) problems.push(`${unit.id} ${section.key}：同一节里不许混用点名标记和位置标记`)
    else if (next < reading) problems.push(`${unit.id} ${section.key}：Reading ${next} 标在 Reading ${reading} 之后，要按顺序标`)
    reading = next
    if (!section.declared.includes(next)) section.declared.push(next)
    continue
  }
  const rn = line.match(READING_NAMES_RE)
  if (rn) {
    flush()
    if (!unit || !section) { problems.push(`出现点名标记却没有分节上下文：${line}`); continue }
    const want = Number(rn[1])
    const names = rn[2].split(',').map((x) => x.trim()).filter(Boolean)
    if (/^CET/.test(unit.id)) problems.push(`四级整表不许标分表：${unit.id}`)
    else if (want !== 2) problems.push(`${unit.id} ${section.key}：点名标记只用来点出 Reading 2 的词（其余自动归 Reading 1），你点了 Reading ${want}`)
    else if (section.named) problems.push(`${unit.id} ${section.key}：点名标记重复，一节只许一行`)
    else if (reading !== 0) problems.push(`${unit.id} ${section.key}：同一节里不许混用位置标记和点名标记`)
    else if (!names.length) problems.push(`${unit.id} ${section.key}：点名标记后面是空的`)
    else section.named = new Set(names)
    continue
  }
  if (!unit || !section) { problems.push(`游离行：${line}`); continue }
  const e = line.match(ENTRY_RE)
  if (e) {
    flush()
    entry = { num: Number(e[1]), text: e[2] }
  } else {
    entry = entry ? { ...entry, text: joinLine(entry.text, line) } : { num: 0, text: line }
  }
}
flush()

// 序号必须递增（跳号只允许来自被剔除的占位条目），否则说明跨行条目被误判成了新条目
for (const u of units) {
  for (const s of u.sections) {
    s.entries.forEach((e, i) => {
      if (i > 0 && e.num <= s.entries[i - 1].num) problems.push(`${u.id} ${s.key}：序号 ${e.num} 没有递增`)
    })
  }
  // 拆过表的批次里漏标一节，就会把整节全塞进 Reading One：同一批次各节的 Reading 集合必须一致。
  // 按标记声明的Reading算，不按条目里实际出现的算——某节确实只有一张词表时（如专名只在 Reading One 出现），
  // 末尾标一行 #Reading 2 就算声明了那一节也有两张表，避免误判为漏标。
  const sets = u.sections.map((s) => {
    const seen = [...new Set(s.entries.map((e) => e.reading))]
    const all = s.declared.length ? [...new Set([...s.declared, ...seen])] : seen
    return all.sort().join()
  })
  const wide = sets.length ? sets.reduce((a, b) => (a.length > b.length ? a : b)) : ''
  for (const [i, s] of sets.entries()) {
    if (s !== wide) problems.push(`${u.id} ${u.sections[i].key}：这一节的 Reading 划分（${s}）和同批其它节（${wide}）不一致，多半是漏标了 #Reading`)
  }
  // 点到的词头必须在这节里命中且只命中一条：打错一个字母、词头里有逗号，都会静默漏归 Reading 1
  for (const s of u.sections) {
    if (!s.named) continue
    for (const name of s.named) {
      const hit = s.entries.filter((e) => e.en === name).length
      if (hit === 0) problems.push(`${u.id} ${s.key}：点名的词头在库里没有这一条 —— ${name}`)
      else if (hit > 1) problems.push(`${u.id} ${s.key}：点名的词头命中 ${hit} 条，词头不唯一 —— ${name}`)
    }
    const missed = s.entries.filter((e) => e.reading === 2 && !s.hits.has(e.en))
    for (const e of missed) problems.push(`${u.id} ${s.key} #${e.num}：归了 Reading 2 却没被点到（标记写重复了？）—— ${e.en}`)
    delete s.named
    delete s.hits
  }
}

// 一张 #Reading 标记都没标的教材批次 = 还没归类，整批先当一个词库，界面上要能看出来
// 本号 + 单元号是界面上认这批词的唯一说法：两批标成同一本同一单元，面板里就会并排出两个同名词库
const seenName = new Map()
for (const u of units) {
  u.pending = !/^CET/.test(u.id) && !u.sections.some((s) => s.entries.some((e) => e.reading > 0))
  if (/^CET/.test(u.id)) continue
  const name = `${u.book}U${u.unit}`
  const prev = seenName.get(name)
  if (prev) problems.push(`${u.id} 和 ${prev} 都叫「${u.label}」，#Book 或单元号有一个标错了`)
  else seenName.set(name, u.id)
  delete u.namedBook
}

const flat = units.flatMap((u) => u.sections.flatMap((s) => s.entries))
const lexicon = {
  source: '《新视野大学英语》各单元 Reading One / Reading Two 课后词表（拍照提取）+ 大学英语四级大纲词表（CET4）',
  builtAt: new Date().toISOString().slice(0, 10),
  total: flat.length,
  units
}

const outPath = join(ROOT, 'src/data/lexicon.json')
writeFileSync(outPath, JSON.stringify(lexicon, null, 2), 'utf8')

const summary = units
  .map((u) => {
    const byReading = u.sections
      .flatMap((s) => s.entries.map((e) => e.reading))
      .reduce((m, r) => ((m[r] = (m[r] ?? 0) + 1), m), {})
    const split = Object.entries(byReading).map(([r, n]) => `R${r}:${n}`).join(' ')
    return `${u.id} ${split} | ${u.sections.map((s) => `${s.key}:${s.entries.length}`).join(' ')}`
  })
  .join('\n')
const posSet = [...new Set(flat.map((e) => e.pos).filter(Boolean))].sort()
writeFileSync(join(ROOT, 'scripts/lexicon-report.txt'), `${summary}\n\ntotal=${flat.length}\npos=${posSet.join(' ')}\n\nskipped=${skipped.length}\n${skipped.join('\n')}\n\nproblems=${problems.length}\n${problems.join('\n')}\n`, 'utf8')
console.log(`units=${units.length} entries=${flat.length} skipped=${skipped.length} problems=${problems.length}`)
console.log(summary)
if (problems.length) process.exitCode = 1
