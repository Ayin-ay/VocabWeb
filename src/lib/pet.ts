import { registerPlugin } from '@capacitor/core'
import { inApp } from './appshell'

export interface PetResult {
  /** 系统里给没给「显示在其他应用上层」 */
  granted: boolean
  /** 桌面上此刻有没有那个小圆点 */
  shown: boolean
  /** 原生那边拒绝时的原话，界面上直接念出来，不自己编原因 */
  message?: string
}

interface PetBridge {
  status: () => Promise<PetResult>
  requestPermission: () => Promise<PetResult>
  show: () => Promise<PetResult>
  hide: () => Promise<PetResult>
}

/** 桥名要和 Java 那边 @CapacitorPlugin(name = "Pet") 对上 */
const Pet = registerPlugin<PetBridge>('Pet')

/**
 * 网页、微信内置页、还有 1.1.1 那个旧包都没有这个桥，调用会抛「not implemented」——
 * 这种情况返回 null，让界面整块不显示，而不是摆一排点了没反应的按钮。
 */
export async function petCall(action: keyof PetBridge): Promise<PetResult | null> {
  if (!inApp()) return null
  try {
    return await Pet[action]()
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    if (/not implemented/i.test(message)) return null
    const back = await Pet.status().catch(() => null)
    return { granted: back?.granted ?? false, shown: back?.shown ?? false, message }
  }
}
