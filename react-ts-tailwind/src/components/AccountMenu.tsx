import type { User } from '@supabase/supabase-js'
import type { MyGroup } from '../lib/api'
import { ROLE_LABELS } from '../lib/roles'
import { Sheet } from './SeatDialogs'

const userName = (user: User) =>
  (user.user_metadata?.full_name as string | undefined) ??
  (user.user_metadata?.name as string | undefined) ??
  user.email?.split('@')[0] ?? '我'

export function Avatar({ user, size = 'size-8' }: { user: User; size?: string }) {
  // Google 給 avatar_url；LINE（OIDC）給 picture
  const url = (user.user_metadata?.avatar_url ?? user.user_metadata?.picture) as string | undefined
  return url ? (
    <img src={url} alt="" referrerPolicy="no-referrer" className={`${size} rounded-full`} />
  ) : (
    <span className={`${size} flex items-center justify-center rounded-full bg-cyan-400/20 text-sm text-cyan-100`}>
      {userName(user).slice(0, 1)}
    </span>
  )
}

type AccountMenuProps = {
  user: User
  groups: MyGroup[]
  currentGroupId: string | null
  onSwitch: (groupId: string) => void
  onCreate: () => void
  /** 打開目前牌群的成員與設定；不在牌群裡時沒有 */
  onOpenGroup?: () => void
  /** 管理員：直接到邀請朋友 */
  onInvite?: () => void
  /** 打開我的戰績（跨牌群） */
  onOpenMe?: () => void
  onSignOut: () => void
  onClose: () => void
}

/** 帳號與牌群：切換牌群、建立牌群、登出 */
export function AccountMenu({
  user,
  groups,
  currentGroupId,
  onSwitch,
  onCreate,
  onOpenGroup,
  onOpenMe,
  onInvite,
  onSignOut,
  onClose,
}: AccountMenuProps) {
  return (
    <Sheet
      title="帳號與牌群"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="h-11 w-full rounded-xl border border-slate-700 text-slate-200 active:bg-slate-800"
        >
          關閉
        </button>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <Avatar user={user} size="size-11" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-slate-100" data-testid="account-name">
              {userName(user)}
            </p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="h-10 rounded-xl border border-slate-700 px-3 text-sm text-slate-300 active:bg-slate-800"
          >
            登出
          </button>
        </div>

        {onOpenMe && (
          <button
            type="button"
            onClick={onOpenMe}
            className="flex h-12 w-full items-center justify-between rounded-xl bg-cyan-400/10 px-3 text-cyan-100 active:bg-cyan-400/20"
          >
            <span>我的戰績</span>
            <span aria-hidden="true">›</span>
          </button>
        )}

        {onInvite && (
          <button
            type="button"
            onClick={onInvite}
            className="flex h-12 w-full items-center justify-between rounded-xl bg-cyan-400/10 px-3 text-cyan-100 active:bg-cyan-400/20"
          >
            <span>邀請朋友</span>
            <span aria-hidden="true">›</span>
          </button>
        )}

        {onOpenGroup && (
          <button
            type="button"
            onClick={onOpenGroup}
            className="flex h-12 w-full items-center justify-between rounded-xl bg-cyan-400/10 px-3 text-cyan-100 active:bg-cyan-400/20"
          >
            <span>牌群成員與設定</span>
            <span aria-hidden="true">›</span>
          </button>
        )}

        <section aria-label="我的牌群" className="space-y-2">
          <h3 className="text-sm text-slate-400">我的牌群</h3>
          <ul className="space-y-2">
            {groups.map((g) => {
              const current = g.id === currentGroupId
              return (
                <li key={g.id}>
                  <button
                    type="button"
                    aria-current={current ? 'true' : undefined}
                    onClick={() => onSwitch(g.id)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left ${
                      current ? 'border-cyan-400 bg-cyan-400/10' : 'border-slate-700 active:bg-slate-800'
                    }`}
                  >
                    <span className={current ? 'text-cyan-100' : 'text-slate-100'}>{g.name}</span>
                    <span className="text-xs text-slate-400">{ROLE_LABELS[g.role]}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          <button
            type="button"
            onClick={onCreate}
            className="h-11 w-full rounded-xl border border-dashed border-slate-600 text-sm text-slate-300 active:bg-slate-800"
          >
            ＋ 建立牌群
          </button>
        </section>
      </div>
    </Sheet>
  )
}
