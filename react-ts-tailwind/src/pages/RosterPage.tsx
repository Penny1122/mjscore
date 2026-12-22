import { useState, type FormEvent, type ReactNode } from 'react'
import type { KnownPlayer, Venue } from '../types'
import { NAME_MAX } from '../lib/validation'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { RenameDialog } from '../components/RenameDialog'
import { PlayerAvatar } from '../components/PlayerAvatar'
import { AvatarPicker } from '../components/AvatarPicker'
import { Sheet } from '../components/SeatDialogs'

export type RosterKind = 'players' | 'venues'

type RosterPageProps = {
  /** 頁面最下方額外的內容（開發中的 Google 登入測試） */
  footer?: ReactNode
  players: KnownPlayer[]
  venues: Venue[]
  /** 唯讀時不能新增、刪除 */
  canEdit: boolean
  busy: boolean
  /** 成功回傳 true；avatar：新增牌咖時選的頭像 */
  onAdd: (kind: RosterKind, name: string, avatar?: string | null) => Promise<boolean>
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
  /** 管理員：解除別人跟這位牌咖的連結；不是管理員就不給 */
  onUnlinkOther?: (name: string) => Promise<boolean>
  /** 誰的頭像可以改：all 任何牌咖（管理員、一般成員）、mine 只有連結到自己的、none 不能改 */
  avatarEdit?: 'all' | 'mine' | 'none'
  /** 改頭像，成功回傳 true */
  onSetAvatar?: (name: string, avatar: string | null) => Promise<boolean>
}

