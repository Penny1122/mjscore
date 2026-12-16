import { describe, expect, it } from 'vitest'
import type { GameRecord } from '../types'
import { inSeason, seasonLabel, seasonOptions } from './season'

const rec = (id: string, date: string): GameRecord => ({
  id,
  date,
  players: [],
  createdAt: date,
  updatedAt: date,
})

const records = [rec('a', '2025-03-01'), rec('b', '2026-01-01'), rec('c', '2026-12-31'), rec('d', '2024-07-07')]

describe('賽季', () => {
  it('選項：今年加上有紀錄的年份，新到舊', () => {
    expect(seasonOptions(records, '2026-12-16')).toEqual([2026, 2025, 2024])
    // 新的一年還沒紀錄也有本賽季
    expect(seasonOptions(records, '2027-01-02')).toEqual([2027, 2026, 2025, 2024])
  })

  it('依年份篩選，含頭尾兩天；全部不篩', () => {
    expect(inSeason(records, 2026).map((r) => r.id)).toEqual(['b', 'c'])
    expect(inSeason(records, 'all')).toHaveLength(4)
  })

  it('名稱標出本賽季', () => {
    expect(seasonLabel(2026, '2026-12-16')).toBe('2026 賽季（本賽季）')
    expect(seasonLabel(2025, '2026-12-16')).toBe('2025 賽季')
    expect(seasonLabel('all', '2026-12-16')).toBe('全部')
  })
})
