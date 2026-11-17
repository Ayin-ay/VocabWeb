import { useEffect, useMemo, useRef, useState } from 'react'
import { POSTER_H, POSTER_W, drawPoster, posterModel } from '../lib/report'
import type { App } from '../state'

/** 安卓和 iOS 的浏览器才有系统分享面板；没有就直接走下载，别把按钮写成做不到的事 */
const CAN_NAV_SHARE = typeof navigator !== 'undefined' && Boolean(navigator.share)

export function ReportView({ app, onNick }: { app: App; onNick: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const [tip, setTip] = useState('')

  const model = useMemo(() => posterModel(app.days, app.settings.nick), [app.days, app.settings.nick])

  useEffect(() => {
    const ctx = cv.current?.getContext('2d')
    if (ctx) drawPoster(ctx, model)
  }, [model])

  const [a, b] = model.rows
  const name = `词力2048战绩-${model.dateLabel.slice(0, 10)}.png`
  const line = a!.today ? `今天答了 ${a!.today} 题，正确率 ${b!.today}%` : `本周答了 ${a!.week} 题，正确率 ${b!.week}%`
  const quiet = model.rows.every((r) => !r.today && !r.week)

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

  const dump = async () => {
    const blob = await png()
    if (!blob) {
      setTip('这台设备的浏览器画不出图片，直接截图这一屏就行')
      return null
    }
    return blob
  }

  const share = async () => {
    setTip('')
    const blob = await dump()
    if (!blob) return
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

  return (
    <div className="grid">
      <section className="panel">
        <h3>学习战绩</h3>
        {quiet && (
          <div className="notice" data-tone="warn">
            今天和本周还没有作答记录：先去冲刺练几题，图上的数才会跟着动。
          </div>
        )}
        {!app.settings.nick.trim() && (
          <div className="row">
            <span className="muted">图上现在写「一位同学」。</span>
            <button type="button" className="chip" onClick={onNick}>
              去设置里填昵称
            </button>
          </div>
        )}

        <div className="poster-wrap">
          <canvas ref={cv} width={POSTER_W} height={POSTER_H} className="poster-canvas" />
        </div>

        <div className="row">
          {CAN_NAV_SHARE && (
            <button type="button" className="btn-primary" onClick={() => void share()}>
              分享战绩图
            </button>
          )}
          <button type="button" onClick={async () => { const blob = await dump(); if (blob) save(blob) }}>
            {CAN_NAV_SHARE ? '存成本机图片' : '下载战绩图'}
          </button>
        </div>
        {!CAN_NAV_SHARE && <span className="muted">这个浏览器拉不起分享面板：先存到本机，再从相册发出去。</span>}
        {tip && <span className="muted">{tip}</span>}
      </section>
    </div>
  )
}
