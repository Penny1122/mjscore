import { useState } from 'react'
import { AVATAR_GROUPS, avatarUrl } from '../lib/avatars'
import { Sheet } from './SeatDialogs'

type AvatarPickerProps = {
  /** 標題下方顯示是誰的頭像 */
  name?: string
  value: string | null
  busy?: boolean
  onConfirm: (avatar: string | null) => void
  onCancel: () => void
}

/** 選擇頭像：吉祥物、萬子、筒子、索子、字牌 */
export function AvatarPicker({ name, value, busy = false, onConfirm, onCancel }: AvatarPickerProps) {
  const [picked, setPicked] = useState<string | null>(value)
  return (
    <Sheet
      title={name ? `選擇「${name}」的頭像` : '選擇頭像'}
      footer={
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-12 rounded-xl border border-slate-700 text-slate-300 active:bg-slate-800"
          >
            取消
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm(picked)}
            className="col-span-2 h-12 rounded-xl bg-cyan-400 font-semibold text-slate-950 active:bg-cyan-300 disabled:opacity-60"
          >
            確定
          </button>
        </div>
      }
    >
      <div className="space-y-4">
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
