// 逐把計台的重播計算。規則見 docs/hand-by-hand-design.md。
// 單把計分、換莊、局數推進移植自 JueSuan（frontend/src/modules/scoring 的
// scoreRound.ts、applyRound.ts、windRound.ts），再加上一炮多響、東錢、換人、多將。

import type { LiveGameSettings, LiveHand } from '../types'

/** 一將的局數：東起、東二、東三、東底、南起 … 北底 */
export const POSITIONS_PER_JIANG = 16

const WINDS = ['東', '南', '西', '北']
const STEPS = ['起', '二', '三', '底']
const CHINESE_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']

export type Payee = number | 'house'

export type HandTransactionReason =
  | 'discard' // 放槍
  | 'self_draw' // 自摸（閒家自摸時莊家那筆已含莊家加成）
  | 'house_fee_self_draw' // 自摸抽東
  | 'house_fee_top_up' // 補東
  | 'false_win' // 詐胡：詐胡者賠三家
  | 'penalty' // 罰台：喊碰不碰的人賠被喊碰的那家

export type HandTransaction = {
  /** 付款座位 */
  from: number
  /** 收款座位，或「東」 */
  to: Payee
  amount: number
  reason: HandTransactionReason
}

/** 某一把開打前的牌局狀態 */
export type TableState = {
  /** 第幾將，從 1 開始 */
  jiang: number
  /** 這一將中的局數位置 0～15（0 = 東起，15 = 北底） */
  position: number
  dealerSeat: number
  /** 連莊次數 */
  streak: number
  /** 本將東錢已收幾次 */
  houseFeeCount: number
}

export type ReplayedHand = {
  handNo: number
  hand: LiveHand
  /** 這一把開打前的狀態 */
  before: TableState
  /** 閒家自摸時莊家多付的台數；沒套用為 0 */
  dealerBonusTai: number
  transactions: HandTransaction[]
  /** 各座位這一把的輸贏（已扣東錢） */
  amounts: [number, number, number, number]
  /** 這一把收到的東錢 */
  houseFee: number
}

export type PlayerTotal = {
  name: string
  score: number
  /** 預填的將數：上桌期間打完的將數，至少 1 */
  suggestedRounds: number
}

export type ReplayResult =
  | {
      ok: true
      hands: ReplayedHand[]
      /** 下一把開打前的狀態 */
      next: TableState
      /** 依第一次上桌的順序 */
      totals: PlayerTotal[]
      houseFeeTotal: number
    }
  | { ok: false; handNo: number | null; message: string }

/** 實際打的把數（罰台不算一把） */
export function countHands(hands: LiveHand[]): number {
  return hands.filter((h) => h.result !== 'penalty').length
}

/** 列表上的名稱：第 N 把（不算罰台），罰台就叫「罰台」 */
export function handLabel(hands: LiveHand[], index: number): string {
  return hands[index]?.result === 'penalty' ? '罰台' : `第 ${countHands(hands.slice(0, index + 1))} 把`
}

/** 莊家加成台數 = 2 × 連莊 ＋ 1（連 N 拉 N） */
export function dealerBonusTai(streak: number): number {
  return streak * 2 + 1
}

/** 局數顯示，例：東三、東三連一 */
export function positionLabel(position: number, streak: number): string {
  const label = WINDS[Math.floor(position / 4)] + STEPS[position % 4]
  return streak > 0 ? `${label}連${chineseNumber(streak)}` : label
}

function chineseNumber(n: number): string {
  if (n <= 10) return CHINESE_DIGITS[n]
  if (n < 20) return `十${CHINESE_DIGITS[n - 10]}`
  return String(n)
}

export function validateSettings(settings: LiveGameSettings): string | null {
  if (!isNonNegativeInt(settings.baseAmount)) return '底必須是 0 以上的整數'
  if (!isNonNegativeInt(settings.taiAmount) || settings.taiAmount === 0) {
    return '每台必須是正整數'
  }
  if (!isSeat(settings.firstDealer)) return '請選擇起莊'
  if (settings.houseFee.mode === 'per_jiang') {
    const { amount, times } = settings.houseFee
    if (!isNonNegativeInt(amount) || amount === 0) return '東錢每次金額必須是正整數'
    if (!isNonNegativeInt(times) || times === 0) return '東錢每將次數必須是正整數'
  }
  return null
}

