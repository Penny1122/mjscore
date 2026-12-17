import type { ReactNode } from 'react'
import { GoogleButton } from '../components/GoogleButton'

/** 還沒登入：說明與 Google 登入按鈕 */
export function LoginPage({ notice, onSignIn }: { notice?: ReactNode; onSignIn: () => Promise<string | null> }) {
  return (
    <div className="mx-auto max-w-sm space-y-6 px-4 pt-20 text-center">
      <div className="space-y-2">
        <img src="/favicon.svg" alt="" className="mx-auto size-24" />
        <h1 className="text-2xl font-semibold">麻將記分</h1>
        <p className="text-sm text-slate-400">記錄牌群的每一場輸贏、逐把計台與戰績。</p>
      </div>
      {notice && (
        <div role="status" className="rounded-xl border border-cyan-400/30 bg-cyan-400/10 p-3 text-sm text-cyan-100">
          {notice}
        </div>
      )}
      <GoogleButton onSignIn={onSignIn} />
      <p className="text-xs text-slate-600">只看戰績不用登入：請牌群的人給你看板連結。</p>
      <a href="/privacy.html" className="text-xs text-slate-500 underline underline-offset-4">
        隱私權政策
      </a>
    </div>
  )
}
