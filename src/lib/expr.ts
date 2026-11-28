/**
 * 公式默写的输入解析：把「计算器式」的一行文本读成语法树。
 * 只认白名单里的函数与字母，绝不把用户输入当代码执行。
 */

export type Node =
  | { t: 'num'; v: number; src?: string }
  | { t: 'var'; name: string }
  | { t: 'call'; name: string; args: Node[] }
  | { t: 'neg'; e: Node }
  | { t: 'bin'; op: '+' | '-' | '*' | '/' | '^'; l: Node; r: Node }

const FUNCS: Record<string, (...args: number[]) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  cot: (u) => 1 / Math.tan(u),
  sec: (u) => 1 / Math.cos(u),
  csc: (u) => 1 / Math.sin(u),
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  exp: Math.exp,
  ln: Math.log,
  log: (a: number, b?: number) => (b === undefined ? Math.log10(a) : Math.log(b) / Math.log(a))
}

/** arctan / atan 都认，同一个人写法未必固定 */
const ALIAS: Record<string, string> = {
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
  lg: 'log',
  log10: 'log'
}

const CONSTS: Record<string, number> = { e: Math.E, pi: Math.PI, PI: Math.PI }

/** 显示时换成书面写法：pi 打出来费劲，屏上给他看 π */
const CONST_GLYPH: Record<string, string> = { e: 'e', pi: 'π', PI: 'π' }

/** 可以出现的字母：变量 x，参数 a b k（表 A 那批用不上） */
export const VARS = ['x', 'a', 'b', 'k']

export class ExprError extends Error {}

type Tok = { k: 'num'; v: number } | { k: 'id'; v: string } | { k: 'op'; v: string }

const isDigit = (c: string) => c >= '0' && c <= '9'
const isAlpha = (c: string) => /[A-Za-z_]/.test(c)

function lex(src: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < src.length) {
    const c = src[i]!
    if (c === ' ' || c === '\t' || c === '\n') {
      i += 1
      continue
    }
    if (isDigit(c) || (c === '.' && isDigit(src[i + 1] ?? ''))) {
      let j = i
      while (j < src.length && (isDigit(src[j]!) || src[j] === '.')) j += 1
      const text = src.slice(i, j)
      const v = Number(text)
      if (!Number.isFinite(v)) throw new ExprError(`数字读不出来：${text}`)
      out.push({ k: 'num', v })
      i = j
      continue
    }
    if (isAlpha(c)) {
      let j = i
      while (j < src.length && (isAlpha(src[j]!) || isDigit(src[j]!))) j += 1
      out.push({ k: 'id', v: src.slice(i, j) })
      i = j
      continue
    }
    if ('+-*/^(),|'.includes(c)) {
      out.push({ k: 'op', v: c })
      i += 1
      continue
    }
    if (c === '√') {
      out.push({ k: 'id', v: 'sqrt' })
      i += 1
      continue
    }
    if (c === 'π') {
      out.push({ k: 'id', v: 'pi' })
      i += 1
      continue
    }
    if (c === '·' || c === '×' || c === '×') {
      out.push({ k: 'op', v: '*' })
      i += 1
      continue
    }
    if (c === '（' || c === '）') {
      out.push({ k: 'op', v: c === '（' ? '(' : ')' })
      i += 1
      continue
    }
    throw new ExprError(`不支持的字符「${c}」，只能打数字、字母和 + - * / ^ ( ) |`)
  }
  return out
}

/** 名字后面直接跟数字 / 字母 / 左括号 / 绝对值，就当成相乘：2x、3sin(x)、x ln(x)、2|x| */
const isFuncName = (v: string): boolean => Boolean(FUNCS[v] || ALIAS[v])

/**
 * 竖线要看奇偶：手上还欠一根闭合的，就当这是开区间；成双之后那根才是闭合。
 * 不然 |cos(x)| 会在开头那根后面插乘号，读出一条莫名的错。
 */