/** 檢查一把的輸入；回傳錯誤訊息，沒問題回傳 null */
export function validateHand(
  hand: LiveHand,
  state: TableState,
  settings: LiveGameSettings,
): string | null {
  const names = hand.seats.map((s) => s.trim())
  if (names.some((n) => n === '')) return '四個座位都要有人'
  if (names.some((n) => [...n].length > 30)) return '名字最多 30 個字'
  if (new Set(names).size !== 4) return '同一把不能有重複的人'

  if (hand.topUp.length !== 4 || hand.topUp.some((v) => !isNonNegativeInt(v))) {
    return '補東必須是 0 以上的整數'
  }
  if (settings.houseFee.mode === 'none' && hand.topUp.some((v) => v > 0)) {
    return '東錢不計入時不能補東'
  }

  const winSeats = hand.wins.map((w) => w.seat)
  if (winSeats.some((s) => !isSeat(s))) return '胡牌者座位不正確'
  if (new Set(winSeats).size !== winSeats.length) return '胡牌者不能重複'
  if (hand.wins.some((w) => !isNonNegativeInt(w.tai))) return '台數必須是 0 以上的整數'

  switch (hand.result) {
    case 'draw':
      if (hand.wins.length > 0 || hand.loserSeat !== undefined) return '流局不能有胡牌者或放槍者'
      return null
    case 'self_draw':
      if (hand.wins.length !== 1) return '自摸只能有一位胡牌者'
      if (hand.loserSeat !== undefined) return '自摸不能有放槍者'
      break
    case 'false_win':
      // 詐胡不是真的胡牌，沒有莊台下限
      if (hand.wins.length !== 1) return '詐胡只能有一位詐胡者'
      if (hand.loserSeat !== undefined) return '詐胡不能有放槍者'
      return null
    case 'penalty':
      // 罰台不是一把，只是一筆罰款
      if (hand.loserSeat === undefined || !isSeat(hand.loserSeat)) return '請選擇喊碰不碰的人'
      if (hand.wins.length !== 1) return '請選擇被喊碰的人'
      if (hand.wins[0].seat === hand.loserSeat) return '被罰的人和被喊碰的人不能是同一位'
      if (hand.wins[0].tai < 1) return '罰的台數至少 1 台'
      if (hand.topUp.some((v) => v > 0)) return '罰台不能補東'
      return null
    case 'discard': {
      if (hand.loserSeat === undefined || !isSeat(hand.loserSeat)) return '請選擇放槍者'
      if (hand.wins.length === 0) return '請選擇胡牌者'
      const max = settings.allowMultiWin ? 3 : 1
      if (hand.wins.length > max) {
        return settings.allowMultiWin ? '最多三位胡牌者' : '這場設定截胡，只能有一位胡牌者'
      }
      if (winSeats.includes(hand.loserSeat)) return '放槍者不能同時是胡牌者'
      break
    }
    default:
      return '結果不正確'
  }

  // 莊家胡牌時，填的總台數要含莊台（JueSuan validateDealerMinimumTai）
  const dealerWin = hand.wins.find((w) => w.seat === state.dealerSeat)
  const minTai = dealerBonusTai(state.streak)
  if (dealerWin && dealerWin.tai < minTai) {
    return `莊家胡牌的台數不能少於 ${minTai} 台（含莊台）`
  }
  return null
}

/**
 * 計算一把的交易與下一把的狀態。
 * `topUpSum` 是本將到上一把為止的補東累計金額（用來換算補東次數）。
 */
