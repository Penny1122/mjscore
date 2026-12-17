import type { KnownPlayer } from '../types'

/**
 * 引導成員連結「這位牌咖是我」：
 * - 猜名字：帳號名字跟名單上的牌咖一樣（或互相包含、只有一位符合）時先問「你是 X 嗎？」
 * - 關掉提醒：「我不在名單上」或總覽提醒按 ✕ 之後，這台裝置對這個帳號與牌群不再提醒
 */

const norm = (s: string) => s.normalize('NFKC').replace(/\s+/g, '').toLowerCase()

/** 還沒被任何人連結的牌咖 */
export function unlinkedPlayers(players: KnownPlayer[]): KnownPlayer[] {
  return players.filter((p) => !p.userId)
}

/** 從帳號名字猜是哪一位牌咖；猜不到或有好幾位可能時回傳 null */
export function guessPlayer(accountName: string, players: KnownPlayer[]): string | null {
  const me = norm(accountName)
  if (!me) return null
  const exact = players.filter((p) => norm(p.name) === me)
  if (exact.length === 1) return exact[0].name
  if (exact.length > 1) return null
  // 只有一個字的名字太容易誤中，不拿來比包含
  const partial = players.filter((p) => {
    const name = norm(p.name)
    return name.length >= 2 && (me.includes(name) || name.includes(me))
  })
  return partial.length === 1 ? partial[0].name : null
}

const key = (userId: string, groupId: string) => `mjscore.linkPrompt.${userId}.${groupId}`

export function isLinkPromptDismissed(userId: string, groupId: string): boolean {
  try {
    return localStorage.getItem(key(userId, groupId)) === '1'
  } catch {
    return false
  }
}

export function dismissLinkPrompt(userId: string, groupId: string): void {
  try {
    localStorage.setItem(key(userId, groupId), '1')
  } catch {
    // 無法儲存時只在這次開啟期間有效
  }
}
