import { useMemo, useState, type ReactNode } from 'react'
import type { HandResultType, LiveGameSettings, LiveHand } from '../types'
import { amountColorClass, formatAmount } from '../lib/format'
import { dealerBonusTai, handLabel, type TableState } from '../lib/handReplay'
import {
  defaultTai,
  handFromDraft,
  pickWinner,
  previewHand,
  setLoser,
  setResult,
  toggleWinner,
  type HandDraft,
  type Seats,
} from '../lib/handDraft'
import { Sheet } from './SeatDialogs'

type ScoreDialogProps = {
  settings: LiveGameSettings
  hands: LiveHand[]
  /** 0 起算；等於 hands.length 代表記新的一把 */
  index: number
  seats: Seats
  /** 這一把開打前的狀態 */
  before: TableState
  initial: HandDraft
  busy: boolean
  onSave: (hand: LiveHand) => void
  onCancel: () => void
  onDelete?: () => void
  /** 存檔失敗的訊息（頁面上方的錯誤會被對話框蓋住，所以這裡也顯示） */
  saveError?: string | null
}

const METHODS: { value: HandResultType; label: string }[] = [
  { value: 'discard', label: '胡牌' },
  { value: 'self_draw', label: '自摸' },
  { value: 'false_win', label: '詐胡' },
]

const digitsOnly = (value: string) =>
  value.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, '')

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[4.5rem_1fr] items-center gap-3">
      <span className="text-sm text-slate-400">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/** 連在一起的選項，例：胡牌｜自摸｜詐胡 */
