import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  ApiError,
  createApi,
  isPasswordError,
  toApiError,
  toGameRecord,
  toLiveGame,
  type LiveGameRow,
} from './api'

type Result = { data: unknown; error: unknown }

/** 模擬 supabase-js：from().select().order()... 可 await，rpc() 回傳設定好的結果 */
function fakeClient(opts: { select?: Result; rpc?: Result | Error }) {
  const builder = {
    select: vi.fn(() => builder),
    order: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    then: (resolve: (r: Result) => unknown) =>
      Promise.resolve(opts.select ?? { data: [], error: null }).then(resolve),
  }
  const rpc = vi.fn(async () => {
    if (opts.rpc instanceof Error) throw opts.rpc
    return opts.rpc ?? { data: { ok: true }, error: null }
  })
  const client = { from: vi.fn(() => builder), rpc } as unknown as SupabaseClient
  return { client, rpc, builder }
}

const row = {
  id: 'r1',
  date: '2026-10-01',
  venue: null,
  house_fee: null,
  house_fee_in_total: false,
  created_at: '2026-10-01T10:00:00Z',
  updated_at: '2026-10-01T10:00:00Z',
  record_players: [
    { id: 'b', position: 2, name: 'B', score: -100, rounds: 1 },
    { id: 'a', position: 1, name: 'A', score: 100, rounds: 2 },
  ],
}

describe('toGameRecord', () => {
  it('轉換欄位並依 position 排序', () => {
    const r = toGameRecord(row)
    expect(r.players.map((p) => p.name)).toEqual(['A', 'B'])
    expect(r.houseFee).toBeUndefined()
    expect(r.venue).toBeUndefined()
    expect(r.houseFeeInTotal).toBe(false)
    expect(r.createdAt).toBe('2026-10-01T10:00:00Z')
  })

  it('東錢有值', () => {
    expect(toGameRecord({ ...row, house_fee: 400, house_fee_in_total: true })).toMatchObject({
      houseFee: 400,
      houseFeeInTotal: true,
    })
  })
})

describe('toApiError', () => {
  it('網路錯誤', () => expect(toApiError(new TypeError('Failed to fetch')).code).toBe('network'))
  it('資料庫驗證錯誤帶出原因', () => {
    const e = toApiError({ message: 'invalid_record: 加總不為 0' })
    expect(e.code).toBe('invalid_record')
    expect(e.message).toContain('加總不為 0')
  })
  it('找不到紀錄', () => expect(toApiError({ message: 'record_not_found' }).code).toBe('record_not_found'))
  it('其他錯誤', () => expect(toApiError({ message: 'boom' }).code).toBe('unknown'))
})

describe('createApi', () => {
  it('fetchRecords', async () => {
    const { client } = fakeClient({ select: { data: [row], error: null } })
    const records = await createApi(client).fetchRecords()
    expect(records[0].id).toBe('r1')
  })

  it('fetchRecords 錯誤轉成 ApiError', async () => {
    const { client } = fakeClient({ select: { data: null, error: { message: 'Failed to fetch' } } })
    await expect(createApi(client).fetchRecords()).rejects.toMatchObject({ code: 'network' })
  })

  it('fetchKnownPlayers：最近上桌的在前，沒上過桌的依新增時間排在後', async () => {
    const { client } = fakeClient({
      select: {
        data: [
          { name: 'new-old', last_played_at: null, created_at: '2026-01-01' },
          { name: 'played-old', last_played_at: '2026-09-01', created_at: '2026-01-01' },
          { name: 'new-new', last_played_at: null, created_at: '2026-10-01' },
          { name: 'played-new', last_played_at: '2026-10-01', created_at: '2026-01-01' },
        ],
        error: null,
      },
    })
    const players = await createApi(client).fetchKnownPlayers()
    expect(players.map((p) => p.name)).toEqual(['played-new', 'played-old', 'new-new', 'new-old'])
    expect(players[2].lastPlayedAt).toBeNull()
  })

  it('fetchVenues 轉換欄位', async () => {
    const { client } = fakeClient({
      select: { data: [{ name: '阿明家', last_used_at: null, created_at: 't' }], error: null },
    })
    expect(await createApi(client).fetchVenues()).toEqual([{ name: '阿明家', lastUsedAt: null }])
  })

  it('saveRecord 送出參數並回傳 id', async () => {
    const { client, rpc } = fakeClient({ rpc: { data: { ok: true, id: 'new-id' }, error: null } })
    const id = await createApi(client).saveRecord('pw', null, {
      date: '2026-10-01',
      venue: '阿明家',
      players: [{ id: 'x', name: 'A', score: 0, rounds: 1 }],
      houseFee: undefined,
      houseFeeInTotal: true,
    })
    expect(id).toBe('new-id')
    expect(rpc).toHaveBeenCalledWith('save_record', {
      p_password: 'pw',
      p_record_id: null,
      p_date: '2026-10-01',
      p_venue: '阿明家',
      p_house_fee: null,
      p_house_fee_in_total: true,
      p_players: [{ name: 'A', score: 0, rounds: 1 }],
    })
  })

  it('密碼錯誤', async () => {
    const { client } = fakeClient({ rpc: { data: { error: 'invalid_password' }, error: null } })
    const err = await createApi(client).verifyPassword('x').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.code).toBe('invalid_password')
    expect(isPasswordError(err)).toBe(true)
  })

  it('錯誤次數太多不算密碼錯誤（不需要鎖定）', async () => {
    const { client } = fakeClient({ rpc: { data: { error: 'too_many_attempts' }, error: null } })
    const err = await createApi(client).deleteRecord('x', 'r1').catch((e) => e)
    expect(err.code).toBe('too_many_attempts')
    expect(isPasswordError(err)).toBe(false)
  })

  it('rpc 丟出例外', async () => {
    const { client } = fakeClient({ rpc: new TypeError('Failed to fetch') })
    await expect(createApi(client).forgetPlayer('pw', 'A')).rejects.toMatchObject({ code: 'network' })
  })
})

