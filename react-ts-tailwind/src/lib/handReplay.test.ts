import { describe, expect, it } from 'vitest'
import type { LiveGameSettings, LiveHand } from '../types'
import { countHands, dealerBonusTai, handLabel, positionLabel, replayHands } from './handReplay'

const SEATS: LiveHand['seats'] = ['A', 'B', 'C', 'D']

const settings: LiveGameSettings = {
  baseAmount: 100,
  taiAmount: 20,
  firstDealer: 0,
  houseFee: { mode: 'none' },
  allowMultiWin: false,
}

const withFee = (amount: number, times: number): LiveGameSettings => ({
  ...settings,
  houseFee: { mode: 'per_jiang', amount, times },
})

const noTopUp: LiveHand['topUp'] = [0, 0, 0, 0]

const selfDraw = (seat: number, tai: number, extra: Partial<LiveHand> = {}): LiveHand => ({
  seats: SEATS,
  result: 'self_draw',
  wins: [{ seat, tai }],
  topUp: noTopUp,
  ...extra,
})

const discard = (loserSeat: number, wins: [number, number][], extra: Partial<LiveHand> = {}): LiveHand => ({
  seats: SEATS,
  result: 'discard',
  wins: wins.map(([seat, tai]) => ({ seat, tai })),
  loserSeat,
  topUp: noTopUp,
  ...extra,
})

const draw = (extra: Partial<LiveHand> = {}): LiveHand => ({
  seats: SEATS,
  result: 'draw',
  wins: [],
  topUp: noTopUp,
  ...extra,
})

function replayOk(s: LiveGameSettings, hands: LiveHand[]) {
  const result = replayHands(s, hands)
  if (!result.ok) throw new Error(result.message)
  return result
}

const lastAmounts = (s: LiveGameSettings, hands: LiveHand[]) => replayOk(s, hands).hands.at(-1)!.amounts

describe('單把計分（移植自 JueSuan scoreRound）', () => {
  it('莊家自摸：三家各付 底 ＋ 台數 × 每台，不加莊家加成', () => {
    expect(lastAmounts(settings, [selfDraw(0, 5)])).toEqual([600, -200, -200, -200])
  })

  it('閒家自摸、莊家沒連莊：莊家多付 1 台', () => {
    // 閒家各付 100 + 3×20 = 160；莊家付 100 + 4×20 = 180
    expect(lastAmounts(settings, [selfDraw(1, 3)])).toEqual([-180, 500, -160, -160])
  })

  it('閒家自摸、莊家連 1：莊家多付 3 台（設計文件的例子）', () => {
    const hands = [selfDraw(0, 3), selfDraw(2, 3)]
    const result = replayOk(settings, hands)
    expect(result.hands[1].before.streak).toBe(1)
    expect(result.hands[1].dealerBonusTai).toBe(3)
    expect(result.hands[1].amounts).toEqual([-220, -160, 540, -160])
  })

  it('放槍：只有放槍者付，不加莊家加成', () => {
    expect(lastAmounts(settings, [discard(0, [[2, 4]])])).toEqual([-180, 0, 180, 0])
  })

  it('流局：不算錢', () => {
    expect(lastAmounts(settings, [draw()])).toEqual([0, 0, 0, 0])
  })

  it('允許 0 台胡牌，只收底', () => {
    expect(lastAmounts(settings, [discard(3, [[1, 0]])])).toEqual([0, 100, 0, -100])
  })

  it('每一把四人輸贏加總為 0', () => {
    const result = replayOk(settings, [selfDraw(1, 3), discard(2, [[3, 6]]), selfDraw(0, 2)])
    for (const hand of result.hands) {
      expect(hand.amounts.reduce((a, b) => a + b, 0)).toBe(0)
    }
  })
})

