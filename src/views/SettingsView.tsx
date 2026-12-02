import { useEffect, useRef, useState } from 'react'
import { UnitsPicker } from '../components/Bits'
import { ALL, LEX, wordsOf } from '../lib/lexicon'
import { PROVIDER_PRESETS, DEFAULT_LLM, generateNotes, isConfigured, ping } from '../lib/llm'
import { canSpeak, englishVoiceReady, englishVoices, engineReport, openTtsInstall, resetNativeProbe, speak } from '../lib/tts'
import { clampTarget, KINDS, SETTING_KEYS, TARGETS } from '../lib/days'
import type { TargetKind } from '../lib/days'
import type { SpeakVia } from '../lib/tts'
import { apkVersion, fetchRelease, inApp, isNewer, siteVersion } from '../lib/appshell'
import { petCall } from '../lib/pet'
import type { PetResult } from '../lib/pet'
import type { ReleaseInfo } from '../lib/appshell'
import type { AiNote, Settings } from '../lib/types'
import type { App } from '../state'

/**
 * 三项目标在设置档里各自的键：单词那把沿用旧的 target，
 * 键名一改，同学手上那份存档调过的目标就白调了。
 */
const readTarget = (s: Settings, k: TargetKind): number =>
  k === 'words' ? s.target : k === 'cdrill' ? s.cdrillTarget : s.formulaTarget

const writeTarget = (s: Settings, k: TargetKind, n: number): Settings => {
  const key = SETTING_KEYS[k]
  return { ...s, [key]: n }
}