const liveRow: LiveGameRow = {
  id: 'g1',
  date: '2026-12-15',
  venue: '阿明家',
  base_amount: 100,
  tai_amount: 20,
  first_dealer: 1,
  seats: ['A', 'B', 'C', 'D'],
  house_fee_mode: 'per_jiang',
  house_fee_amount: 100,
  house_fee_times: 3,
  allow_multi_win: true,
  status: 'playing',
  created_at: '2026-12-15T10:00:00Z',
  updated_at: '2026-12-15T10:05:00Z',
  live_game_hands: [
    { hand_no: 2, seats: ['A', 'B', 'C', 'E'], result: 'draw', winner_seats: [], tais: [], loser_seat: null, top_up: [0, 100, 0, 0] },
    { hand_no: 1, seats: ['A', 'B', 'C', 'D'], result: 'discard', winner_seats: [0, 2], tais: [3, 0], loser_seat: 1, top_up: [0, 0, 0, 0] },
  ],
}

describe('逐把計台', () => {
  it('toLiveGame 轉換欄位，每一把依把號排序', () => {
    const g = toLiveGame(liveRow)
    expect(g.settings).toEqual({
      baseAmount: 100,
      taiAmount: 20,
      firstDealer: 1,
      houseFee: { mode: 'per_jiang', amount: 100, times: 3 },
      allowMultiWin: true,
    })
    expect(g.hands).toEqual([
      { seats: ['A', 'B', 'C', 'D'], result: 'discard', wins: [{ seat: 0, tai: 3 }, { seat: 2, tai: 0 }], loserSeat: 1, topUp: [0, 0, 0, 0] },
      { seats: ['A', 'B', 'C', 'E'], result: 'draw', wins: [], loserSeat: undefined, topUp: [0, 100, 0, 0] },
    ])
  })

  it('東錢不計入時不帶金額與次數', () => {
    const g = toLiveGame({ ...liveRow, house_fee_mode: 'none', house_fee_amount: null, house_fee_times: null })
    expect(g.settings.houseFee).toEqual({ mode: 'none' })
  })

  it('fetchLiveGames 只抓進行中的牌局', async () => {
    const { client, builder } = fakeClient({ select: { data: [liveRow], error: null } })
    const games = await createApi(client).fetchLiveGames()
    expect(client.from).toHaveBeenCalledWith('live_games')
    expect(builder.eq).toHaveBeenCalledWith('status', 'playing')
    expect(games.map((g) => g.id)).toEqual(['g1'])
  })

  it('fetchLiveGameByRecord 依紀錄 id 找產生它的牌局，沒有回傳 null', async () => {
    const found = fakeClient({ select: { data: [liveRow], error: null } })
    expect((await createApi(found.client).fetchLiveGameByRecord('rec-1'))?.id).toBe('g1')
    expect(found.builder.eq).toHaveBeenCalledWith('record_id', 'rec-1')
    const none = fakeClient({ select: { data: [], error: null } })
    expect(await createApi(none.client).fetchLiveGameByRecord('rec-2')).toBeNull()
  })

  it('startLiveGame 送出開局設定', async () => {
    const { client, rpc } = fakeClient({ rpc: { data: { ok: true, id: 'g9' }, error: null } })
    const id = await createApi(client).startLiveGame('pw', {
      date: '2026-12-15',
      venue: '阿明家',
      seats: ['A', 'B', 'C', 'D'],
      settings: { baseAmount: 50, taiAmount: 10, firstDealer: 3, houseFee: { mode: 'none' }, allowMultiWin: false },
    })
    expect(id).toBe('g9')
    expect(rpc).toHaveBeenCalledWith('start_live_game', {
      p_password: 'pw',
      p_date: '2026-12-15',
      p_venue: '阿明家',
      p_base_amount: 50,
      p_tai_amount: 10,
      p_first_dealer: 3,
      p_seats: ['A', 'B', 'C', 'D'],
      p_house_fee_mode: 'none',
      p_house_fee_amount: null,
      p_house_fee_times: null,
      p_allow_multi_win: false,
    })
  })

  it('資料庫的牌局錯誤帶出原因', () => {
    expect(toApiError({ message: 'invalid_hand: 第 2 把：莊家胡牌的台數不能少於 3 台（含莊台）' })).toMatchObject({
      code: 'invalid_hand',
      message: '這一把不正確：第 2 把：莊家胡牌的台數不能少於 3 台（含莊台）',
    })
    expect(toApiError({ message: 'invalid_live_game: 每台必須是正整數' }).code).toBe('invalid_live_game')
    expect(toApiError({ message: 'live_game_not_playing' }).code).toBe('live_game_not_playing')
  })
})

