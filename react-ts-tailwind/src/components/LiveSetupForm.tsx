import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import type { KnownPlayer, LiveGameInput, Venue } from '../types'
import { todayString } from '../lib/format'
import {
  buildLiveGameInput,
  loadLiveDefaults,
  saveLiveDefaults,
  seatPlayer,
  validateLiveSetup,
  type DraftSeats,
  type LiveRules,
  type LiveSetupDraft,
} from '../lib/liveSetup'
import { MahjongTable } from './MahjongTable'
import { PlayerPicker, SeatAdjustDialog } from './SeatDialogs'

type LiveSetupFormProps = {
  knownPlayers: KnownPlayer[]
  /** 場地名單，最近用過的在前 */
  venues: Venue[]
  busy?: boolean
  onSubmit: (input: LiveGameInput) => void
}

const inputBase =
  'h-12 w-full rounded-xl border bg-slate-950 px-3 text-base text-slate-100 placeholder:text-slate-600 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30'

const inputClass = (hasError: boolean) =>
  `${inputBase} ${hasError ? 'border-rose-500' : 'border-slate-700'}`

/** 全形數字轉半形，只留數字 */
const digitsOnly = (value: string) =>
  value.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, '')

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return <p className="mt-1 text-xs text-rose-400">{message}</p>
}

