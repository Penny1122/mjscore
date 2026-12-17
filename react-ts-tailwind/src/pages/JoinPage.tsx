import { useEffect, useState } from 'react'
import { toApiError, type Api, type InviteInfo } from '../lib/api'
import { ROLE_LABELS } from '../lib/roles'
import { GoogleButton } from '../components/GoogleButton'

type JoinPageProps = {
  api: Api
  token: string
  /** 已登入的帳號 id；沒登入為 null */
  userId: string | null
  onSignIn: () => Promise<string | null>
  /** 加入（或本來就是成員）後進入牌群 */
  onEnter: (groupId: string) => void
  onHome: () => void
}

/** 邀請連結：顯示要加入哪個牌群、什麼角色；登入後按加入 */
export function JoinPage({ api, token, userId, onSignIn, onEnter, onHome }: JoinPageProps) {
  // 登入狀態改變時重新讀，才知道目前在這一群的角色
  const [loaded, setLoaded] = useState<{ key: string; info?: InviteInfo; error?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [joinError, setJoinError] = useState<string | null>(null)
  const key = `${token}|${userId ?? ''}`

  useEffect(() => {
    let active = true
    api.getInvite(token).then(
      (info) => active && setLoaded({ key, info }),
      (e) => active && setLoaded({ key, error: toApiError(e).message }),
    )
    return () => {
      active = false
    }
  }, [api, token, key])

  const shell = (children: React.ReactNode) => (
    <div className="mx-auto max-w-sm space-y-5 px-4 pt-16 text-center">
      <img src="/favicon.svg" alt="" className="mx-auto size-20" />
      {children}
    </div>
  )

  if (!loaded || loaded.key !== key) return shell(<p className="text-slate-400">讀取邀請…</p>)
  if (!loaded.info) {
    return shell(
      <>
        <p role="alert" className="text-rose-300">
          {loaded.error}
        </p>
        <p className="text-sm text-slate-500">請向牌群的管理員要一個新的邀請連結。</p>
        <button type="button" onClick={onHome} className="h-11 text-sm text-cyan-300 underline">
          回首頁
        </button>
      </>,
    )
  }

  const { info } = loaded
  const title = (
    <div className="space-y-1">
      <p className="text-sm text-slate-400">邀請你加入</p>
      <h1 className="text-2xl font-semibold" data-testid="invite-group">
        {info.groupName}
      </h1>
      <p className="text-sm text-slate-400">
        角色：<span className="text-cyan-200">{ROLE_LABELS[info.role]}</span>
      </p>
    </div>
  )

  if (!userId) {
    return shell(
      <>
        {title}
        <GoogleButton onSignIn={onSignIn} label="用 Google 登入後加入" />
      </>,
    )
  }

  if (info.currentRole) {
    return shell(
      <>
        {title}
        <p role="status" className="text-sm text-slate-300">
          你已經是這個牌群的{ROLE_LABELS[info.currentRole]}，角色不會改變。
        </p>
        <button
          type="button"
          onClick={() => onEnter(info.groupId)}
          className="h-12 w-full rounded-xl bg-cyan-400 font-semibold text-slate-950 active:bg-cyan-300"
        >
          進入牌群
        </button>
      </>,
    )
  }

  return shell(
    <>
      {title}
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setJoinError(null)
          try {
            const res = await api.acceptInvite(token)
            onEnter(res.groupId)
          } catch (e) {
            setJoinError(toApiError(e).message)
            setBusy(false)
          }
        }}
        className="h-12 w-full rounded-xl bg-cyan-400 font-semibold text-slate-950 active:bg-cyan-300 disabled:opacity-60"
      >
        {busy ? '加入中…' : '加入'}
      </button>
      {joinError && (
        <p role="alert" className="text-sm text-rose-400">
          {joinError}
        </p>
      )}
    </>,
  )
}
