import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  toApiError,
  type Api,
  type GroupInvite,
  type GroupMember,
  type GroupRole,
  type GroupSettings,
} from '../lib/api'
import { ROLE_LABELS } from '../lib/roles'
import type { KnownPlayer } from '../types'
import { ConfirmDialog } from '../components/ConfirmDialog'

const ROLES: GroupRole[] = ['admin', 'member', 'viewer']

const ROLE_HINTS: Record<GroupRole, string> = {
  admin: '全部都能改，可以邀請與管理成員',
  member: '可以記帳，只能改、刪自己記的',
  viewer: '只能看',
}

type GroupPageProps = {
  api: Api
  groupId: string
  groupName: string
  /** 自己在這一群的角色 */
  role: GroupRole
  /** 改名、改了自己的角色後，重新讀取我的牌群 */
  onGroupsChanged: () => Promise<void>
  /** 退出牌群之後 */
  onLeft: () => void
  /** 牌咖名單（管理員改成員對應的牌咖用） */
  players?: KnownPlayer[]
  /** 改了牌咖連結之後，重新讀取名單 */
  onLinksChanged?: () => Promise<void>
  /** 一進來捲到哪個區塊 */
  focus?: 'invite'
}

type Confirm = { title: string; message: string; label: string; run: () => Promise<void> }

const linkFor = (kind: 'join' | 's', token: string) => `${window.location.origin}/${kind}/${token}`

const shortDate = (iso: string) => {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

/** 超過這麼多位成員就先收合 */
const MEMBERS_FOLDED_MAX = 6
/** 收合時顯示的成員：自己一定在，其餘依原本順序補到 5 位 */
function membersFolded(members: GroupMember[]): GroupMember[] {
  const me = members.filter((m) => m.isMe)
  return [...me, ...members.filter((m) => !m.isMe)].slice(0, MEMBERS_FOLDED_MAX - 1)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="scroll-mt-20 space-y-2">
      <h2 className="px-1 text-sm text-slate-400">{title}</h2>
      {children}
    </section>
  )
}

function MemberAvatar({ member }: { member: GroupMember }) {
  return member.avatarUrl ? (
    <img src={member.avatarUrl} alt="" referrerPolicy="no-referrer" className="size-9 shrink-0 rounded-full" />
  ) : (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-cyan-400/20 text-sm text-cyan-100">
      {member.name.slice(0, 1)}
    </span>
  )
}

/** 一條可以複製的連結 */
function LinkBox({ label, url, onCopy }: { label: string; url: string; onCopy: (url: string) => void }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 p-2 pl-3">
      <span className="min-w-0 flex-1 truncate text-sm text-slate-300 select-all" aria-label={label}>
        {url}
      </span>
      <button
        type="button"
        onClick={() => onCopy(url)}
        className="h-9 shrink-0 rounded-lg bg-cyan-400/15 px-3 text-sm text-cyan-200 active:bg-cyan-400/25"
      >
        複製
      </button>
    </div>
  )
}