describe('逐把計台：每一把', () => {
  it('saveHand 送出座位、結果、胡牌者與台數、補東', async () => {
    const { client, rpc } = fakeClient({})
    await createApi(client).saveHand('pw', 'g1', 3, {
      seats: ['A', 'B', 'C', 'D'],
      result: 'discard',
      wins: [{ seat: 0, tai: 3 }, { seat: 2, tai: 0 }],
      loserSeat: 1,
      topUp: [0, 0, 100, 0],
    })
    expect(rpc).toHaveBeenCalledWith('save_hand', {
      p_password: 'pw',
      p_game_id: 'g1',
      p_hand_no: 3,
      p_seats: ['A', 'B', 'C', 'D'],
      p_result: 'discard',
      p_winner_seats: [0, 2],
      p_tais: [3, 0],
      p_loser_seat: 1,
      p_top_up: [0, 0, 100, 0],
    })
  })

  it('自摸、流局時放槍者送 null', async () => {
    const { client, rpc } = fakeClient({})
    await createApi(client).saveHand('pw', 'g1', 1, {
      seats: ['A', 'B', 'C', 'D'],
      result: 'draw',
      wins: [],
      topUp: [0, 0, 0, 0],
    })
    expect(rpc).toHaveBeenCalledWith('save_hand', expect.objectContaining({ p_loser_seat: null, p_winner_seats: [] }))
  })

  it('deleteHand', async () => {
    const { client, rpc } = fakeClient({})
    await createApi(client).deleteHand('pw', 'g1', 2)
    expect(rpc).toHaveBeenCalledWith('delete_hand', { p_password: 'pw', p_game_id: 'g1', p_hand_no: 2 })
  })

  it('abandonLiveGame', async () => {
    const { client, rpc } = fakeClient({})
    await createApi(client).abandonLiveGame('pw', 'g1')
    expect(rpc).toHaveBeenCalledWith('abandon_live_game', { p_password: 'pw', p_game_id: 'g1' })
  })

  it('finishLiveGame 送出東錢與將數，回傳紀錄 id', async () => {
    const { client, rpc } = fakeClient({ rpc: { data: { ok: true, recordId: 'rec-7' }, error: null } })
    const id = await createApi(client).finishLiveGame('pw', 'g1', {
      houseFee: null,
      rounds: [{ name: 'A', rounds: 2 }],
    })
    expect(id).toBe('rec-7')
    expect(rpc).toHaveBeenCalledWith('finish_live_game', {
      p_password: 'pw',
      p_game_id: 'g1',
      p_house_fee: null,
      p_rounds: [{ name: 'A', rounds: 2 }],
    })
  })
})
