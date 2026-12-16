import type { GameRecord } from '../types'
import type { MyPlayer } from './api'
import { chronological } from './stats'

/** 個人戰績裡代表自己的名字（各牌群連結的牌咖都換成這個，才能跨牌群一起算） */
export const ME = '我'

/** 我的一場 */
export type MyGame = {
  recordId: string
  groupId: string
  groupName: string
  date: string
  venue?: string
  score: number
  rounds: number
}

export type MySummary = {
  total: number
  games: number
  wins: number
  losses: number
  /** 勝 ÷（勝＋敗）；打平不算；沒有勝負為 0 */
  winRate: number
}

/** 範圍：全部或某個牌群 id */
export type Scope = 'all' | string

/**
 * 範圍內有我的紀錄，我的牌咖換成 ME（別人剛好也叫「我」的改成「我（他人）」）。
 * 跨好幾個牌群時，其他人名字後面加牌群名，不同牌群的同名牌咖不會被當成同一人。
 */
export function myRecords(records: GameRecord[], links: MyPlayer[], scope: Scope): GameRecord[] {
  const mine = new Map(links.map((l) => [l.groupId, l]))
  const inScope = records.filter(
    (r) =>
      r.groupId !== undefined &&
      (scope === 'all' || r.groupId === scope) &&
      mine.has(r.groupId) &&
      r.players.some((p) => p.name === mine.get(r.groupId!)!.playerName),
  )
  const multiGroup = new Set(inScope.map((r) => r.groupId)).size > 1
  return inScope.map((r) => {
    const link = mine.get(r.groupId!)!
    return {
      ...r,
      players: r.players.map((p) => {
        if (p.name === link.playerName) return { ...p, name: ME }
        const other = p.name === ME ? `${ME}（他人）` : p.name
        return { ...p, name: multiGroup ? `${other}（${link.groupName}）` : other }
      }),
    }
  })
}

/** 我的每一場，新到舊 */
export function myGames(records: GameRecord[], links: MyPlayer[]): MyGame[] {
  const names = new Map(links.map((l) => [l.groupId, l.groupName]))
  return chronological(records)
    .reverse()
    .flatMap((r) => {
      const me = r.players.find((p) => p.name === ME)
      if (!me || !r.groupId) return []
      return [
        {
          recordId: r.id,
          groupId: r.groupId,
          groupName: names.get(r.groupId) ?? '',
          date: r.date,
          venue: r.venue,
          score: me.score,
          rounds: me.rounds,
        },
      ]
    })
}

export function summarize(games: MyGame[]): MySummary {
  const wins = games.filter((g) => g.score > 0).length
  const losses = games.filter((g) => g.score < 0).length
  return {
    total: games.reduce((sum, g) => sum + g.score, 0),
    games: games.length,
    wins,
    losses,
    winRate: wins + losses > 0 ? wins / (wins + losses) : 0,
  }
}

/** 日曆用：key 是 YYYY-MM-DD（看月）或 YYYY-MM（看年），值是那天／那個月的總分 */
export function totalsBy(games: MyGame[], unit: 'day' | 'month'): Map<string, number> {
  const totals = new Map<string, number>()
  for (const g of games) {
    const key = unit === 'day' ? g.date : g.date.slice(0, 7)
    totals.set(key, (totals.get(key) ?? 0) + g.score)
  }
  return totals
}

/** 某個月的日曆格（週一開始），前後補上個月、下個月的日子；每格 YYYY-MM-DD */
export function monthGrid(year: number, month: number): { date: string; inMonth: boolean }[] {
  const first = new Date(Date.UTC(year, month - 1, 1))
  // getUTCDay：0 = 週日；換成週一 = 0
  const lead = (first.getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const weeks = Math.ceil((lead + days) / 7)
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const d = new Date(Date.UTC(year, month - 1, 1 - lead + i))
    return { date: d.toISOString().slice(0, 10), inMonth: d.getUTCMonth() === month - 1 }
  })
}
