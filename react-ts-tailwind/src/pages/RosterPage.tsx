import { useState, type FormEvent, type ReactNode } from 'react'
import type { KnownPlayer, Venue } from '../types'
import { formatDateTime } from '../lib/format'
import { NAME_MAX } from '../lib/validation'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { RenameDialog } from '../components/RenameDialog'

export type RosterKind = 'players' | 'venues'

type RosterPageProps = {
  /** 頁面最下方額外的內容（開發中的 Google 登入測試） */
  footer?: ReactNode
  players: KnownPlayer[]
  venues: Venue[]
  /** 唯讀時不能新增、刪除 */
  canEdit: boolean
  busy: boolean
  /** 成功回傳 true */
  onAdd: (kind: RosterKind, name: string) => Promise<boolean>
  onForget: (kind: RosterKind, name: string) => void
  /** 牌咖改名，成功回傳 true */
  onRenamePlayer: (oldName: string, newName: string) => Promise<boolean>
  onOpenPlayer: (name: string) => void
  /** 自己的帳號 id；看板連結為 null（不能連結） */
  myUserId?: string | null
  /** 帳號 id → 名字，顯示牌咖連結到誰 */
  memberNames?: Map<string, string> | null
  /** 把自己連到這位牌咖，成功回傳 true */
  onLinkSelf?: (name: string) => Promise<boolean>
  onUnlinkSelf?: () => Promise<boolean>
}

/** canOpen：上過桌的牌咖才有個人數據可看；linkedTo：連結的帳號 */
type Item = { name: string; detail: string; canOpen: boolean; linkedTo: string | null }

const LABELS: Record<RosterKind, { tab: string; unit: string; placeholder: string; empty: string }> = {
  players: {
    tab: '牌咖',
    unit: '牌咖',
    placeholder: '輸入牌咖名字',
    empty: '還沒有牌咖。存檔時會自動記住上桌的人，也可以在這裡先新增。',
  },
  venues: {
    tab: '場地',
    unit: '場地',
    placeholder: '輸入場地名稱，例：阿明家',
    empty: '還沒有場地。可以在這裡新增，或記錄時直接輸入。',
  },
}