export function SettingsView({ app }: { app: App }) {
  const [units, setUnits] = useState<string[]>([LEX.units[0]?.id ?? ''])
  const [apk, setApk] = useState<string | null>(null)
  const [rel, setRel] = useState<ReleaseInfo | null>(null)
  const [regen, setRegen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [log, setLog] = useState<string[]>([])
  const [probe, setProbe] = useState('')
  const [err, setErr] = useState('')
  const [voice, setVoice] = useState<boolean | null>(null)
  const [speakErr, setSpeakErr] = useState<string | null>(null)
  const [via, setVia] = useState<SpeakVia | null>(null)
  const [report, setReport] = useState<string[] | null>(null)
  const [mine, setMine] = useState('')
  const [mineForm, setMineForm] = useState({ en: '', zh: '' })
  const [mineErr, setMineErr] = useState('')
  /** undefined＝还没探；null＝这个包没有桌宠桥，整块不显示 */
  const [pet, setPet] = useState<PetResult | null | undefined>(undefined)
  const abortRef = useRef<AbortController | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const backupRef = useRef<HTMLInputElement>(null)

  const wrapped = inApp()
  const speakable = canSpeak()
  /** progress 那张老表线上的冲刺/沉淀/公式早就不写了，只按它判「还没存过进度」会人人命中 */
  const hasProgress =
    Boolean(app.sprint) || Boolean(app.deposit) || Boolean(app.formula) ||
    Object.keys(app.days).length > 0 || Object.keys(app.progress).length > 0

  useEffect(() => {
    if (!inApp()) return
    void apkVersion().then(setApk)
    void fetchRelease().then(setRel)
  }, [])

  useEffect(() => {
    void englishVoiceReady().then(setVoice)
  }, [])

  useEffect(() => {
    if (!wrapped) return
    void petCall('status').then(setPet)
  }, [wrapped])

  /** 桌宠那三个动作都回一份状态，界面只认回来的那份，不自己猜 */
  const doPet = async (action: 'requestPermission' | 'show' | 'hide') => {
    setPet(await petCall(action))
  }

  const todo = ALL.filter((w) => (regen || !app.ai[w.id]) && (w.section !== 'names' || regen) && units.includes(w.unitId))
  const generated = ALL.filter((w) => app.ai[w.id]).length

  const run = async () => {
    if (!isConfigured(app.llm)) {
      setLog((l) => ['缺少 baseUrl / model / key，先填好模型通道', ...l])
      return
    }
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setBusy(true)
    setLog([`开始生成 ${todo.length} 条`])
    const res = await generateNotes(app.llm, todo, (chunk) => app.mergeAi(chunk), ctrl.signal)
    setLog((l) => [`完成 ${res.done} 条`, ...res.failed.map((f) => `失败 ${f}`), ...l])
    setBusy(false)
    abortRef.current = null
  }

  const download = (name: string, text: string) => {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="grid">
      <section className="panel">
        <h3>显示与发音</h3>
        <div className="row">
          <button type="button" className="chip" data-on={app.settings.showZh ? '1' : '0'} onClick={() => app.setSettings((s) => ({ ...s, showZh: !s.showZh }))}>
            词卡默认显示中文
          </button>
          <div className="field">
            <label>战绩图昵称</label>
            <input
              type="text"
              maxLength={12}
              value={app.settings.nick}
              placeholder="不填则图上写「一位同学」"
              onChange={(e) => app.setSettings((s) => ({ ...s, nick: e.target.value }))}
            />
          </div>
          {KINDS.map((k) => {
            const spec = TARGETS[k]
            const v = clampTarget(readTarget(app.settings, k), k)
            return (
              <div className="field" key={k}>
                <label>
                  每日打卡 · {spec.label} {v === 0 ? '不要求' : `${v} ${spec.unit}`}
                </label>
                <input
                  type="range"
                  min={spec.min}
                  max={spec.max}
                  step={1}
                  value={v}
                  onChange={(e) => app.setSettings((s) => writeTarget(s, k, Number(e.target.value)))}
                />
              </div>
            )
          })}
          <div className="field">
            <label>语速 {app.settings.ttsRate.toFixed(2)}</label>
            <input type="range" min={0.5} max={1.4} step={0.05} value={app.settings.ttsRate} onChange={(e) => app.setSettings((s) => ({ ...s, ttsRate: Number(e.target.value) }))} />
          </div>
          {!wrapped && (
            <div className="field">
              <label>音色</label>
              <select value={app.settings.voiceURI} onChange={(e) => app.setSettings((s) => ({ ...s, voiceURI: e.target.value }))}>
                <option value="">系统默认</option>
                {englishVoices().map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} · {v.lang}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="row">
            <button
              type="button"
              onClick={() => {
                setReport(null)
                resetNativeProbe()
                void speak('ambitious', { rate: app.settings.ttsRate, voiceURI: app.settings.voiceURI }).then((r) => {
                  setSpeakErr(r.err)
                  setVia(r.via)
                })
              }}
              disabled={!speakable}
            >
              试听
            </button>
            <button
              type="button"
              className="chip"
              onClick={() => {
                setSpeakErr(null)
                setReport(['正在问引擎…'])
                void engineReport().then(setReport)
              }}
            >
              查引擎
            </button>
            {wrapped && (
              <button
                type="button"
                className="chip"
                onClick={() => {
                  setSpeakErr(null)
                  setReport(['正在跳系统的语音页面…'])
                  void openTtsInstall().then((m) =>
                    setReport(m ? [m] : ['已跳到系统的语音页面。装好引擎后回这里点「试听」验证，不用重启 App。'])
                  )
                }}
              >
                去装语音
              </button>
            )}
          </div>
        </div>
        {speakErr && (
          <div className="notice" data-tone="warn" style={{ marginTop: 8 }}>
            {speakErr}
          </div>
        )}
        {!speakErr && via === 'net' && (
          <div className="muted" style={{ marginTop: 8 }}>
            刚才这句走的是有道在线发音：这台手机的系统语音引擎绑不上，朗读改从网上取音频，语速照样生效，但要联网。
          </div>
        )}
        {report && (
          <div className="muted" style={{ marginTop: 8 }}>
            {report.map((r) => (
              <div key={r}>{r}</div>
            ))}
          </div>
        )}
        {wrapped && (
          <div className="muted" style={{ marginTop: 8 }}>
            App 用系统语音引擎朗读，音色在手机的「设置 → 可访问性 → 文字转语音」里选；这里的语速照样生效。
          </div>
        )}
        {voice === false && (
          <div className="notice" data-tone="warn" style={{ marginTop: 8 }}>
            {wrapped
              ? '这台手机的系统语音引擎绑不上（多半是没装或被禁用）。朗读会自动改走有道在线发音，要联网；点「去装语音」装个系统引擎就能离线读。'
              : speakable
                ? '这台设备找不到英文语音，朗读会改走有道在线发音（要联网）。想离线读：安卓去「设置 → 可访问性 → 文字转语音」装英文语音，iPhone 去「设置 → 辅助功能 → 朗读内容 → 音色」加 English。'
                : '这台设备没有文字转语音接口，朗读只能靠有道在线发音（要联网）。'}
          </div>
        )}
      </section>

      <section className="panel">
        <h3>模型通道 <small>key 只存本机 localStorage</small></h3>
        <div className="row">
          {PROVIDER_PRESETS.map((p) => (
            <button key={p.id} type="button" className="chip" data-on={app.llm.baseUrl.replace(/\/+$/, '') === p.baseUrl ? '1' : '0'} onClick={() => app.setLlm({ ...app.llm, baseUrl: p.baseUrl, model: p.model })}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid cols-2" style={{ marginTop: 10 }}>
          <div className="field">
            <label>baseUrl</label>
            <input value={app.llm.baseUrl} onChange={(e) => app.setLlm((c) => ({ ...c, baseUrl: e.target.value }))} />
          </div>
          <div className="field">
            <label>model</label>
            <input value={app.llm.model} onChange={(e) => app.setLlm((c) => ({ ...c, model: e.target.value }))} />
          </div>
          <div className="field">
            <label>apiKey</label>
            <input type="password" value={app.llm.apiKey} onChange={(e) => app.setLlm((c) => ({ ...c, apiKey: e.target.value }))} />
          </div>
          <div className="field">
            <label>temperature {app.llm.temperature.toFixed(1)}</label>
            <input type="range" min={0} max={1} step={0.1} value={app.llm.temperature} onChange={(e) => app.setLlm((c) => ({ ...c, temperature: Number(e.target.value) }))} />
          </div>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button
            type="button"
            onClick={async () => {
              setProbe('测试中…')
              try {
                setProbe(await ping(app.llm))
              } catch (err) {
                setProbe(`失败：${(err as Error).message}`)
              }
            }}
          >
            连通自检
          </button>
          {probe && <span className="muted mono">{probe}</span>}
          <button type="button" onClick={() => app.setLlm({ ...DEFAULT_LLM, apiKey: '' })}>
            恢复默认
          </button>
        </div>
      </section>

      <section className="panel">
        <h3>
          AI 例句与助记 <small>已生成 {generated}/{ALL.length}</small>
        </h3>
        <UnitsPicker value={units} onChange={setUnits} />
        <div className="row" style={{ marginTop: 10 }}>
          <button type="button" className="chip" data-on={regen ? '1' : '0'} onClick={() => setRegen((r) => !r)}>
            重新生成已有条目
          </button>
          <button type="button" className="btn-primary" onClick={run} disabled={busy || !units.length || !todo.length}>
            {busy ? '生成中' : `生成 ${todo.length} 条`}
          </button>
          {busy && (
            <button type="button" onClick={() => abortRef.current?.abort()}>
              停止
            </button>
          )}
        </div>
        <div className="log" style={{ marginTop: 8 }}>
          {log.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button type="button" onClick={() => download(`vocab-ai-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(app.ai, null, 2))}>
            导出 AI 资料
          </button>
          <button type="button" onClick={() => fileRef.current?.click()}>
            导入 AI 资料
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              app.setAi({ ...app.ai, ...(JSON.parse(await f.text()) as Record<string, AiNote>) })
              setLog((l) => [`已导入 ${f.name}`, ...l])
            }}
          />
        </div>
      </section>

      <section className="panel">
        <h3>学习数据</h3>
        <div className="muted">进度每答完一题就自动存在本机，下面两个按钮只在换设备或换浏览器时用。</div>
        <div className="row" style={{ marginTop: 8 }}>
          <button type="button" onClick={() => download(`vocab-backup-${new Date().toISOString().slice(0, 10)}.json`, app.exportAll())}>
            导出全部进度
          </button>
          <button type="button" onClick={() => backupRef.current?.click()}>
            导入并覆盖
          </button>
          <input
            ref={backupRef}
            type="file"
            accept="application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              setErr('')
              try {
                app.importAll(await f.text())
              } catch (err) {
                setErr((err as Error).message)
              }
            }}
          />
          <button
            type="button"
            className="chip"
            data-on="0"
            onClick={() => {
              if (!confirm('清空进度、错题与测试记录？AI 资料保留。')) return
              app.setProgress({})
              app.setRecords({ items: [] })
            }}
          >
            清空学习进度
          </button>
          {err && <span className="tag" data-tone="warn">{err}</span>}
          {!app.storageOk && <span className="tag" data-tone="warn">本机存储写不进去</span>}
        </div>
        {wrapped && !hasProgress && (
          <div className="notice" data-tone="warn" style={{ marginTop: 8 }}>
            App 和浏览器各存各的进度，装好包不会自动带过来。先在原来那侧「导出全部进度」存一个 .json，再回到这里「导入并覆盖」。
          </div>
        )}
        <p className="muted" style={{ marginTop: 8 }}>
          词库 {ALL.length} 条来自 {units.length ? units.map((u) => wordsOf(u).length).join(' + ') : '全部单元'}；数据只存在
          {wrapped ? '这台设备的 App 里，和浏览器那份各记各的' : '这台机器的浏览器里'}。
        </p>
      </section>

      <section className="panel">
        <h3>我的词库 <small>{app.custom.length} 条 · 只存本机</small></h3>
        {!app.custom.length && <div className="muted">还没有自建词。冲刺页「词库」面板里点「+ 加词」往里写。</div>}
        {!!app.custom.length && (
          <div className="entry-list">
            {app.custom.map((c) => (
              <div key={c.id} className="entry">
                <span className="num mono">{c.num}</span>
                {mine === c.id ? (
                  <span className="lib-add">
                    <input
                      value={mineForm.en}
                      placeholder="英文"
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      onChange={(e) => {
                        setMineForm((f) => ({ ...f, en: e.target.value }))
                        setMineErr('')
                      }}
                    />
                    <input
                      value={mineForm.zh}
                      placeholder="中文"
                      autoComplete="off"
                      onChange={(e) => {
                        setMineForm((f) => ({ ...f, zh: e.target.value }))
                        setMineErr('')
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          const r = app.customEditWord(c.id, mineForm.en, mineForm.zh)
                          if (r.ok) {
                            setMine('')
                            setMineErr('')
                          } else setMineErr(r.error)
                        }
                      }}
                    />
                  </span>
                ) : (
                  <span className="row">
                    <span className="en">{c.en}</span>
                    <span className="zh">{c.zh}</span>
                  </span>
                )}
                {mine === c.id ? (
                  <div className="row">
                    <button
                      type="button"
                      onClick={() => {
                        const r = app.customEditWord(c.id, mineForm.en, mineForm.zh)
                        if (r.ok) {
                          setMine('')
                          setMineErr('')
                        } else setMineErr(r.error)
                      }}
                    >
                      保存
                    </button>
                    <button type="button" className="chip" data-on="0" onClick={() => { setMine(''); setMineErr('') }}>
                      取消
                    </button>
                  </div>
                ) : (
                  <div className="row">
                    <button
                      type="button"
                      className="chip"
                      data-on="0"
                      onClick={() => {
                        setMine(c.id)
                        setMineForm({ en: c.en, zh: c.zh })
                        setMineErr('')
                      }}
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      className="chip"
                      data-on="0"
                      onClick={() => {
                        if (!confirm(`删除「${c.en}」？这个词的进度、沉淀、借过一起清掉，今天已经计的数不回退。`)) return
                        app.customRemoveWord(c.id)
                        if (mine === c.id) {
                          setMine('')
                          setMineErr('')
                        }
                      }}
                    >
                      删除
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {mineErr && <span className="tag" data-tone="warn" style={{ marginTop: 8 }}>{mineErr}</span>}
      </section>

      {pet && (
        <section className="panel">
          <h3>桌宠 <small>测试版</small></h3>
          <div className="row">
            <span className="muted mono">悬浮窗 {pet.granted ? '已给' : '未给'}</span>
            <span className="muted mono">桌宠 {pet.shown ? '在桌面上' : '没放出'}</span>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            {!pet.granted && (
              <button type="button" className="chip btn-primary" onClick={() => void doPet('requestPermission')}>
                去授权
              </button>
            )}
            {pet.granted && !pet.shown && (
              <button type="button" className="chip btn-primary" onClick={() => void doPet('show')}>
                放出桌宠
              </button>
            )}
            {pet.shown && (
              <button type="button" className="chip" onClick={() => void doPet('hide')}>
                收回
              </button>
            )}
          </div>
          {pet.message && (
            <div className="notice" data-tone="warn" style={{ marginTop: 8 }}>
              {pet.message}
            </div>
          )}
          <div className="muted" style={{ marginTop: 8 }}>
            按住能拖，点一下回到 App，长按收回；通知栏那条「收回」也管用了就不用来这屏点。
          </div>
        </section>
      )}

      <section className="panel">
        <h3>版本</h3>
        <div className="row">
          <span className="muted mono">站点 {siteVersion}</span>
          {apk && <span className="muted mono">App {apk}</span>}
          {!wrapped && <span className="muted">这里是浏览器，不是装出来的 App</span>}
        </div>
        {wrapped && apk && rel && isNewer(rel.version, apk) && (
          <div className="notice" data-tone="warn" style={{ marginTop: 8 }}>
            <div className="row-between">
              <span>
                有新包 {rel.version}{rel.notes ? ` · ${rel.notes}` : ''}
              </span>
              {rel.download ? (
                <a className="link-btn btn-primary" href={rel.download} target="_blank" rel="noopener">
                  下载
                </a>
              ) : (
                <span className="muted">包地址还没填</span>
              )}
            </div>
            <div className="muted" style={{ marginTop: 4 }}>直接覆盖安装，进度不动；先卸载再装会清掉这台设备上的记录。</div>
          </div>
        )}
      </section>
    </div>
  )
}
