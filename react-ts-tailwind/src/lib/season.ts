import type { GameRecord } from '../types'

/** 賽季：一年一季（以紀錄日期的年份劃分）；'all' 是全部紀錄 */
export type Season = number | 'all'

export const seasonOf = (date: string): number => Number(date.slice(0, 4))

/** 可選的賽季：本賽季（今年，就算還沒紀錄）加上有紀錄的年份，新到舊 */
export function seasonOptions(records: GameRecord[], today: string): number[] {
  const years = new Set(records.map((r) => seasonOf(r.date)))
  years.add(seasonOf(today))
  return [...years].sort((a, b) => b - a)
}

export function inSeason(records: GameRecord[], season: Season): GameRecord[] {
  return season === 'all' ? records : records.filter((r) => seasonOf(r.date) === season)
}

export function seasonLabel(season: Season, today: string): string {
  if (season === 'all') return '全部'
  return season === seasonOf(today) ? `${season} 賽季（本賽季）` : `${season} 賽季`
}
