import { useState } from 'react'
import { externalBrowserUrl, isLineInApp, LINE_LOGIN_ENABLED, takeAuthError } from '../lib/inAppBrowser'

export type SignInProvider = 'google' | 'line'
export type SignIn = (provider: SignInProvider) => Promise<string | null>

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="size-5">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

function LineLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5">
      <path
        fill="#fff"
        d="M12 3C6.5 3 2 6.6 2 11c0 3.9 3.5 7.2 8.3 7.9.3.1.8.2.9.5.1.3.1.7 0 1l-.1.9c0 .3-.2 1 .9.5s5.9-3.5 8-6c1.4-1.6 2-3.2 2-4.8C22 6.6 17.5 3 12 3Z"
      />
    </svg>
  )
}

/**
 * 登入按鈕：LINE（Supabase 設好才顯示）與 Google。
 * 在 LINE 內建瀏覽器裡 Google 不給登入，按 Google 時改用手機的瀏覽器重新打開這一頁。
 */
export function SignInButtons({ onSignIn, action = '登入' }: { onSignIn: SignIn; action?: string }) {
  const [busy, setBusy] = useState<SignInProvider | null>(null)
  // 從登入頁被導回來時，網址上可能帶著失敗原因
  const [error, setError] = useState<string | null>(takeAuthError)
  const inLine = isLineInApp()

  const start = async (provider: SignInProvider) => {
    if (provider === 'google' && inLine) {
      window.location.assign(externalBrowserUrl(window.location.href))
      return
    }
    setBusy(provider)
    setError(null)
    const message = await onSignIn(provider)
    // 成功時頁面會導到登入頁，不會回到這裡
    if (message) {
      setError(message)
      setBusy(null)
    }
  }

  const base = 'flex h-12 w-full items-center justify-center gap-2 rounded-xl font-semibold disabled:opacity-60'
  return (
    <div className="space-y-2">
      {LINE_LOGIN_ENABLED && (
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void start('line')}
          className={`${base} bg-[#06c755] text-white active:bg-[#05a847]`}
        >
          <LineLogo />
          {busy === 'line' ? '前往 LINE…' : `用 LINE ${action}`}
        </button>
      )}
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => void start('google')}
        className={`${base} border border-[#dadce0] bg-white text-[#1f1f1f] active:bg-[#e8eaed]`}
      >
        <GoogleLogo />
        {busy === 'google' ? '前往 Google…' : `用 Google ${action}`}
      </button>
      {inLine && (
        <p className="text-center text-xs text-slate-500" data-testid="line-browser-hint">
          LINE 裡不能用 Google 登入，按下會改用手機的瀏覽器開啟。
        </p>
      )}
      {error && (
        <p role="alert" className="text-center text-sm text-rose-400">
          登入失敗：{error}
        </p>
      )}
    </div>
  )
}
