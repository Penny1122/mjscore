import type { ReactNode } from 'react'
import { seatWind } from '../lib/liveSetup'
import { PlayerAvatar } from './PlayerAvatar'

/**
 * 十字牌桌。座位 0～3 依逆時針排列（下一家 = 座位 + 1），
 * 畫面位置：0 上、1 左、2 下、3 右；rotation 讓別的座位轉到下方。
 */

export type TableSeat = {
  name: string | null
  /** 名字下方，例如輸贏 */
  detail?: ReactNode
  selected?: boolean
  /** 交換座位時，可以點來交換的座位顯示 ⇄ */
  swapTarget?: boolean
}

type MahjongTableProps = {
  seats: TableSeat[]
  dealerSeat: number
  /** 連莊數，大於 0 時顯示在莊字旁 */
  streak?: number
  /** 轉幾格：0 時座位 0 在上方 */
  rotation?: number
  center?: ReactNode
  bottomLeft?: ReactNode
  bottomRight?: ReactNode
  /** 點座位；不給就不能點 */
  onSeatClick?: (seat: number) => void
  /** 座位按鈕的說明前綴，例：「調整位置」 */
  label?: string
}

/** 畫面位置 → 座位 */
const seatAt = (position: number, rotation: number) => (position + 4 - (rotation % 4)) % 4

export function MahjongTable({
  seats,
  dealerSeat,
  streak = 0,
  rotation = 0,
  center,
  bottomLeft,
  bottomRight,
  onSeatClick,
  label,
}: MahjongTableProps) {
  const card = (position: number) => {
    const seat = seatAt(position, rotation)
    const s = seats[seat]
    const wind = seatWind(seat, dealerSeat)
    const isDealer = seat === dealerSeat
    const body = (
      <>
        {isDealer && (
          <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-md bg-rose-600 px-1.5 text-sm leading-6 font-semibold whitespace-nowrap text-white">
            莊{streak > 0 && <span className="ml-0.5 text-xs">連{streak}</span>}
          </span>
        )}
        <span className="absolute top-1.5 left-2 text-xs text-slate-500">{wind}</span>
        {s.swapTarget && (
          <span
            aria-hidden="true"
            data-testid="swap-icon"
            className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full bg-cyan-400/15 text-base text-cyan-300 ring-1 ring-cyan-400/50"
          >
            ⇄
          </span>
        )}
        {s.name ? (
          <>
            <span className="flex max-w-full items-center justify-center gap-1.5 px-1">
              <PlayerAvatar name={s.name} size="size-7" />
              <span className="truncate text-base font-medium text-slate-100">{s.name}</span>
            </span>
            {s.detail !== undefined && <span className="mt-0.5 block w-full">{s.detail}</span>}
          </>
        ) : (
          <span className="block text-sm text-slate-400">
            <span className="block text-2xl leading-7">＋</span>加入玩家
          </span>
        )}
      </>
    )
    const cls = `relative flex min-h-24 w-full flex-col py-3 items-center justify-center rounded-2xl border text-center ${
      s.selected
        ? 'border-cyan-400 bg-cyan-400/15 ring-2 ring-cyan-400/40'
        : s.swapTarget
          ? 'border-dashed border-cyan-500/60 bg-slate-900'
          : s.name
          ? 'border-slate-700 bg-slate-900'
          : 'border-dashed border-slate-600 bg-slate-900/40'
    }`
    const name = `${label ? `${label}：` : ''}${wind}家 ${s.name ?? '空位'}${isDealer ? '（莊）' : ''}${s.swapTarget ? '，可交換' : ''}`
    return onSeatClick ? (
      <button
        type="button"
        aria-label={name}
        aria-pressed={s.selected}
        onClick={() => onSeatClick(seat)}
        className={`${cls} active:bg-slate-800`}
      >
        {body}
      </button>
    ) : (
      <div role="group" aria-label={name} className={cls}>
        {body}
      </div>
    )
  }

  return (
    <div className="space-y-3 pt-3">
      <div className="mx-auto w-[44%]">{card(0)}</div>
      <div className="grid grid-cols-[1fr_3.5rem_1fr] items-center gap-2">
        {card(1)}
        <div className="flex flex-col items-center gap-2">{center}</div>
        {card(3)}
      </div>
      <div className="grid grid-cols-[1fr_44%_1fr] items-center gap-2">
        <div className="flex justify-center">{bottomLeft}</div>
        {card(2)}
        <div className="flex justify-center">{bottomRight}</div>
      </div>
    </div>
  )
}
