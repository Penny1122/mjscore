// 記一把的表單：草稿、轉成 LiveHand、預覽金額、換人
import type { HandResultType, LiveGameSettings, LiveHand } from '../types'
import { replayHands, type ReplayedHand } from './handReplay'

export type Seats = [string, string, string, string]

/** 表單中的一把，台數與補東是字串方便輸入 */
export type HandDraft = {
  result: HandResultType | null
  loserSeat?: number
  /** 胡牌者座位，依點選順序 */
  winners: number[]
  /** 依座位的台數 */
  tais: [string, string, string, string]
  topUp: [string, string, string, string]
}

export const emptyDraft = (): HandDraft => ({
  result: null,
  winners: [],
  tais: ['', '', '', ''],
  topUp: ['', '', '', ''],
})

export function draftFromHand(hand: LiveHand): HandDraft {
  const tais: HandDraft['tais'] = ['', '', '', '']
  for (const w of hand.wins) tais[w.seat] = String(w.tai)
  return {
    result: hand.result,
    loserSeat: hand.loserSeat,
    winners: hand.wins.map((w) => w.seat),
    tais,
    topUp: hand.topUp.map((v) => (v ? String(v) : '')) as HandDraft['topUp'],
  }
}

/** 換結果時清掉不適用的選擇 */
export function setResult(draft: HandDraft, result: HandResultType): HandDraft {
  if (result === 'draw') return { ...draft, result, loserSeat: undefined, winners: [] }
  if (result === 'self_draw' || result === 'false_win') {
    return { ...draft, result, loserSeat: undefined, winners: draft.winners.slice(0, 1) }
  }
  return { ...draft, result }
}

export function setLoser(draft: HandDraft, seat: number): HandDraft {
  return { ...draft, loserSeat: seat, winners: draft.winners.filter((w) => w !== seat) }
}

/** 點胡牌者：允許多響的放槍可以點多位（最多三位），其他情況只留一位 */
export function toggleWinner(draft: HandDraft, seat: number, allowMultiWin: boolean): HandDraft {
  if (draft.winners.includes(seat)) {
    return { ...draft, winners: draft.winners.filter((w) => w !== seat) }
  }
  if (draft.result === 'discard' && seat === draft.loserSeat) return draft
  const multi = draft.result === 'discard' && allowMultiWin
  if (!multi) return { ...draft, winners: [seat] }
  if (draft.winners.length >= 3) return draft
  return { ...draft, winners: [...draft.winners, seat] }
}

/** 台數預設值：莊家胡牌預設剛好含莊台的最少台數，其他人 0 台 */
export function defaultTai(seat: number, dealerSeat: number, streak: number): string {
  return String(seat === dealerSeat ? streak * 2 + 1 : 0)
}

/** 在牌桌上點某人開始記一把：預設他放槍胡（放槍者還沒選） */
export function draftForWinner(seat: number, dealerSeat: number, streak: number): HandDraft {
  const draft = emptyDraft()
  draft.result = 'discard'
  draft.winners = [seat]
  draft.tais[seat] = defaultTai(seat, dealerSeat, streak)
  return draft
}

/**
 * 加入胡牌者（雙響、三響）或換掉唯一的胡牌者；沒填過台數的帶入預設值。
 * 換成原本的放槍者時，放槍者清空。
 */
export function pickWinner(
  draft: HandDraft,
  seat: number,
  mode: 'add' | 'replace',
  taiDefault: string,
): HandDraft {
  const winners = mode === 'add' ? [...draft.winners, seat] : [seat]
  const tais = [...draft.tais] as HandDraft['tais']
  if (tais[seat] === '') tais[seat] = taiDefault
  return {
    ...draft,
    winners,
    tais,
    loserSeat: draft.loserSeat === seat ? undefined : draft.loserSeat,
  }
}

const DIGITS = /^\d+$/

