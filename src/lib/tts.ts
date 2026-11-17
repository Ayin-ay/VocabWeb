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

export type SpeakVia = 'native' | 'web' | 'net'
export interface SpeakResult {
  err: string | null
  via: SpeakVia
}

/**
 * 当前这句什么时候念完。原生那路插件的 promise 本来就是 onDone 才 resolve，
 * 网页和在线那两路只在读到开头就返回，不自己等 onend 的话自动跳下一题会把读音掐掉。
 * tick 是代号：新的一句开始以后，上一句迟到的 onend 不许把这一句的「念完了」点亮。
 */
let tickSeq = 0
let doneTick: Promise<void> = Promise.resolve()
let doneResolve: (() => void) | null = null

function beginDone(): number {
  tickSeq += 1
  doneResolve = null
  doneTick = new Promise<void>((r) => {
    doneResolve = r
  })
  return tickSeq
}

function endDone(tick?: number): void {
  if (tick !== undefined && tick !== tickSeq) return
  const r = doneResolve
  doneResolve = null
  if (r) r()
}

/** 念完（或压根没念成）的时刻；调用 speak 之后立刻取它 */
export const speechDone = (): Promise<void> => doneTick

/** 浏览器那套：装了引擎的浏览器能出声，安卓 WebView 常常整个接口都不存在 */
function webSpeak(said: string, opt: SpeakOptions, tick: number): Promise<SpeakResult> {
  return new Promise((resolve) => {
    const finish = (err: string | null): void => {
      window.clearTimeout(t)
      if (err) endDone(tick)
      resolve({ err, via: 'web' })
    }
    if (!webTts) {
      finish('这台设备没有文字转语音接口')
      return
    }
    const u = new SpeechSynthesisUtterance(said)
    u.lang = 'en-US'
    u.rate = clampRate(opt.rate)
    const v = pickVoice(englishVoices(), opt.voiceURI)
    if (v) u.voice = v
    let settled = false
    const done = (err: string | null): void => {
      if (settled) return
      settled = true
      finish(err)
    }
    const t = window.setTimeout(() => done('网页语音没响应'), 4000)
    u.onstart = () => done(null)
    u.onend = () => endDone(tick)
    u.onerror = () => done('网页语音：引擎拒绝朗读')
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(u)
  })
}

const why = (e: unknown): string => {
  const m = e as { message?: string; error?: string }
  return (m?.message || m?.error || String(e)).replace(/^Error:\s*/, '')
}

/**
 * 有道免费发音：不吃系统引擎，同学装机不用配置就能听见。type=2 是美音。
 * 只喂词条原文——清洗过的「somebody, for example」这种长串它念不出来。
 */
let netAudio: HTMLAudioElement | null = null

function netSpeak(word: string, opt: SpeakOptions, tick: number): Promise<SpeakResult> {
  return new Promise((resolve) => {
    const finish = (err: string | null): void => {
      window.clearTimeout(t)
      if (err) endDone(tick)
      resolve({ err, via: 'net' })
    }
    if (typeof Audio === 'undefined') {
      finish('这台设备放不了音频')
      return
    }
    if (netAudio) netAudio.pause()
    const a = new Audio(`https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(word)}&type=2`)
    netAudio = a
    let settled = false
    const done = (err: string | null): void => {
      if (settled) return
      settled = true
      finish(err)
    }
    const t = window.setTimeout(() => done('在线发音没响应：手机网络不通？'), 7000)
    a.onplaying = () => done(null)
    a.onended = () => endDone(tick)
    a.onerror = () => {
      done('在线发音取不到音频：手机网络不通？')
      // 放到一半断网时 settled 已经是 true，done 走不到兜底，这里得自己把「念完了」点亮
      endDone(tick)
    }
    a.onloadedmetadata = () => {
      a.playbackRate = clampRate(opt.rate)
    }
    void a.play().catch(() => undefined)
  })
}

async function nativeSpeak(said: string, opt: SpeakOptions, tick: number): Promise<SpeakResult> {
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
    // 插件的 promise 是原生 onDone 才回来的，所以 await 到就是「念完了」
    endDone(tick)
    return { err: null, via: 'native' }
  } catch (e) {
    return { err: `系统引擎：${why(e)}`, via: 'native' }
  }
}

