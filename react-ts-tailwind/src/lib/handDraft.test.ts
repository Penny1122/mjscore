import { describe, expect, it } from 'vitest'
import type { LiveGameSettings, LiveHand } from '../types'
import {
  defaultTai,
  describeHand,
  draftForWinner,
  draftFromHand,
  pickWinner,
  emptyDraft,
  handFromDraft,
  loadPendingSeats,
  previewHand,
  savePendingSeats,
  setLoser,
  setResult,
  toggleWinner,
  type HandDraft,
  type Seats,
} from './handDraft'

const SEATS: Seats = ['東哥', '南妹', '西仔', '北北']

const settings: LiveGameSettings = {
  baseAmount: 100,
  taiAmount: 20,
  firstDealer: 0,
  houseFee: { mode: 'per_jiang', amount: 100, times: 2 },
  allowMultiWin: true,
}

const hand = (patch: Partial<LiveHand>): LiveHand => ({
  seats: SEATS,
  result: 'draw',
  wins: [],
  topUp: [0, 0, 0, 0],
  ...patch,
})

const draft = (patch: Partial<HandDraft>): HandDraft => ({ ...emptyDraft(), ...patch })

describe('點選規則', () => {
  it('允許多響的放槍可以點多位胡牌者，最多三位', () => {
    let d = setLoser(setResult(emptyDraft(), 'discard'), 3)
    d = toggleWinner(d, 0, true)
    d = toggleWinner(d, 1, true)
    d = toggleWinner(d, 2, true)
    expect(d.winners).toEqual([0, 1, 2])
    expect(toggleWinner(d, 1, true).winners).toEqual([0, 2])
  })

  it('截胡或自摸只留一位', () => {
    const d = toggleWinner(toggleWinner(setLoser(setResult(emptyDraft(), 'discard'), 3), 0, false), 1, false)
    expect(d.winners).toEqual([1])
    const s = toggleWinner(toggleWinner(setResult(emptyDraft(), 'self_draw'), 0, true), 2, true)
    expect(s.winners).toEqual([2])
  })

  it('放槍者不能點成胡牌者；改放槍者時移除同一人', () => {
    const d = setLoser(setResult(emptyDraft(), 'discard'), 1)
    expect(toggleWinner(d, 1, true).winners).toEqual([])
    const changed = setLoser(toggleWinner(d, 2, true), 2)
    expect(changed.winners).toEqual([])
  })

  it('改成流局清掉胡牌者與放槍者，改成自摸只留第一位', () => {
    const d = draft({ result: 'discard', loserSeat: 3, winners: [0, 1] })
    expect(setResult(d, 'draw')).toMatchObject({ winners: [], loserSeat: undefined })
    expect(setResult(d, 'self_draw')).toMatchObject({ winners: [0], loserSeat: undefined })
  })
})

describe('handFromDraft', () => {
  it('依步驟回報還缺什麼', () => {
    expect(handFromDraft(emptyDraft(), SEATS)).toEqual({ error: '請選擇放槍、自摸或流局' })
    expect(handFromDraft(draft({ result: 'discard' }), SEATS)).toEqual({ error: '請選擇放槍者' })
    expect(handFromDraft(draft({ result: 'self_draw' }), SEATS)).toEqual({ error: '請選擇胡牌者' })
    expect(handFromDraft(draft({ result: 'self_draw', winners: [1] }), SEATS)).toEqual({
      error: '請填南妹的台數',
    })
  })

  it('0 台可以；補東空白當 0', () => {
    const r = handFromDraft(
      draft({ result: 'discard', loserSeat: 3, winners: [1, 2], tais: ['', '0', '5', ''], topUp: ['', '100', '', ''] }),
      SEATS,
    )
    expect(r).toEqual({
      hand: hand({
        result: 'discard',
        loserSeat: 3,
        wins: [
          { seat: 1, tai: 0 },
          { seat: 2, tai: 5 },
        ],
        topUp: [0, 100, 0, 0],
      }),
    })
  })

  it('draftFromHand 再轉回來是同一把', () => {
    const h = hand({ result: 'self_draw', wins: [{ seat: 2, tai: 4 }], topUp: [0, 0, 100, 0] })
    expect(handFromDraft(draftFromHand(h), SEATS)).toEqual({ hand: h })
  })
})