function canImplicitMul(prev: Tok, next: Tok, insideBar: boolean): boolean {
  // 函数名紧跟左括号是调用，不是相乘
  if (prev.k === 'id' && isFuncName(prev.v)) return false
  const starts = (n: Tok): boolean => n.k === 'num' || n.k === 'id' || (n.k === 'op' && (n.v === '(' || (n.v === '|' && !insideBar)))
  if (prev.k === 'num' || prev.k === 'id') return starts(next)
  if (prev.k === 'op' && (prev.v === ')' || (prev.v === '|' && !insideBar))) return starts(next)
  return false
}

function spread(toks: Tok[]): Tok[] {
  const out: Tok[] = []
  let bars = 0
  for (const t of toks) {
    const prev = out[out.length - 1]
    if (prev && canImplicitMul(prev, t, bars % 2 === 1)) out.push({ k: 'op', v: '*' })
    out.push(t)
    if (t.k === 'op' && t.v === '|') bars += 1
  }
  return out
}

class Parser {
  private p = 0

  constructor(private toks: Tok[]) {}

  private peek(): Tok | undefined {
    return this.toks[this.p]
  }

  private take(...vs: string[]): Tok | null {
    const t = this.peek()
    if (t && t.k === 'op' && vs.includes(t.v)) {
      this.p += 1
      return t
    }
    return null
  }

  parse(): Node {
    const n = this.addsub()
    if (this.p < this.toks.length) {
      const t = this.peek()!
      throw new ExprError(t.k === 'op' && t.v === ')' ? `括号对不上，多了一个右括号` : `这里读不下去了：${'v' in t ? t.v : ''}`)
    }
    return n
  }

  private addsub(): Node {
    let l = this.muldiv()
    for (;;) {
      const op = this.take('+', '-')
      if (!op) return l
      l = { t: 'bin', op: op.v as '+' | '-', l, r: this.muldiv() }
    }
  }

  private muldiv(): Node {
    let l = this.unary()
    for (;;) {
      const op = this.take('*', '/')
      if (!op) return l
      l = { t: 'bin', op: op.v as '*' | '/', l, r: this.unary() }
    }
  }

  private unary(): Node {
    if (this.take('-')) return { t: 'neg', e: this.unary() }
    this.take('+')
    return this.power()
  }

  private power(): Node {
    const b = this.primary()
    if (this.take('^')) return { t: 'bin', op: '^', l: b, r: this.unary() }
    return b
  }

  private primary(): Node {
    const t = this.peek()
    if (!t) throw new ExprError('表达式到这儿就断了，后面还缺东西')
    if (t.k === 'num') {
      this.p += 1
      return { t: 'num', v: t.v }
    }
    if (t.k === 'op' && t.v === '(') {
      this.p += 1
      const inner = this.addsub()
      if (!this.take(')')) throw new ExprError('少了右括号')
      return inner
    }
    if (t.k === 'op' && t.v === '|') {
      this.p += 1
      const inner = this.addsub()
      if (!this.take('|')) throw new ExprError('绝对值的竖线只打了一半')
      return { t: 'call', name: 'abs', args: [inner] }
    }
    if (t.k === 'id') {
      this.p += 1
      const raw = t.v
      const name = FUNCS[raw] ? raw : ALIAS[raw] ?? raw
      if (FUNCS[name]) {
        if (!this.take('(')) throw new ExprError(`${name} 后面要接括号，写成 ${name}(x)`)
        const args: Node[] = [this.addsub()]
        while (this.take(',')) args.push(this.addsub())
        if (!this.take(')')) throw new ExprError(`${name}(...) 少了右括号`)
        return { t: 'call', name, args }
      }
      if (CONSTS[name] !== undefined) return { t: 'num', v: CONSTS[name], src: CONST_GLYPH[name] }
      if (VARS.includes(name)) return { t: 'var', name }
      throw new ExprError(`不认识「${raw}」，能用的字母只有 ${VARS.join(' ')}、e、pi`)
    }
    throw new ExprError(`这里不该出现「${'v' in t ? t.v : ''}」`)
  }
}