/** canOpen：上過桌的牌咖才有個人數據可看；linkedTo：連結的帳號 */
type Item = { name: string; detail: string; canOpen: boolean; linkedTo: string | null; avatar: string | null }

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
  onUnlinkOther,
  avatarEdit = 'none',
  onSetAvatar,
}: RosterPageProps) {
  const [kind, setKind] = useState<RosterKind>('players')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [claiming, setClaiming] = useState<string | null>(null)
  /** 正在確認要解除連結的牌咖 */
  const [unlinking, setUnlinking] = useState<{ name: string; who: string } | null>(null)
  /** 新增牌咖時選的頭像 */
  const [newAvatar, setNewAvatar] = useState<string | null>(null)
  /** 正在選頭像：新增中的牌咖（{ name: null }）或名單上的某位 */
  const [avatarFor, setAvatarFor] = useState<{ name: string | null; value: string | null } | null>(null)
  /** 開著「⋯」選單的牌咖 */
  const [menuFor, setMenuFor] = useState<string | null>(null)

  /** 牌咖的「⋯」選單：換頭像、這是我／不是我、解除連結、改名、刪除 */
  type Action = { label: string; aria: string; tone: string; run: () => void }
  const rowActions = (item: Item, isMine: boolean): Action[] => {
    const list: Action[] = []
    if (onSetAvatar && (avatarEdit === 'all' || (avatarEdit === 'mine' && isMine)))
      list.push({
        label: '換頭像',
        aria: `${item.name} 換頭像`,
        tone: 'text-slate-100',
        run: () => setAvatarFor({ name: item.name, value: item.avatar }),
      })
    if (myUserId && onLinkSelf && !mine && item.linkedTo === null)
      list.push({ label: '這是我', aria: `${item.name}是我`, tone: 'text-emerald-400', run: () => setClaiming(item.name) })
    if (onUnlinkSelf && isMine)
      list.push({ label: '不是我', aria: `${item.name}不是我`, tone: 'text-slate-300', run: () => void onUnlinkSelf() })
    if (onUnlinkOther && item.linkedTo !== null && !isMine) {
      const who = memberNames?.get(item.linkedTo) ?? '這位成員'
      list.push({
        label: `解除連結（${who}）`,
        aria: `解除 ${item.name} 的連結`,
        tone: 'text-slate-300',
        run: () => setUnlinking({ name: item.name, who }),
      })
    }
    if (canEdit) {
      list.push({ label: '改名', aria: `幫 ${item.name} 改名`, tone: 'text-cyan-300', run: () => setRenaming(item.name) })
      list.push({ label: '從名單刪除', aria: `刪除 ${item.name}`, tone: 'text-rose-400', run: () => setPending(item.name) })
    }
    return list
  }
  /** 我在這個牌群連結的牌咖 */
  const mine = myUserId ? (players.find((p) => p.userId === myUserId)?.name ?? null) : null

  const label = LABELS[kind]
  const items: Item[] =
    kind === 'players'
      ? players.map((p) => ({
          name: p.name,
          detail: p.lastPlayedAt ? `${shortDate(p.lastPlayedAt)} 上桌` : '尚未上桌',
          canOpen: p.lastPlayedAt !== null,
          linkedTo: p.userId ?? null,
          avatar: p.avatar ?? null,
        }))
      : venues.map((v) => ({
          name: v.name,
          detail: v.lastUsedAt ? `${shortDate(v.lastUsedAt)} 用過` : '尚未使用',
          canOpen: false,
          linkedTo: null,
          avatar: null,
        }))

  const menuItem = menuFor ? items.find((i) => i.name === menuFor) : undefined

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
    if (await onAdd(kind, trimmed, kind === 'players' ? newAvatar : undefined)) {
      setName('')
      setNewAvatar(null)
    }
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
            {kind === 'players' && (
              <button
                type="button"
                aria-label="選擇新牌咖的頭像"
                onClick={() => setAvatarFor({ name: null, value: newAvatar })}
                className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-600 active:bg-slate-800"
              >
                {newAvatar ? (
                  <PlayerAvatar name={name || '?'} avatar={newAvatar} size="size-9" />
                ) : (
                  <span className="text-xs leading-4 text-slate-400">選<br />頭像</span>
                )}
              </button>
            )}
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
            : '點自己名字右邊的「⋯」選「這是我」，個人戰績就會算進你在這個牌群的紀錄。'}
        </p>
      )}

      {items.length === 0 ? (
        <p className="py-12 text-center text-sm leading-6 text-slate-500">{label.empty}</p>
      ) : (
        <ul
          className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900"
          aria-label={`${label.unit}名單`}
        >
          {items.map((item) => {
            const isMine = item.linkedTo !== null && item.linkedTo === myUserId
            const avatarEditable =
              kind === 'players' && Boolean(onSetAvatar) && (avatarEdit === 'all' || (avatarEdit === 'mine' && isMine))
            const actions = rowActions(item, isMine)
            const nameLine = (
              <span className="flex min-w-0 items-center gap-1">
                <span className="truncate text-slate-100">{item.name}</span>
                <LinkBadge item={item} myUserId={myUserId} memberNames={memberNames} />
              </span>
            )
            return (
              <li key={item.name} className="flex min-h-16 items-center gap-3 py-2 pr-1 pl-3">
                {kind === 'players' &&
                  (avatarEditable ? (
                    <button
                      type="button"
                      aria-label={`幫 ${item.name} 換頭像`}
                      disabled={busy}
                      onClick={() => setAvatarFor({ name: item.name, value: item.avatar })}
                      className="-m-1 shrink-0 rounded-xl p-1 active:bg-slate-800"
                    >
                      <PlayerAvatar name={item.name} avatar={item.avatar} size="size-10" />
                    </button>
                  ) : (
                    <PlayerAvatar name={item.name} avatar={item.avatar} size="size-10" />
                  ))}
                {item.canOpen ? (
                  <button
                    type="button"
                    onClick={() => onOpenPlayer(item.name)}
                    aria-label={`查看 ${item.name} 的個人數據`}
                    className="-my-1 flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1 text-left active:bg-slate-800"
                  >
                    <span className="min-w-0 flex-1">
                      {nameLine}
                      <span className="block truncate text-xs text-slate-500">{item.detail}</span>
                    </span>
                    <span className="text-slate-600" aria-hidden="true">
                      ›
                    </span>
                  </button>
                ) : (
                  <div className="min-w-0 flex-1">
                    {nameLine}
                    <p className="truncate text-xs text-slate-500">{item.detail}</p>
                  </div>
                )}
                {kind === 'venues' && canEdit && (
                  <button
                    type="button"
                    aria-label={`刪除 ${item.name}`}
                    disabled={busy}
                    onClick={() => setPending(item.name)}
                    className="h-10 shrink-0 rounded-lg px-3 text-sm text-rose-400 active:bg-rose-500/10 disabled:opacity-50"
                  >
                    刪除
                  </button>
                )}
                {kind === 'players' && actions.length > 0 && (
                  <button
                    type="button"
                    aria-label={`${item.name} 的選項`}
                    disabled={busy}
                    onClick={() => setMenuFor(item.name)}
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg text-xl leading-none text-slate-400 active:bg-slate-800 disabled:opacity-50"
                  >
                    ⋯
                  </button>
                )}
              </li>
            )
          })}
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

      <ConfirmDialog
        open={unlinking !== null}
        title={`解除「${unlinking?.name ?? ''}」的連結？`}
        message={`${unlinking?.who ?? ''}的個人戰績不會再算進這位牌咖的紀錄。牌咖和已存的紀錄都不受影響，之後可以重新連結。`}
        confirmLabel="解除連結"
        onCancel={() => setUnlinking(null)}
        onConfirm={() => {
          if (unlinking && onUnlinkOther) void onUnlinkOther(unlinking.name)
          setUnlinking(null)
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
      {menuItem && (
        <Sheet
          title={menuItem.name}
          footer={
            <button
              type="button"
              onClick={() => setMenuFor(null)}
              className="h-12 w-full rounded-xl border border-slate-700 text-slate-300 active:bg-slate-800"
            >
              取消
            </button>
          }
        >
          <div className="divide-y divide-slate-800 overflow-hidden rounded-xl border border-slate-800">
            {rowActions(menuItem, menuItem.linkedTo !== null && menuItem.linkedTo === myUserId).map((a) => (
              <button
                key={a.label}
                type="button"
                aria-label={a.aria}
                onClick={() => {
                  setMenuFor(null)
                  a.run()
                }}
                className={`block h-12 w-full px-4 text-left text-base active:bg-slate-800 ${a.tone}`}
              >
                {a.label}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {avatarFor && (
        <AvatarPicker
          name={avatarFor.name ?? (name.trim() || undefined)}
          value={avatarFor.value}
          busy={busy}
          onCancel={() => setAvatarFor(null)}
          onConfirm={async (avatar) => {
            if (avatarFor.name === null) setNewAvatar(avatar)
            else if (onSetAvatar) await onSetAvatar(avatarFor.name, avatar)
            setAvatarFor(null)
          }}
        />
      )}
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

/** 今年的只寫月/日，其他年份加上年 */
function shortDate(iso: string): string {
  const t = new Date(iso)
  if (Number.isNaN(t.getTime())) return iso
  const md = `${t.getMonth() + 1}/${t.getDate()}`
  return t.getFullYear() === new Date().getFullYear() ? md : `${t.getFullYear()}/${md}`
}