describe('換莊與局數（移植自 JueSuan applyRound、windRound）', () => {
  it('莊家胡牌連莊，連莊次數 +1', () => {
    expect(replayOk(settings, [selfDraw(0, 2)]).next).toMatchObject({ dealerSeat: 0, streak: 1, position: 0 })
  })

  it('流局莊家連莊', () => {
    expect(replayOk(settings, [draw(), draw()]).next).toMatchObject({ dealerSeat: 0, streak: 2, position: 0 })
  })

  it('閒家胡牌換給下一個座位，連莊歸 0，局數前進', () => {
    const result = replayOk(settings, [selfDraw(0, 2), discard(3, [[1, 2]])])
    expect(result.next).toMatchObject({ dealerSeat: 1, streak: 0, position: 1 })
  })

  it('起莊不是東家時，從起莊的下家輪', () => {
    const result = replayOk({ ...settings, firstDealer: 3 }, [selfDraw(1, 2)])
    expect(result.next).toMatchObject({ dealerSeat: 0, position: 1 })
  })

  it('局數顯示', () => {
    expect(positionLabel(0, 0)).toBe('東起')
    expect(positionLabel(2, 1)).toBe('東三連一')
    expect(positionLabel(7, 0)).toBe('南底')
    expect(positionLabel(15, 12)).toBe('北底連十二')
  })

  it('莊家加成台數 = 2 × 連莊 ＋ 1', () => {
    expect([0, 1, 2, 3].map(dealerBonusTai)).toEqual([1, 3, 5, 7])
  })

  it('莊家胡牌台數不能少於莊台', () => {
    const result = replayHands(settings, [selfDraw(0, 3), selfDraw(0, 2)])
    expect(result).toEqual({
      ok: false,
      handNo: 2,
      message: '第 2 把：莊家胡牌的台數不能少於 3 台（含莊台）',
    })
  })

  it('莊家沒連莊時胡 0 台也不行（至少 1 台）', () => {
    expect(replayHands(settings, [discard(1, [[0, 0]])]).ok).toBe(false)
  })
})

describe('多將', () => {
  // 每把都讓莊家的下家放槍給下下家，莊位一直換：16 把剛好一將
  const passDealer = (dealer: number) => discard((dealer + 1) % 4, [[(dealer + 2) % 4, 1]])
  const fullJiang = (start: number) => Array.from({ length: 16 }, (_, i) => passDealer((start + i) % 4))

  it('北底換莊後進入第 2 將東起', () => {
    const result = replayOk(settings, fullJiang(0))
    expect(result.hands[15].before).toMatchObject({ jiang: 1, position: 15 })
    expect(result.next).toMatchObject({ jiang: 2, position: 0, dealerSeat: 0, streak: 0 })
  })

  it('預填將數：打完的將數，至少 1', () => {
    const result = replayOk(settings, [...fullJiang(0), passDealer(0)])
    expect(result.totals.map((t) => t.suggestedRounds)).toEqual([1, 1, 1, 1])
    expect(replayOk(settings, [passDealer(0)]).totals[0].suggestedRounds).toBe(1)
  })
})

describe('一炮多響', () => {
  const multi = { ...settings, allowMultiWin: true }

  it('放槍者對每位胡牌者各付一次（設計文件的例子）', () => {
    expect(lastAmounts(multi, [discard(3, [[1, 2], [2, 5]])])).toEqual([0, 140, 200, -340])
  })

  it('截胡設定下不能有兩位胡牌者', () => {
    const result = replayHands(settings, [discard(3, [[1, 2], [2, 5]])])
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toContain('截胡')
  })

  it('胡牌者中有莊家就連莊', () => {
    expect(replayOk(multi, [discard(3, [[0, 2], [1, 1]])]).next).toMatchObject({ dealerSeat: 0, streak: 1 })
  })

  it('胡牌者中沒有莊家就換莊', () => {
    expect(replayOk(multi, [discard(0, [[1, 1], [2, 1], [3, 1]])]).next).toMatchObject({ dealerSeat: 1, streak: 0 })
  })

  it('放槍者不能同時是胡牌者', () => {
    expect(replayHands(multi, [discard(1, [[1, 1], [2, 1]])]).ok).toBe(false)
  })
})

