import { Capacitor } from '@capacitor/core'
import { TextToSpeech } from '@capacitor-community/text-to-speech'
import { speechText } from './ttstext'

const webTts = typeof window !== 'undefined' && 'speechSynthesis' in window

/** Android WebView 里没有 speechSynthesis，装机的 App 走系统 TTS 引擎 */
const native = (): boolean => Capacitor.isNativePlatform()

export const canSpeak = (): boolean => native() || webTts

let voices: SpeechSynthesisVoice[] = []

function refresh(): void {
  if (!webTts) return
  voices = window.speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang))
}

if (webTts) {
  refresh()
  window.speechSynthesis.onvoiceschanged = refresh
}

/** 只有浏览器能列出音色；App 里音色跟随系统 TTS 设置 */
export function englishVoices(): SpeechSynthesisVoice[] {
  if (!voices.length) refresh()
  return voices
}

export interface SpeakOptions {
  rate: number
  voiceURI: string
}

const clampRate = (r: number): number => Math.min(2, Math.max(0.5, r))

/**
 * 没手动选音色时别交给浏览器默认音色：中文系统里默认往往是中文引擎，
 * 用它念英文就是「hobby 读成哈比」。优先挑在线/神经音色，实际听感最好的那批。
 */
const GOOD_VOICE = /google|natural|neural|online|premium|enhanced|aria|jenny|zira|ava|samantha|daniel|serena/i

export function pickVoice(list: SpeechSynthesisVoice[], voiceURI: string): SpeechSynthesisVoice | undefined {
  return list.find((v) => v.voiceURI === voiceURI) ?? list.find((v) => GOOD_VOICE.test(v.name)) ?? list[0]
}

/**
 * 手机系统里排第一的音色经常是中文引擎，不指定 voice 就会拿它念英文（hobby 读成「哈比」）。
 * 装机的 App 自己挑一个英文音色，只探一次。
 */
let nativeVoice: number | null = null
let nativeProbed = false

async function probeNativeVoice(): Promise<number | null> {
  if (nativeProbed) return nativeVoice
  nativeProbed = true
  try {
    const { voices: list } = await TextToSpeech.getSupportedVoices()
    const score = (v: SpeechSynthesisVoice): number =>
      (/^en/i.test(v.lang) ? 2 : 0) + (GOOD_VOICE.test(v.name) ? 1 : 0)
    let best: number | null = null
    let high = 0
    list.forEach((v, i) => {
      const s = score(v)
      if (s > high) {
        high = s
        best = i
      }
    })
    nativeVoice = high >= 2 ? best : null
  } catch {
    nativeVoice = null
  }
  return nativeVoice
}

/** 浏览器那套：也是 App 里原生引擎叫不通时的唯一退路 */
function webSpeak(said: string, opt: SpeakOptions): void {
  if (!webTts) return
  const u = new SpeechSynthesisUtterance(said)
  u.lang = 'en-US'
  u.rate = clampRate(opt.rate)
  const v = pickVoice(englishVoices(), opt.voiceURI)
  if (v) u.voice = v
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(u)
}

const why = (e: unknown): string => {
  const m = e as { message?: string; error?: string }
  return (m?.message || m?.error || String(e)).replace(/^Error:\s*/, '')
}

/**
 * 念一遍。返回 null 表示调用通了，返回字符串是失败原因。
 * 原生那一路以前是 catch 掉就完事，结果引擎叫不通时整个应用一声不响、也没处看原因。
 */
export async function speak(text: string, opt: SpeakOptions): Promise<string | null> {
  const said = speechText(text)
  if (!said) return '要念的内容是空的'
  if (native()) {
    try {
      const voice = await probeNativeVoice()
      await TextToSpeech.speak({
        text: said,
        lang: 'en-US',
        rate: clampRate(opt.rate),
        pitch: 1,
        volume: 1,
        ...(voice === null ? {} : { voice })
      })
      return null
    } catch (e) {
      const msg = `系统引擎：${why(e)}`
      if (!webTts) return msg
      webSpeak(said, opt)
      return `${msg}（已改走网页语音）`
    }
  }
  if (!webTts) return '这台设备没有文字转语音接口'
  webSpeak(said, opt)
  return null
}

export function stopSpeak(): void {
  if (native()) void TextToSpeech.stop().catch(() => undefined)
  if (webTts) window.speechSynthesis.cancel()
}

/**
 * 有没有能念英文的音色。引擎在不代表念得对：中文系统里常常只有普通话音色，
 * 用它念 hobby 就是中文发音，同学会以为是「声音坏了」。
 */
export async function englishVoiceReady(): Promise<boolean> {
  if (native()) return (await probeNativeVoice()) !== null
  if (!webTts) return false
  if (!voices.length) {
    await new Promise<void>((resolve) => {
      const done = (): void => {
        window.clearTimeout(t)
        window.speechSynthesis.removeEventListener('voiceschanged', done)
        resolve()
      }
      const t = window.setTimeout(done, 1200)
      window.speechSynthesis.addEventListener('voiceschanged', done)
    })
  }
  return englishVoices().length > 0
}

/** 设置页「查引擎」：把问得到的事实逐条列出来，比在手机上猜音量或猜引擎有用 */
export async function engineReport(): Promise<string[]> {
  if (!native()) {
    if (!webTts) return ['运行环境：浏览器', '网页语音接口：没有（这台设备不暴露 speechSynthesis）']
    const list = englishVoices()
    return ['运行环境：浏览器', '网页语音接口：有', `英文音色 ${list.length} 个${list.length ? '' : '（只能交给默认引擎）'}`]
  }
  const rows: string[] = ['运行环境：App', '原生桥：通（能读到 APK 版本才会走到这里）']
  try {
    const { supported } = await TextToSpeech.isLanguageSupported({ lang: 'en-US' })
    rows.push(`en-US：${supported ? '引擎支持' : '引擎不支持，缺英文语音数据'}`)
  } catch (e) {
    rows.push(`en-US 查询失败：${why(e)}`)
  }
  try {
    const { voices: list } = await TextToSpeech.getSupportedVoices()
    rows.push(`音色 ${list.length} 个，其中英文 ${list.filter((v) => /^en/i.test(v.lang)).length} 个`)
  } catch (e) {
    rows.push(`音色查询失败：${why(e)}`)
  }
  return rows
}
