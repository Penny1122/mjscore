import { useState } from 'react'
import type { LiveGameSettings } from '../types'
import { countHands, type ReplayResult } from '../lib/handReplay'
import { amountColorClass, formatAmount } from '../lib/format'
import { HOUSE, playerStats, settle, validateFinish, type FinishInput } from '../lib/liveResult'
import { SettleList, StatsList } from './LiveSummary'
import { Sheet } from './SeatDialogs'

type ResultDialogProps = {
  settings: LiveGameSettings
  replay: Extract<ReplayResult, { ok: true }>
  canEdit: boolean
  busy: boolean
  onClose: () => void
  onFinish: (input: FinishInput) => void
  /** 存檔失敗的訊息 */
  saveError?: string | null
  /** 一打開就是「結束牌局」 */
  initialFinishing?: boolean
}

type Tab = 'stats' | 'settle'

/** 本場結果：成績統計、結算（誰付誰），可結束牌局產生紀錄 */
export function ResultDialog({ settings, replay, canEdit, busy, onClose, onFinish, saveError, initialFinishing = false }: ResultDialogProps) {
  const [tab, setTab] = useState<Tab>('stats')
  const [finishing, setFinishing] = useState(initialFinishing)
  const stats = playerStats(replay)
  const perJiang = settings.houseFee.mode === 'per_jiang'
  const transfers = settle(stats, perJiang ? replay.houseFeeTotal : 0)
  const [rounds, setRounds] = useState(() => stats.map((s) => ({ name: s.name, value: String(s.suggestedRounds) })))
  const [houseFee, setHouseFee] = useState('')
  const [attempted, setAttempted] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const checked = validateFinish(rounds, houseFee, !perJiang)

  if (finishing) {
    const errors = attempted && 'errors' in checked ? checked.errors : {}
    return (
      <Sheet
        title="結束牌局"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setFinishing(false)}
              className="h-12 flex-1 rounded-xl border border-slate-700 text-slate-300 active:bg-slate-800"
            >
              返回
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setAttempted(true)
                if ('input' in checked) {
                  setSubmitted(true)
                  onFinish(checked.input)
                }
              }}
              className="h-12 flex-[2] rounded-xl bg-cyan-400 font-semibold text-slate-950 active:bg-cyan-300 disabled:opacity-60"
            >
              {busy ? '存檔中…' : '存成紀錄'}
            </button>
          </div>
        }
      >
        <p className="mb-3 text-sm text-slate-400">
          存檔後產生一筆紀錄，這場牌局就不能再記。將數已預填上桌期間打完的將數（至少 1），可以修改。
        </p>
        <ul className="space-y-2">
          {stats.map((s, i) => (
            <li key={s.name} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate">{s.name}</span>
              <span className={`w-20 text-right tabular-nums ${amountColorClass(s.score)}`}>{formatAmount(s.score)}</span>
              <input
                aria-label={`${s.name}的將數`}
                inputMode="numeric"
                autoComplete="off"
                value={rounds[i].value}
                onFocus={(e) => e.target.select()}
                onChange={(e) =>
                  setRounds((rs) => rs.map((r, j) => (j === i ? { ...r, value: e.target.value.replace(/\D/g, '') } : r)))
                }
                className={`h-11 w-16 rounded-xl border bg-slate-950 text-center text-base tabular-nums outline-none focus:border-cyan-400 ${
                  errors[s.name] ? 'border-rose-500' : 'border-slate-700'
                }`}
              />
              <span className="text-sm text-slate-500">將</span>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex items-center gap-3 border-t border-slate-800 pt-3">
          <span className="flex-1 text-sm text-slate-300">東錢</span>
          {perJiang ? (
            <span className="text-sm text-amber-200">共 {replay.houseFeeTotal}（計入加總）</span>
          ) : (
            <>
              <input
                aria-label="東錢金額"
                placeholder="不填"
                inputMode="numeric"
                autoComplete="off"
                value={houseFee}
                onChange={(e) => setHouseFee(e.target.value.replace(/\D/g, ''))}
                className={`h-11 w-24 rounded-xl border bg-slate-950 px-3 text-right text-base tabular-nums outline-none placeholder:text-slate-600 focus:border-cyan-400 ${
                  errors[HOUSE] ? 'border-rose-500' : 'border-slate-700'
                }`}
              />
              <span className="text-sm text-slate-500">只記錄</span>
            </>
          )}
        </div>
        {submitted && saveError && !busy && 'input' in checked && (
          <p role="alert" className="mt-3 text-sm text-rose-400">
            存檔失敗：{saveError}
          </p>
        )}
        {attempted && 'message' in checked && (
          <p role="alert" className="mt-3 text-sm text-rose-400">
            {checked.message}
          </p>
        )}
      </Sheet>
    )
  }

  const tabClass = (t: Tab) =>
    `h-11 flex-1 border-b-2 text-sm ${tab === t ? 'border-cyan-400 font-semibold text-cyan-300' : 'border-transparent text-slate-400'}`

  return (
    <Sheet
      title="本場結果"
      footer={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-12 flex-1 rounded-xl border border-slate-700 text-slate-300 active:bg-slate-800"
          >
            關閉
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setFinishing(true)}
              className="h-12 flex-1 rounded-xl border border-cyan-500/60 font-semibold text-cyan-300 active:bg-cyan-500/10"
            >
              結束牌局…
            </button>
          )}
        </div>
      }
    >
      <div role="tablist" aria-label="本場結果" className="-mx-4 -mt-4 mb-4 flex border-b border-slate-800">
        <button type="button" role="tab" aria-selected={tab === 'stats'} onClick={() => setTab('stats')} className={tabClass('stats')}>
          成績統計
        </button>
        <button type="button" role="tab" aria-selected={tab === 'settle'} onClick={() => setTab('settle')} className={tabClass('settle')}>
          結算
        </button>
      </div>

      {tab === 'stats' ? (
        <>
          <p className="mb-2 text-center text-sm text-slate-400">目前排名・共 {countHands(replay.hands.map((h) => h.hand))} 把</p>
          <StatsList stats={stats} />
        </>
      ) : (
        <SettleList transfers={transfers} />
      )}
    </Sheet>
  )
}
