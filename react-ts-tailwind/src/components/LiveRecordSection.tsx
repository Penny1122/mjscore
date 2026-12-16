import { useEffect, useState } from 'react'
import type { GameRecord, LiveGame } from '../types'
import { countHands, replayHands } from '../lib/handReplay'
import { playerStats, rulesSummary, settle } from '../lib/liveResult'
import { HandList, SettleList, StatsList } from './LiveSummary'

type Tab = 'hands' | 'stats' | 'settle'

const TABS: { value: Tab; label: string }[] = [
  { value: 'hands', label: '逐把' },
  { value: 'stats', label: '成績統計' },
  { value: 'settle', label: '結算' },
]

/** 紀錄是逐把計台結算產生的，就在明細下方顯示逐把明細；手動新增的紀錄不顯示 */
export function LiveRecordSection({
  record,
  loadLiveGame,
}: {
  record: GameRecord
  loadLiveGame: (recordId: string) => Promise<LiveGame | null>
}) {
  const [game, setGame] = useState<{ recordId: string; game: LiveGame | null } | null>(null)
  const [tab, setTab] = useState<Tab>('hands')

  useEffect(() => {
    let alive = true
    // 讀不到時當作沒有逐把明細，不影響紀錄本身
    loadLiveGame(record.id).then(
      (g) => alive && setGame({ recordId: record.id, game: g }),
      () => alive && setGame({ recordId: record.id, game: null }),
    )
    return () => {
      alive = false
    }
  }, [record.id, loadLiveGame])

  const live = game?.recordId === record.id ? game.game : null
  if (!live) return null
  const replay = replayHands(live.settings, live.hands)
  if (!replay.ok) return null

  const stats = playerStats(replay)
  const perJiang = live.settings.houseFee.mode === 'per_jiang'
  const transfers = settle(stats, perJiang ? replay.houseFeeTotal : 0)
  // 結算後紀錄被手動改過，分數就和逐把算的不同
  const recorded = new Map(record.players.map((p) => [p.name, p.score]))
  const edited =
    recorded.size !== replay.totals.length || replay.totals.some((t) => recorded.get(t.name) !== t.score)

  return (
    <section aria-label="逐把明細" className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div>
        <h2 className="font-semibold text-slate-100">逐把明細</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          共 {countHands(live.hands)} 把・{rulesSummary(live.settings)}
        </p>
        {edited && (
          <p role="note" className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            這筆紀錄在結束牌局後修改過，下面是當時逐把計算的結果。
          </p>
        )}
      </div>
      <div role="tablist" aria-label="逐把明細" className="flex overflow-hidden rounded-xl border border-slate-700">
        {TABS.map((t, i) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => setTab(t.value)}
            className={`h-10 flex-1 text-sm ${i > 0 ? 'border-l border-slate-700' : ''} ${
              tab === t.value ? 'bg-cyan-400 font-semibold text-slate-950' : 'text-slate-300 active:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'hands' && <HandList hands={replay.hands} />}
      {tab === 'stats' && <StatsList stats={stats} />}
      {tab === 'settle' && <SettleList transfers={transfers} />}
    </section>
  )
}
