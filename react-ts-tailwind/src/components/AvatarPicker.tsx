import { useState, type ReactNode } from 'react'
import { AVATAR_GROUPS, avatarUrl } from '../lib/avatars'
import { Sheet } from './SeatDialogs'

type AvatarPickerProps = {
  /** 標題下方顯示是誰的頭像 */
  name?: string
  value: string | null
  busy?: boolean
  onConfirm: (avatar: string | null) => void
  onCancel: () => void
  /** 換掉預設標題「選擇「name」的頭像」 */
  title?: string
  /** 標題下方的說明；傳函式可以跟著目前選到的頭像變 */
  intro?: ReactNode | ((picked: string | null) => ReactNode)
  /** 沒選頭像時不能按確定 */
  requirePick?: boolean
  cancelLabel?: string
  confirmLabel?: string
  error?: string | null
}

/** 選擇頭像：吉祥物、萬子、筒子、索子、字牌 */
export function AvatarPicker({
  name,
  value,
  busy = false,
  onConfirm,
  onCancel,
  title,
  intro,
  cancelLabel = '取消',
  confirmLabel = '確定',
  error,
  requirePick = false,
}: AvatarPickerProps) {
  const [picked, setPicked] = useState<string | null>(value)
  return (
    <Sheet
      title={title ?? (name ? `選擇「${name}」的頭像` : '選擇頭像')}
      footer={
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-12 rounded-xl border border-slate-700 text-slate-300 active:bg-slate-800"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy || (requirePick && !picked)}
            onClick={() => onConfirm(picked)}
            className="col-span-2 h-12 rounded-xl bg-cyan-400 font-semibold text-slate-950 active:bg-cyan-300 disabled:opacity-60"
          >
            {confirmLabel}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {typeof intro === 'function' ? intro(picked) : intro}
        {error && (
          <p role="alert" className="text-sm text-rose-400">
            {error}
          </p>
        )}
        {AVATAR_GROUPS.map((g) => (
          <section key={g.title}>
            <h3 className="mb-2 text-sm font-semibold text-slate-300">{g.title}</h3>
            <div role="radiogroup" aria-label={g.title} className="grid grid-cols-5 gap-2">
              {g.items.map((item) => {
                const on = picked === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={item.label}
                    onClick={() => setPicked(on ? null : item.id)}
                    className={`relative flex aspect-square items-center justify-center rounded-xl border p-1 ${
                      on ? 'border-cyan-400 bg-cyan-400/15 ring-2 ring-cyan-400/40' : 'border-transparent active:bg-slate-800'
                    }`}
                  >
                    <img src={avatarUrl(item.id)} alt="" loading="lazy" className="size-full object-contain" />
                    {on && (
                      <span className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-cyan-400 text-xs font-bold text-slate-950">
                        ✓
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </section>
        ))}
        <p className="text-center text-xs text-slate-500">再點一次選到的頭像可以取消，不用頭像會顯示名字的第一個字。</p>
      </div>
    </Sheet>
  )
}
