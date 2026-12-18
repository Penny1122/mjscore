// 逐把計台的「數據統計」分頁：每位玩家的勝率與攻守、整場的牌局數據、玩家表現、分數走勢。
// 「一把」不含罰台（喊碰不碰）：罰台只算進分數與罰台次數。

import type { ReplayedHand } from './handReplay'

/** 數據區間：全部，或只看某一將 */
export type LiveRange = 'all' | number

export function handsInRange(hands: ReplayedHand[], range: LiveRange): ReplayedHand[] {
  return range === 'all' ? hands : hands.filter((h) => h.before.jiang === range)
}

/** 有記到的將（數據區間的選項） */
export function jiangsOf(hands: ReplayedHand[]): number[] {
  return [...new Set(hands.map((h) => h.before.jiang))]
}

export type PlayerRow = {
  name: string
  score: number
  /** 上桌打了幾把（不含罰台） */
  hands: number
  /** 這幾把裡贏錢、輸錢、沒輸沒贏的把數 */
  won: number
  lost: number
  even: number
  selfDraws: number
  /** 放槍胡（不含自摸） */
  wins: number
  discards: number
  /** 別人自摸時自己也在桌上 */
  selfDrawn: number
  falseWins: number
  penalties: number
}

const name = (h: ReplayedHand, seat: number) => h.hand.seats[seat].trim()

/** 每位玩家一列，依 order 排（沒列在 order 的照出現順序排在後面） */
export function playerRows(hands: ReplayedHand[], order: string[]): PlayerRow[] {
  const rows = new Map<string, PlayerRow>()
  const row = (n: string) => {
    let r = rows.get(n)
    if (!r) {
      r = { name: n, score: 0, hands: 0, won: 0, lost: 0, even: 0, selfDraws: 0, wins: 0, discards: 0, selfDrawn: 0, falseWins: 0, penalties: 0 }
      rows.set(n, r)
    }
    return r
  }
  for (const n of order) row(n.trim())
  for (const h of hands) {
    const { hand } = h
    hand.seats.forEach((_, seat) => (row(name(h, seat)).score += h.amounts[seat]))
    if (hand.result === 'penalty') {
      row(name(h, hand.loserSeat!)).penalties += 1
      continue
    }
    const winners = new Set(hand.wins.map((w) => w.seat))
    hand.seats.forEach((_, seat) => {
      const r = row(name(h, seat))
      r.hands += 1
      const amount = h.amounts[seat]
      if (amount > 0) r.won += 1
      else if (amount < 0) r.lost += 1
      else r.even += 1
      if (hand.result === 'self_draw' && !winners.has(seat)) r.selfDrawn += 1
    })
    if (hand.result === 'self_draw') row(name(h, hand.wins[0].seat)).selfDraws += 1
    if (hand.result === 'false_win') row(name(h, hand.wins[0].seat)).falseWins += 1
    if (hand.result === 'discard') {
      row(name(h, hand.loserSeat!)).discards += 1
      for (const w of hand.wins) row(name(h, w.seat)).wins += 1
    }
  }
  // order 裡在這個區間沒上桌的人不列
  return [...rows.values()].filter((r) => r.hands > 0 || r.penalties > 0 || r.score !== 0)
}

/** 比例；沒有分母時為 null（顯示「—」） */
export const ratio = (part: number, whole: number): number | null => (whole > 0 ? part / whole : null)

export type GameSummary = {
  /** 把數（不含罰台） */
  hands: number
  selfDraws: number
  /** 放槍胡的把數（一炮多響算一把） */
  wins: number
  draws: number
  falseWins: number
}

export function gameSummary(hands: ReplayedHand[]): GameSummary {
  const s: GameSummary = { hands: 0, selfDraws: 0, wins: 0, draws: 0, falseWins: 0 }
  for (const { hand } of hands) {
    if (hand.result === 'penalty') continue
    s.hands += 1
    if (hand.result === 'self_draw') s.selfDraws += 1
    if (hand.result === 'discard') s.wins += 1
    if (hand.result === 'draw') s.draws += 1
    if (hand.result === 'false_win') s.falseWins += 1
  }
  return s
}

/** 某項最高的人；同分都列；最高是 0 時 names 為空 */
export type Leader = { value: number; names: string[] }

function leader(entries: [string, number][]): Leader {
  const value = Math.max(0, ...entries.map(([, v]) => v))
  return { value, names: value > 0 ? [...new Set(entries.filter(([, v]) => v === value).map(([n]) => n))] : [] }
}

export type Highlights = {
  selfDraw: Leader
  win: Leader
  discard: Leader
  /** 單把贏最多 */
  bestHand: Leader
  /** 最多連莊幾次 */
  longestStreak: Leader
  /** 連莊的把數最多 */
  streakKing: Leader
  /** 胡牌（含自摸）的最高台數 */
  maxTai: Leader
}

export function highlights(hands: ReplayedHand[], rows: PlayerRow[]): Highlights {
  const best: [string, number][] = []
  const streaks: [string, number][] = []
  const streakCount = new Map<string, number>()
  const tais: [string, number][] = []
  for (const h of hands) {
    const { hand, before } = h
    if (hand.result === 'penalty') continue
    hand.seats.forEach((_, seat) => best.push([name(h, seat), h.amounts[seat]]))
    if (before.streak > 0) {
      const dealer = name(h, before.dealerSeat)
      streaks.push([dealer, before.streak])
      streakCount.set(dealer, (streakCount.get(dealer) ?? 0) + 1)
    }
    if (hand.result === 'self_draw' || hand.result === 'discard') {
      for (const w of hand.wins) tais.push([name(h, w.seat), w.tai])
    }
  }
  return {
    selfDraw: leader(rows.map((r) => [r.name, r.selfDraws])),
    win: leader(rows.map((r) => [r.name, r.wins])),
    discard: leader(rows.map((r) => [r.name, r.discards])),
    bestHand: leader(best),
    longestStreak: leader(streaks),
    streakKing: leader([...streakCount]),
    maxTai: leader(tais),
  }
}

/** 分數走勢的橫軸 */
export type TrendUnit = 'hand' | 'round' | 'jiang'

export type Trend = {
  /** 點數（含起點 0） */
  points: number
  series: { name: string; values: number[] }[]
}

/** 每人的累計分數；依局數、圈數（東南西北各一圈）或將數取點，起點是 0 */
export function scoreTrend(hands: ReplayedHand[], names: string[], unit: TrendUnit): Trend {
  // 局數：罰台不算一局，併進前一局
  let played = 0
  const keys = hands.map((h) => {
    if (unit === 'round') return `${h.before.jiang}-${Math.floor(h.before.position / 4)}`
    if (unit === 'jiang') return String(h.before.jiang)
    if (h.hand.result !== 'penalty') played += 1
    return String(played)
  })
  const totals = new Map(names.map((n) => [n, 0]))
  const series = names.map((n) => ({ name: n, values: [0] }))
  hands.forEach((h, i) => {
    h.hand.seats.forEach((_, seat) => {
      const n = name(h, seat)
      totals.set(n, (totals.get(n) ?? 0) + h.amounts[seat])
    })
    if (i === hands.length - 1 || keys[i + 1] !== keys[i]) for (const s of series) s.values.push(totals.get(s.name) ?? 0)
  })
  return { points: series[0]?.values.length ?? 1, series }
}