/** 空白補東當 0；格式不對回傳 null */
function parseCount(value: string, emptyAs: number | null): number | null {
  const v = value.trim()
  if (v === '') return emptyAs
  if (!DIGITS.test(v)) return null
  const n = Number(v)
  return Number.isSafeInteger(n) ? n : null
}

/** 轉成要存的一把；還沒填完時回傳缺什麼 */
export function handFromDraft(draft: HandDraft, seats: Seats): { hand: LiveHand } | { error: string } {
  if (!draft.result) return { error: '請選擇放槍、自摸或流局' }
  if (draft.result === 'discard' && draft.loserSeat === undefined) return { error: '請選擇放槍者' }
  if (draft.result !== 'draw' && draft.winners.length === 0) return { error: '請選擇胡牌者' }

  const wins = []
  for (const seat of draft.winners) {
    const tai = parseCount(draft.tais[seat], null)
    if (tai === null) return { error: `請填${seats[seat]}的台數` }
    wins.push({ seat, tai })
  }
  const topUp = draft.topUp.map((v) => parseCount(v, 0))
  if (topUp.some((v) => v === null)) return { error: '補東必須是 0 以上的整數' }

  return {
    hand: {
      seats,
      result: draft.result,
      wins,
      loserSeat: draft.result === 'discard' ? draft.loserSeat : undefined,
      topUp: topUp as LiveHand['topUp'],
    },
  }
}

export type HandPreview = { ok: true; replayed: ReplayedHand } | { ok: false; message: string }

/**
 * 把這一把放進整場重播一次，算出這一把每人的金額。
 * 修改前面的一把可能讓後面的把變得不合法，這時回報是哪一把。
 */
export function previewHand(
  settings: LiveGameSettings,
  hands: LiveHand[],
  /** 0 起算；等於 hands.length 代表新增 */
  index: number,
  hand: LiveHand,
): HandPreview {
  const candidate = [...hands]
  candidate[index] = hand
  const replay = replayHands(settings, candidate)
  if (replay.ok) return { ok: true, replayed: replay.hands[index] }
  const prefix = `第 ${index + 1} 把：`
  const message =
    replay.handNo === index + 1 && replay.message.startsWith(prefix)
      ? replay.message.slice(prefix.length)
      : replay.handNo !== null && replay.handNo > index + 1
        ? `這樣改會讓後面的${replay.message}`
        : replay.message
  return { ok: false, message }
}

/** 一把的文字說明，例：阿華放槍 → 小明 3 台、老王 0 台 */
export function describeHand(hand: LiveHand): string {
  const name = (seat: number) => hand.seats[seat]
  const wins = hand.wins.map((w) => `${name(w.seat)} ${w.tai} 台`).join('、')
  switch (hand.result) {
    case 'draw':
      return '流局'
    case 'self_draw':
      return `${wins} 自摸`
    case 'discard':
      return `${name(hand.loserSeat!)}放槍 → ${wins}`
    case 'false_win':
      return `${wins} 詐胡（賠三家）`
    case 'penalty':
      return `${name(hand.loserSeat!)}喊碰不碰 → 賠${name(hand.wins[0].seat)} ${hand.wins[0].tai} 台`
  }
}

const seatsKey = (gameId: string) => `mjscore.liveSeats.${gameId}`

/** 換人後還沒記下一把時，座位先存在這台裝置 */
export function loadPendingSeats(
  gameId: string,
  storage: Pick<Storage, 'getItem'> = localStorage,
): Seats | null {
  try {
    const saved = JSON.parse(storage.getItem(seatsKey(gameId)) ?? 'null') as unknown
    if (Array.isArray(saved) && saved.length === 4 && saved.every((s) => typeof s === 'string' && s)) {
      return saved as Seats
    }
  } catch {
    // 壞掉就當沒存
  }
  return null
}

export function savePendingSeats(
  gameId: string,
  seats: Seats | null,
  storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage,
): void {
  try {
    if (seats) storage.setItem(seatsKey(gameId), JSON.stringify(seats))
    else storage.removeItem(seatsKey(gameId))
  } catch {
    // 存不了就只在這次有效
  }
}
