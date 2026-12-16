// 逐把計台的「本場結果」：成績統計、結算（誰付誰）、結束牌局要送出的將數與東錢。

import type { LiveGameSettings } from '../types'
import type { ReplayResult } from './handReplay'

type ReplayOk = Extract<ReplayResult, { ok: true }>

export type PlayerStat = {
  name: string
  /** 名次：同分同名次，下一名跳號（1、2、2、2、5） */
  rank: number
  score: number
  /** 上桌打了幾把 */
  hands: number
  selfDraws: number
  /** 放槍胡（不含自摸） */
  wins: number
  discards: number
  falseWins: number
  /** 被罰台（喊碰不碰）的次數 */
  penalties: number
  /** 預填的將數 */
  suggestedRounds: number
}

/** 依重播結果算每人的成績，依輸贏排名 */
export function playerStats(replay: ReplayOk): PlayerStat[] {
  const stats = new Map<string, Omit<PlayerStat, 'rank'>>()
  for (const t of replay.totals) {
    stats.set(t.name, {
      name: t.name,
      score: t.score,
      hands: 0,
      selfDraws: 0,
      wins: 0,
      discards: 0,
      falseWins: 0,
      penalties: 0,
      suggestedRounds: t.suggestedRounds,
    })
  }
  for (const { hand } of replay.hands) {
    const at = (seat: number) => stats.get(hand.seats[seat].trim())!
    if (hand.result === 'penalty') {
      at(hand.loserSeat!).penalties += 1
      continue
    }
    hand.seats.forEach((_, seat) => (at(seat).hands += 1))
    if (hand.result === 'self_draw') at(hand.wins[0].seat).selfDraws += 1
    if (hand.result === 'false_win') at(hand.wins[0].seat).falseWins += 1
    if (hand.result === 'discard') {
      at(hand.loserSeat!).discards += 1
      for (const w of hand.wins) at(w.seat).wins += 1
    }
  }
  const sorted = [...stats.values()].sort((a, b) => b.score - a.score)
  return sorted.map((s) => ({ ...s, rank: sorted.findIndex((x) => x.score === s.score) + 1 }))
}

export const HOUSE = '東錢'

export type Settlement = { from: string; to: string; amount: number }

/**
 * 結算：輸的人付給贏的人，筆數盡量少（每次讓欠最多的付給收最多的）。
 * 東錢計入時，東錢當成一位要收錢的人。
 */
export function settle(scores: { name: string; score: number }[], houseFeeTotal = 0): Settlement[] {
  const payers = scores.filter((s) => s.score < 0).map((s) => ({ name: s.name, left: -s.score }))
  const payees = scores.filter((s) => s.score > 0).map((s) => ({ name: s.name, left: s.score }))
  if (houseFeeTotal > 0) payees.push({ name: HOUSE, left: houseFeeTotal })
  const result: Settlement[] = []
  for (;;) {
    const from = biggest(payers)
    const to = biggest(payees)
    if (!from || !to) break
    const amount = Math.min(from.left, to.left)
    result.push({ from: from.name, to: to.name, amount })
    from.left -= amount
    to.left -= amount
  }
  return result
}

/** 還有餘額的人裡金額最大的；同額取先出現的 */
function biggest<T extends { left: number }>(xs: T[]): T | undefined {
  return xs.filter((x) => x.left > 0).sort((a, b) => b.left - a.left)[0]
}

export type FinishInput = {
  /** 東錢不計入時手填，空白為 null；計入時由資料庫算 */
  houseFee: number | null
  rounds: { name: string; rounds: number }[]
}

/** 檢查結束牌局的將數與東錢 */
export function validateFinish(
  rounds: { name: string; value: string }[],
  houseFee: string,
  houseFeeManual: boolean,
): { input: FinishInput } | { errors: Record<string, string>; message: string } {
  const errors: Record<string, string> = {}
  const parsed: FinishInput['rounds'] = []
  for (const r of rounds) {
    const v = r.value.trim()
    if (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 999) errors[r.name] = '將數需為正整數'
    else parsed.push({ name: r.name, rounds: Number(v) })
  }
  let fee: number | null = null
  if (houseFeeManual && houseFee.trim()) {
    if (/^\d+$/.test(houseFee.trim()) && Number.isSafeInteger(Number(houseFee.trim()))) fee = Number(houseFee.trim())
    else errors[HOUSE] = '東錢需為 0 以上的整數'
  }
  const names = Object.keys(errors)
  if (names.length > 0) {
    return { errors, message: names.map((n) => `${n}：${errors[n]}`).join('、') }
  }
  return { input: { houseFee: fee, rounds: parsed } }
}

/** 規則摘要，例：底 100・每台 20・每將抽東 2 次、每次 100・允許多響 */
export function rulesSummary(settings: LiveGameSettings): string {
  const fee = settings.houseFee
  return [
    `底 ${settings.baseAmount}`,
    `每台 ${settings.taiAmount}`,
    fee.mode === 'per_jiang' ? `每將抽東 ${fee.times} 次、每次 ${fee.amount}` : '東錢不計入',
    settings.allowMultiWin ? '允許多響' : '截胡',
  ].join('・')
}
