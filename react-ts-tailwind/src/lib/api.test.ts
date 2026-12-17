import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  ApiError,
  createApi,
  isAuthError,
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
    in: vi.fn(() => builder),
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
  created_by: 'u1',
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
    expect(r.createdBy).toBe('u1')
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
    const { client, builder } = fakeClient({ select: { data: [row], error: null } })
    const records = await createApi(client).fetchRecords('g1')
    expect(records[0].id).toBe('r1')
    expect(builder.eq).toHaveBeenCalledWith('group_id', 'g1')
  })

  it('fetchRecords 錯誤轉成 ApiError', async () => {
    const { client } = fakeClient({ select: { data: null, error: { message: 'Failed to fetch' } } })
    await expect(createApi(client).fetchRecords('g1')).rejects.toMatchObject({ code: 'network' })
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
    const players = await createApi(client).fetchKnownPlayers('g1')
    expect(players.map((p) => p.name)).toEqual(['played-new', 'played-old', 'new-new', 'new-old'])
    expect(players[2].lastPlayedAt).toBeNull()
  })

  it('fetchVenues 轉換欄位', async () => {
    const { client } = fakeClient({
      select: { data: [{ name: '阿明家', last_used_at: null, created_at: 't' }], error: null },
    })
    expect(await createApi(client).fetchVenues('g1')).toEqual([{ name: '阿明家', lastUsedAt: null }])
  })

  it('saveRecord 送出參數並回傳 id', async () => {
    const { client, rpc } = fakeClient({ rpc: { data: { ok: true, id: 'new-id' }, error: null } })
    const id = await createApi(client).saveRecord('g1', null, {
      date: '2026-10-01',
      venue: '阿明家',
      players: [{ id: 'x', name: 'A', score: 0, rounds: 1 }],
      houseFee: undefined,
      houseFeeInTotal: true,
    })
    expect(id).toBe('new-id')
    expect(rpc).toHaveBeenCalledWith('save_record', {
      p_group_id: 'g1',
      p_record_id: null,
      p_date: '2026-10-01',
      p_venue: '阿明家',
      p_house_fee: null,
      p_house_fee_in_total: true,
      p_players: [{ name: 'A', score: 0, rounds: 1 }],
    })
  })

  it('沒有權限', async () => {
    const { client } = fakeClient({ rpc: { data: { error: 'forbidden' }, error: null } })
    const err = (await createApi(client).deleteRecord('r1').catch((e: unknown) => e)) as ApiError
    expect(err).toBeInstanceOf(ApiError)
    expect(err.code).toBe('forbidden')
    expect(err.message).toBe('你沒有權限做這件事')
    expect(isAuthError(err)).toBe(true)
  })

  it('資料錯誤不算權限錯誤', async () => {
    const { client } = fakeClient({ rpc: { data: { error: 'invalid_name' }, error: null } })
    const err = (await createApi(client).addPlayer('g1', '').catch((e: unknown) => e)) as ApiError
    expect(err.code).toBe('invalid_name')
    expect(isAuthError(err)).toBe(false)
  })

  it('rpc 丟出例外', async () => {
    const { client } = fakeClient({ rpc: new TypeError('Failed to fetch') })
    await expect(createApi(client).forgetPlayer('g1', 'A')).rejects.toMatchObject({ code: 'network' })
  })

  it('名單操作帶牌群 id', async () => {
    const { client, rpc } = fakeClient({})
    await createApi(client).renamePlayer('g1', 'A', 'B')
    expect(rpc).toHaveBeenCalledWith('rename_player', { p_group_id: 'g1', p_old_name: 'A', p_new_name: 'B' })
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
    const games = await createApi(client).fetchLiveGames('grp')
    expect(client.from).toHaveBeenCalledWith('live_games')
    expect(builder.eq).toHaveBeenCalledWith('group_id', 'grp')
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
    const id = await createApi(client).startLiveGame('grp', {
      date: '2026-12-15',
      venue: '阿明家',
      seats: ['A', 'B', 'C', 'D'],
      settings: { baseAmount: 50, taiAmount: 10, firstDealer: 3, houseFee: { mode: 'none' }, allowMultiWin: false },
    })
    expect(id).toBe('g9')
    expect(rpc).toHaveBeenCalledWith('start_live_game', {
      p_group_id: 'grp',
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
    await createApi(client).saveHand('g1', 3, {
      seats: ['A', 'B', 'C', 'D'],
      result: 'discard',
      wins: [{ seat: 0, tai: 3 }, { seat: 2, tai: 0 }],
      loserSeat: 1,
      topUp: [0, 0, 100, 0],
    })
    expect(rpc).toHaveBeenCalledWith('save_hand', {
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
    await createApi(client).saveHand('g1', 1, {
      seats: ['A', 'B', 'C', 'D'],
      result: 'draw',
      wins: [],
      topUp: [0, 0, 0, 0],
    })
    expect(rpc).toHaveBeenCalledWith('save_hand', expect.objectContaining({ p_loser_seat: null, p_winner_seats: [] }))
  })

  it('deleteHand', async () => {
    const { client, rpc } = fakeClient({})
    await createApi(client).deleteHand('g1', 2)
    expect(rpc).toHaveBeenCalledWith('delete_hand', { p_game_id: 'g1', p_hand_no: 2 })
  })

  it('abandonLiveGame', async () => {
    const { client, rpc } = fakeClient({})
    await createApi(client).abandonLiveGame('g1')
    expect(rpc).toHaveBeenCalledWith('abandon_live_game', { p_game_id: 'g1' })
  })

  it('finishLiveGame 送出東錢與將數，回傳紀錄 id', async () => {
    const { client, rpc } = fakeClient({ rpc: { data: { ok: true, recordId: 'rec-7' }, error: null } })
    const id = await createApi(client).finishLiveGame('g1', {
      houseFee: null,
      rounds: [{ name: 'A', rounds: 2 }],
    })
    expect(id).toBe('rec-7')
    expect(rpc).toHaveBeenCalledWith('finish_live_game', {
      p_game_id: 'g1',
      p_house_fee: null,
      p_rounds: [{ name: 'A', rounds: 2 }],
    })
  })
})

describe('牌群', () => {
  it('myGroups 回傳我加入的牌群', async () => {
    const groups = [{ id: 'g1', name: '樹兔姆聯盟', role: 'admin' }]
    const { client, rpc } = fakeClient({ rpc: { data: { ok: true, groups }, error: null } })
    expect(await createApi(client).myGroups()).toEqual(groups)
    expect(rpc).toHaveBeenCalledWith('my_groups', {})
  })

  it('沒登入', async () => {
    const { client } = fakeClient({ rpc: { data: { error: 'not_signed_in' }, error: null } })
    await expect(createApi(client).myGroups()).rejects.toMatchObject({ code: 'not_signed_in', message: '請先登入' })
  })

  it('createGroup 回傳牌群 id', async () => {
    const { client, rpc } = fakeClient({ rpc: { data: { ok: true, id: 'g2' }, error: null } })
    expect(await createApi(client).createGroup('新群')).toBe('g2')
    expect(rpc).toHaveBeenCalledWith('create_group', { p_name: '新群' })
  })

  it('getSharedGroup、getInvite、acceptInvite', async () => {
    const shared = fakeClient({ rpc: { data: { ok: true, group: { id: 'g1', name: '樹兔姆聯盟' } }, error: null } })
    expect(await createApi(shared.client).getSharedGroup('tok')).toEqual({ id: 'g1', name: '樹兔姆聯盟' })
    expect(shared.rpc).toHaveBeenCalledWith('get_shared_group', { p_token: 'tok' })

    const info = { groupId: 'g1', groupName: '樹兔姆聯盟', role: 'member', expiresAt: 't', currentRole: null }
    const invite = fakeClient({ rpc: { data: { ok: true, ...info }, error: null } })
    expect(await createApi(invite.client).getInvite('inv')).toEqual(info)

    const accept = fakeClient({ rpc: { data: { ok: true, groupId: 'g1', role: 'member', joined: true }, error: null } })
    expect(await createApi(accept.client).acceptInvite('inv')).toEqual({ groupId: 'g1', role: 'member', joined: true })
    expect(accept.rpc).toHaveBeenCalledWith('accept_invite', { p_token: 'inv' })
  })

  it('邀請無效', async () => {
    const { client } = fakeClient({ rpc: { data: { error: 'invite_invalid' }, error: null } })
    await expect(createApi(client).getInvite('x')).rejects.toMatchObject({ code: 'invite_invalid' })
  })
})

describe('牌群設定與成員', () => {
  it('成員名單：沒有 email 的補 null', async () => {
    const members = [{ userId: 'u1', name: 'A', role: 'admin', joinedAt: 't', isMe: true }]
    const { client, rpc } = fakeClient({ rpc: { data: { ok: true, members }, error: null } })
    expect(await createApi(client).listMembers('g1')).toEqual([
      { userId: 'u1', name: 'A', email: null, avatarUrl: null, role: 'admin', joinedAt: 't', isMe: true, playerName: null },
    ])
    expect(rpc).toHaveBeenCalledWith('list_members', { p_group_id: 'g1' })
  })

  it('改角色、移除成員送出參數', async () => {
    const { client, rpc } = fakeClient({})
    await createApi(client).setMemberRole('g1', 'u2', 'viewer')
    expect(rpc).toHaveBeenCalledWith('set_member_role', { p_group_id: 'g1', p_user_id: 'u2', p_role: 'viewer' })
    await createApi(client).removeMember('g1', 'u2')
    expect(rpc).toHaveBeenCalledWith('remove_member', { p_group_id: 'g1', p_user_id: 'u2' })
  })

  it('最後一位管理員', async () => {
    const { client } = fakeClient({ rpc: { data: { error: 'last_admin' }, error: null } })
    await expect(createApi(client).removeMember('g1', 'u1')).rejects.toMatchObject({
      code: 'last_admin',
      message: '牌群至少要有一位管理員',
    })
  })

  it('建立、列出、作廢邀請', async () => {
    const created = fakeClient({ rpc: { data: { ok: true, id: 'i1', token: 't1', role: 'member', expiresAt: 'e' }, error: null } })
    expect(await createApi(created.client).createInvite('g1', 'member')).toEqual({
      id: 'i1', token: 't1', role: 'member', expiresAt: 'e', useCount: 0,
    })
    expect(created.rpc).toHaveBeenCalledWith('create_invite', { p_group_id: 'g1', p_role: 'member' })

    const invites = [{ id: 'i1', token: 't1', role: 'viewer', createdAt: 'c', expiresAt: 'e', useCount: 2 }]
    const listed = fakeClient({ rpc: { data: { ok: true, invites }, error: null } })
    expect(await createApi(listed.client).listInvites('g1')).toEqual([
      { id: 'i1', token: 't1', role: 'viewer', expiresAt: 'e', useCount: 2 },
    ])

    const revoked = fakeClient({})
    await createApi(revoked.client).revokeInvite('i1')
    expect(revoked.rpc).toHaveBeenCalledWith('revoke_invite', { p_invite_id: 'i1' })
  })

  it('牌群設定、改名、看板連結', async () => {
    const settings = fakeClient({ rpc: { data: { ok: true, name: '群', shareToken: null }, error: null } })
    expect(await createApi(settings.client).getGroupSettings('g1')).toEqual({ name: '群', shareToken: null })

    const renamed = fakeClient({})
    await createApi(renamed.client).renameGroup('g1', '新名')
    expect(renamed.rpc).toHaveBeenCalledWith('rename_group', { p_group_id: 'g1', p_name: '新名' })

    const share = fakeClient({ rpc: { data: { ok: true, shareToken: 'abc' }, error: null } })
    expect(await createApi(share.client).setShareLink('g1', true)).toBe('abc')
    expect(share.rpc).toHaveBeenCalledWith('set_share_link', { p_group_id: 'g1', p_enabled: true })
  })
})

describe('牌咖連結', () => {
  it('連結、取消、管理員修正送出參數', async () => {
    const { client, rpc } = fakeClient({})
    const api = createApi(client)
    await api.linkPlayer('g1', 'AA')
    expect(rpc).toHaveBeenCalledWith('link_player', { p_group_id: 'g1', p_name: 'AA' })
    await api.unlinkPlayer('g1')
    expect(rpc).toHaveBeenCalledWith('unlink_player', { p_group_id: 'g1' })
    await api.setPlayerLink('g1', 'AA', null)
    expect(rpc).toHaveBeenCalledWith('set_player_link', { p_group_id: 'g1', p_name: 'AA', p_user_id: null })
  })

  it('已被別人連結', async () => {
    const { client } = fakeClient({ rpc: { data: { error: 'player_taken' }, error: null } })
    await expect(createApi(client).linkPlayer('g1', 'AA')).rejects.toMatchObject({
      code: 'player_taken',
      message: '這位牌咖已經連結別人了',
    })
  })

  it('myPlayers 與跨牌群紀錄（每筆帶 groupId）', async () => {
    const players = [{ groupId: 'g1', groupName: '群', playerName: 'AA' }]
    const mine = fakeClient({ rpc: { data: { ok: true, players }, error: null } })
    expect(await createApi(mine.client).myPlayers()).toEqual(players)

    const recs = fakeClient({ select: { data: [{ ...row, group_id: 'g1' }], error: null } })
    const records = await createApi(recs.client).fetchRecordsInGroups(['g1', 'g2'])
    expect(records[0].groupId).toBe('g1')
    expect(recs.builder.in).toHaveBeenCalledWith('group_id', ['g1', 'g2'])
    expect(await createApi(recs.client).fetchRecordsInGroups([])).toEqual([])
  })

  it('牌咖帶出連結的帳號與頭像', async () => {
    const { client } = fakeClient({
      select: {
        data: [
          { name: 'AA', last_played_at: null, created_at: 't', user_id: 'u1', avatar: 'lucky-cat' },
          { name: 'BB', last_played_at: null, created_at: 's' },
        ],
        error: null,
      },
    })
    expect(await createApi(client).fetchKnownPlayers('g1')).toEqual([
      { name: 'AA', lastPlayedAt: null, userId: 'u1', avatar: 'lucky-cat' },
      { name: 'BB', lastPlayedAt: null, userId: null, avatar: null },
    ])
  })
})
