import { describe, expect, it } from 'vitest'
import type { GameRecord } from '../types'
import { ME, monthGrid, myGames, myRecords, summarize, totalsBy } from './myStats'

let seq = 0
const record = (groupId: string, date: string, scores: Record<string, number>): GameRecord => ({
  id: `r${seq++}`,
  groupId,
  date,
  players: Object.entries(scores).map(([name, score], i) => ({ id: `p${i}`, name, score, rounds: 2 })),
  createdAt: date,
  updatedAt: date,
})

const links = [
  { groupId: 'g1', groupName: '樹兔姆', playerName: 'AA' },
  { groupId: 'g2', groupName: '公司', playerName: '小陳' },
]

const records = [
  record('g1', '2026-12-14', { AA: -140, BB: 100, CC: 40, DD: 0 }),
  record('g1', '2026-12-15', { AA: 0, BB: 0, CC: 0, DD: 0 }),
  record('g2', '2026-11-02', { 小陳: 300, BB: -300, 我: 0, X: 0 }),
  record('g1', '2026-10-01', { BB: 100, CC: -100, DD: 0, EE: 0 }), // 我沒打
  record('g3', '2026-10-05', { AA: 999, Q: -999 }), // 沒連結的牌群
]

describe('myRecords', () => {
  it('全部：只留有我的紀錄，我換成 ME；跨牌群時別人加上牌群名', () => {
    const mine = myRecords(records, links, 'all')
    expect(mine.map((r) => r.date).sort()).toEqual(['2026-11-02', '2026-12-14', '2026-12-15'])
    const first = mine.find((r) => r.date === '2026-12-14')!
    expect(first.players.map((p) => p.name)).toEqual([ME, 'BB（樹兔姆）', 'CC（樹兔姆）', 'DD（樹兔姆）'])
    // 別人剛好叫「我」
    const g2 = mine.find((r) => r.groupId === 'g2')!
    expect(g2.players.map((p) => p.name)).toEqual([ME, 'BB（公司）', '我（他人）（公司）', 'X（公司）'])
  })

  it('只看一個牌群：名字不加牌群名', () => {
    const mine = myRecords(records, links, 'g1')
    expect(mine).toHaveLength(2)
    expect(mine[0].players.map((p) => p.name)).toEqual([ME, 'BB', 'CC', 'DD'])
  })
})

describe('myGames、summarize、日曆', () => {
  const games = myGames(myRecords(records, links, 'all'), links)

  it('新到舊，帶牌群名', () => {
    expect(games.map((g) => [g.date, g.groupName, g.score])).toEqual([
      ['2026-12-15', '樹兔姆', 0],
      ['2026-12-14', '樹兔姆', -140],
      ['2026-11-02', '公司', 300],
    ])
  })

  it('勝敗：打平不算；勝場率 = 勝 ÷（勝＋敗）', () => {
    expect(summarize(games)).toEqual({ total: 160, games: 3, wins: 1, losses: 1, winRate: 0.5 })
    expect(summarize([])).toEqual({ total: 0, games: 0, wins: 0, losses: 0, winRate: 0 })
  })

  it('每天、每月總分', () => {
    expect(totalsBy(games, 'day').get('2026-12-14')).toBe(-140)
    expect(totalsBy(games, 'month')).toEqual(
      new Map([
        ['2026-12', -140],
        ['2026-11', 300],
      ]),
    )
  })

  it('月曆格從週一開始，補滿整週', () => {
    // 2026-12-01 是週二
    const grid = monthGrid(2026, 12)
    expect(grid[0]).toEqual({ date: '2026-11-30', inMonth: false })
    expect(grid[1]).toEqual({ date: '2026-12-01', inMonth: true })
    expect(grid).toHaveLength(35)
    expect(grid[34]).toEqual({ date: '2027-01-03', inMonth: false })
  })
})
