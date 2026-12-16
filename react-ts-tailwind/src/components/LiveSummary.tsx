// 逐把計台的共用顯示：逐把列表、成績統計、誰付誰、規則摘要。
// 進行中畫面、本場結果、紀錄明細都用這裡的元件。

import { handLabel, positionLabel, type ReplayedHand } from '../lib/handReplay'
import { describeHand } from '../lib/handDraft'
import { amountColorClass, formatAmount } from '../lib/format'
import { HOUSE, type PlayerStat, type Settlement } from '../lib/liveResult'

/** 逐把列表，最新一把在上面；給 onOpen 時每一把可以點開 */
export function HandList({ hands, onOpen }: { hands: ReplayedHand[]; onOpen?: (index: number) => void }) {
  const raw = hands.map((h) => h.hand)
  return (
    <ol className="space-y-2">
      {hands
        .map((h, index) => ({ h, index }))
        .reverse()
        .map(({ h, index }) => (
          <li key={index}>
            <button
              type="button"
              disabled={!onOpen}
              aria-label={`${handLabel(raw, index)}：${describeHand(h.hand)}`}
              onClick={() => onOpen?.(index)}
              className="block w-full rounded-2xl border border-slate-800 bg-slate-900/60 p-3 text-left enabled:active:bg-slate-800"
            >
              <span className="flex justify-between text-xs text-slate-500">
                <span>
                  {handLabel(raw, index)}・第 {h.before.jiang} 將 {positionLabel(h.before.position, h.before.streak)}・莊{' '}
                  {h.hand.seats[h.before.dealerSeat]}
                </span>
                {h.houseFee > 0 && <span>東錢 {h.houseFee}</span>}
              </span>
              <span className="mt-0.5 block text-sm text-slate-200">{describeHand(h.hand)}</span>
              <span className="mt-1 grid grid-cols-4 gap-1 text-xs tabular-nums">
                {h.hand.seats.map((name, i) => (
                  <span key={i} className="truncate">
                    <span className="text-slate-500">{name} </span>
                    <span className={amountColorClass(h.amounts[i])}>{formatAmount(h.amounts[i])}</span>
                  </span>
                ))}
              </span>
            </button>
          </li>
        ))}
    </ol>
  )
}

const STAT_FIELDS: { key: 'selfDraws' | 'wins' | 'discards' | 'falseWins' | 'penalties'; label: string; tone: string }[] = [
  { key: 'selfDraws', label: '自摸', tone: 'text-emerald-400' },
  { key: 'wins', label: '胡牌', tone: 'text-emerald-400' },
  { key: 'discards', label: '放槍', tone: 'text-rose-400' },
  { key: 'falseWins', label: '詐胡', tone: 'text-rose-400' },
  { key: 'penalties', label: '罰台', tone: 'text-rose-400' },
]

/** 成績統計：排名、每人把數、自摸、胡牌、放槍（有人詐胡、罰台才顯示）；每項最多的人標顏色 */
export function StatsList({ stats }: { stats: PlayerStat[] }) {
  const fields = STAT_FIELDS.filter(
    (f) => (f.key !== 'falseWins' && f.key !== 'penalties') || stats.some((s) => s[f.key] > 0),
  )
  const max = Object.fromEntries(fields.map((f) => [f.key, Math.max(...stats.map((s) => s[f.key]))]))
  return (
    <ol aria-label="成績統計" className="space-y-2">
      {stats.map((s) => (
        <li key={s.name} aria-label={`第 ${s.rank} 名 ${s.name}`} className="rounded-2xl border border-slate-800 bg-slate-950/40 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="w-5 text-center font-semibold text-cyan-300">{s.rank}</span>
            <span className="min-w-0 flex-1 truncate font-semibold">{s.name}</span>
            <span className={`text-xl font-semibold tabular-nums ${amountColorClass(s.score)}`}>{formatAmount(s.score)}</span>
          </div>
          <div className={`mt-1.5 grid ${GRID_COLS[fields.length + 1]} gap-1 pl-8 text-xs text-slate-400 tabular-nums`}>
            <span>把數 {s.hands}</span>
            {fields.map((f) => (
              <span key={f.key} className={max[f.key] > 0 && s[f.key] === max[f.key] ? `font-semibold ${f.tone}` : ''}>
                {f.label} {s[f.key]}
              </span>
            ))}
          </div>
        </li>
      ))}
    </ol>
  )
}

/** 把數＋各項的欄數（Tailwind 要寫完整的 class 名稱） */
const GRID_COLS: Record<number, string> = { 4: 'grid-cols-4', 5: 'grid-cols-5', 6: 'grid-cols-6' }

/** 結算：誰付誰多少 */
export function SettleList({ transfers }: { transfers: Settlement[] }) {
  if (transfers.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-slate-800 p-4 text-center text-sm text-slate-500">
        沒有人需要付錢
      </p>
    )
  }
  return (
    <ul aria-label="結算" className="space-y-2">
      {transfers.map((t, i) => (
        <li
          key={i}
          aria-label={`${t.from} 付 ${t.to} ${t.amount}`}
          className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl border border-slate-800 bg-slate-950/40 px-4 py-3"
        >
          <span className="truncate text-center font-semibold">{t.from}</span>
          <span className="text-center">
            <span className="block font-semibold text-cyan-300 tabular-nums">{t.amount.toLocaleString()}</span>
            <span className="block text-slate-400">→</span>
          </span>
          <span className={`truncate text-center font-semibold ${t.to === HOUSE ? 'text-amber-300' : ''}`}>{t.to}</span>
        </li>
      ))}
    </ul>
  )
}
