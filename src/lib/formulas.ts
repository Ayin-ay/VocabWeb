/**
 * 公式默写题库：背诵表里那 23 条（表 A 三角 8、表 B 分式与根式 9、表 C 对数与指数 6）。
 * 出题时按 params 里的组合随机代一个具体数字，所以同一条每次系数不一样。
 * 每条字符串都已用数值求导核对过：(F(x+h) - F(x-h)) / 2h 对得上题面，见 scripts/smoke.ts。
 */

export interface P {
  a?: number
  b?: number
  k?: number
}

/** 摊平后的参数：一条公式用不到那几个就当 1，写模板时不必到处判 undefined */
export type RP = { a: number; b: number; k: number }

export const fill = (p: P): RP => ({ a: p.a ?? 1, b: p.b ?? 1, k: p.k ?? 1 })

export interface FormulaItem {
  id: string
  group: 'A' | 'B' | 'C'
  /** 被积函数，屏上显示的就是它 */
  f: (p: RP) => string
  /** 标准答案，默认不带 +C */
  F: (p: RP) => string
  /** 同样正确的其它写法 */
  alt?: (p: RP) => string[]
  /** 可代入的参数组合 */
  opts: P[]
  /** 核对数值时取的那些 x，必须落在同一段定义域里 */
  xs: (p: RP) => number[]
  /** 一句默写提醒 */
  note: string
}

const only = (a?: number, b?: number, k?: number): P => ({ ...(a ? { a } : {}), ...(b ? { b } : {}), ...(k ? { k } : {}) })
const plain = [{}]

/** 系数是 1 就别写出来：屏上和你手上要打的都清爽些 */
const co = (v: number, tail: string): string => (v === 1 ? tail : `${v}*${tail}`)
/** a=1 时 e^(1*x) 写成 e^(x) */
const ex = (a: number): string => (a === 1 ? 'e^(x)' : `e^(${a}*x)`)
/** a²/2 能整除就并掉，别让屏上出现 4/2 */
const half = (v: number): string => (v % 2 === 0 ? String(v / 2) : `${v}/2`)

