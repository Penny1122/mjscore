import type { SupabaseClient } from '@supabase/supabase-js'
import type { FinishInput } from './liveResult'
import type {
  GameRecord,
  GameRecordInput,
  KnownPlayer,
  LiveGame,
  LiveGameInput,
  LiveHand,
  Venue,
} from '../types'

export type ApiErrorCode =
  | 'not_signed_in'
  | 'forbidden'
  | 'group_not_found'
  | 'invite_invalid'
  | 'share_link_invalid'
  | 'last_admin'
  | 'invalid_role'
  | 'member_not_found'
  | 'player_not_found'
  | 'player_taken'
  | 'invalid_avatar'
  | 'link_conflict'
  | 'invalid_record'
  | 'invalid_name'
  | 'record_not_found'
  | 'name_conflict'
  | 'invalid_live_game'
  | 'invalid_hand'
  | 'live_game_not_found'
  | 'live_game_not_playing'
  | 'network'
  | 'unknown'

const MESSAGES: Record<ApiErrorCode, string> = {
  not_signed_in: '請先登入',
  forbidden: '你沒有權限做這件事',
  group_not_found: '找不到這個牌群',
  invite_invalid: '邀請連結無效或已過期',
  share_link_invalid: '看板連結無效或已關閉',
  last_admin: '牌群至少要有一位管理員',
  invalid_role: '角色不正確',
  member_not_found: '找不到這位成員',
  player_not_found: '找不到這位牌咖',
  player_taken: '這位牌咖已經連結別人了',
  invalid_avatar: '找不到這個頭像',
  link_conflict: '這兩位牌咖連結到不同的人，不能合併',
  invalid_record: '資料不正確',
  invalid_name: '名稱需為 1 到 30 個字',
  record_not_found: '找不到這筆紀錄，可能已被刪除',
  name_conflict: '有紀錄同時出現這兩個名字，不能合併',
  invalid_live_game: '牌局設定不正確',
  invalid_hand: '這一把不正確',
  live_game_not_found: '找不到這場牌局，可能已被放棄',
  live_game_not_playing: '這場牌局已經結束',
  network: '無法連線，請檢查網路後再試',
  unknown: '發生錯誤，請稍後再試',
}

export class ApiError extends Error {
  readonly code: ApiErrorCode

  constructor(code: ApiErrorCode, detail?: string) {
    super(detail ? `${MESSAGES[code]}：${detail}` : MESSAGES[code])
    this.code = code
    this.name = 'ApiError'
  }
}

/** 登入過期或被移出牌群：前端要重新讀取身分 */
export function isAuthError(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'not_signed_in' || error.code === 'forbidden')
}

/** 牌群成員的角色 */
export type GroupRole = 'admin' | 'member' | 'viewer'

/** 我加入的牌群 */
export type MyGroup = { id: string; name: string; role: GroupRole }

/** 牌群成員（email 只有管理員看得到） */
export type GroupMember = {
  userId: string
  name: string
  email: string | null
  avatarUrl: string | null
  role: GroupRole
  joinedAt: string
  isMe: boolean
  /** 在這個牌群對應的牌咖 */
  playerName: string | null
}

/** 還有效的邀請連結 */
export type GroupInvite = {
  id: string
  token: string
  role: GroupRole
  expiresAt: string
  useCount: number
}

/** 我在某個牌群連結的牌咖 */
export type MyPlayer = { groupId: string; groupName: string; playerName: string }

/** 牌群設定（管理員） */
export type GroupSettings = { name: string; shareToken: string | null }

/** 邀請連結的資訊（加入頁顯示用） */
export type InviteInfo = {
  groupId: string
  groupName: string
  role: GroupRole
  expiresAt: string
  /** 登入時：目前在這一群的角色（還不是成員為 null） */
  currentRole: GroupRole | null
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  const message =
    error && typeof error === 'object' && 'message' in error ? String(error.message) : ''
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return new ApiError('network')
  }
  const invalid = /(invalid_record|invalid_live_game|invalid_hand):\s*(.*)/.exec(message)
  if (invalid) return new ApiError(invalid[1] as ApiErrorCode, invalid[2])
  if (message.includes('record_not_found')) return new ApiError('record_not_found')
  if (message.includes('live_game_not_found')) return new ApiError('live_game_not_found')
  if (message.includes('live_game_not_playing')) return new ApiError('live_game_not_playing')
  return new ApiError('unknown', message || undefined)
}

