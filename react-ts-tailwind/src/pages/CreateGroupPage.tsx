import { useState, type FormEvent } from 'react'

/** 建立牌群：自己是管理員，之後再邀請朋友 */
export function CreateGroupPage({
  intro,
  onCreate,
  onCancel,
}: {
  /** 還沒有任何牌群時的說明 */
  intro?: string
  /** 回傳錯誤訊息；成功回傳 null */
  onCreate: (name: string) => Promise<string | null>
  onCancel?: () => void
}) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || trimmed.length > 30) {
      setError('牌群名稱需為 1 到 30 個字')
      return
    }
    setBusy(true)
    setError(null)
    const message = await onCreate(trimmed)
    setBusy(false)
    if (message) setError(message)
  }

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-sm space-y-4 px-4 pt-16">
      <div className="space-y-2 text-center">
        <img src="/favicon.svg" alt="" className="mx-auto size-20" />
        <h1 className="text-xl font-semibold">建立牌群</h1>
        {intro && <p className="text-sm text-slate-400">{intro}</p>}
      </div>
      <div>
        <label htmlFor="group-name" className="mb-1.5 block text-sm text-slate-400">
          牌群名稱
        </label>
        <input
          id="group-name"
          value={name}
          maxLength={30}
          onChange={(e) => setName(e.target.value)}
          placeholder="例：週五牌咖"
          className={`h-12 w-full rounded-xl border bg-slate-950 px-3 text-base text-slate-100 outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30 ${
            error ? 'border-rose-500' : 'border-slate-700'
          }`}
        />
        {error && (
          <p role="alert" className="mt-1.5 text-sm text-rose-400">
            {error}
          </p>
        )}
      </div>
      <button
        type="submit"
        disabled={busy}
        className="h-12 w-full rounded-xl bg-cyan-400 font-semibold text-slate-950 active:bg-cyan-300 disabled:opacity-60"
      >
        {busy ? '建立中…' : '建立'}
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel} className="h-11 w-full text-sm text-slate-400">
          取消
        </button>
      )}
      <p className="text-center text-xs text-slate-600">建立的人是管理員，可以邀請朋友加入。</p>
    </form>
  )
}