export function parse(src: string): Node {
  const toks = lex(String(src ?? '').trim())
  if (!toks.length) throw new ExprError('还没打东西')
  return new Parser(spread(toks)).parse()
}

export type Env = Record<string, number>

export function evaluate(n: Node, env: Env): number {
  switch (n.t) {
    case 'num':
      return n.v
    case 'var':
      return env[n.name] ?? NaN
    case 'neg':
      return -evaluate(n.e, env)
    case 'call': {
      const fn = FUNCS[n.name]!
      return fn(...n.args.map((a) => evaluate(a, env)))
    }
    case 'bin': {
      const l = evaluate(n.l, env)
      const r = evaluate(n.r, env)
      if (n.op === '+') return l + r
      if (n.op === '-') return l - r
      if (n.op === '*') return l * r
      if (n.op === '/') return l / r
      return l ** r
    }
  }
}

/** 显示用的美化：√ 和 | | 打出来，单次幂转成上标，乘法写成 ·；括号按优先级补，显示不能骗人 */
export const rank = (n: Node): number => {
  if (n.t === 'bin') return n.op === '+' || n.op === '-' ? 1 : n.op === '*' || n.op === '/' ? 2 : 3
  if (n.t === 'neg') return 2
  return 4
}

const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' }

const sup = (v: number): string | null => {
  if (!Number.isInteger(v) || v < 0 || v > 99) return null
  return String(v)
    .split('')
    .map((d) => SUP[d] ?? '')
    .join('')
}

/** min 之下的小式子必须裹括号，否则 1/(x+1) 会显示成 1 / x + 1 */
const need = (n: Node, min: number): string => (rank(n) < min ? `(${pretty(n)})` : pretty(n))

export function pretty(n: Node): string {
  switch (n.t) {
    case 'num':
      return n.src ?? String(n.v)
    case 'var':
      return n.name
    case 'neg':
      return `−${need(n.e, 2)}`
    case 'call': {
      if (n.name === 'abs') return `|${pretty(n.args[0]!)}|`
      if (n.name === 'sqrt') return `√(${pretty(n.args[0]!)})`
      return `${n.name}(${n.args.map(pretty).join(', ')})`
    }
    case 'bin': {
      if (n.op === '^') {
        const base = rank(n.l) < 4 ? `(${pretty(n.l)})` : pretty(n.l)
        const up = n.r.t === 'num' ? sup(n.r.v) : n.r.t === 'var' ? null : null
        if (up) return `${base}${up}`
        return `${base}^(${pretty(n.r)})`
      }
      if (n.op === '*') return `${need(n.l, 2)} · ${need(n.r, 2)}`
      // 除号右边那截要裹起来：a / b · c 看着像 a / (b·c)，实际却是 (a/b)·c
      if (n.op === '/') return `${need(n.l, 2)} / ${need(n.r, 3)}`
      if (n.op === '-') return `${need(n.l, 1)} − ${need(n.r, 2)}`
      return `${need(n.l, 1)} + ${need(n.r, 1)}`
    }
  }
}

/** 两个式子在若干点上数值是否一致（只在揭示答案后做提示，不代替自己判） */
export function agrees(a: string, b: string, env: Env, xs: number[]): 'same' | 'diff' | 'unknown' {
  let fa: (x: number) => number
  let fb: (x: number) => number
  try {
    const na = parse(a)
    const nb = parse(b)
    fa = (x) => evaluate(na, { ...env, x })
    fb = (x) => evaluate(nb, { ...env, x })
  } catch {
    return 'unknown'
  }
  let compared = 0
  for (const x of xs) {
    const va = fa(x)
    const vb = fb(x)
    if (!Number.isFinite(va) || !Number.isFinite(vb)) continue
    if (Math.abs(va - vb) > 1e-6 * Math.max(1, Math.abs(va), Math.abs(vb))) return 'diff'
    compared += 1
  }
  return compared >= 3 ? 'same' : 'unknown'
}
