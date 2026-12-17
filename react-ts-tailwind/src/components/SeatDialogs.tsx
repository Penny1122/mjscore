import { useState, type ReactNode } from 'react'
import type { KnownPlayer } from '../types'
import { MahjongTable } from './MahjongTable'
import { PlayerAvatar } from './PlayerAvatar'
import { AvatarPicker } from './AvatarPicker'
import { useRememberAvatar } from '../lib/avatarContext'
import { seatPlayer, swapSeats, type DraftSeats } from '../lib/liveSetup'

/** 從下方升起的對話框 */
export function Sheet({ title, children, footer }: { title: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[92dvh] w-full max-w-md flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
      >
        <h2 className="border-b border-slate-800 px-5 py-4 text-center text-lg font-semibold">{title}</h2>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
        <div className="border-t border-slate-800 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>
      </div>
    </div>
  )
}

type PlayerPickerProps = {
  title?: string
  knownPlayers: KnownPlayer[]
  /** 已在桌上的人，不列出 */
  exclude: string[]
  /** 回傳錯誤訊息；沒問題回傳 null */
  onPick: (name: string) => string | null
  onCancel: () => void
}

/** 請選擇玩家：從牌咖名單點選，或新增一位 */
export function PlayerPicker({ title = '請選擇玩家', knownPlayers, exclude, onPick, onCancel }: PlayerPickerProps) {
  const list = knownPlayers.filter((k) => !exclude.includes(k.name))
  const [selected, setSelected] = useState<string | null>(null)
  const [adding, setAdding] = useState(list.length === 0)
  const [newName, setNewName] = useState('')
  const [newAvatar, setNewAvatar] = useState<string | null>(null)
  const [choosingAvatar, setChoosingAvatar] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rememberAvatar = useRememberAvatar()

  const confirm = () => {
    const name = adding ? newName : selected
    if (!name?.trim()) {
      setError(adding ? '請填名字' : '請選一位玩家')
      return
    }
    const message = onPick(name)
    // 新玩家的頭像等名單有這個人之後才存；選了名單上已有的名字就不記
    if (!message && adding && newAvatar && !knownPlayers.some((k) => k.name === name.trim()))
      rememberAvatar(name.trim(), newAvatar)
    setError(message)
  }

  return (
    <>
    <Sheet
      title={title}
      footer={
        <div className="space-y-2">
          {error && (
            <p role="alert" className="text-center text-sm text-rose-400">
              {error}
            </p>
          )}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="h-12 rounded-xl border border-slate-700 text-slate-300 active:bg-slate-800"
            >
              取消
            </button>
            <button
              type="button"
              onClick={confirm}
              className="col-span-2 h-12 rounded-xl bg-cyan-400 font-semibold text-slate-950 active:bg-cyan-300"
            >
              確認
            </button>
          </div>
        </div>
      }
    >
      <div role="radiogroup" aria-label="牌咖名單" className="space-y-2">
        {list.map((k) => {
          const on = !adding && selected === k.name
          return (
            <button
              key={k.name}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                setAdding(false)
                setSelected(k.name)
                setError(null)
              }}
              className={`flex h-14 w-full items-center justify-between rounded-xl border px-4 text-left text-base ${
                on ? 'border-cyan-400 bg-cyan-400/15 text-slate-100' : 'border-slate-700 text-slate-200 active:bg-slate-800'
              }`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <PlayerAvatar name={k.name} avatar={k.avatar ?? null} size="size-9" />
                <span className="truncate">{k.name}</span>
              </span>
              {on && <span className="text-cyan-300">✓</span>}
            </button>
          )
        })}
        {list.length === 0 && !adding && <p className="text-center text-sm text-slate-500">名單裡的人都已經在桌上</p>}
      </div>
      {adding ? (
        <div className="mt-3 flex gap-2">
        <button
          type="button"
          aria-label="選擇新玩家的頭像"
          onClick={() => setChoosingAvatar(true)}
          className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-600 active:bg-slate-800"
        >
          {newAvatar ? (
            <PlayerAvatar name={newName || '?'} avatar={newAvatar} size="size-9" />
          ) : (
            <span className="text-xs leading-4 text-slate-400">選<br />頭像</span>
          )}
        </button>
        <input
          aria-label="新玩家名字"
          placeholder="輸入新玩家名字"
          autoComplete="off"
          autoFocus
          value={newName}
          onChange={(e) => {
            setNewName(e.target.value)
            setError(null)
          }}
          onKeyDown={(e) => e.key === 'Enter' && confirm()}
          className="h-12 min-w-0 flex-1 rounded-xl border border-cyan-400 bg-slate-950 px-3 text-base outline-none"
        />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setAdding(true)
            setError(null)
          }}
          className="mt-3 h-12 w-full rounded-xl border border-dashed border-slate-600 text-slate-300 active:bg-slate-800"
        >
          ＋ 新增玩家
        </button>
      )}
    </Sheet>
    {choosingAvatar && (
      <AvatarPicker
        name={newName.trim() || undefined}
        value={newAvatar}
        onCancel={() => setChoosingAvatar(false)}
        onConfirm={(avatar) => {
          setNewAvatar(avatar)
          setChoosingAvatar(false)
        }}
      />
    )}
    </>
  )
}