describe('previewHand', () => {
  it('新增一把時算出這一把每人金額與東錢', () => {
    const h = hand({ result: 'self_draw', wins: [{ seat: 1, tai: 2 }] })
    const p = previewHand(settings, [], 0, h)
    expect(p.ok).toBe(true)
    if (!p.ok) return
    // 南妹自摸 2 台：莊家東哥付 100+(2+1)×20=160，其餘各 140；東錢 100 由南妹出
    expect(p.replayed.amounts).toEqual([-160, 440 - 100, -140, -140])
    expect(p.replayed.houseFee).toBe(100)
  })

  it('這一把不合法時去掉把號前綴', () => {
    const p = previewHand(settings, [], 0, hand({ result: 'self_draw', wins: [{ seat: 0, tai: 0 }] }))
    expect(p).toEqual({ ok: false, message: '莊家胡牌的台數不能少於 1 台（含莊台）' })
  })

  it('改前面的一把讓後面的把不合法時，指出是哪一把', () => {
    // 第 1 把南妹自摸換莊，第 2 把東哥（閒家）自摸 0 台
    const hands = [
      hand({ result: 'self_draw', wins: [{ seat: 1, tai: 1 }] }),
      hand({ result: 'self_draw', wins: [{ seat: 0, tai: 0 }] }),
    ]
    expect(previewHand(settings, hands, 1, hands[1]).ok).toBe(true)
    // 把第 1 把改成流局：東哥連莊，第 2 把變成莊家胡 0 台
    const p = previewHand(settings, hands, 0, hand({}))
    expect(p).toEqual({ ok: false, message: '這樣改會讓後面的第 2 把：莊家胡牌的台數不能少於 3 台（含莊台）' })
  })
})

describe('describeHand', () => {
  it('罰台', () => {
    expect(describeHand(hand({ result: 'penalty', wins: [{ seat: 0, tai: 1 }], loserSeat: 1 }))).toBe(
      `${hand({}).seats[1]}喊碰不碰 → 賠${hand({}).seats[0]} 1 台`,
    )
  })

  it('流局、自摸、放槍（多響）', () => {
    expect(describeHand(hand({}))).toBe('流局')
    expect(describeHand(hand({ result: 'self_draw', wins: [{ seat: 1, tai: 3 }] }))).toBe('南妹 3 台 自摸')
    expect(
      describeHand(
        hand({
          result: 'discard',
          loserSeat: 3,
          wins: [
            { seat: 0, tai: 3 },
            { seat: 2, tai: 0 },
          ],
        }),
      ),
    ).toBe('北北放槍 → 東哥 3 台、西仔 0 台')
    expect(describeHand(hand({ result: 'false_win', wins: [{ seat: 2, tai: 1 }] }))).toBe('西仔 1 台 詐胡（賠三家）')
  })
})

describe('計算分數對話框', () => {
  it('點牌桌上的人：預設他放槍胡，莊家預設含莊台的最少台數', () => {
    expect(draftForWinner(1, 0, 2)).toMatchObject({ result: 'discard', winners: [1], tais: ['', '0', '', ''] })
    expect(draftForWinner(0, 0, 2).tais[0]).toBe('5')
    expect(defaultTai(3, 3, 0)).toBe('1')
  })

  it('雙響加人；換人時若換成放槍者就清掉放槍者；已填的台數保留', () => {
    const d = { ...setLoser(draftForWinner(1, 0, 0), 3), tais: ['', '4', '2', ''] as HandDraft['tais'] }
    expect(pickWinner(d, 2, 'add', '0')).toMatchObject({ winners: [1, 2], loserSeat: 3, tais: ['', '4', '2', ''] })
    expect(pickWinner(d, 3, 'replace', '0')).toMatchObject({ winners: [3], loserSeat: undefined, tais: ['', '4', '2', '0'] })
  })

  it('詐胡：只留一位、不要放槍者，可存成 false_win', () => {
    const d = setResult(setLoser(draftForWinner(1, 0, 0), 3), 'false_win')
    expect(d.loserSeat).toBeUndefined()
    expect(handFromDraft(d, SEATS)).toEqual({
      hand: { seats: SEATS, result: 'false_win', wins: [{ seat: 1, tai: 0 }], loserSeat: undefined, topUp: [0, 0, 0, 0] },
    })
  })
})

describe('換人', () => {
  it('換人後的座位存在這台裝置，依牌局分開', () => {
    const map = new Map<string, string>()
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
    }
    savePendingSeats('g1', ['A', 'B', 'C', 'D'], storage)
    expect(loadPendingSeats('g1', storage)).toEqual(['A', 'B', 'C', 'D'])
    expect(loadPendingSeats('g2', storage)).toBeNull()
    savePendingSeats('g1', null, storage)
    expect(loadPendingSeats('g1', storage)).toBeNull()
  })
})