export function RosterPage({
  players,
  venues,
  canEdit,
  busy,
  onAdd,
  onForget,
  onRenamePlayer,
  onOpenPlayer,
  footer,
  myUserId = null,
  memberNames = null,
  onLinkSelf,
  onUnlinkSelf,
}: RosterPageProps) {
  const [kind, setKind] = useState<RosterKind>('players')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [claiming, setClaiming] = useState<string | null>(null)
  /** 我在這個牌群連結的牌咖 */
  const mine = myUserId ? (players.find((p) => p.userId === myUserId)?.name ?? null) : null

  const label = LABELS[kind]
  const items: Item[] =
    kind === 'players'
      ? players.map((p) => ({
          name: p.name,
          detail: p.lastPlayedAt ? `最近上桌：${formatDateTime(p.lastPlayedAt)}` : '尚未上桌',
          canOpen: p.lastPlayedAt !== null,
          linkedTo: p.userId ?? null,
        }))
      : venues.map((v) => ({
          name: v.name,
          detail: v.lastUsedAt ? `最近使用：${formatDateTime(v.lastUsedAt)}` : '尚未使用',
          canOpen: false,
          linkedTo: null,
        }))

  const switchKind = (next: RosterKind) => {
    setKind(next)
    setName('')
    setError(null)
  }

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || busy) return
    if (trimmed.length > NAME_MAX) return setError(`最多 ${NAME_MAX} 個字`)
    if (items.some((i) => i.name === trimmed)) return setError(`「${trimmed}」已在名單中`)
    setError(null)
    if (await onAdd(kind, trimmed)) setName('')
  }

  return (
    <div className="space-y-4">
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-900 p-1">
        {(Object.keys(LABELS) as RosterKind[]).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            onClick={() => switchKind(k)}
            className={`h-10 rounded-lg text-sm font-medium transition ${
              kind === k ? 'bg-slate-700 text-slate-50' : 'text-slate-400'
            }`}
          >
            {LABELS[k].tab}（{k === 'players' ? players.length : venues.length}）
          </button>
        ))}
      </div>

      {canEdit && (
        <form onSubmit={handleAdd} noValidate>
          <div className="flex gap-2">
            <input
              aria-label={`新增${label.unit}`}
              placeholder={label.placeholder}
              value={name}
              maxLength={NAME_MAX + 10}
              autoComplete="off"
              enterKeyHint="done"
              onChange={(e) => {
                setName(e.target.value)
                setError(null)
              }}
              className={`h-12 min-w-0 flex-1 rounded-xl border bg-slate-950 px-3 text-base text-slate-100 placeholder:text-slate-600 outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30 ${
                error ? 'border-rose-500' : 'border-slate-700'
              }`}
            />
            <button
              type="submit"
              disabled={!name.trim() || busy}
              className="h-12 shrink-0 rounded-xl bg-cyan-400 px-5 font-semibold text-slate-950 active:bg-cyan-300 disabled:bg-slate-800 disabled:text-slate-500"
            >
              新增
            </button>
          </div>
          {error && <p className="mt-1.5 text-sm text-rose-400">{error}</p>}
        </form>
      )}

      {kind === 'players' && myUserId && onLinkSelf && items.length > 0 && (
        <p className="px-1 text-xs leading-5 text-slate-500" data-testid="link-hint">
          {mine
            ? `你是「${mine}」，個人戰績會算進這位牌咖的紀錄。`
            : '點自己的名字旁的「這是我」，個人戰績就會算進你在這個牌群的紀錄。'}
        </p>
      )}

      {items.length === 0 ? (
        <p className="py-12 text-center text-sm leading-6 text-slate-500">{label.empty}</p>
      ) : (
        <ul
          className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900"
          aria-label={`${label.unit}名單`}
        >
          {items.map((item) => (
            <li key={item.name} className="flex items-center gap-3 py-2 pr-2 pl-4">
              {item.canOpen ? (
                <button
                  type="button"
                  onClick={() => onOpenPlayer(item.name)}
                  aria-label={`查看 ${item.name} 的個人數據`}
                  className="-my-1 min-w-0 flex-1 rounded-lg py-1 text-left active:bg-slate-800"
                >
                  <span className="flex items-center gap-1 text-slate-100">
                    <span className="truncate">{item.name}</span>
                    <LinkBadge item={item} myUserId={myUserId} memberNames={memberNames} />
                    <span className="text-slate-600" aria-hidden="true">
                      ›
                    </span>
                  </span>
                  <span className="block text-xs text-slate-600">{item.detail}</span>
                </button>
              ) : (
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 text-slate-100">
                    <span className="truncate">{item.name}</span>
                    <LinkBadge item={item} myUserId={myUserId} memberNames={memberNames} />
                  </p>
                  <p className="text-xs text-slate-600">{item.detail}</p>
                </div>
              )}
              {kind === 'players' && myUserId && onLinkSelf && !mine && item.linkedTo === null && (
                <button
                  type="button"
                  aria-label={`${item.name}是我`}
                  disabled={busy}
                  onClick={() => setClaiming(item.name)}
                  className="h-10 shrink-0 rounded-lg px-3 text-sm text-emerald-400 active:bg-emerald-400/10 disabled:opacity-50"
                >
                  這是我
                </button>
              )}
              {kind === 'players' && onUnlinkSelf && mine === item.name && (
                <button
                  type="button"
                  aria-label={`${item.name}不是我`}
                  disabled={busy}
                  onClick={() => void onUnlinkSelf()}
                  className="h-10 shrink-0 rounded-lg px-3 text-sm text-slate-400 active:bg-slate-800 disabled:opacity-50"
                >
                  不是我
                </button>
              )}
              {canEdit && kind === 'players' && (
                <button
                  type="button"
                  aria-label={`幫 ${item.name} 改名`}
                  disabled={busy}
                  onClick={() => setRenaming(item.name)}
                  className="h-10 rounded-lg px-3 text-sm text-cyan-400 active:bg-cyan-400/10 disabled:opacity-50"
                >
                  改名
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  aria-label={`刪除 ${item.name}`}
                  disabled={busy}
                  onClick={() => setPending(item.name)}
                  className="h-10 rounded-lg px-3 text-sm text-rose-400 active:bg-rose-500/10 disabled:opacity-50"
                >
                  刪除
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && items.length > 0 && (
        <p className="px-1 text-xs text-slate-600">從名單刪除不會影響已存的紀錄。</p>
      )}

      <ConfirmDialog
        open={pending !== null}
        title={`從${label.unit}名單移除「${pending ?? ''}」？`}
        message="已存的紀錄不受影響。"
        confirmLabel="移除"
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) onForget(kind, pending)
          setPending(null)
        }}
      />

      <ConfirmDialog
        open={claiming !== null}
        title={`你是「${claiming ?? ''}」嗎？`}
        message="連結後，這位牌咖在這個牌群的紀錄會算進你的個人戰績。名字照牌群名單，不會改。"
        confirmLabel="這是我"
        tone="primary"
        onCancel={() => setClaiming(null)}
        onConfirm={() => {
          if (claiming && onLinkSelf) void onLinkSelf(claiming)
          setClaiming(null)
        }}
      />

      <RenameDialog
        name={renaming}
        existing={players.map((p) => p.name)}
        busy={busy}
        onCancel={() => setRenaming(null)}
        onSubmit={async (oldName, newName) => {
          // 失敗也關閉，錯誤訊息顯示在頁面上方
          await onRenamePlayer(oldName, newName)
          setRenaming(null)
        }}
      />
      {footer}
    </div>
  )
}

/** 牌咖名字旁：連結到我顯示「我」，連結到別人顯示那個人的名字 */
function LinkBadge({
  item,
  myUserId,
  memberNames,
}: {
  item: Item
  myUserId: string | null
  memberNames: Map<string, string> | null
}) {
  if (!item.linkedTo) return null
  if (item.linkedTo === myUserId) {
    return (
      <span className="shrink-0 rounded-full bg-emerald-400/15 px-1.5 text-xs text-emerald-400" data-testid="me-badge">
        我
      </span>
    )
  }
  const who = memberNames?.get(item.linkedTo)
  return who ? <span className="shrink-0 truncate text-xs text-slate-500">（{who}）</span> : null
}
