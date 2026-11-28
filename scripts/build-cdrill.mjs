/**
 * 判断速刷题库导入：把 D:\CProgramNotes\速刷\ 的两份判断题 md（题干 + 答案与判据）
 * 转成 src/data/cdrill.json，供站内「C 程速刷」模块用。
 *
 * 源目录读不到时（比如 CI 上没有本机那个文件夹）写一份空库，让构建照样过。
 * 用法：node scripts/build-cdrill.mjs [源目录]
 */
import fs from 'node:fs'
import path from 'node:path'

const SRC = process.argv[2] || 'D:/CProgramNotes/速刷'
const OUT = path.join('src', 'data', 'cdrill.json')

const BANKS = [
  { key: 'full', name: '全面版', bank: '判断速刷题库·全面版.md', ans: '答案与判据·全面版.md' },
  { key: 'v1', name: '第一版', bank: '判断速刷题库.md', ans: '答案与判据.md' }
]

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')

/** | S2-1 | F | H | 判据 | —— 单元格里的竖线早在出题时就被赶走了，这里按四个字段切 */
function parseKeys(md) {
  const keys = new Map()
  for (const line of md.split(/\r?\n/)) {
    const m = line.match(/^\|\s*(S2?-\d+)\s*\|\s*([TF])\s*\|\s*([^|]*?)\s*\|\s*(.+?)\s*\|\s*$/)
    if (m) keys.set(m[1], { a: m[2], g: m[3] === '—' ? '' : m[3], why: m[4].trim() })
  }
  return keys
}

/** ## S2-1 到下一条 ## 之间就是题干；组标题、--- 分隔线、对照表都不该混进来 */
function parseBank(md, keys) {
  const items = []
  const marks = []
  const re = /^##[ \t]+(S2?-)(\d+)[ \t]*$/gm
  let m
  while ((m = re.exec(md))) marks.push({ id: m[1] + m[2], no: Number(m[2]), from: m.index + m[0].length, start: m.index })
  marks.forEach((it, i) => {
    let body = md.slice(it.from, i + 1 < marks.length ? marks[i + 1].start : md.length)
    const cut = body.search(/^(?:---+|#)\s*$/m)
    if (cut >= 0) body = body.slice(0, cut)
    const tag = body.match(/`T` \/ `F` ——\s*自编速刷\s*·\s*考点\s*(\d+)\s*(.*)/)
    const stem = (tag ? body.slice(0, tag.index) : body).trim()
    const k = keys.get(it.id)
    items.push({ id: it.id, no: it.no, cl: tag ? tag[1] : '', cn: tag ? tag[2].trim() : '', blocks: toBlocks(stem), a: k?.a ?? '', why: k?.why ?? '', g: k?.g ?? '' })
  })
  return items
}

function toBlocks(stem) {
  const out = []
  const lines = stem.split(/\r?\n/)
  let buf = []
  const flush = () => {
    const text = buf.join('\n').trim()
    if (text) out.push({ k: 'p', s: text })
    buf = []
  }
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i] ?? ''
    if (/^```/.test(l)) {
      flush()
      const code = []
      i += 1
      while (i < lines.length && !/^```/.test(lines[i] ?? '')) code.push(lines[i++])
      out.push({ k: 'c', s: code.join('\n') })
      continue
    }
    buf.push(l)
  }
  flush()
  return out
}

const items = []
const clusters = []
for (const b of BANKS) {
  const bank = read(path.join(SRC, b.bank))
  if (!bank) continue
  const keys = parseKeys(read(path.join(SRC, b.ans)))
  const list = parseBank(bank, keys).map((x) => ({ ...x, src: b.key }))
  const noKey = list.filter((x) => !x.a)
  if (noKey.length) {
    console.error(`[cdrill] ${b.name} 有 ${noKey.length} 条没配到答案键，例如 ${noKey.slice(0, 3).map((x) => x.id).join('、')}`)
    process.exitCode = 1
  }
  const seen = new Set()
  for (const x of list) {
    if (x.cl && !seen.has(x.cl)) {
      seen.add(x.cl)
      clusters.push({ src: b.key, cl: x.cl, cn: x.cn })
    }
  }
  items.push(...list.sort((p, q) => p.no - q.no))
}

const data = { built: new Date().toISOString().slice(0, 10), src: items.length ? 'CProgramNotes/速刷' : '', clusters, items }
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, `${JSON.stringify(data)}\n`, 'utf8')
const bySrc = {}
for (const x of items) bySrc[x.src] = (bySrc[x.src] || 0) + 1
console.log(`[cdrill] ${OUT} ${items.length} 条 ${JSON.stringify(bySrc)} 簇 ${clusters.length} ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`)
