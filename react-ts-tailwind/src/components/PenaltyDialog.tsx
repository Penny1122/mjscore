import { useState } from 'react'
import type { LiveGameSettings, LiveHand } from '../types'
import { previewHand, type Seats } from '../lib/handDraft'
import { amountColorClass, formatAmount } from '../lib/format'
import { Sheet } from './SeatDialogs'

/** 罰台固定 1 台 */
export const PENALTY_TAI = 1

type PenaltyDialogProps = {
  settings: LiveGameSettings
  hands: LiveHand[]
  /** 0 起算；等於 hands.length 代表新增 */
  index: number
  seats: Seats
  busy: boolean
  onSave: (hand: LiveHand) => void
  onCancel: () => void
  /** 修改時才有 */
  onDelete?: () => void
  saveError?: string | null
}

/** 罰台（喊碰不碰）：選被罰的人與被喊碰的人，只算台數，不算一把 */
export function PenaltyDialog({
  settings,
  hands,
  index,
  seats,
  busy,
  onSave,
  onCancel,
  onDelete,
  saveError,
}: PenaltyDialogProps) {
  const existing = hands[index]?.result === 'penalty' ? hands[index] : null
  const [offender, setOffender] = useState<number | null>(existing?.loserSeat ?? null)
  const [victim, setVictim] = useState<number | null>(existing?.wins[0]?.seat ?? null)
  const [submitted, setSubmitted] = useState(false)

  const tai = existing?.wins[0]?.tai ?? PENALTY_TAI
  const hand: LiveHand | null =
    offender !== null && victim !== null
      ? { seats, result: 'penalty', wins: [{ seat: victim, tai }], loserSeat: offender, topUp: [0, 0, 0, 0] }
      : null
  const preview = hand ? previewHand(settings, hands, index, hand) : null
  const amount = tai * settings.taiAmount

  const pickOffender = (seat: number) => {
    setOffender(seat)
    if (victim === seat) setVictim(null)
  }

  return (
    <Sheet
      title={existing ? '修改罰台' : '罰台（喊碰不碰）'}
      footer={
        <div className="flex gap-2">
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              className="h-12 rounded-xl border border-rose-500/50 px-4 text-rose-300 active:bg-rose-500/10"
            >
              刪除
            </button>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="h-12 flex-1 rounded-xl border border-slate-700 text-slate-300 active:bg-slate-800"
          >
            取消
          </button>
          <button
            type="button"
            disabled={busy || preview?.ok !== true}
            onClick={() => {
              if (hand && preview?.ok) {
                setSubmitted(true)
                onSave(hand)
              }
            }}
            className="h-12 flex-[2] rounded-xl bg-cyan-400 font-semibold text-slate-950 active:bg-cyan-300 disabled:bg-slate-800 disabled:text-slate-500"
          >
            {busy ? '存檔中…' : '確定'}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <SeatChoice
          label="喊碰不碰的人"
          seats={seats}
          selected={offender}
          tone="rose"
          onSelect={pickOffender}
        />
        <SeatChoice
          label="被喊碰的人"
          seats={seats}
          selected={victim}
          disabled={offender}
          tone="cyan"
          onSelect={setVictim}
        />

        <p className="rounded-xl bg-slate-950/60 p-3 text-sm text-slate-300" data-testid="penalty-formula">
          罰 {tai} 台 × 每台 {settings.taiAmount} ＝ {amount}
        </p>

        {preview?.ok && (
          <div className="grid grid-cols-4 gap-1 text-center text-sm tabular-nums" aria-label="罰台金額">
            {seats.map((name, i) => (
              <span key={i} className="truncate">
                <span className="block text-xs text-slate-500">{name}</span>
                <span className={amountColorClass(preview.replayed.amounts[i])}>
                  {formatAmount(preview.replayed.amounts[i])}
                </span>
              </span>
            ))}
          </div>
        )}
        {preview && !preview.ok && (
          <p role="alert" className="text-sm text-rose-400">
            {preview.message}
          </p>
        )}
        {submitted && saveError && (
          <p role="alert" className="text-sm text-rose-400">
            {saveError}
          </p>
        )}
      </div>
    </Sheet>
  )
}

function SeatChoice({
  label,
  seats,
  selected,
  disabled = null,
  tone,
  onSelect,
}: {
  label: string
  seats: Seats
  selected: number | null
  /** 不能選的座位（已是被罰的人） */
  disabled?: number | null
  tone: 'rose' | 'cyan'
  onSelect: (seat: number) => void
}) {
  const on = tone === 'rose' ? 'border-rose-400 bg-rose-500 text-white' : 'border-cyan-400 bg-cyan-400 text-slate-950'
  return (
    <div>
      <p className="mb-1.5 text-sm text-slate-400">{label}</p>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-4 gap-2">
        {seats.map((name, seat) => (
          <button
            key={seat}
            type="button"
            role="radio"
            aria-checked={selected === seat}
            aria-label={name}
            disabled={disabled === seat}
            onClick={() => onSelect(seat)}
            className={`h-11 truncate rounded-xl border px-1 text-sm font-medium disabled:opacity-30 ${
              selected === seat ? on : 'border-slate-700 text-slate-200 active:bg-slate-800'
            }`}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}