function Segments({
  label,
  options,
  selected,
  onSelect,
  tone = 'cyan',
}: {
  label: string
  options: { value: number | string; label: ReactNode; name: string }[]
  selected: (value: number | string) => boolean
  onSelect: (value: number | string) => void
  tone?: 'cyan' | 'rose'
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex overflow-hidden rounded-xl border border-slate-700">
      {options.map((o, i) => {
        const on = selected(o.value)
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.name}
            onClick={() => onSelect(o.value)}
            className={`h-11 min-w-0 flex-1 truncate px-1 text-sm ${i > 0 ? 'border-l border-slate-700' : ''} ${
              on
                ? tone === 'cyan'
                  ? 'bg-cyan-400 font-semibold text-slate-950'
                  : 'bg-rose-500 font-semibold text-white'
                : 'text-slate-200 active:bg-slate-800'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** 台數：－ 數字 ＋ */
function TaiStepper({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const n = Number(value || 0)
  const btn = 'size-11 shrink-0 rounded-xl border border-slate-700 text-xl text-slate-200 active:bg-slate-800 disabled:text-slate-600'
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label={`${label}減一台`} disabled={n <= 0} onClick={() => onChange(String(n - 1))} className={btn}>
        −
      </button>
      <input
        aria-label={label}
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => onChange(digitsOnly(e.target.value))}
        className="h-11 w-16 min-w-0 rounded-xl border border-cyan-400/60 bg-slate-950 text-center text-xl font-semibold tabular-nums outline-none focus:border-cyan-400"
      />
      <button type="button" aria-label={`${label}加一台`} onClick={() => onChange(String(n + 1))} className={btn}>
        ＋
      </button>
      <span className="text-sm text-slate-500">台</span>
    </div>
  )
}

/** 計算分數：點牌桌上胡牌的人打開；修改一把也用這個 */
export function ScoreDialog({
  settings,
  hands,
  index,
  seats,
  before,
  initial,
  busy,
  onSave,
  onCancel,
  onDelete,
  saveError,
}: ScoreDialogProps) {
  const [draft, setDraft] = useState<HandDraft>(initial)
  const [attempted, setAttempted] = useState(false)
  /** 按過確定並送出，之後才顯示存檔失敗的訊息 */
  const [submitted, setSubmitted] = useState(false)
  const [addingWinner, setAddingWinner] = useState(false)
  const perJiang = settings.houseFee.mode === 'per_jiang'
  const [showTopUp, setShowTopUp] = useState(() => initial.topUp.some((v) => v.trim() !== ''))
  const editing = index < hands.length

  const built = useMemo(() => handFromDraft(draft, seats), [draft, seats])
  const preview = useMemo(
    () => ('hand' in built ? previewHand(settings, hands, index, built.hand) : null),
    [built, settings, hands, index],
  )
  const error = 'error' in built ? built.error : preview && !preview.ok ? preview.message : null

  const dealer = before.dealerSeat
  const nameOf = (seat: number) => `${seats[seat]}${seat === dealer ? '（莊）' : ''}`
  const isFalse = draft.result === 'false_win'
  const multiAllowed = draft.result === 'discard' && settings.allowMultiWin
  const candidates = [0, 1, 2, 3].filter((s) => !draft.winners.includes(s) && s !== draft.loserSeat)
  const loserOptions = [0, 1, 2, 3].filter((s) => !draft.winners.includes(s))

  const setTai = (seat: number, value: string) =>
    setDraft((d) => {
      const tais = [...d.tais] as HandDraft['tais']
      tais[seat] = value
      return { ...d, tais }
    })
  const chooseWinner = (seat: number) => {
    setDraft((d) => pickWinner(d, seat, multiAllowed ? 'add' : 'replace', defaultTai(seat, dealer, before.streak)))
    setAddingWinner(false)
  }

  // 算式：只有一位胡牌（或詐胡）時顯示
  const single = draft.winners.length === 1 ? draft.winners[0] : null
  const tai = single !== null ? Number(draft.tais[single] || 0) : 0
  const pay = settings.baseAmount + tai * settings.taiAmount
  const bonus =
    (draft.result === 'self_draw' || isFalse) && single !== null && single !== dealer
      ? dealerBonusTai(before.streak) * settings.taiAmount
      : 0

  const save = () => {
    setAttempted(true)
    if (busy || preview?.ok !== true || !('hand' in built)) return
    setSubmitted(true)
    onSave(built.hand)
  }

  return (
    <Sheet
      title={editing ? `修改${handLabel(hands, index)}` : '計算分數'}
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
            disabled={busy}
            onClick={save}
            className={`h-12 flex-[2] rounded-xl font-semibold transition disabled:opacity-60 ${
              preview?.ok ? 'bg-cyan-400 text-slate-950 active:bg-cyan-300' : 'bg-slate-800 text-slate-500'
            }`}
          >
            {busy ? '存檔中…' : '確定'}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <Row label={isFalse ? '詐胡玩家' : '胡牌玩家'}>
          <div className="flex flex-wrap items-center gap-2">
            {draft.winners.map((seat) => (
              <span
                key={seat}
                className="flex h-11 items-center gap-1 rounded-xl bg-cyan-400 px-3 font-semibold text-slate-950"
              >
                {nameOf(seat)}
                {draft.winners.length > 1 && (
                  <button
                    type="button"
                    aria-label={`移除胡牌者 ${seats[seat]}`}
                    onClick={() => setDraft((d) => toggleWinner(d, seat, settings.allowMultiWin))}
                    className="ml-1 text-slate-700"
                  >
                    ✕
                  </button>
                )}
              </span>
            ))}
            {multiAllowed && draft.winners.length < 3 && candidates.length > 0 && (
              <button
                type="button"
                onClick={() => setAddingWinner((v) => !v)}
                className="h-11 rounded-xl border border-dashed border-cyan-500/60 px-3 text-sm text-cyan-300"
              >
                ＋ {draft.winners.length === 1 ? '雙響' : '三響'}
              </button>
            )}
            {!multiAllowed && draft.winners.length === 1 && (
              <button
                type="button"
                onClick={() => setAddingWinner((v) => !v)}
                className="h-11 rounded-xl px-2 text-sm text-slate-400"
              >
                換人
              </button>
            )}
          </div>
          {addingWinner && (
            <div className="mt-2 flex flex-wrap gap-2" aria-label="選擇胡牌者">
              {(multiAllowed ? candidates : [0, 1, 2, 3].filter((s) => !draft.winners.includes(s))).map((seat) => (
                <button
                  key={seat}
                  type="button"
                  onClick={() => chooseWinner(seat)}
                  className="h-10 rounded-xl border border-slate-600 px-3 text-sm text-slate-200 active:bg-slate-800"
                >
                  {nameOf(seat)}
                </button>
              ))}
            </div>
          )}
        </Row>

        <Row label={isFalse ? '方式' : '胡牌方式'}>
          <Segments
            label="胡牌方式"
            options={METHODS.map((m) => ({ value: m.value, label: m.label, name: m.label }))}
            selected={(v) => draft.result === v}
            onSelect={(v) => setDraft((d) => setResult(d, v as HandResultType))}
          />
        </Row>

        {draft.result === 'discard' && (
          <Row label="放槍人">
            <Segments
              label="放槍人"
              tone="rose"
              options={loserOptions.map((s) => ({ value: s, label: nameOf(s), name: seats[s] }))}
              selected={(v) => draft.loserSeat === v}
              onSelect={(v) => setDraft((d) => setLoser(d, v as number))}
            />
          </Row>
        )}

        {draft.winners.map((seat) => (
          <Row key={seat} label={isFalse ? '賠幾台' : draft.winners.length > 1 ? `${seats[seat]}` : '台數'}>
            <TaiStepper
              label={`${seats[seat]}的台數`}
              value={draft.tais[seat]}
              onChange={(v) => setTai(seat, v)}
            />
          </Row>
        ))}
        {!isFalse && draft.winners.includes(dealer) && (
          <p className="-mt-2 text-xs text-slate-500">
            莊家胡牌，台數含莊台（至少 {dealerBonusTai(before.streak)} 台）
          </p>
        )}

        {perJiang && (
          <Row label="東錢">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-slate-300">
                本將已累積 <span className="text-amber-300">{before.houseFeeCount}</span> / {settings.houseFee.mode === 'per_jiang' && settings.houseFee.times} 次
              </span>
              {!showTopUp && (
                <button type="button" onClick={() => setShowTopUp(true)} className="text-sm text-cyan-300">
                  ＋ 補東
                </button>
              )}
            </div>
            {showTopUp && (
              <div className="mt-2 grid grid-cols-4 gap-2">
                {seats.map((name, i) => (
                  <input
                    key={i}
                    aria-label={`${name}補東`}
                    placeholder={name}
                    inputMode="numeric"
                    autoComplete="off"
                    value={draft.topUp[i]}
                    onChange={(e) => {
                      const value = digitsOnly(e.target.value)
                      setDraft((d) => {
                        const topUp = [...d.topUp] as HandDraft['topUp']
                        topUp[i] = value
                        return { ...d, topUp }
                      })
                    }}
                    className="h-10 min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-2 text-right text-base tabular-nums outline-none placeholder:text-left placeholder:text-xs placeholder:text-slate-600 focus:border-cyan-400"
                  />
                ))}
              </div>
            )}
          </Row>
        )}

        <div className="border-t border-slate-800 pt-3">
          {single !== null && (
            <p className="text-center text-sm text-slate-300" data-testid="score-formula">
              {isFalse ? '每家' : draft.result === 'self_draw' ? '每家付' : '放槍付'}　底 {settings.baseAmount} ＋ 台{' '}
              {tai * settings.taiAmount}
              {bonus > 0 && <span className="text-slate-400">（莊家另加莊 {bonus}）</span>} ＝ {pay}
            </p>
          )}
          {preview?.ok && (
            <div aria-label="這一把金額" className="mt-2 flex flex-wrap justify-center gap-2">
              {seats.map((name, i) =>
                preview.replayed.amounts[i] === 0 ? null : (
                  <div key={i} className="min-w-16 rounded-xl border border-slate-700 px-3 py-1 text-center">
                    <p className="truncate text-xs text-slate-400">{name}</p>
                    <p className={`font-semibold tabular-nums ${amountColorClass(preview.replayed.amounts[i])}`}>
                      {formatAmount(preview.replayed.amounts[i])}
                    </p>
                  </div>
                ),
              )}
              {preview.replayed.houseFee > 0 && (
                <div className="min-w-16 rounded-xl border border-amber-500/40 px-3 py-1 text-center">
                  <p className="text-xs text-amber-300">東錢</p>
                  <p className="font-semibold tabular-nums text-amber-100">{preview.replayed.houseFee}</p>
                </div>
              )}
            </div>
          )}
          {!error && submitted && saveError && !busy && (
            <p role="alert" className="mt-2 text-center text-sm text-rose-400">
              存檔失敗：{saveError}
            </p>
          )}
          {error && (attempted || preview !== null) && (
            <p role="alert" className="mt-2 text-center text-sm text-rose-400">
              {error}
            </p>
          )}
        </div>
      </div>
    </Sheet>
  )
}