/** 牌群成員與設定：所有成員看得到成員名單、可以退出；管理員可以邀請、改角色、移除、改名、管看板連結 */
export function GroupPage({
  api,
  groupId,
  groupName,
  role,
  onGroupsChanged,
  onLeft,
  players = [],
  onLinksChanged,
  focus,
}: GroupPageProps) {
  const isAdmin = role === 'admin'
  const [members, setMembers] = useState<GroupMember[] | null>(null)
  const [invites, setInvites] = useState<GroupInvite[]>([])
  /** 成員多的時候先收合，只顯示前幾位 */
  const [showAllMembers, setShowAllMembers] = useState(false)
  const [settings, setSettings] = useState<GroupSettings | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [inviteRole, setInviteRole] = useState<GroupRole>('member')
  const [newInvite, setNewInvite] = useState<GroupInvite | null>(null)
  const [name, setName] = useState(groupName)

  const load = useCallback(async () => {
    setLoadError(null)
    try {
      const [m, more] = await Promise.all([
        api.listMembers(groupId),
        isAdmin ? Promise.all([api.listInvites(groupId), api.getGroupSettings(groupId)]) : null,
      ])
      setMembers(m)
      if (more) {
        setInvites(more[0])
        setSettings(more[1])
      }
    } catch (e) {
      setLoadError(toApiError(e).message)
    }
  }, [api, groupId, isAdmin])

  const loaded = members !== null
  useEffect(() => {
    if (focus === 'invite' && loaded) {
      document.querySelector('section[aria-label="邀請朋友"]')?.scrollIntoView({ block: 'start' })
    }
  }, [focus, loaded])

  useEffect(() => {
    // load 的 setState 都在 await 之後
    // oxlint-disable-next-line react/set-state-in-effect
    void load()
  }, [load])

  /** 執行一個動作；成功後重新讀取，失敗顯示原因 */
  const run = async (action: () => Promise<void>, done?: string, { reload = true } = {}) => {
    if (busy) return false
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await action()
      if (reload) await load()
      if (done) setNotice(done)
      return true
    } catch (e) {
      setError(toApiError(e).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const copy = async (url: string) => {
    setError(null)
    try {
      await navigator.clipboard.writeText(url)
      setNotice('已複製連結')
    } catch {
      setNotice('無法自動複製，請長按連結自己複製')
    }
  }

  if (loadError) {
    return (
      <div className="py-16 text-center text-slate-400">
        <p>{loadError}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-4 h-12 rounded-xl border border-slate-700 px-6 text-slate-200 active:bg-slate-800"
        >
          重試
        </button>
      </div>
    )
  }
  if (!members) return <p className="py-16 text-center text-slate-400">載入中…</p>

  const me = members.find((m) => m.isMe)
  const adminCount = members.filter((m) => m.role === 'admin').length

  const changeRole = (m: GroupMember, next: GroupRole) => {
    const apply = () =>
      run(async () => {
        await api.setMemberRole(groupId, m.userId, next)
        if (m.isMe) await onGroupsChanged()
      }, `已把 ${m.name} 改成${ROLE_LABELS[next]}`).then(() => undefined)
    if (m.isMe && next !== 'admin') {
      setConfirm({
        title: `把自己改成${ROLE_LABELS[next]}？`,
        message: '改了之後你就不能再管理這個牌群，要請其他管理員改回來。',
        label: '改角色',
        run: apply,
      })
    } else void apply()
  }

  return (
    <div className="space-y-6">
      {(error || notice) && (
        <p
          role={error ? 'alert' : 'status'}
          className={`rounded-xl border p-3 text-sm ${
            error ? 'border-rose-500/40 bg-rose-500/10 text-rose-200' : 'border-cyan-400/30 bg-cyan-400/10 text-cyan-100'
          }`}
        >
          {error ?? notice}
        </p>
      )}

      <Section title="牌群名稱">
        {isAdmin ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const trimmed = name.trim()
              if (!trimmed || trimmed.length > 30) {
                setError('牌群名稱需為 1 到 30 個字')
                return
              }
              void run(async () => {
                await api.renameGroup(groupId, trimmed)
                await onGroupsChanged()
              }, '已更新牌群名稱')
            }}
          >
            <input
              aria-label="牌群名稱"
              value={name}
              maxLength={30}
              onChange={(e) => setName(e.target.value)}
              className="h-12 min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 text-base text-slate-100 outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30"
            />
            <button
              type="submit"
              disabled={busy || name.trim() === groupName}
              className="h-12 shrink-0 rounded-xl bg-cyan-400 px-5 font-semibold text-slate-950 active:bg-cyan-300 disabled:bg-slate-800 disabled:text-slate-500"
            >
              儲存
            </button>
          </form>
        ) : (
          <p className="px-1 text-lg text-slate-100">{groupName}</p>
        )}
      </Section>

      <Section title={`成員（${members.length}）`}>
        <ul
          id="member-list"
          className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900"
        >
          {(members.length > MEMBERS_FOLDED_MAX && !showAllMembers
            ? membersFolded(members)
            : members
          ).map((m) => (
            <li key={m.userId} className="flex items-center gap-3 px-3 py-2.5" data-testid="member">
              <MemberAvatar member={m} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-slate-100">
                  {m.name}
                  {m.isMe && <span className="ml-1 text-xs text-slate-500">（你）</span>}
                </p>
                {m.email && <p className="truncate text-xs text-slate-500">{m.email}</p>}
                {isAdmin ? (
                  <select
                    aria-label={`${m.name}對應的牌咖`}
                    value={m.playerName ?? ''}
                    disabled={busy}
                    onChange={(e) => {
                      const next = e.target.value
                      void run(
                        () =>
                          next
                            ? api.setPlayerLink(groupId, next, m.userId)
                            : api.setPlayerLink(groupId, m.playerName ?? '', null),
                        next ? `${m.name} 對應到牌咖「${next}」` : `已取消 ${m.name} 的牌咖連結`,
                      ).then((ok) => {
                        if (ok) void onLinksChanged?.()
                      })
                    }}
                    className="mt-1 h-8 max-w-full rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-slate-300"
                  >
                    <option value="">牌咖：未連結</option>
                    {players.map((p) => {
                      const taken = p.userId && p.userId !== m.userId
                      const owner = taken ? members.find((x) => x.userId === p.userId)?.name : undefined
                      return (
                        <option key={p.name} value={p.name} disabled={Boolean(taken)}>
                          牌咖：{p.name}
                          {taken ? `（${owner ?? '已連結別人'}）` : ''}
                        </option>
                      )
                    })}
                  </select>
                ) : (
                  <p className="truncate text-xs text-slate-500" data-testid="member-player">
                    {m.playerName ? `牌咖：${m.playerName}` : '還沒連結牌咖'}
                  </p>
                )}
              </div>
              {isAdmin ? (
                <>
                  <select
                    aria-label={`${m.name}的角色`}
                    value={m.role}
                    disabled={busy}
                    onChange={(e) => changeRole(m, e.target.value as GroupRole)}
                    className="h-10 rounded-lg border border-slate-700 bg-slate-950 px-2 text-sm text-slate-200"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                  {!m.isMe && (
                    <button
                      type="button"
                      aria-label={`移除 ${m.name}`}
                      disabled={busy}
                      onClick={() =>
                        setConfirm({
                          title: `把 ${m.name} 移出牌群？`,
                          message: '移除後他就看不到這個牌群，已記的紀錄會留著。要回來需要新的邀請連結。',
                          label: '移除',
                          run: () =>
                            run(() => api.removeMember(groupId, m.userId), `已移除 ${m.name}`).then(() => undefined),
                        })
                      }
                      className="h-10 rounded-lg px-2 text-sm text-rose-400 active:bg-rose-500/10 disabled:opacity-50"
                    >
                      移除
                    </button>
                  )}
                </>
              ) : (
                <span className="shrink-0 text-xs text-slate-400">{ROLE_LABELS[m.role]}</span>
              )}
            </li>
          ))}
        </ul>
        {members.length > MEMBERS_FOLDED_MAX && (
          <button
            type="button"
            aria-expanded={showAllMembers}
            aria-controls="member-list"
            onClick={() => setShowAllMembers((v) => !v)}
            className="h-11 w-full rounded-xl text-sm text-cyan-300 active:bg-slate-900"
          >
            {showAllMembers ? '收合成員 ▴' : `顯示全部 ${members.length} 位成員 ▾`}
          </button>
        )}
      </Section>

      {isAdmin && (
        <Section title="邀請朋友">
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-3">
            <div role="radiogroup" aria-label="邀請的角色" className="grid gap-2">
              {ROLES.map((r) => {
                const checked = inviteRole === r
                return (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    onClick={() => setInviteRole(r)}
                    className={`rounded-xl border px-3 py-2 text-left ${
                      checked ? 'border-cyan-400 bg-cyan-400/10' : 'border-slate-700 active:bg-slate-800'
                    }`}
                  >
                    <span className={`block ${checked ? 'text-cyan-100' : 'text-slate-100'}`}>{ROLE_LABELS[r]}</span>
                    <span className="block text-xs text-slate-500">{ROLE_HINTS[r]}</span>
                  </button>
                )
              })}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  setNewInvite(await api.createInvite(groupId, inviteRole))
                }, '已產生邀請連結，複製後傳給朋友')
              }
              className="h-12 w-full rounded-xl bg-cyan-400 font-semibold text-slate-950 active:bg-cyan-300 disabled:opacity-60"
            >
              產生{ROLE_LABELS[inviteRole]}邀請連結
            </button>
            {newInvite && (
              <LinkBox label="新的邀請連結" url={linkFor('join', newInvite.token)} onCopy={(u) => void copy(u)} />
            )}
            <p className="text-xs text-slate-500">連結 7 天內有效，可以多人使用。已經是成員的人打開，角色不會改變。</p>
          </div>

          {invites.length > 0 && (
            <ul aria-label="有效的邀請" className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900">
              {invites.map((i) => (
                <li key={i.id} className="flex items-center gap-2 px-3 py-2" data-testid="invite">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-100">{ROLE_LABELS[i.role]}</p>
                    <p className="text-xs text-slate-500">
                      {shortDate(i.expiresAt)} 到期・已有 {i.useCount} 人加入
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copy(linkFor('join', i.token))}
                    className="h-9 rounded-lg px-2 text-sm text-cyan-300 active:bg-cyan-400/10"
                  >
                    複製
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setConfirm({
                        title: '作廢這個邀請連結？',
                        message: '作廢後連結就不能再用來加入，已經加入的人不受影響。',
                        label: '作廢',
                        run: () =>
                          run(async () => {
                            await api.revokeInvite(i.id)
                            if (newInvite?.id === i.id) setNewInvite(null)
                          }, '已作廢邀請連結').then(() => undefined),
                      })
                    }
                    className="h-9 rounded-lg px-2 text-sm text-rose-400 active:bg-rose-500/10 disabled:opacity-50"
                  >
                    作廢
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {isAdmin && settings && (
        <Section title="看板連結">
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-3">
            <p className="text-sm text-slate-400">
              拿到連結的人不用登入就能看戰績與紀錄，不能修改。
              {settings.shareToken ? '' : '目前關閉。'}
            </p>
            {settings.shareToken ? (
              <>
                <LinkBox label="看板連結網址" url={linkFor('s', settings.shareToken)} onCopy={(u) => void copy(u)} />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setConfirm({
                        title: '重新產生看板連結？',
                        message: '舊的連結會立刻失效，要把新連結再傳給大家。',
                        label: '重新產生',
                        run: () =>
                          run(() => api.setShareLink(groupId, true).then(() => undefined), '已產生新的看板連結').then(
                            () => undefined,
                          ),
                      })
                    }
                    className="h-11 rounded-xl border border-slate-700 text-sm text-slate-200 active:bg-slate-800 disabled:opacity-50"
                  >
                    重新產生
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setConfirm({
                        title: '關閉看板連結？',
                        message: '關閉後沒登入的人就看不到，之後可以再開（會是新的連結）。',
                        label: '關閉',
                        run: () =>
                          run(() => api.setShareLink(groupId, false).then(() => undefined), '已關閉看板連結').then(
                            () => undefined,
                          ),
                      })
                    }
                    className="h-11 rounded-xl border border-rose-500/40 text-sm text-rose-300 active:bg-rose-500/10 disabled:opacity-50"
                  >
                    關閉連結
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(() => api.setShareLink(groupId, true).then(() => undefined), '已開啟看板連結')
                }
                className="h-11 w-full rounded-xl border border-cyan-400/40 text-sm text-cyan-200 active:bg-cyan-400/10 disabled:opacity-50"
              >
                開啟看板連結
              </button>
            )}
          </div>
        </Section>
      )}

      {me && (
        <div className="pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              setConfirm({
                title: `退出「${groupName}」？`,
                message:
                  isAdmin && adminCount === 1
                    ? '你是唯一的管理員，要先把另一位成員改成管理員才能退出。'
                    : '退出後就看不到這個牌群，你記的紀錄會留著。要回來需要新的邀請連結。',
                label: '退出',
                run: async () => {
                  const ok = await run(() => api.removeMember(groupId, me.userId), undefined, { reload: false })
                  if (ok) {
                    await onGroupsChanged()
                    onLeft()
                  }
                },
              })
            }
            className="h-12 w-full rounded-xl border border-rose-500/40 text-rose-300 active:bg-rose-500/10 disabled:opacity-50"
          >
            退出牌群
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ''}
        message={confirm?.message}
        confirmLabel={confirm?.label ?? ''}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const c = confirm
          setConfirm(null)
          void c?.run()
        }}
      />
    </div>
  )
}
