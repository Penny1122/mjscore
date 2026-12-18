import { describe, expect, it } from 'vitest'
import type { LiveGameSettings, LiveHand } from '../types'
import { replayHands } from './handReplay'
import { gameSummary, handsInRange, highlights, jiangsOf, playerRows, ratio, scoreTrend } from './liveStats'

const SEATS: LiveHand['seats'] = ['A', 'B', 'C', 'D']
const settings: LiveGameSettings = {
  baseAmount: 100,
  taiAmount: 20,
  firstDealer: 0,
  houseFee: { mode: 'none' },
  allowMultiWin: true,
}
const zero: LiveHand['topUp'] = [0, 0, 0, 0]

function replayed(hands: LiveHand[]) {
  const r = replayHands(settings, hands)
  if (!r.ok) throw new Error(r.message)
  return r.hands
}

// A 是莊
const hands = replayed([
  { seats: SEATS, result: 'self_draw', wins: [{ seat: 0, tai: 2 }], topUp: zero }, // A 莊自摸 2 台，連莊
  { seats: SEATS, result: 'discard', wins: [{ seat: 1, tai: 3 }], loserSeat: 2, topUp: zero }, // C 放槍給 B 3 台
  { seats: SEATS, result: 'penalty', wins: [{ seat: 3, tai: 1 }], loserSeat: 0, topUp: zero }, // A 被罰給 D
  { seats: SEATS, result: 'draw', wins: [], topUp: zero }, // 流局
])

describe('數據統計：玩家', () => {
  it('分數含罰台；把數、贏輸平不含罰台；自摸、胡牌、放槍、被自摸、罰台', () => {
    const rows = playerRows(hands, ['A', 'B', 'C', 'D'])
    const a = rows.find((r) => r.name === 'A')!
    const b = rows.find((r) => r.name === 'B')!
    const c = rows.find((r) => r.name === 'C')!
    const d = rows.find((r) => r.name === 'D')!
    expect(rows.map((r) => r.name)).toEqual(['A', 'B', 'C', 'D'])
    expect(a).toMatchObject({ hands: 3, won: 1, lost: 0, even: 2, selfDraws: 1, penalties: 1 })
    expect(b).toMatchObject({ hands: 3, won: 1, lost: 1, wins: 1, selfDrawn: 1 })
    expect(c).toMatchObject({ discards: 1, selfDrawn: 1, lost: 2, even: 1 })
    expect(d.score).toBeGreaterThan(-a.score) // D 收到罰台
    expect(rows.reduce((sum, r) => sum + r.score, 0)).toBe(0)
    expect(ratio(a.won, a.hands)).toBeCloseTo(1 / 3)
    expect(ratio(0, 0)).toBeNull()
  })

  it('依將篩選；沒上桌的人不列', () => {
    expect(jiangsOf(hands)).toEqual([1])
    expect(handsInRange(hands, 2)).toEqual([])
    expect(playerRows(handsInRange(hands, 2), ['A', 'B'])).toEqual([])
  })
})

describe('數據統計：牌局', () => {
  it('牌局數據不含罰台', () => {
    expect(gameSummary(hands)).toEqual({ hands: 3, selfDraws: 1, wins: 1, draws: 1, falseWins: 0 })
  })

  it('玩家表現：自摸王、胡牌王、放槍王、單把最高、連莊、最高台數', () => {
    const h = highlights(hands, playerRows(hands, []))
    expect(h.selfDraw).toEqual({ value: 1, names: ['A'] })
    expect(h.win).toEqual({ value: 1, names: ['B'] })
    expect(h.discard).toEqual({ value: 1, names: ['C'] })
    expect(h.bestHand.names).toEqual(['A'])
    // 第 2 把 A 連 1
    expect(h.longestStreak).toEqual({ value: 1, names: ['A'] })
    expect(h.streakKing.names).toEqual(['A'])
    expect(h.maxTai).toEqual({ value: 3, names: ['B'] })
    expect(highlights([], []).selfDraw).toEqual({ value: 0, names: [] })
  })

  it('分數走勢：起點 0，罰台併進前一局；依將只有一點', () => {
    const byHand = scoreTrend(hands, ['A', 'B', 'C', 'D'], 'hand')
    expect(byHand.points).toBe(4)
    const a = byHand.series[0].values
    expect(a[0]).toBe(0)
    expect(a.at(-1)).toBe(playerRows(hands, []).find((r) => r.name === 'A')!.score)
    expect(scoreTrend(hands, ['A'], 'jiang').points).toBe(2)
    expect(scoreTrend(hands, ['A'], 'round').points).toBe(2)
  })
})