export const FORMULAS: FormulaItem[] = [
  {
    id: 'tan',
    group: 'A',
    f: () => 'tan(x)',
    F: () => '-ln(abs(cos(x)))',
    alt: () => ['ln(abs(sec(x)))'],
    opts: plain,
    xs: () => [0.4, 1.1, -0.7],
    note: '前面那个负号是这条的分，cos 在绝对值里'
  },
  {
    id: 'cot',
    group: 'A',
    f: () => 'cot(x)',
    F: () => 'ln(abs(sin(x)))',
    opts: plain,
    xs: () => [0.6, 1.4, -0.5],
    note: '和 tan 只差一个负号：cot 这条不用负号'
  },
  {
    id: 'sec',
    group: 'A',
    f: () => 'sec(x)',
    F: () => 'ln(abs(sec(x)+tan(x)))',
    alt: () => ['ln(abs(tan(pi/4+x/2)))'],
    opts: plain,
    xs: () => [0.3, 0.9, -0.6],
    note: '里面是 sec + tan，加号不是减号'
  },
  {
    id: 'csc',
    group: 'A',
    f: () => 'csc(x)',
    F: () => 'ln(abs(csc(x)-cot(x)))',
    alt: () => ['ln(abs(tan(x/2)))'],
    opts: plain,
    xs: () => [0.5, 1.3, -0.8],
    note: '和 sec 那条对照：csc 这里是减号'
  },
  {
    id: 'sin2',
    group: 'A',
    f: () => 'sin(x)^2',
    F: () => 'x/2-sin(2*x)/4',
    opts: plain,
    xs: () => [0.3, 1.2, -1.0],
    note: '降幂：先 x/2，第二项是 sin(2x)/4，前面减号'
  },
  {
    id: 'cos2',
    group: 'A',
    f: () => 'cos(x)^2',
    F: () => 'x/2+sin(2*x)/4',
    opts: plain,
    xs: () => [0.3, 1.2, -1.0],
    note: '和 sin² 只差第二项的符号'
  },
  {
    id: 'tan2',
    group: 'A',
    f: () => 'tan(x)^2',
    F: () => 'tan(x)-x',
    opts: plain,
    xs: () => [0.3, 0.9, -0.5],
    note: '先把 tan² 换成 sec²−1 再积：得 tan x − x'
  },
  {
    id: 'cot2',
    group: 'A',
    f: () => 'cot(x)^2',
    F: () => '-cot(x)-x',
    opts: plain,
    xs: () => [0.6, 1.3, -0.7],
    note: 'cot² 换成 csc²−1，两个负号都留下'
  },

  {
    id: 'frac-x2pa2',
    group: 'B',
    f: (p) => `1/(x^2+${p.a * p.a})`,
    F: (p) => `1/${p.a}*atan(x/${p.a})`,
    opts: [2, 3].map((a) => only(a)),
    xs: () => [0.5, 1.7, -1.2],
    note: '提出 1/a，里面是 x/a，不是 x/a²'
  },
  {
    id: 'frac-x2ma2',
    group: 'B',
    f: (p) => `1/(x^2-${p.a * p.a})`,
    F: (p) => `1/${2 * p.a}*ln(abs((x-${p.a})/(x+${p.a})))`,
    alt: (p) => [`-1/${2 * p.a}*ln(abs((x+${p.a})/(x-${p.a})))`],
    opts: [2, 3].map((a) => only(a)),
    xs: (p) => [p.a! + 0.6, p.a! + 2.1],
    note: '系数是 1/(2a)，分子 x−a、分母 x+a'
  },
  {
    id: 'frac-a2mx2',
    group: 'B',
    f: (p) => `1/(${p.a * p.a}-x^2)`,
    F: (p) => `1/${2 * p.a}*ln(abs((${p.a}+x)/(${p.a}-x)))`,
    opts: [2, 3].map((a) => only(a)),
    xs: (p) => [-p.a! + 0.5, 0.4, p.a! - 0.5],
    note: 'a²−x² 那条：分子 a+x、分母 a−x，别照搬上一条'
  },
  {
    id: 'sqrt-a2mx2-den',
    group: 'B',
    f: (p) => `1/sqrt(${p.a * p.a}-x^2)`,
    F: (p) => `asin(x/${p.a})`,
    opts: [2, 3, 5].map((a) => only(a)),
    xs: (p) => [-p.a! + 0.6, 0.35, p.a! - 0.6],
    note: '就是 arcsin 反着来，没有系数'
  },
  {
    id: 'sqrt-x2pa2-den',
    group: 'B',
    f: (p) => `1/sqrt(x^2+${p.a * p.a})`,
    F: (p) => `ln(abs(x+sqrt(x^2+${p.a * p.a})))`,
    opts: [2, 3].map((a) => only(a)),
    xs: () => [-1.4, 0.3, 2.2],
    note: '对数里面只有 x+根号，a 一点都没出现'
  },
  {
    id: 'sqrt-x2ma2-den',
    group: 'B',
    f: (p) => `1/sqrt(x^2-${p.a * p.a})`,
    F: (p) => `ln(abs(x+sqrt(x^2-${p.a * p.a})))`,
    opts: [2, 3].map((a) => only(a)),
    xs: (p) => [p.a! + 0.5, p.a! + 2.4],
    note: '跟 +a² 那条写法一模一样，只有根号里变号'
  },
  {
    id: 'sqrt-a2mx2',
    group: 'B',
    f: (p) => `sqrt(${p.a * p.a}-x^2)`,
    F: (p) => `x/2*sqrt(${p.a * p.a}-x^2)+${half(p.a * p.a)}*asin(x/${p.a})`,
    opts: [2, 3, 5].map((a) => only(a)),
    xs: (p) => [-p.a! + 0.7, 0.4, p.a! - 0.7],
    note: '两项都是加号：x/2·根号 加上 a²/2·arcsin(x/a)'
  },
  {
    id: 'sqrt-x2pa2',
    group: 'B',
    f: (p) => `sqrt(x^2+${p.a * p.a})`,
    F: (p) => `x/2*sqrt(x^2+${p.a * p.a})+${half(p.a * p.a)}*ln(abs(x+sqrt(x^2+${p.a * p.a})))`,
    opts: [2, 3].map((a) => only(a)),
    xs: () => [-1.3, 0.5, 2.1],
    note: '后半是 a²/2 乘那条对数，加号'
  },
  {
    id: 'sqrt-x2ma2',
    group: 'B',
    f: (p) => `sqrt(x^2-${p.a * p.a})`,
    F: (p) => `x/2*sqrt(x^2-${p.a * p.a})-${half(p.a * p.a)}*ln(abs(x+sqrt(x^2-${p.a * p.a})))`,
    opts: [2, 3].map((a) => only(a)),
    xs: (p) => [p.a! + 0.5, p.a! + 2.4],
    note: '和 +a² 那条只差末项变减号，这最容易记混'
  },

  {
    id: 'ln',
    group: 'C',
    f: () => 'ln(x)',
    F: () => 'x*ln(x)-x',
    opts: plain,
    xs: () => [0.4, 1.3, 5.0],
    note: '分部一次：x ln x 再减 x'
  },
  {
    id: 'loga',
    group: 'C',
    f: (p) => `ln(x)/ln(${p.a})`,
    F: (p) => `x*ln(x)/ln(${p.a})-x/ln(${p.a})`,
    opts: [2, 10].map((a) => only(a)),
    xs: () => [0.6, 1.7, 4.0],
    note: '底数是 a 就先换底成 ln，两项都带 /ln(a)'
  },
  {
    id: 'eax-sinbx',
    group: 'C',
    f: (p) => `${ex(p.a)}*sin(${p.b}*x)`,
    F: (p) => `${ex(p.a)}*(${co(p.a, `sin(${p.b}*x)`)}-${co(p.b, `cos(${p.b}*x)`)})/${p.a * p.a + p.b * p.b}`,
    opts: [only(1, 2), only(2, 3), only(1, 3)],
    xs: () => [-0.9, 0.35, 1.1],
    note: '分母是 a²+b²；sin 配的那条括号里是 a sin − b cos'
  },
  {
    id: 'eax-cosbx',
    group: 'C',
    f: (p) => `${ex(p.a)}*cos(${p.b}*x)`,
    F: (p) => `${ex(p.a)}*(${co(p.a, `cos(${p.b}*x)`)}+${co(p.b, `sin(${p.b}*x)`)})/${p.a * p.a + p.b * p.b}`,
    opts: [only(1, 2), only(2, 3), only(1, 3)],
    xs: () => [-0.9, 0.35, 1.1],
    note: '和 sin 那条对照：cos 配的是 a cos + b sin'
  },
  {
    id: 'x-e-kx',
    group: 'C',
    f: (p) => `x*e^(${p.k}*x)`,
    F: (p) => `e^(${p.k}*x)*(x/${p.k}-1/${p.k * p.k})`,
    opts: [2, 3].map((k) => only(undefined, undefined, k)),
    xs: () => [-0.8, 0.3, 1.2],
    note: '括号里 x/k 减 1/k²，别漏平方'
  },
  {
    id: 'x-ln-x',
    group: 'C',
    f: () => 'x*ln(x)',
    F: () => 'x^2/2*ln(x)-x^2/4',
    opts: plain,
    xs: () => [0.5, 1.4, 3.0],
    note: 'ln 当 u、x 当 dv：x²/2·ln x 减 x²/4'
  }
]

