import type { ReactNode } from 'react'
import { parse, rank } from '../lib/expr'
import type { Node } from '../lib/expr'

/**
 * 把一条线性式子按书面排版画出来：分式上下叠，根号上面拉一道横线盖住里面的东西。
 * 分数线和根号横线本身就起括号的作用，所以这两处不再补括号。
 */

const frac = (top: ReactNode, bot: ReactNode): ReactNode => (
  <span className="mfrac">
    <span className="mnum">{top}</span>
    <span className="mden">{bot}</span>
  </span>
)

const root = (body: ReactNode): ReactNode => (
  <span className="msqrt">
    <span className="mrad">√</span>
    <span className="mbar">{body}</span>
  </span>
)

/** 只有优先级真会读错的地方才补括号 */
const around = (n: Node, min: number): ReactNode => (rank(n) < min ? <>({go(n)})</> : go(n))

function go(n: Node): ReactNode {
  switch (n.t) {
    case 'num':
      return n.src ?? String(n.v)
    case 'var':
      return n.name
    case 'neg':
      return <>−{around(n.e, 2)}</>
    case 'call': {
      if (n.name === 'sqrt') return root(go(n.args[0]!))
      if (n.name === 'abs') return <>|{go(n.args[0]!)}|</>
      const args = n.args.map((a, i) => <span key={i}>{i ? ', ' : ''}{go(a)}</span>)
      return (
        <>
          {n.name}({args})
        </>
      )
    }
    case 'bin': {
      if (n.op === '/') return frac(go(n.l), go(n.r))
      if (n.op === '^') {
        const base = rank(n.l) < 4 ? <>({go(n.l)})</> : go(n.l)
        return (
          <>
            {base}
            <sup>{go(n.r)}</sup>
          </>
        )
      }
      if (n.op === '*') {
        return (
          <>
            {around(n.l, 2)}
            <span className="mtimes">·</span>
            {around(n.r, 2)}
          </>
        )
      }
      if (n.op === '-') {
        return (
          <>
            {around(n.l, 1)}−{around(n.r, 2)}
          </>
        )
      }
      return (
        <>
          {around(n.l, 1)}+{around(n.r, 1)}
        </>
      )
    }
  }
}

/** 读不出来就原样给回，一个错字符不该把整题挤没 */
export function MathExpr({ src }: { src: string }) {
  try {
    return <>{go(parse(src))}</>
  } catch {
    return <>{src}</>
  }
}
