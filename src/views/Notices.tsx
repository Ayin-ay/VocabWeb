import { useEffect, useState } from 'react'
import { GUIDE, NEWS, unreadCount } from '../lib/notices'
import { registerBack } from '../lib/backstack'

/** 看到哪一条了：纯界面偏好，跟上次停在哪一屏同类，不进 KEYS 表、不进备份文件 */
const NEWS_KEY = 'vocab.news.v1'

type Sheet = '' | 'guide' | 'news'

const readSeen = (): string => {
  try {
    return localStorage.getItem(NEWS_KEY) ?? ''
  } catch {
    return ''
  }
}

/**
 * 首页那一屏顶栏右上角的两个入口：使用指南 + 更新消息。
 * 弹层是整屏的 sheet，安卓返回键先收它（registerBack），再按才退回首页之外。
 */
export function HomeTop({ onFirstPage }: { onFirstPage: boolean }) {
  const [sheet, setSheet] = useState<Sheet>('')
  const [seen, setSeen] = useState(readSeen)
  const unread = unreadCount(seen)

  useEffect(() => (sheet ? registerBack(() => (setSheet(''), true)) : undefined), [sheet])

  /** 点开消息就算读到最新那条 */
  useEffect(() => {
    if (sheet !== 'news') return
    const top = NEWS[0]?.id ?? ''
    if (!top || top === seen) return
    setSeen(top)
    try {
      localStorage.setItem(NEWS_KEY, top)
    } catch {
      /* 存不下就下次还显示未读，不影响任何进度 */
    }
  }, [sheet, seen])

  return (
    <>
      {onFirstPage && (
        <div className="home-top">
          <button type="button" className="chip top-chip" onClick={() => setSheet('guide')}>
            使用指南
          </button>
          <button type="button" className="chip top-chip" onClick={() => setSheet('news')}>
            消息
            {unread > 0 && <span className="nbubble">{unread}</span>}
          </button>
        </div>
      )}

      {sheet && (
        <div
          className="sheet"
          role="dialog"
          aria-modal="true"
          aria-label={sheet === 'guide' ? '使用指南' : '更新消息'}
          onClick={() => setSheet('')}
        >
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <h3>{sheet === 'guide' ? '使用指南' : '更新消息'}</h3>
              <button type="button" className="chip" onClick={() => setSheet('')}>
                关闭
              </button>
            </div>

            <div className="sheet-body">
              {sheet === 'guide' &&
                GUIDE.map((s) => (
                  <section className="gsec" key={s.id}>
                    <h4>{s.title}</h4>
                    <ul>
                      {s.lines.map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                    </ul>
                  </section>
                ))}

              {sheet === 'news' &&
                NEWS.map((n, i) => (
                  <article className="nitem" key={n.id} data-new={i === 0 ? '1' : '0'}>
                    <div className="nhead">
                      <span className="nday mono">{n.date}</span>
                      {i === 0 && <span className="tag">本次更新</span>}
                    </div>
                    <h4>{n.title}</h4>
                    <ul>
                      {n.lines.map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                    </ul>
                  </article>
                ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
