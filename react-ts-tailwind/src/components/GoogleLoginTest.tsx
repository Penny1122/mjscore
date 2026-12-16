import { useState } from 'react'
import type { AuthState } from '../lib/useAuth'

/** 牌群功能開發中：測試 Google 登入是否接通（只在本機開發時顯示） */
export function GoogleLoginTest({ state }: { state: AuthState }) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { loading, user } = state
  const name = (user?.user_metadata?.full_name as string | undefined) ?? user?.email
  const avatar = user?.user_metadata?.avatar_url as string | undefined

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true)
    setError(null)
    const message = await action()
    setBusy(false)
    if (message) setError(message)
  }

  return (
    <section
      aria-label="Google 登入測試"
      className="mt-8 space-y-3 rounded-2xl border border-dashed border-slate-700 p-4 text-sm"
    >
      <p className="text-xs text-slate-500">開發中・Google 登入測試（只在本機顯示，不影響編輯密碼）</p>
      {loading ? (
        <p className="text-slate-400">讀取登入狀態…</p>
      ) : user ? (
        <div className="flex items-center gap-3">
          {avatar && <img src={avatar} alt="" referrerPolicy="no-referrer" className="size-10 rounded-full" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-slate-100" data-testid="auth-name">
              {name}
            </p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(state.signOut)}
            className="h-10 rounded-xl border border-slate-700 px-3 text-slate-200 active:bg-slate-800 disabled:opacity-50"
          >
            登出
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(state.signInWithGoogle)}
          className="h-11 w-full rounded-xl bg-white font-semibold text-slate-900 active:bg-slate-200 disabled:opacity-50"
        >
          用 Google 登入
        </button>
      )}
      {error && (
        <p role="alert" className="text-rose-400">
          登入失敗：{error}
        </p>
      )}
    </section>
  )
}
