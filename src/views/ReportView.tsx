import { useEffect, useMemo, useRef, useState } from 'react'
import { POSTER_H, POSTER_W, drawPoster, posterModel } from '../lib/report'
import { targetsOf } from '../lib/days'
import { CheckParts } from './HomeCards'
import { inApp } from '../lib/appshell'
import { registerBack } from '../lib/backstack'
import type { ModuleProps } from '../lib/nav'

/** 安卓和 iOS 的浏览器才有系统分享面板；App 的 WebView 不桥接它，别把按钮写成做不到的事 */
const CAN_NAV_SHARE = typeof navigator !== 'undefined' && Boolean(navigator.share)

export function ReportView({ app, go }: ModuleProps) {
  const cv = useRef<HTMLCanvasElement>(null)
  const [tip, setTip] = useState('')
  const [zoom, setZoom] = useState('')
  const wrapped = inApp()
  const targets = useMemo(() => targetsOf(app.settings), [app.settings])

  const model = useMemo(
    () => posterModel(app.days, app.settings.nick, undefined, targets),
    [app.days, app.settings.nick, targets]
  )
  const check = model.check

  useEffect(() => {
    const ctx = cv.current?.getContext('2d')
    if (ctx) drawPoster(ctx, model)
  }, [model])

  /** App 里按返回先把整屏图收回去，别一按就跳出这个板块 */
  useEffect(() => (zoom ? registerBack(() => (setZoom(''), true)) : undefined), [zoom])

  const name = `词力2048战绩-${model.dateLabel.slice(0, 10)}.png`
  /** 关掉的那项不进这句话：量设成 0 时只剩单词，说「三项都到位」就是假话 */
  const on = check.parts.filter((p) => !p.off).map((p) => p.label)
  const line = check.hit
    ? `今日已签到，连签 ${check.streak} 天，${on.join('·')}${on.length > 1 ? '都到位' : '已到位'}`
    : `今天练了 ${model.rows[0]!.today} 题，打卡还差 ${check.miss} 项`

  const png = (): Promise<Blob | null> =>
    new Promise((res) => {
      const c = cv.current
      if (!c?.toBlob) return res(null)
      c.toBlob((blob) => res(blob), 'image/png')
    })

  const save = (blob: Blob) => {
    const url = URL.createObjectURL(blob)
    const el = document.createElement('a')
    el.href = url
    el.download = name
    el.click()
    // 马上回收，部分浏览器来不及把这份 blob 取走
    window.setTimeout(() => URL.revokeObjectURL(url), 4000)
    setTip('已按 PNG 下载；没看到文件就长按上面的图保存')
  }

  /**
   * App 里 blob 链接是死的（壳没实现下载），navigator.share 也不存在，
   * 所以出图这一步改成把 PNG 摊成整屏的 img：长按能存就存，存不了就截图。
   */
  const enlarge = () => {
    const url = cv.current?.toDataURL('image/png') ?? ''
    if (!url) {
      setTip('这台设备的浏览器画不出图片，直接截图这一屏就行')
      return
    }
    setZoom(url)
    setTip('')
  }

  const share = async () => {
    setTip('')
    const blob = await png()
    if (!blob) {
      setTip('这台设备的浏览器画不出图片，直接截图这一屏就行')
      return
    }
    const file = new File([blob], name, { type: 'image/png' })
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
    if (nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: '词力2048 学习战绩', text: line })
        setTip('分享面板已经拉起')
        return
      } catch (e) {
        // 他在面板中途取消：别转头又把图下载一遍
        if ((e as Error).name === 'AbortError') {
          setTip('已取消，图还在上面')
          return
        }
      }
    }
    save(blob)
  }

  const dump = async () => {
    const blob = await png()
    if (blob) save(blob)
    else setTip('这台设备的浏览器画不出图片，直接截图这一屏就行')
  }

  return (
    <div className="grid">
      <section className="panel">
        <h3>学习战绩</h3>
        <div className="notice" data-tone={check.hit ? 'ok' : 'warn'}>
          {check.hit
            ? `今日已签到 · 连签 ${check.streak} 天 · 历史最长 ${check.best} 天`
            : `今日打卡还差 ${check.miss} 项 · 连签 ${check.streak} 天 · 历史最长 ${check.best} 天`}
        </div>
        <CheckParts check={check} />
        {!app.settings.nick.trim() && (
          <div className="row">
            <span className="muted">图上现在写「一位同学」。</span>
            <button type="button" className="chip" onClick={() => go('settings')}>
              去设置里填昵称
            </button>
          </div>
        )}

        <div className="poster-wrap">
          <canvas ref={cv} width={POSTER_W} height={POSTER_H} className="poster-canvas" />
        </div>

        <div className="row">
          {wrapped ? (
            <button type="button" className="btn-primary" disabled={!check.hit} onClick={enlarge}>
              放大这张图
            </button>
          ) : (
            <>
              {CAN_NAV_SHARE && (
                <button type="button" className="btn-primary" disabled={!check.hit} onClick={() => void share()}>
                  分享战绩图
                </button>
              )}
              <button type="button" disabled={!check.hit} onClick={() => void dump()}>
                {CAN_NAV_SHARE ? '存成本机图片' : '下载战绩图'}
              </button>
            </>
          )}
        </div>
        {!check.hit && <span className="muted">设的那几项都到位之后才让出图。</span>}
        {wrapped && check.hit && <span className="muted">长按图选「保存图片」，长按没反应就截图。</span>}
        {!wrapped && !CAN_NAV_SHARE && check.hit && <span className="muted">这个浏览器拉不起分享面板：先存到本机，再从相册发出去。</span>}
        {tip && <span className="muted">{tip}</span>}
      </section>

      {zoom && (
        <div className="poster-full" onClick={() => setZoom('')}>
          <img src={zoom} alt="词力2048 学习战绩" />
          <p>长按这张图选「保存图片」；长按没反应就直接截图发出去。</p>
          <button type="button" onClick={() => setZoom('')}>
            收回
          </button>
        </div>
      )}
    </div>
  )
}