const KNOWN_CODES = new Set<string>(Object.keys(MESSAGES))

type RecordRow = {
  id: string
  group_id?: string
  created_by: string | null
  date: string
  venue: string | null
  house_fee: number | null
  house_fee_in_total: boolean
  created_at: string
  updated_at: string
  record_players: { id: string; position: number; name: string; score: number; rounds: number }[]
}

type KnownPlayerRow = {
  name: string
  last_played_at: string | null
  created_at: string
  user_id?: string | null
  avatar?: string | null
}
type VenueRow = { name: string; last_used_at: string | null; created_at: string }

/** 最近用過的排前面；還沒用過的依新增時間（新到舊）排在後面 */
function byRecent<T extends { created_at: string }>(usedAt: (row: T) => string | null) {
  return (a: T, b: T) => {
    const ua = usedAt(a)
    const ub = usedAt(b)
    if (ua && ub) return ub.localeCompare(ua)
    if (ua) return -1
    if (ub) return 1
    return b.created_at.localeCompare(a.created_at)
  }
}

export function toGameRecord(row: RecordRow): GameRecord {
  return {
    id: row.id,
    date: row.date,
    venue: row.venue ?? undefined,
    players: [...row.record_players]
      .sort((a, b) => a.position - b.position)
      .map((p) => ({ id: p.id, name: p.name, score: p.score, rounds: p.rounds })),
    houseFee: row.house_fee ?? undefined,
    houseFeeInTotal: row.house_fee_in_total,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    createdBy: row.created_by ?? null,
    ...(row.group_id ? { groupId: row.group_id } : {}),
  }
}

type LiveHandRow = {
  hand_no: number
  seats: string[]
  result: LiveHand['result']
  winner_seats: number[]
  tais: number[]
  loser_seat: number | null
  top_up: number[]
}

export type LiveGameRow = {
  id: string
  date: string
  venue: string
  base_amount: number
  tai_amount: number
  first_dealer: number
  seats: string[]
  house_fee_mode: 'none' | 'per_jiang'
  house_fee_amount: number | null
  house_fee_times: number | null
  allow_multi_win: boolean
  status: LiveGame['status']
  created_by?: string | null
  created_at: string
  updated_at: string
  live_game_hands: LiveHandRow[]
}

const four = <T,>(xs: T[]) => xs as [T, T, T, T]

export function toLiveGame(row: LiveGameRow): LiveGame {
  return {
    id: row.id,
    date: row.date,
    venue: row.venue,
    settings: {
      baseAmount: row.base_amount,
      taiAmount: row.tai_amount,
      firstDealer: row.first_dealer,
      houseFee:
        row.house_fee_mode === 'per_jiang'
          ? { mode: 'per_jiang', amount: row.house_fee_amount ?? 0, times: row.house_fee_times ?? 0 }
          : { mode: 'none' },
      allowMultiWin: row.allow_multi_win,
    },
    seats: four(row.seats),
    status: row.status,
    hands: [...row.live_game_hands]
      .sort((a, b) => a.hand_no - b.hand_no)
      .map((h) => ({
        seats: four(h.seats),
        result: h.result,
        wins: h.winner_seats.map((seat, i) => ({ seat, tai: h.tais[i] })),
        loserSeat: h.loser_seat ?? undefined,
        topUp: four(h.top_up),
      })),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    createdBy: row.created_by ?? null,
  }
}

const LIVE_GAME_COLUMNS =
  'id, date, venue, base_amount, tai_amount, first_dealer, seats, house_fee_mode, house_fee_amount, house_fee_times, allow_multi_win, status, created_by, created_at, updated_at, live_game_hands (hand_no, seats, result, winner_seats, tais, loser_seat, top_up)'

const RECORD_COLUMNS =
  'id, group_id, date, venue, house_fee, house_fee_in_total, created_by, created_at, updated_at, record_players (id, position, name, score, rounds)'

