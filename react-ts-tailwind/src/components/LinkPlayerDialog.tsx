import { useState } from 'react'
import type { KnownPlayer } from '../types'
import { guessPlayer, unlinkedPlayers } from '../lib/linkPrompt'
import { Sheet } from './SeatDialogs'

type LinkPlayerDialogProps = {
  groupName: string
  /** 牌群名單；還在讀取為 null */
  players: KnownPlayer[] | null
  /** 帳號名字，用來猜是哪一位 */
  accountName: string
  /** 連結這位牌咖；回傳錯誤訊息，成功回傳 null */
  onPick: (name: string) => Promise<string | null>
  /** 我不在名單上：之後不再提醒 */
  onNotListed: () => void
  /** 之後再說 */
  onLater: () => void
}

/** 「你是名單上的哪一位？」加入牌群後、總覽提醒、我的戰績共用 */
export function LinkPlayerDialog({ groupName, players, accountName, onPick, onNotListed, onLater }: LinkPlayerDialogProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const available = players ? unlinkedPlayers(players) : []
  const guess = guessPlayer(accountName, available)
  const others = available.filter((p) => p.name !== guess)

  const pick = async (name: string) => {
    setBusy(true)
    setError(null)
    const message = await onPick(name)
    if (message) {
      setError(message)
      setBusy(false)
    }
  }

  return (
    <Sheet
      title="你是名單上的哪一位？"
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onNotListed}
            className="h-11 rounded-xl border border-slate-700 text-sm text-slate-300 active:bg-slate-800"
          >
            我不在名單上
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onLater}
            className="h-11 rounded-xl border border-slate-700 text-sm text-slate-300 active:bg-slate-800"
          >
            之後再說
          </button>
        </div>
      }
    >
      <p className="text-sm leading-6 text-slate-400">
        連結之後，你在「{groupName}」的紀錄會算進「我的戰績」。牌咖名字照牌群名單，不會改。
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-rose-400">
          {error}
        </p>
      )}
      {!players ? (
        <p className="py-8 text-center text-sm text-slate-500">載入中…</p>
      ) : available.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">名單上的牌咖都已經連結了，請管理員先把你加進名單。</p>
      ) : (
        <div className="mt-4 space-y-4">
          {guess && (
            <div className="rounded-xl border border-cyan-400/40 bg-cyan-400/10 p-3" data-testid="link-guess">
              <p className="text-slate-100">
                你是 <span className="font-semibold">{guess}</span> 嗎？
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void pick(guess)}
                className="mt-2 h-11 w-full rounded-xl bg-cyan-400 font-semibold text-slate-950 active:bg-cyan-300"
              >
                對，這是我
              </button>
            </div>
          )}
          {others.length > 0 && (
            <div>
              {guess && <p className="mb-2 text-sm text-slate-500">不是的話，選你的名字：</p>}
              <ul className="flex flex-wrap gap-2" aria-label="選擇你的牌咖">
                {others.map((p) => (
                  <li key={p.name}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void pick(p.name)}
                      className="h-10 rounded-full border border-slate-700 bg-slate-800/60 px-4 text-sm text-slate-200 active:bg-slate-700"
                    >
                      {p.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Sheet>
  )
}
