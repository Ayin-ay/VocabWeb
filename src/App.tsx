import { useEffect, useRef, useState } from 'react'
import { HomeView } from './views/HomeView'
import { HomeTop } from './views/Notices'
import { HOME_PAGE_COUNT, HOME_PAGES } from './lib/homes'
import { isModuleId, moduleOf } from './lib/modules'
import { trackTransform, usePageSwap } from './lib/pageswap'
import { useAppState } from './state'
import { COUNT } from './lib/lexicon'
import { accuracy } from './lib/days'
import { backConsumed } from './lib/backstack'
import { onBackPress } from './lib/appshell'
import type { HomeTab, Screen } from './lib/nav'

/** 上次停在哪一屏。纯界面偏好，故不进 KEYS、不进备份文件 */
const SCREEN_KEY = 'vocab.screen.v1'

function lastScreen(): Screen {
  try {
    const raw = localStorage.getItem(SCREEN_KEY)
    if (raw === 'home') return 'home'
    if (isModuleId(raw)) return raw
  } catch {
    /* 无痕模式、微信内置浏览器下 localStorage 直接抛错 */
  }
  return 'home'
}

export default function App() {
  const app = useAppState()
  const [screen, setScreen] = useState<Screen>(lastScreen)
  const screenRef = useRef(screen)
  screenRef.current = screen
  const mod = moduleOf(screen)
  /** 顶栏开关的状态留在这一层：切屏就收回默认 */
  const [panels, setPanels] = useState(false)
  useEffect(() => setPanels(false), [screen])

  useEffect(() => {
    try {
      localStorage.setItem(SCREEN_KEY, screen)
    } catch {
      /* 同上：存不下就算了，不影响任何进度 */
    }
  }, [screen])

  /** APK 里按返回：判定卡先关掉，再退回主界面，主界面上才退出应用 */
  useEffect(
    () =>
      onBackPress(() => {
        if (backConsumed()) return true
        if (screenRef.current === 'home') return false
        setScreen('home')
        return true
      }),
    []
  )

  const go = (next: Screen) => setScreen(next)
  const View = mod?.View
  /** 首页那一屏分左右三页：轨道横移。位移由 pageswap 直接写进轨道元素，拖动期间不重渲染 */
  const [homeTab, setHomeTab] = useState<HomeTab>(0)
  const track = useRef<HTMLDivElement>(null)
  const swap = usePageSwap(track, HOME_PAGE_COUNT, homeTab, (n) =>
    setHomeTab((n < 0 ? 0 : n > HOME_PAGE_COUNT - 1 ? HOME_PAGE_COUNT - 1 : n) as HomeTab)
  )

  return (
    <>
      <header className="topbar" data-tab={screen}>
        {mod ? (
          <>
            <button type="button" className="back" onClick={() => setScreen('home')}>
              ‹ 首页
            </button>
            <div className="crumb">{mod.name}</div>
            {mod.bar ? (
              <button type="button" className="bar-btn" onClick={() => setPanels((v) => !v)}>
                {mod.bar(panels)}
              </button>
            ) : null}
            <div className="today mono">
              今日 {app.dayToday.answered} 题 · {accuracy(app.dayToday)}%
            </div>
          </>
        ) : (
          <>
            <div className="brand">
              词力2048<small>{COUNT.total} 条 · {COUNT.units} 个词库</small>
            </div>
            <HomeTop onFirstPage={homeTab === 0} />
          </>
        )}
      </header>
      <main data-tab={screen}>
        {View ? (
          <div key={screen} className="page-in">
            <View app={app} go={go} panels={panels} />
          </div>
        ) : (
          <>
          <div className="home-swipe" {...swap}>
            <div className="home-viewport">
              <div ref={track} className="home-track" style={{ transform: trackTransform(homeTab) }}>
                {HOME_PAGES.map((p, i) => (
                  <div
                    key={p.cells.map((c) => c.id).join()}
                    className="home-page"
                    aria-hidden={i !== homeTab}
                  >
                    <HomeView app={app} go={go} page={p} />
                  </div>
                ))}
              </div>
            </div>
            <div className="page-dots">
              {HOME_PAGES.map((p, i) => (
                <button
                  key={p.cells.map((c) => c.id).join()}
                  type="button"
                  className="dot"
                  data-on={i === homeTab ? '1' : '0'}
                  aria-label={`首页第 ${i + 1} 页`}
                  onClick={() => setHomeTab(i as HomeTab)}
                />
              ))}
            </div>
          </div>
          </>
        )}
      </main>
    </>
  )
}