export function createApi(client: SupabaseClient) {
  /** 呼叫寫入函式。函式以 {"ok": true} 或 {"error": code} 回應 */
  async function rpc(fn: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    let result
    try {
      result = await client.rpc(fn, args)
    } catch (e) {
      throw toApiError(e)
    }
    if (result.error) throw toApiError(result.error)
    const data = (result.data ?? {}) as Record<string, unknown>
    if (typeof data.error === 'string') {
      throw new ApiError(KNOWN_CODES.has(data.error) ? (data.error as ApiErrorCode) : 'unknown')
    }
    return data
  }

  return {
    async fetchRecords(groupId: string): Promise<GameRecord[]> {
      try {
        const { data, error } = await client
          .from('records')
          .select(RECORD_COLUMNS)
          .eq('group_id', groupId)
          .order('date', { ascending: false })
          .order('created_at', { ascending: false })
        if (error) throw error
        return (data as RecordRow[]).map(toGameRecord)
      } catch (e) {
        throw toApiError(e)
      }
    },

    async fetchKnownPlayers(groupId: string): Promise<KnownPlayer[]> {
      try {
        const { data, error } = await client
          .from('known_players')
          .select('name, last_played_at, created_at, user_id, avatar')
          .eq('group_id', groupId)
        if (error) throw error
        return (data as KnownPlayerRow[])
          .sort(byRecent((p) => p.last_played_at))
          .map((p) => ({ name: p.name, lastPlayedAt: p.last_played_at, userId: p.user_id ?? null, avatar: p.avatar ?? null }))
      } catch (e) {
        throw toApiError(e)
      }
    },

    async fetchVenues(groupId: string): Promise<Venue[]> {
      try {
        const { data, error } = await client
          .from('venues')
          .select('name, last_used_at, created_at')
          .eq('group_id', groupId)
        if (error) throw error
        return (data as VenueRow[])
          .sort(byRecent((v) => v.last_used_at))
          .map((v) => ({ name: v.name, lastUsedAt: v.last_used_at }))
      } catch (e) {
        throw toApiError(e)
      }
    },

    /** 新增（id 為 null）或編輯，回傳紀錄 id */
    async saveRecord(groupId: string, id: string | null, input: GameRecordInput): Promise<string> {
      const data = await rpc('save_record', {
        p_group_id: groupId,
        p_record_id: id,
        p_date: input.date,
        p_venue: input.venue ?? null,
        p_house_fee: input.houseFee ?? null,
        p_house_fee_in_total: input.houseFeeInTotal ?? false,
        p_players: input.players.map((p) => ({ name: p.name, score: p.score, rounds: p.rounds })),
      })
      return String(data.id)
    },

    async deleteRecord(id: string): Promise<void> {
      await rpc('delete_record', { p_record_id: id })
    },

    async addPlayer(groupId: string, name: string): Promise<void> {
      await rpc('add_player', { p_group_id: groupId, p_name: name })
    },

    /** 牌咖頭像；null 是拿掉（管理員、一般成員都可以，唯讀成員只能改自己的）；名單上沒有這個名字時新增 */
    async setPlayerAvatar(groupId: string, name: string, avatar: string | null): Promise<void> {
      await rpc('set_player_avatar', { p_group_id: groupId, p_name: name, p_avatar: avatar })
    },

    async forgetPlayer(groupId: string, name: string): Promise<void> {
      await rpc('forget_player', { p_group_id: groupId, p_name: name })
    },

    /** 改名，所有紀錄一起更新；新名字已在名單中時合併兩人 */
    async renamePlayer(groupId: string, oldName: string, newName: string): Promise<void> {
      await rpc('rename_player', { p_group_id: groupId, p_old_name: oldName, p_new_name: newName })
    },

    async addVenue(groupId: string, name: string): Promise<void> {
      await rpc('add_venue', { p_group_id: groupId, p_name: name })
    },

    async forgetVenue(groupId: string, name: string): Promise<void> {
      await rpc('forget_venue', { p_group_id: groupId, p_name: name })
    },

    /** 進行中的逐把牌局，新開的在前 */
    async fetchLiveGames(groupId: string): Promise<LiveGame[]> {
      try {
        const { data, error } = await client
          .from('live_games')
          .select(LIVE_GAME_COLUMNS)
          .eq('group_id', groupId)
          .eq('status', 'playing')
          .order('created_at', { ascending: false })
        if (error) throw error
        return (data as LiveGameRow[]).map(toLiveGame)
      } catch (e) {
        throw toApiError(e)
      }
    },

    /**
     * 訂閱牌群的逐把牌局變更（Supabase Realtime）：開局、記一把、刪一把、結束、放棄都會通知。
     * 斷線重連後也通知一次，補上斷線時漏掉的變更。回傳取消訂閱。
     */
    watchLiveGames(groupId: string, onChange: () => void): () => void {
      let subscribedOnce = false
      const channel = client
        .channel(`live-games:${groupId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'live_games', filter: `group_id=eq.${groupId}` },
          () => onChange(),
        )
        .subscribe((status) => {
          if (status !== 'SUBSCRIBED') return
          if (subscribedOnce) onChange()
          subscribedOnce = true
        })
      return () => void client.removeChannel(channel)
    },

    /** 某筆紀錄是由哪場逐把牌局結算產生的；手動新增的紀錄回傳 null */
    async fetchLiveGameByRecord(recordId: string): Promise<LiveGame | null> {
      try {
        const { data, error } = await client
          .from('live_games')
          .select(LIVE_GAME_COLUMNS)
          .eq('record_id', recordId)
        if (error) throw error
        const rows = data as LiveGameRow[]
        return rows.length > 0 ? toLiveGame(rows[0]) : null
      } catch (e) {
        throw toApiError(e)
      }
    },

    /** 開一場逐把牌局，回傳牌局 id */
    async startLiveGame(groupId: string, input: LiveGameInput): Promise<string> {
      const { settings: s } = input
      const fee = s.houseFee
      const data = await rpc('start_live_game', {
        p_group_id: groupId,
        p_date: input.date,
        p_venue: input.venue,
        p_base_amount: s.baseAmount,
        p_tai_amount: s.taiAmount,
        p_first_dealer: s.firstDealer,
        p_seats: input.seats,
        p_house_fee_mode: fee.mode,
        p_house_fee_amount: fee.mode === 'per_jiang' ? fee.amount : null,
        p_house_fee_times: fee.mode === 'per_jiang' ? fee.times : null,
        p_allow_multi_win: s.allowMultiWin,
      })
      return String(data.id)
    },

    /** 新增（handNo = 目前把數 + 1）或修改某一把，把號從 1 開始 */
    async saveHand(gameId: string, handNo: number, hand: LiveHand): Promise<void> {
      await rpc('save_hand', {
        p_game_id: gameId,
        p_hand_no: handNo,
        p_seats: hand.seats,
        p_result: hand.result,
        p_winner_seats: hand.wins.map((w) => w.seat),
        p_tais: hand.wins.map((w) => w.tai),
        p_loser_seat: hand.loserSeat ?? null,
        p_top_up: hand.topUp,
      })
    },

    /** 刪除某一把，後面的把號往前補 */
    async deleteHand(gameId: string, handNo: number): Promise<void> {
      await rpc('delete_hand', { p_game_id: gameId, p_hand_no: handNo })
    },

    /** 放棄這場：不產生紀錄，牌局與逐把從畫面上消失（資料庫軟刪除） */
    async abandonLiveGame(gameId: string): Promise<void> {
      await rpc('abandon_live_game', { p_game_id: gameId })
    },

    /** 結束牌局：依重播結果產生一筆紀錄，回傳紀錄 id */
    async finishLiveGame(gameId: string, input: FinishInput): Promise<string> {
      const data = await rpc('finish_live_game', {
        p_game_id: gameId,
        p_house_fee: input.houseFee,
        p_rounds: input.rounds,
      })
      return String(data.recordId)
    },

    // ---------- 牌群 ----------

    /** 我加入的牌群（先加入的在前） */
    async myGroups(): Promise<MyGroup[]> {
      const data = await rpc('my_groups', {})
      return data.groups as MyGroup[]
    },

    /** 建立牌群，自己是管理員；回傳牌群 id */
    async createGroup(name: string): Promise<string> {
      const data = await rpc('create_group', { p_name: name })
      return String(data.id)
    },

    /** 看板連結：用字串找到牌群 */
    async getSharedGroup(token: string): Promise<{ id: string; name: string }> {
      const data = await rpc('get_shared_group', { p_token: token })
      return data.group as { id: string; name: string }
    },

    async getInvite(token: string): Promise<InviteInfo> {
      const { ok: _ok, ...info } = await rpc('get_invite', { p_token: token })
      return info as unknown as InviteInfo
    },

    /** 加入牌群；已經是成員時角色不變 */
    async acceptInvite(token: string): Promise<{ groupId: string; role: GroupRole; joined: boolean }> {
      const data = await rpc('accept_invite', { p_token: token })
      return { groupId: String(data.groupId), role: data.role as GroupRole, joined: Boolean(data.joined) }
    },

    // ---------- 牌群設定與成員 ----------

    async getGroupSettings(groupId: string): Promise<GroupSettings> {
      const data = await rpc('get_group_settings', { p_group_id: groupId })
      return { name: String(data.name), shareToken: (data.shareToken as string | null) ?? null }
    },

    async renameGroup(groupId: string, name: string): Promise<void> {
      await rpc('rename_group', { p_group_id: groupId, p_name: name })
    },

    /** 開啟（每次都換新字串，舊連結失效）或關閉看板連結；回傳新的字串，關閉為 null */
    async setShareLink(groupId: string, enabled: boolean): Promise<string | null> {
      const data = await rpc('set_share_link', { p_group_id: groupId, p_enabled: enabled })
      return (data.shareToken as string | null) ?? null
    },

    async listMembers(groupId: string): Promise<GroupMember[]> {
      const data = await rpc('list_members', { p_group_id: groupId })
      return ((data.members as GroupMember[] | null) ?? []).map((m) => ({
        ...m,
        email: m.email ?? null,
        avatarUrl: m.avatarUrl ?? null,
        playerName: m.playerName ?? null,
      }))
    },

    async setMemberRole(groupId: string, userId: string, role: GroupRole): Promise<void> {
      await rpc('set_member_role', { p_group_id: groupId, p_user_id: userId, p_role: role })
    },

    /** 移除成員；userId 是自己時是退出牌群 */
    async removeMember(groupId: string, userId: string): Promise<void> {
      await rpc('remove_member', { p_group_id: groupId, p_user_id: userId })
    },

    async createInvite(groupId: string, role: GroupRole): Promise<GroupInvite> {
      const data = await rpc('create_invite', { p_group_id: groupId, p_role: role })
      return {
        id: String(data.id),
        token: String(data.token),
        role: data.role as GroupRole,
        expiresAt: String(data.expiresAt),
        useCount: 0,
      }
    },

    async listInvites(groupId: string): Promise<GroupInvite[]> {
      const data = await rpc('list_invites', { p_group_id: groupId })
      return (data.invites as GroupInvite[]).map((i) => ({
        id: i.id,
        token: i.token,
        role: i.role,
        expiresAt: i.expiresAt,
        useCount: i.useCount ?? 0,
      }))
    },

    async revokeInvite(inviteId: string): Promise<void> {
      await rpc('revoke_invite', { p_invite_id: inviteId })
    },

    // ---------- 牌咖連結（個人戰績） ----------

    /** 把自己連到這位牌咖（本來連到別位的會改過來） */
    async linkPlayer(groupId: string, name: string): Promise<void> {
      await rpc('link_player', { p_group_id: groupId, p_name: name })
    },

    async unlinkPlayer(groupId: string): Promise<void> {
      await rpc('unlink_player', { p_group_id: groupId })
    },

    /** 管理員：把牌咖連到某位成員；userId 為 null 是取消 */
    async setPlayerLink(groupId: string, name: string, userId: string | null): Promise<void> {
      await rpc('set_player_link', { p_group_id: groupId, p_name: name, p_user_id: userId })
    },

    async myPlayers(): Promise<MyPlayer[]> {
      const data = await rpc('my_players', {})
      return data.players as MyPlayer[]
    },

    /** 好幾個牌群的紀錄（個人戰績用），每筆帶 groupId */
    async fetchRecordsInGroups(groupIds: string[]): Promise<GameRecord[]> {
      if (groupIds.length === 0) return []
      try {
        const { data, error } = await client
          .from('records')
          .select(RECORD_COLUMNS)
          .in('group_id', groupIds)
          .order('date', { ascending: false })
          .order('created_at', { ascending: false })
        if (error) throw error
        return (data as RecordRow[]).map(toGameRecord)
      } catch (e) {
        throw toApiError(e)
      }
    },
  }
}

export type Api = ReturnType<typeof createApi>