describe('東錢', () => {
  it('自摸抽東：自摸的人從收到的錢付給東', () => {
    const result = replayOk(withFee(100, 3), [selfDraw(0, 5)])
    expect(result.hands[0].amounts).toEqual([500, -200, -200, -200])
    expect(result.hands[0].houseFee).toBe(100)
    expect(result.next.houseFeeCount).toBe(1)
  })

  it('放槍、流局不抽東', () => {
    const result = replayOk(withFee(100, 3), [discard(1, [[2, 1]]), draw()])
    expect(result.houseFeeTotal).toBe(0)
    expect(result.next.houseFeeCount).toBe(0)
  })

  it('本將收滿 N 次後，之後的自摸不再抽', () => {
    const result = replayOk(withFee(100, 2), [selfDraw(0, 1), selfDraw(0, 3), selfDraw(0, 5)])
    expect(result.hands.map((h) => h.houseFee)).toEqual([100, 100, 0])
    expect(result.next.houseFeeCount).toBe(2)
  })

  it('補東算進本將已收次數，收滿後自摸不再抽', () => {
    const result = replayOk(withFee(100, 3), [
      selfDraw(0, 1),
      draw({ topUp: [0, 200, 0, 0] }),
      selfDraw(0, 5), // 莊家連 2，台數至少 5
    ])
    expect(result.hands[1].amounts).toEqual([0, -200, 0, 0])
    expect(result.hands.map((h) => h.houseFee)).toEqual([100, 200, 0])
    expect(result.next.houseFeeCount).toBe(3)
  })

  it('補東不滿一次的金額會累計，湊滿才算一次', () => {
    const result = replayOk(withFee(100, 3), [draw({ topUp: [50, 0, 0, 0] }), draw({ topUp: [0, 0, 80, 0] })])
    expect(result.hands[0].before.houseFeeCount).toBe(0)
    expect(result.next.houseFeeCount).toBe(1)
  })

  it('同一把可以多人補東', () => {
    const result = replayOk(withFee(100, 3), [draw({ topUp: [100, 100, 0, 0] })])
    expect(result.hands[0].amounts).toEqual([-100, -100, 0, 0])
    expect(result.next.houseFeeCount).toBe(2)
  })

  it('進入下一將時已收次數歸 0', () => {
    const passDealer = (dealer: number) => discard((dealer + 1) % 4, [[(dealer + 2) % 4, 1]])
    const hands = [
      selfDraw(1, 1), // 第 1 將東起，閒家自摸抽東，換莊
      ...Array.from({ length: 15 }, (_, i) => passDealer((1 + i) % 4)),
      selfDraw(0, 1), // 第 2 將東起
    ]
    const result = replayOk(withFee(100, 3), hands)
    expect(result.hands[16].before).toMatchObject({ jiang: 2, houseFeeCount: 0 })
    expect(result.hands[16].houseFee).toBe(100)
  })

  it('東錢計入時，玩家總輸贏 ＋ 東錢 = 0', () => {
    const result = replayOk(withFee(100, 3), [
      selfDraw(1, 3),
      discard(2, [[3, 4]]),
      selfDraw(2, 2, { topUp: [0, 0, 0, 100] }),
    ])
    const sum = result.totals.reduce((a, t) => a + t.score, 0)
    expect(sum + result.houseFeeTotal).toBe(0)
    expect(result.houseFeeTotal).toBe(300)
  })

  it('東錢不計入時不能補東', () => {
    expect(replayHands(settings, [draw({ topUp: [100, 0, 0, 0] })]).ok).toBe(false)
  })
})

describe('詐胡', () => {
  const falseWin = (seat: number, tai: number, extra: Partial<LiveHand> = {}): LiveHand => ({
    seats: SEATS,
    result: 'false_win',
    wins: [{ seat, tai }],
    topUp: noTopUp,
    ...extra,
  })

  it('閒家詐胡賠三家，每家 底 ＋ 台數 × 每台，賠莊家那份另加莊台', () => {
    // 莊家 A（座位 0）沒連莊：莊台 1 台
    expect(lastAmounts(settings, [falseWin(2, 3)])).toEqual([180, 160, -500, 160])
  })

  it('莊家連莊時，閒家詐胡賠莊家的莊台是 1 ＋ 2 × 連莊', () => {
    // 流局後莊家連一：莊台 3 台 = 60
    expect(lastAmounts(settings, [draw(), falseWin(2, 3)])).toEqual([220, 160, -540, 160])
  })

  it('莊家詐胡不加莊台', () => {
    expect(lastAmounts(settings, [draw(), falseWin(0, 3)])).toEqual([-480, 160, 160, 160])
  })

  it('比照流局：莊家連莊，不換局數', () => {
    expect(replayOk(settings, [falseWin(1, 0)]).next).toMatchObject({ dealerSeat: 0, streak: 1, position: 0 })
  })

  it('不抽東，但可以補東', () => {
    const result = replayOk(withFee(100, 3), [falseWin(1, 0, { topUp: [0, 100, 0, 0] })])
    expect(result.houseFeeTotal).toBe(100)
    expect(result.next.houseFeeCount).toBe(1)
    expect(result.hands[0].amounts).toEqual([120, -420, 100, 100])
  })

  it('莊家詐胡沒有莊台下限；只能一位、不能有放槍者', () => {
    expect(replayOk(settings, [draw(), falseWin(0, 0)]).ok).toBe(true)
    expect(replayHands(settings, [{ ...falseWin(0, 0), wins: [] }])).toMatchObject({
      ok: false,
      message: '第 1 把：詐胡只能有一位詐胡者',
    })
    expect(replayHands(settings, [falseWin(0, 0, { loserSeat: 1 })])).toMatchObject({
      ok: false,
      message: '第 1 把：詐胡不能有放槍者',
    })
  })
})

