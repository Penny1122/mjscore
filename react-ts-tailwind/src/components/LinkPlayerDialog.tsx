import { useState } from 'react'
import type { KnownPlayer } from '../types'
import { guessPlayer, unlinkedPlayers } from '../lib/linkPrompt'
import { Sheet } from './SeatDialogs'
import { AvatarPicker } from './AvatarPicker'
import { PlayerAvatar } from './PlayerAvatar'

type LinkPlayerDialogProps = {
  groupName: string
  /** 牌群名單；還在讀取為 null */
  players: KnownPlayer[] | null
  /** 帳號名字，用來猜是哪一位 */
  accountName: string
  /** 連結這位牌咖；回傳錯誤訊息，成功回傳 null（視窗接著請他選頭像） */
  onPick: (name: string) => Promise<string | null>
  /** 連結後換自己的頭像；回傳錯誤訊息，成功回傳 null */
  onSetAvatar: (name: string, avatar: string | null) => Promise<string | null>
  /** 連結（與選頭像）完成，關掉視窗 */
  onDone: () => void
  /** 我不在名單上：之後不再提醒 */
  onNotListed: () => void
  /** 之後再說 */
  onLater: () => void
}

/** 「你是名單上的哪一位？」加入牌群後、總覽提醒、我的戰績共用 */
export function LinkPlayerDialog({
  groupName,
  players,
  accountName,
  onPick,
  onSetAvatar,
  onDone,
  onNotListed,
  onLater,
}: LinkPlayerDialogProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** 已經連結好的牌咖，接著選頭像 */
  const [linked, setLinked] = useState<{ name: string; avatar: string | null } | null>(null)
  const available = players ? unlinkedPlayers(players) : []
  const guess = guessPlayer(accountName, available)
  const others = available.filter((p) => p.name !== guess)

  const pick = async (name: string) => {
    setBusy(true)
    setError(null)
    const message = await onPick(name)
    setBusy(false)
    if (message) setError(message)
    else setLinked({ name, avatar: players?.find((p) => p.name === name)?.avatar ?? null })
  }

  if (linked) {
    const confirm = async (avatar: string | null) => {
      if (avatar === linked.avatar) return onDone()
      setBusy(true)
      setError(null)
      const message = await onSetAvatar(linked.name, avatar)
      setBusy(false)
      if (message) setError(message)
      else onDone()
    }
    return (
      <AvatarPicker
        title="幫自己選個頭像"
        name={linked.name}
        value={linked.avatar}
        busy={busy}
        error={error}
        cancelLabel="之後再選"
        confirmLabel="用這個頭像"
        requirePick
        onCancel={onDone}
        onConfirm={(avatar) => void confirm(avatar)}
        intro={(picked) => (
          <div className="flex items-center gap-3 rounded-xl border border-cyan-400/40 bg-cyan-400/10 p-3" data-testid="link-done">
            <PlayerAvatar name={linked.name} avatar={picked} size="size-11" />
            <p className="text-sm leading-6 text-slate-200">
              已連結「<span className="font-semibold">{linked.name}</span>」！選個頭像，牌桌和名單上大家一眼就認出你。之後也能在名單點自己的頭像換。
            </p>
          </div>
        )}
      />
    )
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