type SeatAdjustDialogProps = {
  seats: DraftSeats
  dealerSeat: number
  /** 開打前才能設為莊家 */
  canSetDealer: boolean
  knownPlayers: KnownPlayer[]
  /** 說明何時生效，例：「從下一把生效」 */
  note?: string
  onSave: (seats: DraftSeats, dealerSeat: number) => void
  onCancel: () => void
}

/** 調整位置：點一位玩家後可設為莊家、交換座位、更換玩家 */
export function SeatAdjustDialog({
  seats: initialSeats,
  dealerSeat: initialDealer,
  canSetDealer,
  knownPlayers,
  note,
  onSave,
  onCancel,
}: SeatAdjustDialogProps) {
  const [seats, setSeats] = useState(initialSeats)
  const [dealer, setDealer] = useState(initialDealer)
  const [selected, setSelected] = useState<number | null>(null)
  const [swapping, setSwapping] = useState(false)
  const [picking, setPicking] = useState(false)

  const changed = dealer !== initialDealer || seats.some((s, i) => s !== initialSeats[i])

  const clickSeat = (seat: number) => {
    if (swapping && selected !== null && seat !== selected) {
      setSeats((s) => swapSeats(s, selected, seat))
      setSwapping(false)
      setSelected(null)
      return
    }
    setSwapping(false)
    setSelected(seat === selected ? null : seat)
  }

  const actionClass = 'h-10 rounded-lg px-2 text-sm font-medium text-cyan-300 active:bg-slate-800 disabled:text-slate-600'

  return (
    <>
      <Sheet
        title="調整位置"
        footer={
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="h-12 rounded-xl border border-slate-700 text-slate-300 active:bg-slate-800"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!changed}
              onClick={() => onSave(seats, dealer)}
              className="col-span-2 h-12 rounded-xl bg-cyan-400 font-semibold text-slate-950 active:bg-cyan-300 disabled:bg-slate-800 disabled:text-slate-500"
            >
              儲存變更
            </button>
          </div>
        }
      >
        <MahjongTable
          label="調整位置"
          seats={seats.map((name, i) => ({
            name,
            selected: i === selected,
            swapTarget: swapping && selected !== null && i !== selected,
          }))}
          dealerSeat={dealer}
          onSeatClick={clickSeat}
        />
        <div className="mt-4 rounded-xl border border-slate-700 p-3 text-center" aria-live="polite">
          {selected === null ? (
            <p className="text-sm text-slate-400">點選玩家以調整</p>
          ) : swapping ? (
            <p className="text-sm text-slate-300">點另一個座位，和 {seats[selected] ?? '空位'} 交換</p>
          ) : (
            <>
              <p className="text-sm text-slate-300">正在調整：{seats[selected] ?? '空位'}</p>
              <div className="mt-1 grid grid-cols-3">
                <button
                  type="button"
                  disabled={!canSetDealer || selected === dealer}
                  onClick={() => {
                    setDealer(selected)
                    setSelected(null)
                  }}
                  className={actionClass}
                >
                  設為莊家
                </button>
                <button type="button" onClick={() => setSwapping(true)} className={actionClass}>
                  交換座位
                </button>
                <button type="button" onClick={() => setPicking(true)} className={actionClass}>
                  更換玩家
                </button>
              </div>
            </>
          )}
        </div>
        {(note || !canSetDealer) && (
          <p className="mt-2 text-center text-xs text-slate-500">
            {note}
            {!canSetDealer && `${note ? '；' : ''}開打後莊家依規則輪替，不能手動設定`}
          </p>
        )}
      </Sheet>
      {picking && selected !== null && (
        <PlayerPicker
          title="更換玩家"
          knownPlayers={knownPlayers}
          exclude={seats.filter((s): s is string => Boolean(s))}
          onCancel={() => setPicking(false)}
          onPick={(name) => {
            const result = seatPlayer(seats, selected, name)
            if ('error' in result) return result.error
            setSeats(result.seats)
            setPicking(false)
            setSelected(null)
            return null
          }}
        />
      )}
    </>
  )
}