/**
 * 系统引擎通不通记一次：不通的话每题都白等两趟失败 + 1.5 秒，朗读会拖到手感很烂。
 * 试听和「查引擎」会把它清掉重问，所以装完引擎不用重启 App。
 */
let nativeOk: boolean | null = null

export function resetNativeProbe(): void {
  nativeOk = null
  nativeProbed = false
  nativeVoice = null
}

/**
 * 念一遍。err 为 null 表示确实开始出声了；err 非空是最后一路失败的原因。
 * 顺序：App 里先系统引擎（绑定是异步的，失败等 1.5 秒再试一次）→ 在线发音；
 * 浏览器先网页语音 → 在线发音。
 * 紧接着调 speechDone() 拿到这一句的「念完」时刻。
 */
export async function speak(text: string, opt: SpeakOptions): Promise<SpeakResult> {
  const tick = beginDone()
  const word = text.trim()
  const said = speechText(text)
  if (!said) {
    endDone(tick)
    return { err: '要念的内容是空的', via: 'native' }
  }
  if (native()) {
    if (nativeOk === false) return netSpeak(word, opt, tick)
    const first = await nativeSpeak(said, opt, tick)
    if (!first.err) {
      nativeOk = true
      return first
    }
    await new Promise((r) => window.setTimeout(r, 1500))
    const again = await nativeSpeak(said, opt, tick)
    if (!again.err) {
      nativeOk = true
      return again
    }
    nativeOk = false
    const net = await netSpeak(word, opt, tick)
    return net.err ? { ...net, err: `${net.err}（${again.err}）` } : net
  }
  const web = await webSpeak(said, opt, tick)
  if (!web.err) return web
  return netSpeak(word, opt, tick)
}

/** 跳出去了页面会失焦/被遮，用这个判断系统页面到底有没有真开起来 */
async function leftPage(ms: number): Promise<boolean> {
  let gone = false
  const onBlur = (): void => {
    gone = true
  }
  const onVis = (): void => {
    if (document.visibilityState !== 'visible') gone = true
  }
  window.addEventListener('blur', onBlur)
  document.addEventListener('visibilitychange', onVis)
  await new Promise((r) => window.setTimeout(r, ms))
  window.removeEventListener('blur', onBlur)
  document.removeEventListener('visibilitychange', onVis)
  return gone
}

const MANUAL_TTS =
  '这台手机没有能直接跳过去的语音数据页面（国产 ROM 基本都不带）。手动去：设置 → 更多设置 → 无障碍 → 文字转语音（小米/红米），华为在「设置 → 辅助功能 → 文字转语音」，选一个引擎并下载英文语音数据。'

/**
 * 跳系统的语音设置。插件里 resolveActivity 查不到页面时是静默返回的（JS 侧照样 resolve），
 * 所以跳完再看页面有没有真的离开，没离开就把手动路径摊给他，不放空炮。
 */
export async function openTtsInstall(): Promise<string | null> {
  if (!native()) return '这一步只在装机的 App 里有效，浏览器请用系统的语音设置'
  try {
    await TextToSpeech.openInstall()
  } catch (e) {
    return `打不开系统语音设置：${why(e)}`
  }
  return (await leftPage(1200)) ? null : MANUAL_TTS
}

export function stopSpeak(): void {
  if (native()) void TextToSpeech.stop().catch(() => undefined)
  if (webTts) window.speechSynthesis.cancel()
  if (netAudio) netAudio.pause()
  // 手动停了就等于这一句结束了，别把等念完的判定卡挂到兜底时限
  endDone()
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
  resetNativeProbe()
  const netRow = '朗读兜底：有道在线发音（要联网）'
  if (!native()) {
    if (!webTts) return ['运行环境：浏览器', '网页语音接口：没有（这台设备不暴露 speechSynthesis）', netRow]
    const list = englishVoices()
    return ['运行环境：浏览器', '网页语音接口：有', `英文音色 ${list.length} 个${list.length ? '' : '（只能交给默认引擎）'}`, netRow]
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
  rows.push(netRow)
  return rows
}