/** 兩個選項的切換，例：不計入／每將抽東 */
function Segmented<T extends string | boolean>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2">
      {options.map((o) => {
        const selected = o.value === value
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.value)}
            className={`h-11 rounded-xl border text-sm ${
              selected
                ? 'border-cyan-300 bg-cyan-400 font-medium text-slate-950'
                : 'border-slate-700 text-slate-300 active:bg-slate-800'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

function AmountInput({
  id,
  label,
  unit,
  value,
  error,
  onChange,
}: {
  id: string
  label: ReactNode
  unit: string
  value: string
  error?: string
  onChange: (value: string) => void
}) {
  return (
    <div className="min-w-0 flex-1">
      <label htmlFor={id} className="mb-1.5 block text-sm text-slate-400">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(digitsOnly(e.target.value))}
          className={`${inputClass(Boolean(error))} pr-9 text-right tabular-nums`}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-500">
          {unit}
        </span>
      </div>
      <FieldError message={error} />
    </div>
  )
}

function initialDraft(venues: Venue[]): LiveSetupDraft {
  return {
    date: todayString(),
    venue: venues.find((v) => v.lastUsedAt)?.name ?? '',
    ...loadLiveDefaults(),
  }
}

/** 第一步：規則 */
function RulesStep({
  draft,
  setDraft,
  venues,
  onNext,
}: {
  draft: LiveSetupDraft
  setDraft: (update: (d: LiveSetupDraft) => LiveSetupDraft) => void
  venues: Venue[]
  onNext: (rules: LiveRules) => void
}) {
  const [attempted, setAttempted] = useState(false)
  const validation = useMemo(() => validateLiveSetup(draft), [draft])
  const set = (patch: Partial<LiveSetupDraft>) => setDraft((d) => ({ ...d, ...patch }))
  /** 送出過、或欄位已經有內容時才顯示錯誤 */
  const visible = (message: string | undefined, value: string) =>
    attempted || value.trim() !== '' ? message : undefined
  const perJiang = draft.houseFeeMode === 'per_jiang'

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setAttempted(true)
    if (validation.rules) {
      saveLiveDefaults(draft)
      onNext(validation.rules)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <div>
        <label htmlFor="live-date" className="mb-1.5 block text-sm text-slate-400">
          日期
        </label>
        <input
          id="live-date"
          type="date"
          value={draft.date}
          onChange={(e) => set({ date: e.target.value })}
          className={inputClass(Boolean(attempted && validation.dateError))}
        />
        <FieldError message={attempted ? validation.dateError : undefined} />
      </div>

      <div>
        <label htmlFor="live-venue" className="mb-1.5 block text-sm text-slate-400">
          場地
        </label>
        <input
          id="live-venue"
          placeholder="點選下方場地，或輸入新場地"
          value={draft.venue}
          autoComplete="off"
          onChange={(e) => set({ venue: e.target.value })}
          className={inputClass(Boolean(visible(validation.venueError, draft.venue)))}
        />
        <FieldError message={visible(validation.venueError, draft.venue)} />
        {venues.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2" aria-label="場地名單">
            {venues.slice(0, 12).map((v) => {
              const selected = draft.venue.trim() === v.name
              return (
                <button
                  key={v.name}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => set({ venue: selected ? '' : v.name })}
                  className={`h-9 rounded-full border px-3.5 text-sm ${
                    selected
                      ? 'border-cyan-300 bg-cyan-400 font-medium text-slate-950'
                      : 'border-slate-700 text-slate-300 active:bg-slate-800'
                  }`}
                >
                  {v.name}
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className="flex gap-3">
        <AmountInput
          id="live-base"
          label="底"
          unit="元"
          value={draft.baseAmount}
          error={visible(validation.baseError, draft.baseAmount)}
          onChange={(baseAmount) => set({ baseAmount })}
        />
        <AmountInput
          id="live-tai"
          label="每台"
          unit="元"
          value={draft.taiAmount}
          error={visible(validation.taiError, draft.taiAmount)}
          onChange={(taiAmount) => set({ taiAmount })}
        />
      </div>

      <div className="space-y-2">
        <p className="text-sm text-slate-400">東錢</p>
        <Segmented
          label="東錢方式"
          value={draft.houseFeeMode}
          options={[
            { value: 'none', label: '不計入' },
            { value: 'per_jiang', label: '每將抽東' },
          ]}
          onChange={(houseFeeMode) => set({ houseFeeMode })}
        />
        {perJiang ? (
          <>
            <div className="flex gap-3">
              <AmountInput
                id="live-fee-amount"
                label="每次"
                unit="元"
                value={draft.houseFeeAmount}
                error={visible(validation.houseFeeAmountError, draft.houseFeeAmount)}
                onChange={(houseFeeAmount) => set({ houseFeeAmount })}
              />
              <AmountInput
                id="live-fee-times"
                label="每將"
                unit="次"
                value={draft.houseFeeTimes}
                error={visible(validation.houseFeeTimesError, draft.houseFeeTimes)}
                onChange={(houseFeeTimes) => set({ houseFeeTimes })}
              />
            </div>
            <p className="text-xs text-slate-500">
              每將前幾次自摸由自摸的人出，不夠的在記每一把時補東。東錢計入加總。
            </p>
          </>
        ) : (
          <p className="text-xs text-slate-500">結算時再填東錢，只做紀錄，不影響輸贏。</p>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-sm text-slate-400">一炮多響</p>
        <Segmented
          label="一炮多響"
          value={draft.allowMultiWin}
          options={[
            { value: false, label: '截胡' },
            { value: true, label: '允許多響' },
          ]}
          onChange={(allowMultiWin) => set({ allowMultiWin })}
        />
        <p className="text-xs text-slate-500">
          {draft.allowMultiWin ? '放槍時可以有兩、三位胡牌者，各付一次。' : '一把只有一位胡牌者。'}
        </p>
      </div>

      {attempted && validation.messages.length > 0 && (
        <ul
          role="alert"
          className="space-y-1 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-300"
        >
          {validation.messages.map((m) => (
            <li key={m}>・{m}</li>
          ))}
        </ul>
      )}

      <div className="sticky bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom,0px))] -mx-4 border-t border-slate-800 bg-slate-950/95 px-4 py-3 backdrop-blur">
        <button
          type="submit"
          className={`h-12 w-full rounded-xl font-semibold transition ${
            validation.rules ? 'bg-cyan-400 text-slate-950 active:bg-cyan-300' : 'bg-slate-800 text-slate-500'
          }`}
        >
          下一步：安排座位
        </button>
      </div>
    </form>
  )
}

/** 第二步：牌桌上點空位加入玩家，調整位置與起莊 */
function SeatsStep({
  rules,
  seats,
  setSeats,
  dealer,
  setDealer,
  knownPlayers,
  busy,
  onBack,
  onSubmit,
}: {
  rules: LiveRules
  seats: DraftSeats
  setSeats: (seats: DraftSeats) => void
  dealer: number
  setDealer: (seat: number) => void
  knownPlayers: KnownPlayer[]
  busy: boolean
  onBack: () => void
  onSubmit: (input: LiveGameInput) => void
}) {
  const [picking, setPicking] = useState<number | null>(null)
  const [adjusting, setAdjusting] = useState(false)
  const input = buildLiveGameInput(rules, seats, dealer)
  const seated = seats.filter((s): s is string => Boolean(s))
  const fee = rules.settings.houseFee

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onBack} className="h-10 rounded-xl px-2 text-sm text-slate-400 active:bg-slate-900">
          ‹ 修改規則
        </button>
        <button
          type="button"
          disabled={seated.length === 0}
          onClick={() => setAdjusting(true)}
          className="h-10 rounded-xl border border-slate-700 px-3 text-sm text-slate-200 active:bg-slate-800 disabled:text-slate-600"
        >
          調整位置
        </button>
      </div>

      <p className="text-center text-sm text-slate-400">
        點空位加入玩家。莊家是東，逆時針依序南、西、北。
      </p>

      <MahjongTable
        label="座位"
        seats={seats.map((name) => ({ name }))}
        dealerSeat={dealer}
        onSeatClick={setPicking}
        center={<span className="flex size-12 items-center justify-center rounded-xl bg-slate-700 text-2xl font-bold">東</span>}
      />

      <p className="text-center text-xs text-slate-500">
        底 {rules.settings.baseAmount}・每台 {rules.settings.taiAmount}・
        {fee.mode === 'per_jiang' ? `每將抽東 ${fee.times} 次、每次 ${fee.amount}` : '東錢不計入'}・
        {rules.settings.allowMultiWin ? '允許多響' : '截胡'}
      </p>

      <div className="sticky bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom,0px))] -mx-4 border-t border-slate-800 bg-slate-950/95 px-4 py-3 backdrop-blur">
        <button
          type="button"
          disabled={!input || busy}
          onClick={() => input && onSubmit(input)}
          className="h-12 w-full rounded-xl bg-cyan-400 font-semibold text-slate-950 transition active:bg-cyan-300 disabled:bg-slate-800 disabled:text-slate-500"
        >
          {busy ? '開局中…' : input ? '開始牌局' : `還差 ${4 - seated.length} 位玩家`}
        </button>
      </div>

      {picking !== null && (
        <PlayerPicker
          knownPlayers={knownPlayers}
          exclude={seated}
          onCancel={() => setPicking(null)}
          onPick={(name) => {
            const result = seatPlayer(seats, picking, name)
            if ('error' in result) return result.error
            setSeats(result.seats)
            setPicking(null)
            return null
          }}
        />
      )}
      {adjusting && (
        <SeatAdjustDialog
          seats={seats}
          dealerSeat={dealer}
          canSetDealer
          knownPlayers={knownPlayers}
          onCancel={() => setAdjusting(false)}
          onSave={(s, d) => {
            setSeats(s)
            setDealer(d)
            setAdjusting(false)
          }}
        />
      )}
    </div>
  )
}

/** 開新牌局：先設定規則，再到牌桌上安排座位 */
export function LiveSetupForm({ knownPlayers, venues, busy = false, onSubmit }: LiveSetupFormProps) {
  const [draft, setDraft] = useState<LiveSetupDraft>(() => initialDraft(venues))
  const [rules, setRules] = useState<LiveRules | null>(null)
  // 放在這裡：回去改規則時，已經坐好的人不會不見
  const [seats, setSeats] = useState<DraftSeats>([null, null, null, null])
  const [dealer, setDealer] = useState(0)

  return rules ? (
    <SeatsStep
      rules={rules}
      seats={seats}
      setSeats={setSeats}
      dealer={dealer}
      setDealer={setDealer}
      knownPlayers={knownPlayers}
      busy={busy}
      onBack={() => setRules(null)}
      onSubmit={onSubmit}
    />
  ) : (
    <RulesStep draft={draft} setDraft={setDraft} venues={venues} onNext={setRules} />
  )
}
