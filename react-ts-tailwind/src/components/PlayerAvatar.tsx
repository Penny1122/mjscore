import { avatarLabel, avatarUrl, isAvatarId, isTileAvatar } from '../lib/avatars'
import { useAvatarOf } from '../lib/avatarContext'

type PlayerAvatarProps = {
  /** 牌咖名字：沒給 avatar 時用名字查，沒選頭像時顯示名字的第一個字 */
  name: string
  /** 直接指定頭像（例如還沒存的新牌咖）；undefined 時用名字查 */
  avatar?: string | null
  /** Tailwind 尺寸，例：size-8 */
  size?: string
}

/** 牌咖頭像；沒選時顯示名字第一個字的圓形 */
export function PlayerAvatar({ name, avatar, size = 'size-8' }: PlayerAvatarProps) {
  const looked = useAvatarOf(name)
  const id = avatar === undefined ? looked : avatar
  if (isAvatarId(id)) {
    return (
      <img
        src={avatarUrl(id)}
        alt=""
        title={avatarLabel(id)}
        data-avatar={id}
        className={`${size} shrink-0 object-contain ${isTileAvatar(id) ? 'py-px' : ''}`}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className={`${size} flex shrink-0 items-center justify-center rounded-full bg-slate-700 text-[0.8em] font-semibold text-slate-200`}
    >
      {[...name.trim()][0] ?? '?'}
    </span>
  )
}