export const FORMULA_BY_ID = new Map(FORMULAS.map((it) => [it.id, it]))

export const GROUP_LABEL: Record<FormulaItem['group'], string> = { A: '表 A 三角', B: '表 B 分式与根式', C: '表 C 对数与指数' }

/** 一道题：题面、答案、等价写法都按代入的参数摊平好，视图只管显示和比对 */
export interface Question {
  id: string
  p: P
  f: string
  F: string
  alt: string[]
  xs: number[]
  note: string
}

export function buildQuestion(id: string, p: P): Question {
  const it = FORMULA_BY_ID.get(id)!
  const r = fill(p)
  return { id, p, f: it.f(r), F: it.F(r), alt: it.alt?.(r) ?? [], xs: it.xs(r), note: it.note }
}

export const pickParams = (id: string, rnd: () => number): P => {
  const opts = FORMULA_BY_ID.get(id)!.opts
  return { ...opts[Math.floor(rnd() * opts.length) % opts.length] }
}

/** 背诵对照用的字母版：出题走上面带数字代入的那套，这张表只负责一眼看全 */
export const SHOW: Record<string, { f: string; F: string }> = {
  tan: { f: 'tan(x)', F: '-ln(abs(cos(x)))' },
  cot: { f: 'cot(x)', F: 'ln(abs(sin(x)))' },
  sec: { f: 'sec(x)', F: 'ln(abs(sec(x)+tan(x)))' },
  csc: { f: 'csc(x)', F: 'ln(abs(csc(x)-cot(x)))' },
  sin2: { f: 'sin(x)^2', F: 'x/2-sin(2*x)/4' },
  cos2: { f: 'cos(x)^2', F: 'x/2+sin(2*x)/4' },
  tan2: { f: 'tan(x)^2', F: 'tan(x)-x' },
  cot2: { f: 'cot(x)^2', F: '-cot(x)-x' },
  'frac-x2pa2': { f: '1/(x^2+a^2)', F: '1/a*atan(x/a)' },
  'frac-x2ma2': { f: '1/(x^2-a^2)', F: '1/(2*a)*ln(abs((x-a)/(x+a)))' },
  'frac-a2mx2': { f: '1/(a^2-x^2)', F: '1/(2*a)*ln(abs((a+x)/(a-x)))' },
  'sqrt-a2mx2-den': { f: '1/sqrt(a^2-x^2)', F: 'asin(x/a)' },
  'sqrt-x2pa2-den': { f: '1/sqrt(x^2+a^2)', F: 'ln(abs(x+sqrt(x^2+a^2)))' },
  'sqrt-x2ma2-den': { f: '1/sqrt(x^2-a^2)', F: 'ln(abs(x+sqrt(x^2-a^2)))' },
  'sqrt-a2mx2': { f: 'sqrt(a^2-x^2)', F: 'x/2*sqrt(a^2-x^2)+a^2/2*asin(x/a)' },
  'sqrt-x2pa2': { f: 'sqrt(x^2+a^2)', F: 'x/2*sqrt(x^2+a^2)+a^2/2*ln(abs(x+sqrt(x^2+a^2)))' },
  'sqrt-x2ma2': { f: 'sqrt(x^2-a^2)', F: 'x/2*sqrt(x^2-a^2)-a^2/2*ln(abs(x+sqrt(x^2-a^2)))' },
  ln: { f: 'ln(x)', F: 'x*ln(x)-x' },
  loga: { f: 'ln(x)/ln(a)', F: 'x*ln(x)/ln(a)-x/ln(a)' },
  'eax-sinbx': { f: 'e^(a*x)*sin(b*x)', F: 'e^(a*x)*(a*sin(b*x)-b*cos(b*x))/(a^2+b^2)' },
  'eax-cosbx': { f: 'e^(a*x)*cos(b*x)', F: 'e^(a*x)*(a*cos(b*x)+b*sin(b*x))/(a^2+b^2)' },
  'x-e-kx': { f: 'x*e^(k*x)', F: 'e^(k*x)*(x/k-1/k^2)' },
  'x-ln-x': { f: 'x*ln(x)', F: 'x^2/2*ln(x)-x^2/4' }
}

export const paramText = (p: P): string =>
  (['a', 'b', 'k'] as const)
    .map((key) => (p[key] === undefined ? null : `${key}=${p[key]}`))
    .filter(Boolean)
    .join('，')
