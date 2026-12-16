import { describe, expect, it } from 'vitest'
import type { LiveGameSettings, LiveHand } from '../types'
import { replayHands } from './handReplay'
import { HOUSE, playerStats, settle, validateFinish } from './liveResult'

const SEATS: LiveHand['seats'] = ['A', 'B', 'C', 'D']
const settings: LiveGameSettings = {
  baseAmount: 100,
  taiAmount: 20,
  firstDealer: 0,
  houseFee: { mode: 'none' },
  allowMultiWin: true,
}
const zero: LiveHand['topUp'] = [0, 0, 0, 0]

function replayOk(s: LiveGameSettings, hands: LiveHand[]) {
  const r = replayHands(s, hands)
  if (!r.ok) throw new Error(r.message)
  return r
}

describe('成績統計', () => {
  it('算每人打幾把、自摸、胡牌、放槍、詐胡，依輸贏排名，同分同名次', () => {
    const r = replayOk(settings, [
      { seats: SEATS, result: 'discard', wins: [{ seat: 1, tai: 1 }], loserSeat: 2, topUp: zero }, // C 放槍給 B 120
      { seats: ['A', 'B', 'E', 'D'], result: 'draw', wins: [], topUp: zero }, // C 下桌換 E
    ])
    const stats = playerStats(r)
    expect(stats.map((s) => [s.rank, s.name, s.score])).toEqual([
      [1, 'B', 120],
      [2, 'A', 0],
      [2, 'D', 0],
      [2, 'E', 0],
      [5, 'C', -120],
    ])
    expect(stats.find((s) => s.name === 'B')).toMatchObject({ hands: 2, wins: 1, discards: 0, selfDraws: 0 })
    expect(stats.find((s) => s.name === 'C')).toMatchObject({ hands: 1, discards: 1 })
    expect(stats.find((s) => s.name === 'E')).toMatchObject({ hands: 1 })
  })

  it('雙響每位胡牌者都算一次胡牌，放槍者算一次放槍；自摸與詐胡分開算', () => {
    const r = replayOk(settings, [
      { seats: SEATS, result: 'discard', wins: [{ seat: 1, tai: 0 }, { seat: 2, tai: 0 }], loserSeat: 3, topUp: zero },
      { seats: SEATS, result: 'self_draw', wins: [{ seat: 0, tai: 1 }], topUp: zero },
      { seats: SEATS, result: 'false_win', wins: [{ seat: 0, tai: 0 }], topUp: zero },
    ])
    const by = Object.fromEntries(playerStats(r).map((s) => [s.name, s]))
    expect(by.B.wins).toBe(1)
    expect(by.C.wins).toBe(1)
    expect(by.D.discards).toBe(1)
    expect(by.A).toMatchObject({ selfDraws: 1, falseWins: 1, hands: 3 })
  })

  it('罰台記在被罰的人，不算把數', () => {
    const r = replayOk(settings, [
      { seats: SEATS, result: 'draw', wins: [], topUp: zero },
      { seats: SEATS, result: 'penalty', wins: [{ seat: 0, tai: 1 }], loserSeat: 2, topUp: zero },
    ])
    const by = Object.fromEntries(playerStats(r).map((s) => [s.name, s]))
    expect(by.C).toMatchObject({ penalties: 1, hands: 1, score: -20 })
    expect(by.A).toMatchObject({ penalties: 0, hands: 1, score: 20 })
  })
})

describe('結算：誰付誰', () => {
  it('欠最多的先付給收最多的，筆數少', () => {
    expect(
      settle([
        { name: '姆斯', score: 2780 },
        { name: '瑋', score: 200 },
        { name: '大樹', score: -540 },
        { name: '哈嘻', score: -2440 },
      ]),
    ).toEqual([
      { from: '哈嘻', to: '姆斯', amount: 2440 },
      { from: '大樹', to: '姆斯', amount: 340 },
      { from: '大樹', to: '瑋', amount: 200 },
    ])
  })

  it('平手的人不用付；東錢計入時東錢也要收', () => {
    expect(settle([{ name: 'A', score: 0 }, { name: 'B', score: 100 }, { name: 'C', score: -300 }], 200)).toEqual([
      { from: 'C', to: HOUSE, amount: 200 },
      { from: 'C', to: 'B', amount: 100 },
    ])
    expect(settle([{ name: 'A', score: 0 }])).toEqual([])
  })
})

describe('結束牌局的將數與東錢', () => {
  it('將數要正整數；東錢不計入時可空白或填 0 以上整數', () => {
    expect(validateFinish([{ name: 'A', value: '2' }], '', true)).toEqual({
      input: { houseFee: null, rounds: [{ name: 'A', rounds: 2 }] },
    })
    expect(validateFinish([{ name: 'A', value: '1' }], '300', true)).toMatchObject({ input: { houseFee: 300 } })
    expect(validateFinish([{ name: 'A', value: '1' }], '300', false)).toMatchObject({ input: { houseFee: null } })
    expect(validateFinish([{ name: 'A', value: '0' }, { name: 'B', value: '' }], 'x', true)).toEqual({
      errors: { A: '將數需為正整數', B: '將數需為正整數', [HOUSE]: '東錢需為 0 以上的整數' },
      message: 'A：將數需為正整數、B：將數需為正整數、東錢：東錢需為 0 以上的整數',
    })
  })
})