describe('罰台（喊碰不碰）', () => {
  const penalty = (loserSeat: number, to: number, extra: Partial<LiveHand> = {}): LiveHand => ({
    seats: SEATS,
    result: 'penalty',
    wins: [{ seat: to, tai: 1 }],
    loserSeat,
    topUp: noTopUp,
    ...extra,
  })

  it('只賠被喊碰的那家，只算台數（不加底、不加莊台）', () => {
    // 每台 20：閒家 C 喊碰不碰，賠莊家 A
    expect(lastAmounts(settings, [draw(), penalty(2, 0)])).toEqual([20, 0, -20, 0])
    // 莊家被罰也不加莊台
    expect(lastAmounts(settings, [draw(), penalty(0, 1)])).toEqual([-20, 20, 0, 0])
  })

  it('不算一把：莊家、連莊、局數、東錢都不變', () => {
    const before = replayOk(withFee(100, 3), [draw()]).next
    const after = replayOk(withFee(100, 3), [draw(), penalty(2, 0)])
    expect(after.next).toEqual(before)
    expect(after.houseFeeTotal).toBe(0)
    // 罰台後的下一把照原本的莊家與連莊計分
    // 莊家 A 仍連一：B 自摸 0 台，莊家付 底 100 ＋ 莊台 3 × 20
    expect(lastAmounts(settings, [draw(), penalty(2, 0), selfDraw(1, 0)])).toEqual([-160, 360, -100, -100])
  })

  it('被罰與被喊碰的人要選、不能同一位、至少 1 台、不能補東', () => {
    expect(replayHands(settings, [{ ...penalty(2, 0), loserSeat: undefined }])).toMatchObject({
      message: '第 1 把：請選擇喊碰不碰的人',
    })
    expect(replayHands(settings, [{ ...penalty(2, 0), wins: [] }])).toMatchObject({
      message: '第 1 把：請選擇被喊碰的人',
    })
    expect(replayHands(settings, [penalty(2, 2)])).toMatchObject({
      message: '第 1 把：被罰的人和被喊碰的人不能是同一位',
    })
    expect(replayHands(settings, [{ ...penalty(2, 0), wins: [{ seat: 0, tai: 0 }] }])).toMatchObject({
      message: '第 1 把：罰的台數至少 1 台',
    })
    expect(replayHands(withFee(100, 3), [penalty(2, 0, { topUp: [0, 100, 0, 0] })])).toMatchObject({
      message: '第 1 把：罰台不能補東',
    })
  })

  it('列表名稱：罰台不算把數', () => {
    const hands = [draw(), penalty(2, 0), draw()]
    expect([0, 1, 2].map((i) => handLabel(hands, i))).toEqual(['第 1 把', '罰台', '第 2 把'])
    expect(countHands(hands)).toBe(2)
  })
})

describe('換人與重播', () => {
  it('換人後依人名彙總，整場可超過 4 人', () => {
    const result = replayOk(settings, [
      discard(3, [[1, 1]]), // D 放槍給 B：B +120、D -120，B 接莊
      discard(3, [[1, 1]], { seats: ['A', 'B', 'C', 'E'] }), // E 換上 D 的位置，放槍給 B
    ])
    expect(result.totals).toEqual([
      { name: 'A', score: 0, suggestedRounds: 1 },
      { name: 'B', score: 240, suggestedRounds: 1 },
      { name: 'C', score: 0, suggestedRounds: 1 },
      { name: 'D', score: -120, suggestedRounds: 1 },
      { name: 'E', score: -120, suggestedRounds: 1 },
    ])
  })

  it('名字最多 30 個字', () => {
    const result = replayHands(settings, [draw({ seats: ['A', 'B', 'C', '一'.repeat(31)] })])
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toBe('第 1 把：名字最多 30 個字')
  })

  it('同一把不能有重複的人', () => {
    expect(replayHands(settings, [draw({ seats: ['A', 'B', 'A', 'D'] })]).ok).toBe(false)
  })

  it('修改中間某一把，後面的莊家與莊家加成跟著重算', () => {
    const later = selfDraw(2, 3)
    const original = replayOk(settings, [selfDraw(0, 2), later])
    expect(original.hands[1].amounts).toEqual([-220, -160, 540, -160]) // 莊家連 1，多付 3 台

    const edited = replayOk(settings, [discard(0, [[1, 1]]), later]) // 第 1 把改成莊家放槍，換莊
    expect(edited.hands[1].before).toMatchObject({ dealerSeat: 1, streak: 0 })
    expect(edited.hands[1].amounts).toEqual([-160, -180, 500, -160])
  })

  it('開局設定錯誤時回報', () => {
    expect(replayHands({ ...settings, taiAmount: 0 }, [])).toEqual({
      ok: false,
      handNo: null,
      message: '每台必須是正整數',
    })
  })
})