export function scoreHand(
  hand: LiveHand,
  state: TableState,
  settings: LiveGameSettings,
  topUpSum: number,
): { replayed: Omit<ReplayedHand, 'handNo'>; next: TableState; topUpSum: number } {
  const { baseAmount, taiAmount, houseFee } = settings
  const transactions: HandTransaction[] = []
  const payment = (tai: number) => baseAmount + tai * taiAmount
  let bonusTai = 0

  if (hand.result === 'self_draw') {
    const { seat: winner, tai } = hand.wins[0]
    const isDealerWin = winner === state.dealerSeat
    if (!isDealerWin) bonusTai = dealerBonusTai(state.streak)
    for (let seat = 0; seat < 4; seat++) {
      if (seat === winner) continue
      const extra = !isDealerWin && seat === state.dealerSeat ? bonusTai : 0
      transactions.push({ from: seat, to: winner, amount: payment(tai + extra), reason: 'self_draw' })
    }
  } else if (hand.result === 'discard') {
    for (const { seat, tai } of hand.wins) {
      transactions.push({ from: hand.loserSeat!, to: seat, amount: payment(tai), reason: 'discard' })
    }
  } else if (hand.result === 'false_win') {
    // 詐胡者賠另外三家，每家一份「底＋台數×每台」；閒家詐胡時賠莊家那份另加莊台（1 ＋ 2 × 連莊），
    // 莊家詐胡不加
    const { seat: cheater, tai } = hand.wins[0]
    if (cheater !== state.dealerSeat) bonusTai = dealerBonusTai(state.streak)
    for (let seat = 0; seat < 4; seat++) {
      if (seat !== cheater) {
        const extra = seat === state.dealerSeat ? bonusTai : 0
        transactions.push({ from: cheater, to: seat, amount: payment(tai + extra), reason: 'false_win' })
      }
    }
  } else if (hand.result === 'penalty') {
    // 喊碰不碰：只算台數（不加底、不加莊台），賠被喊碰的那家；牌局狀態不變
    const amount = hand.wins[0].tai * taiAmount
    const amounts: [number, number, number, number] = [0, 0, 0, 0]
    amounts[hand.loserSeat!] -= amount
    amounts[hand.wins[0].seat] += amount
    return {
      replayed: {
        hand,
        before: state,
        dealerBonusTai: 0,
        transactions: [{ from: hand.loserSeat!, to: hand.wins[0].seat, amount, reason: 'penalty' }],
        amounts,
        houseFee: 0,
      },
      next: state,
      topUpSum,
    }
  }

  // 東錢：先算自摸抽東，再算補東，兩者都計入本將已收次數
  let houseFeeCount = state.houseFeeCount
  if (houseFee.mode === 'per_jiang') {
    if (hand.result === 'self_draw' && houseFeeCount < houseFee.times) {
      transactions.push({
        from: hand.wins[0].seat,
        to: 'house',
        amount: houseFee.amount,
        reason: 'house_fee_self_draw',
      })
      houseFeeCount += 1
    }
    const countBefore = Math.floor(topUpSum / houseFee.amount)
    hand.topUp.forEach((amount, seat) => {
      if (amount > 0) {
        transactions.push({ from: seat, to: 'house', amount, reason: 'house_fee_top_up' })
        topUpSum += amount
      }
    })
    houseFeeCount += Math.floor(topUpSum / houseFee.amount) - countBefore
  }

  const amounts: [number, number, number, number] = [0, 0, 0, 0]
  let handHouseFee = 0
  for (const t of transactions) {
    amounts[t.from] -= t.amount
    if (t.to === 'house') handHouseFee += t.amount
    else amounts[t.to] += t.amount
  }

  // 換莊與局數（JueSuan getDealerUpdate、getWindRoundUpdate）；北底之後進入下一將。
  // 詐胡比照流局：莊家連莊
  const dealerKeeps =
    hand.result === 'draw' ||
    hand.result === 'false_win' ||
    hand.wins.some((w) => w.seat === state.dealerSeat)
  let next: TableState
  if (dealerKeeps) {
    next = { ...state, streak: state.streak + 1, houseFeeCount }
  } else if (state.position + 1 < POSITIONS_PER_JIANG) {
    next = {
      jiang: state.jiang,
      position: state.position + 1,
      dealerSeat: (state.dealerSeat + 1) % 4,
      streak: 0,
      houseFeeCount,
    }
  } else {
    next = {
      jiang: state.jiang + 1,
      position: 0,
      dealerSeat: (state.dealerSeat + 1) % 4,
      streak: 0,
      houseFeeCount: 0,
    }
    topUpSum = 0
  }

  return {
    replayed: { hand, before: state, dealerBonusTai: bonusTai, transactions, amounts, houseFee: handHouseFee },
    next,
    topUpSum,
  }
}

/** 從第一把依序重播，算出每一把的狀態、金額與每人總輸贏 */
export function replayHands(settings: LiveGameSettings, hands: LiveHand[]): ReplayResult {
  const settingsError = validateSettings(settings)
  if (settingsError) return { ok: false, handNo: null, message: settingsError }

  let state: TableState = {
    jiang: 1,
    position: 0,
    dealerSeat: settings.firstDealer,
    streak: 0,
    houseFeeCount: 0,
  }
  let topUpSum = 0
  const replayed: ReplayedHand[] = []
  const scores = new Map<string, number>()
  const jiangsByName = new Map<string, Set<number>>()
  let houseFeeTotal = 0

  for (const [index, hand] of hands.entries()) {
    const handNo = index + 1
    const error = validateHand(hand, state, settings)
    if (error) return { ok: false, handNo, message: `第 ${handNo} 把：${error}` }

    const result = scoreHand(hand, state, settings, topUpSum)
    replayed.push({ handNo, ...result.replayed })
    hand.seats.forEach((raw, seat) => {
      const name = raw.trim()
      scores.set(name, (scores.get(name) ?? 0) + result.replayed.amounts[seat])
      if (!jiangsByName.has(name)) jiangsByName.set(name, new Set())
      jiangsByName.get(name)!.add(state.jiang)
    })
    houseFeeTotal += result.replayed.houseFee
    state = result.next
    topUpSum = result.topUpSum
  }

  const totals: PlayerTotal[] = [...scores].map(([name, score]) => {
    const finishedJiangs = [...jiangsByName.get(name)!].filter((j) => j < state.jiang).length
    return { name, score, suggestedRounds: Math.max(1, finishedJiangs) }
  })

  return { ok: true, hands: replayed, next: state, totals, houseFeeTotal }
}

function isNonNegativeInt(v: number): boolean {
  return Number.isInteger(v) && v >= 0
}

function isSeat(v: number): boolean {
  return Number.isInteger(v) && v >= 0 && v <= 3
}
