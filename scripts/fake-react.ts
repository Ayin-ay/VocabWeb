/**
 * 只为无浏览器的滑动自检服务：给真 hook 一个最小的「渲染槽位」运行时。
 * esbuild 用 --alias:react 把 src/lib/pageswap 里那句 `import { useRef } from 'react'` 指到这里，
 * 于是被测的是真代码，不是抄一份。
 * 同一次 mount 里反复 render() 时 useRef 必须还回同一个对象——这跟 React 一致，
 * 也是这套测试能验「滑动中途状态不丢」的前提。
 */
let slots: Array<{ current: unknown }> = []
let cursor = 0

export function useRef<T>(initial: T): { current: T } {
  if (!(cursor in slots)) slots[cursor] = { current: initial }
  const ref = slots[cursor] as { current: T }
  cursor += 1
  return ref
}

export function useState<T>(initial: T): [T, (next: T) => void] {
  return [initial, () => undefined]
}

/** 每「渲染」一次调一遍：槽位指针归零，已建好的 ref 对象留着 */
export function resetSlots() {
  cursor = 0
}
