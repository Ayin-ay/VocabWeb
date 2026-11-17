import { useEffect, useRef, useState } from 'react'
import { CompositionView } from './views/CompositionView'
import { DepositView } from './views/DepositView'
import { ReportView } from './views/ReportView'
import { SettingsView } from './views/SettingsView'
import { SprintView } from './views/SprintView'
import { WordbookView } from './views/WordbookView'
import { useAppState } from './state'
import { COUNT } from './lib/lexicon'
import { CORPUS_TOTAL } from './lib/composition'
import { backConsumed } from './lib/backstack'
import { onBackPress } from './lib/appshell'

export default function App() {
  const app = useAppState()
  const [tab, setTab] = useState<'sprint' | 'wordbook' | 'deposit' | 'composition' | 'settings' | 'report'>('sprint')
  const tabRef = useRef(tab)
  tabRef.current = tab

  /** APK 里按返回：判定卡先关掉，再退回冲刺页，冲刺页上才退出应用 */
  useEffect(
    () =>
      onBackPress(() => {
        if (backConsumed()) return true
        if (tabRef.current === 'sprint') return false
        setTab('sprint')
        return true
      }),
    []
  )

  return (
    <>
      <header className="topbar" data-tab={tab}>
        <div className="brand">
          词力2048<small>{COUNT.total} 条 · {COUNT.units} 个词库</small>
        </div>
        <nav className="tabs">
          <button type="button" data-on={tab === 'report' ? '1' : '0'} onClick={() => setTab('report')}>
            战绩
          </button>
          <button type="button" data-on={tab === 'sprint' ? '1' : '0'} onClick={() => setTab('sprint')}>
            冲刺
          </button>
          <button type="button" data-on={tab === 'wordbook' ? '1' : '0'} onClick={() => setTab('wordbook')}>
            单词本
          </button>
          <button type="button" data-on={tab === 'deposit' ? '1' : '0'} onClick={() => setTab('deposit')}>
            {app.deposit ? `沉淀 ${app.deposit.queue.length}` : '沉淀'}
          </button>
          <button type="button" data-on={tab === 'composition' ? '1' : '0'} onClick={() => setTab('composition')}>
            作文 {CORPUS_TOTAL}
          </button>
          <button type="button" data-on={tab === 'settings' ? '1' : '0'} onClick={() => setTab('settings')}>
            设置
          </button>
        </nav>
      </header>
      <main data-tab={tab}>
        {tab === 'report' ? (
          <ReportView app={app} onNick={() => setTab('settings')} />
        ) : tab === 'settings' ? (
          <SettingsView app={app} />
        ) : tab === 'deposit' ? (
          <DepositView app={app} />
        ) : tab === 'composition' ? (
          <CompositionView />
        ) : tab === 'wordbook' ? (
          <WordbookView app={app} />
        ) : (
          <SprintView app={app} />
        )}
      </main>
    </>
  )
}
