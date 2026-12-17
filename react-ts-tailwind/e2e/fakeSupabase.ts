import type { BrowserContext, Route, WebSocketRoute } from '@playwright/test'
import { toLiveGame } from '../src/lib/api'
import { replayHands } from '../src/lib/handReplay'

/** playwright.config.ts 讓 dev server 連到這個網址，所有請求都被這裡攔截，不會碰到真的資料庫 */
export const FAKE_URL = 'https://fake.supabase.test'
/** supabase-js 存登入狀態的 localStorage key：sb-<網址第一段>-auth-token */
export const AUTH_STORAGE_KEY = 'sb-fake-auth-token'

/** 會改到 live_games 的 RPC */
const LIVE_RPCS = new Set(['start_live_game', 'save_hand', 'delete_hand', 'finish_live_game', 'abandon_live_game'])

/** 預設的牌群與帳號 */
export const GROUP_ID = 'g1'
export const GROUP_NAME = '樹兔姆聯盟'
export const SHARE_TOKEN = 'share-g1'
export const ADMIN = 'u-admin'
export const MEMBER = 'u-member'
export const VIEWER = 'u-viewer'
/** 沒有加入任何牌群的帳號 */
export const NEWBIE = 'u-new'

export type Role = 'admin' | 'member' | 'viewer'

const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

/** 假的 access token：格式像 JWT，payload 的 sub 是帳號 id（假後端靠它認人） */
export function fakeAccessToken(userId: string) {
  return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ sub: userId, role: 'authenticated', exp: 4102444800 })}.sig`
}

type PlayerRow = { id: string; position: number; name: string; score: number; rounds: number }

export type RecordRow = {
  id: string
  /** 沒填時是預設牌群 */
  group_id?: string
  created_by?: string | null
  date: string
  venue: string | null
  house_fee: number | null
  house_fee_in_total: boolean
  created_at: string
  updated_at: string
  deleted_at: string | null
  record_players: PlayerRow[]
}

type Args = Record<string, unknown>

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers':
    'authorization, apikey, content-type, x-client-info, prefer, accept-profile, content-profile, x-supabase-api-version, x-share-token',
}

type NameRow = {
  name: string
  last_used: string | null
  created_at: string
  group_id?: string
  user_id?: string | null
  avatar?: string | null
}

export type LiveGameRow = {
  id: string
  group_id?: string
  created_by?: string | null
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
  status: 'playing' | 'finished' | 'abandoned'
  /** 結算後產生的紀錄 */
  record_id?: string | null
  created_at: string
  updated_at: string
  live_game_hands: {
    hand_no: number
    seats: string[]
    result: 'discard' | 'self_draw' | 'draw' | 'false_win'
    winner_seats: number[]
    tais: number[]
    loser_seat: number | null
    top_up: number[]
  }[]
}

/** theme：帳號存的底色主題（user_metadata.theme） */
type FakeUser = { id: string; email: string; name: string; theme?: string }
type Member = { group_id: string; user_id: string; role: Role; joined_at: string }
type Invite = {
  id: string
  group_id: string
  token: string
  role: Role
  created_at: string
  expires_at: string
  revoked: boolean
  use_count: number
}
type GroupRow = { id: string; name: string; share_token: string | null }

/** 誰在送請求：登入的帳號（Authorization 的假 JWT）與看板連結（x-share-token） */
type Caller = { userId: string | null; shareToken: string | null }

const FAR_FUTURE = '2099-01-01T00:00:00Z'

/** 模擬 supabase/migrations（到 0008）的資料表、權限與函式行為 */
export class FakeSupabase {
  records: RecordRow[] = []
  /** 牌咖名單；last_used 對應資料庫的 last_played_at */
  players: NameRow[] = []
  /** 場地名單；last_used 對應資料庫的 last_used_at */
  venues: NameRow[] = []
  /** 逐把計台的牌局（含每一把） */
  liveGames: LiveGameRow[] = []
  users: FakeUser[] = [
    { id: ADMIN, email: 'admin@example.com', name: '管理員小明' },
    { id: MEMBER, email: 'member@example.com', name: '成員小美' },
    { id: VIEWER, email: 'viewer@example.com', name: '唯讀老王' },
    { id: NEWBIE, email: 'new@example.com', name: '新朋友' },
  ]
  groups: GroupRow[] = [{ id: GROUP_ID, name: GROUP_NAME, share_token: SHARE_TOKEN }]
  members: Member[] = [
    { group_id: GROUP_ID, user_id: ADMIN, role: 'admin', joined_at: '2026-01-01T00:00:00Z' },
    { group_id: GROUP_ID, user_id: MEMBER, role: 'member', joined_at: '2026-01-02T00:00:00Z' },
    { group_id: GROUP_ID, user_id: VIEWER, role: 'viewer', joined_at: '2026-01-03T00:00:00Z' },
  ]
  invites: Invite[] = []
  /** 按「用 Google 登入」後，假的 Google 讓誰登入 */
  nextSignIn = ADMIN
  /** 讓讀取失敗，模擬斷線 */
  failReads = false
  rpcCalls: string[] = []
  /** 每次登入用的供應商（google、custom:line） */
  signInProviders: string[] = []
  private seq = 0

  /** 假的 Realtime：已加入的 postgres_changes 訂閱 */
  private realtimeSubs: { ws: WebSocketRoute; topic: string; id: number; table: string; filter?: string }[] = []

  async attach(context: BrowserContext) {
    await context.route(`${FAKE_URL}/**`, (route) => this.handle(route))
    await context.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => this.handleRealtime(ws))
  }

  /** Realtime（Phoenix 協定 vsn 2.0.0，訊息是 [join_ref, ref, topic, event, payload]） */
  private handleRealtime(ws: WebSocketRoute) {
    const reply = (joinRef: string | null, ref: string | null, topic: string, response: unknown) =>
      ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }]))
    ws.onMessage((raw) => {
      if (typeof raw !== 'string') return
      const [joinRef, ref, topic, event, payload] = JSON.parse(raw) as [string | null, string | null, string, string, Record<string, unknown>]
      if (event === 'phx_join') {
        const wanted = ((payload.config as { postgres_changes?: { event: string; schema: string; table: string; filter?: string }[] })
          ?.postgres_changes ?? [])
        const bindings = wanted.map((b) => ({ ...b, id: ++this.seq }))
        for (const b of bindings) this.realtimeSubs.push({ ws, topic, id: b.id, table: b.table, filter: b.filter })
        reply(joinRef, ref, topic, { postgres_changes: bindings })
      } else if (event === 'phx_leave') {
        this.realtimeSubs = this.realtimeSubs.filter((s) => !(s.ws === ws && s.topic === topic))
        reply(joinRef, ref, topic, {})
      } else if (event !== 'access_token') {
        reply(joinRef, ref, topic, {})
      }
    })
    ws.onClose(() => {
      this.realtimeSubs = this.realtimeSubs.filter((s) => s.ws !== ws)
    })
  }

  /** 正在訂閱這個牌群逐把牌局的連線數 */
  liveWatchers(groupId = GROUP_ID) {
    return this.realtimeSubs.filter((s) => s.table === 'live_games' && s.filter === `group_id=eq.${groupId}`).length
  }

  /** 模擬別人改了牌局：通知訂閱這個牌群的瀏覽器 */
  notifyLiveGames(groupId = GROUP_ID) {
    for (const s of this.realtimeSubs) {
      if (s.table !== 'live_games' || s.filter !== `group_id=eq.${groupId}`) continue
      s.ws.send(
        JSON.stringify([
          null,
          null,
          s.topic,
          'postgres_changes',
          {
            ids: [s.id],
            data: {
              schema: 'public',
              table: 'live_games',
              commit_timestamp: this.now(),
              type: 'UPDATE',
              columns: [],
              record: {},
              old_record: {},
              errors: null,
            },
          },
        ]),
      )
    }
  }

  /** 讓瀏覽器一打開就是這個帳號登入的狀態（supabase-js 從 localStorage 讀 session） */
  async signIn(context: BrowserContext, userId: string) {
    const session = this.session(userId)
    await context.addInitScript(
      ([key, value]) => {
        // 只在第一次載入時放：之後登出、換帳號要保留
        if (!sessionStorage.getItem('fake-auth-seeded')) {
          sessionStorage.setItem('fake-auth-seeded', '1')
          localStorage.setItem(key, value)
        }
      },
      [AUTH_STORAGE_KEY, JSON.stringify(session)] as const,
    )
  }

  /** 新增一個帳號並加進牌群 */
  addMember(userId: string, role: Role, groupId = GROUP_ID) {
    if (!this.users.some((u) => u.id === userId))
      this.users.push({ id: userId, email: `${userId}@example.com`, name: userId })
    this.members = this.members.filter((m) => !(m.group_id === groupId && m.user_id === userId))
    this.members.push({ group_id: groupId, user_id: userId, role, joined_at: this.now() })
  }

  /** 建立一個邀請連結，回傳 token */
  addInvite(role: Role, groupId = GROUP_ID, { expired = false } = {}) {
    const token = `inv-${role}-${this.seq++}`
    this.invites.push({
      id: `invite-${this.seq}`,
      group_id: groupId,
      token,
      role,
      created_at: this.now(),
      expires_at: expired ? '2020-01-01T00:00:00Z' : FAR_FUTURE,
      revoked: false,
      use_count: 0,
    })
    return token
  }

  private user(id: string) {
    const u = this.users.find((x) => x.id === id)
    if (!u) throw new Error(`fake: unknown user ${id}`)
    return {
      id: u.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: u.email,
      app_metadata: { provider: 'google' },
      user_metadata: { full_name: u.name, ...(u.theme ? { theme: u.theme } : {}) },
      created_at: '2026-01-01T00:00:00Z',
    }
  }

  private session(userId: string) {
    return {
      access_token: fakeAccessToken(userId),
      refresh_token: `refresh-${userId}`,
      token_type: 'bearer',
      expires_in: 3600 * 24 * 365 * 50,
      expires_at: 4102444800,
      user: this.user(userId),
    }
  }

  private now() {
    // 每次遞增 1 秒，確保建立時間有先後
    return new Date(Date.UTC(2026, 9, 1, 0, 0, this.seq++)).toISOString()
  }

  private caller(headers: Record<string, string>): Caller {
    const bearer = headers['authorization']?.replace(/^Bearer /i, '') ?? ''
    let userId: string | null = null
    const parts = bearer.split('.')
    if (parts.length === 3) {
      try {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString()) as { sub?: string }
        if (payload.sub && this.users.some((u) => u.id === payload.sub)) userId = payload.sub
      } catch {
        // anon key 不是 JSON，當沒登入
      }
    }
    return { userId, shareToken: headers['x-share-token'] ?? null }
  }

  private roleOf(c: Caller, groupId: string | undefined): Role | null {
    if (!c.userId || !groupId) return null
    return this.members.find((m) => m.group_id === groupId && m.user_id === c.userId)?.role ?? null
  }

  /** 對應 private.can_read：成員，或帶了這一群的看板連結 */
  private canRead(c: Caller, groupId: string | undefined) {
    if (this.roleOf(c, groupId)) return true
    const g = this.groups.find((x) => x.id === groupId)
    return Boolean(g?.share_token && c.shareToken === g.share_token)
  }

  /** 對應 private.check_role：回傳錯誤碼，沒問題回傳 null */
  private checkRole(c: Caller, groupId: string | undefined, roles: Role[]): string | null {
    if (!c.userId) return 'not_signed_in'
    if (!groupId || !this.groups.some((g) => g.id === groupId)) return 'group_not_found'
    const role = this.roleOf(c, groupId)
    if (!role || !roles.includes(role)) return 'forbidden'
    return null
  }

  private async handle(route: Route) {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        headers: { ...CORS, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })

    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })

    // ---------- 登入（假的 Google） ----------

    // signInWithOAuth 把頁面導到這裡；直接帶 code 回到 redirect_to，像 Google 登入成功
    if (path === '/auth/v1/authorize') {
      this.signInProviders.push(url.searchParams.get('provider') ?? '')
      const back = new URL(url.searchParams.get('redirect_to') ?? 'http://localhost:5199/')
      back.searchParams.set('code', `code-${this.nextSignIn}`)
      return route.fulfill({ status: 302, headers: { location: back.toString() } })
    }
    // 回來後用 code 換 session（PKCE）
    if (path === '/auth/v1/token') {
      const body = (req.postDataJSON() ?? {}) as { auth_code?: string; refresh_token?: string }
      const userId = body.auth_code?.replace(/^code-/, '') ?? body.refresh_token?.replace(/^refresh-/, '')
      if (!userId || !this.users.some((u) => u.id === userId))
        return json({ error: 'invalid_grant', error_description: 'bad code' }, 400)
      return json(this.session(userId))
    }
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204, headers: CORS })
    // auth.updateUser({ data })：合併進 user_metadata（這裡只用到 theme）
    if (path === '/auth/v1/user' && req.method() === 'PUT') {
      const c = this.caller(req.headers())
      const u = this.users.find((x) => x.id === c.userId)
      if (!u) return json({ message: 'not signed in' }, 401)
      const body = (req.postDataJSON() ?? {}) as { data?: { theme?: string } }
      if (body.data?.theme) u.theme = body.data.theme
      return json(this.user(u.id))
    }
    if (path === '/auth/v1/user') {
      const c = this.caller(req.headers())
      return c.userId ? json(this.user(c.userId)) : json({ message: 'not signed in' }, 401)
    }

    if (req.method() === 'GET' && this.failReads) return route.abort('internetdisconnected')

    const c = this.caller(req.headers())
    // group_id=eq.X（一個牌群）或 group_id=in.(X,Y)（個人戰績跨牌群）
    const groupFilter = url.searchParams.get('group_id')
    const groupParams = groupFilter?.startsWith('in.(')
      ? groupFilter.slice(4, -1).split(',')
      : groupFilter
        ? [groupFilter.replace(/^eq\./, '')]
        : null
    /** RLS：只看得到能讀的牌群；前端有指定牌群時再篩一次 */
    const visible = <T extends { group_id?: string }>(rows: T[]) =>
      rows.filter((r) => {
        const g = r.group_id ?? GROUP_ID
        return this.canRead(c, g) && (!groupParams || groupParams.includes(g))
      })

    if (req.method() === 'GET' && path === '/rest/v1/records') {
      const rows = visible(this.records.filter((r) => r.deleted_at === null)).sort(
        (a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at),
      )
      return json(rows.map(({ deleted_at: _deleted, ...r }) => ({ created_by: null, ...r, group_id: r.group_id ?? GROUP_ID })))
    }

    // 排序由前端處理，這裡故意不排
    if (req.method() === 'GET' && path === '/rest/v1/known_players') {
      return json(
        visible(this.players).map((p) => ({
          name: p.name,
          last_played_at: p.last_used,
          created_at: p.created_at,
          user_id: p.user_id ?? null,
          avatar: p.avatar ?? null,
        })),
      )
    }

    if (req.method() === 'GET' && path === '/rest/v1/venues') {
      return json(
        visible(this.venues).map((v) => ({ name: v.name, last_used_at: v.last_used, created_at: v.created_at })),
      )
    }

    // 前端抓進行中的牌局（status=eq.playing，新的在前），或某筆紀錄的牌局（record_id=eq.X）
    if (req.method() === 'GET' && path === '/rest/v1/live_games') {
      const recordId = url.searchParams.get('record_id')?.replace(/^eq\./, '')
      const rows = visible(this.liveGames)
      if (recordId) return json(rows.filter((g) => g.record_id === recordId))
      return json(rows.filter((g) => g.status === 'playing').sort((a, b) => b.created_at.localeCompare(a.created_at)))
    }

    const rpc = /^\/rest\/v1\/rpc\/(\w+)$/.exec(path)
    if (req.method() === 'POST' && rpc) {
      this.rpcCalls.push(rpc[1])
      try {
        const args = (req.postDataJSON() ?? {}) as Args
        const result = this.rpc(c, rpc[1], args)
        // 跟正式資料庫一樣：逐把牌局有變就透過 Realtime 通知（live_games 在 supabase_realtime publication）
        if (LIVE_RPCS.has(rpc[1])) {
          const game = this.liveGames.find((g) => g.id === args.p_game_id)
          this.notifyLiveGames((args.p_group_id as string | undefined) ?? game?.group_id ?? GROUP_ID)
        }
        return json(result)
      } catch (e) {
        // 與 PostgREST 對 raise exception 的回應相同
        return json({ code: 'P0001', message: (e as Error).message, details: null, hint: null }, 400)
      }
    }

    return json({ message: `fake: unhandled ${req.method()} ${path}` }, 404)
  }

  /** 名單中有就更新最近使用時間，沒有就加入 */
  private touch(list: NameRow[], groupId: string, name: string, at: string): NameRow[] {
    const existing = list.find((x) => x.name === name && (x.group_id ?? GROUP_ID) === groupId)
    if (existing) {
      existing.last_used = at
      return list
    }
    return [...list, { name, last_used: at, created_at: at, group_id: groupId }]
  }

  private inGroup = <T extends { group_id?: string }>(row: T, groupId: string) => (row.group_id ?? GROUP_ID) === groupId

  /** 對應 private.check_record_owner：一般成員只能改自己記的 */
  private checkRecordOwner(c: Caller, recordId: unknown) {
    const r = this.records.find((x) => x.id === recordId && x.deleted_at === null)
    if (!r) {
      if (!c.userId) return { error: 'not_signed_in' }
      throw new Error('record_not_found')
    }
    const group = r.group_id ?? GROUP_ID
    let error = this.checkRole(c, group, ['admin', 'member'])
    if (!error && this.roleOf(c, group) === 'member' && (r.created_by ?? null) !== c.userId) error = 'forbidden'
    return { record: r, group, error }
  }

  /** 對應 private.check_live_writer */
  private checkLiveWriter(c: Caller, gameId: unknown) {
    if (!c.userId) return { error: 'not_signed_in' as string | null }
    const game = this.liveGames.find((g) => g.id === gameId)
    if (!game || !this.roleOf(c, game.group_id ?? GROUP_ID)) throw new Error('live_game_not_found')
    return { game, error: this.checkRole(c, game.group_id ?? GROUP_ID, ['admin', 'member']) }
  }

  private saveRecordCore(groupId: string, recordId: unknown, a: Args, createdBy: string | null) {
    const players = a.p_players as { name: string; score: number; rounds: number }[]
    const at = this.now()
    let record = this.records.find((r) => r.id === recordId && r.deleted_at === null)
    if (recordId && !record) throw new Error('record_not_found')
    if (!record) {
      record = {
        id: `rec-${this.seq}`,
        group_id: groupId,
        created_by: createdBy,
        date: '',
        venue: null,
        house_fee: null,
        house_fee_in_total: false,
        created_at: at,
        updated_at: at,
        deleted_at: null,
        record_players: [],
      }
      this.records.push(record)
    }
    const venue = String(a.p_venue ?? '').trim() || null
    record.date = a.p_date as string
    record.venue = venue
    record.house_fee = (a.p_house_fee as number | null) ?? null
    record.house_fee_in_total = Boolean(a.p_house_fee_in_total)
    if (recordId) record.updated_at = at
    record.record_players = players.map((p, i) => ({ id: `${record.id}-p${i}`, position: i + 1, ...p }))
    for (const p of players) this.players = this.touch(this.players, groupId, p.name, at)
    if (venue) this.venues = this.touch(this.venues, groupId, venue, at)
    return record.id
  }

  private rpc(c: Caller, fn: string, a: Args): unknown {
    const groupId = a.p_group_id as string | undefined
    switch (fn) {
      // ---------- 紀錄 ----------
      case 'save_record': {
        if (a.p_record_id) {
          const { error, group } = this.checkRecordOwner(c, a.p_record_id)
          if (error) return { error }
          if (group !== groupId) throw new Error('record_not_found')
        } else {
          const error = this.checkRole(c, groupId, ['admin', 'member'])
          if (error) return { error }
        }
        return { ok: true, id: this.saveRecordCore(groupId!, a.p_record_id, a, c.userId) }
      }

      case 'delete_record': {
        const { error, record } = this.checkRecordOwner(c, a.p_record_id)
        if (error) return { error }
        record!.deleted_at = this.now()
        return { ok: true }
      }

      // ---------- 名單（管理員） ----------
      case 'add_player':
      case 'add_venue': {
        const error = this.checkRole(c, groupId, ['admin'])
        if (error) return { error }
        const name = String(a.p_name ?? '').trim()
        if (!name || name.length > 30) return { error: 'invalid_name' }
        const list = fn === 'add_player' ? this.players : this.venues
        const existed = list.some((x) => x.name === name && this.inGroup(x, groupId!))
        if (!existed) list.push({ name, last_used: null, created_at: this.now(), group_id: groupId })
        return { ok: true, existed }
      }

      case 'forget_player':
      case 'forget_venue': {
        const error = this.checkRole(c, groupId, ['admin'])
        if (error) return { error }
        const keep = (x: NameRow) => !(x.name === a.p_name && this.inGroup(x, groupId!))
        if (fn === 'forget_player') this.players = this.players.filter(keep)
        else this.venues = this.venues.filter(keep)
        return { ok: true }
      }

      case 'rename_player': {
        const error = this.checkRole(c, groupId, ['admin'])
        if (error) return { error }
        const from = String(a.p_old_name ?? '').trim()
        const to = String(a.p_new_name ?? '').trim()
        if (!from || !to || to.length > 30) return { error: 'invalid_name' }
        if (from === to) return { ok: true, merged: false, records: 0 }
        const records = this.records.filter((r) => this.inGroup(r, groupId!))
        const conflict = records.some(
          (r) => r.record_players.some((p) => p.name === from) && r.record_players.some((p) => p.name === to),
        )
        if (conflict) return { error: 'name_conflict' }
        const roster0 = this.players.filter((p) => this.inGroup(p, groupId!))
        const oldUser = roster0.find((p) => p.name === from)?.user_id ?? null
        const newUser = roster0.find((p) => p.name === to)?.user_id ?? null
        if (oldUser && newUser && oldUser !== newUser) return { error: 'link_conflict' }
        let count = 0
        for (const r of records)
          for (const p of r.record_players)
            if (p.name === from) {
              p.name = to
              count++
            }
        const roster = this.players.filter((p) => this.inGroup(p, groupId!))
        const old = roster.find((p) => p.name === from)
        const target = roster.find((p) => p.name === to)
        if (target && old) {
          if (old.last_used && (!target.last_used || old.last_used > target.last_used)) target.last_used = old.last_used
          if (!target.user_id && old.user_id) target.user_id = old.user_id
          if (!target.avatar && old.avatar) target.avatar = old.avatar
          this.players = this.players.filter((p) => p !== old)
        } else if (old) old.name = to
        return { ok: true, merged: Boolean(target), records: count }
      }

      // ---------- 逐把計台 ----------
      case 'start_live_game': {
        const error = this.checkRole(c, groupId, ['admin', 'member'])
        if (error) return { error }
        // 資料庫端的驗證已在 supabase/tests 測過，這裡只存起來
        const at = this.now()
        const perJiang = a.p_house_fee_mode === 'per_jiang'
        const game: LiveGameRow = {
          id: `live-${this.seq}`,
          group_id: groupId,
          created_by: c.userId,
          date: a.p_date as string,
          venue: String(a.p_venue).trim(),
          base_amount: a.p_base_amount as number,
          tai_amount: a.p_tai_amount as number,
          first_dealer: a.p_first_dealer as number,
          seats: (a.p_seats as string[]).map((s) => s.trim()),
          house_fee_mode: perJiang ? 'per_jiang' : 'none',
          house_fee_amount: perJiang ? (a.p_house_fee_amount as number) : null,
          house_fee_times: perJiang ? (a.p_house_fee_times as number) : null,
          allow_multi_win: Boolean(a.p_allow_multi_win),
          status: 'playing',
          created_at: at,
          updated_at: at,
          live_game_hands: [],
        }
        this.liveGames.push(game)
        return { ok: true, id: game.id }
      }

      case 'save_hand':
      case 'delete_hand': {
        const { game, error } = this.checkLiveWriter(c, a.p_game_id)
        if (error) return { error }
        if (game!.status !== 'playing') throw new Error('live_game_not_playing')
        const handNo = a.p_hand_no as number
        const count = game!.live_game_hands.length
        const rows = [...game!.live_game_hands].sort((x, y) => x.hand_no - y.hand_no)
        if (fn === 'save_hand') {
          if (handNo < 1 || handNo > count + 1) throw new Error('invalid_hand: 把號不正確')
          rows[handNo - 1] = {
            hand_no: handNo,
            seats: a.p_seats as string[],
            result: a.p_result as LiveGameRow['live_game_hands'][number]['result'],
            winner_seats: a.p_winner_seats as number[],
            tais: a.p_tais as number[],
            loser_seat: (a.p_loser_seat as number | null) ?? null,
            top_up: a.p_top_up as number[],
          }
        } else {
          if (handNo < 1 || handNo > count) throw new Error(`invalid_hand: 找不到第 ${handNo} 把`)
          rows.splice(handNo - 1, 1)
          rows.forEach((r, i) => (r.hand_no = i + 1))
        }
        // 和資料庫一樣：寫入後整場重播，不合法就不存
        const candidate = toLiveGame({ ...game!, live_game_hands: rows })
        const replay = replayHands(candidate.settings, candidate.hands)
        if (!replay.ok) throw new Error(`invalid_hand: ${replay.message}`)
        game!.live_game_hands = rows
        game!.updated_at = this.now()
        return { ok: true }
      }

      case 'abandon_live_game': {
        const { game, error } = this.checkLiveWriter(c, a.p_game_id)
        if (error) return { error }
        if (this.roleOf(c, game!.group_id ?? GROUP_ID) !== 'admin' && game!.created_by !== c.userId)
          return { error: 'forbidden' }
        if (game!.status === 'playing') game!.status = 'abandoned'
        return { ok: true }
      }

      case 'finish_live_game': {
        const { game, error } = this.checkLiveWriter(c, a.p_game_id)
        if (error) return { error }
        if (game!.status !== 'playing') throw new Error('live_game_not_playing')
        const live = toLiveGame(game!)
        const replay = replayHands(live.settings, live.hands)
        if (!replay.ok) throw new Error(`invalid_hand: ${replay.message}`)
        if (live.hands.length === 0) throw new Error('invalid_live_game: 還沒有記任何一把')
        const rounds = a.p_rounds as { name: string; rounds: number }[]
        const players = replay.totals.map((t) => {
          const r = rounds.find((x) => x.name.trim() === t.name)
          if (!r) throw new Error('invalid_live_game: 每位上過桌的人都要填將數')
          return { name: t.name, score: t.score, rounds: r.rounds }
        })
        const perJiang = live.settings.houseFee.mode === 'per_jiang'
        // 紀錄算開局的人記的
        const id = this.saveRecordCore(
          game!.group_id ?? GROUP_ID,
          null,
          {
            p_date: game!.date,
            p_venue: game!.venue,
            p_house_fee: perJiang ? replay.houseFeeTotal : (a.p_house_fee ?? null),
            p_house_fee_in_total: perJiang,
            p_players: players,
          },
          game!.created_by ?? null,
        )
        game!.status = 'finished'
        game!.record_id = id
        return { ok: true, recordId: id }
      }

      // ---------- 牌群 ----------
      case 'my_groups': {
        if (!c.userId) return { error: 'not_signed_in' }
        const mine = this.members
          .filter((m) => m.user_id === c.userId)
          .sort((x, y) => x.joined_at.localeCompare(y.joined_at))
          .map((m) => ({ id: m.group_id, name: this.groups.find((g) => g.id === m.group_id)!.name, role: m.role }))
        return { ok: true, groups: mine }
      }

      case 'create_group': {
        if (!c.userId) return { error: 'not_signed_in' }
        const name = String(a.p_name ?? '').trim()
        if (!name || name.length > 30) return { error: 'invalid_name' }
        const id = `g-${this.seq++}`
        this.groups.push({ id, name, share_token: null })
        this.members.push({ group_id: id, user_id: c.userId, role: 'admin', joined_at: this.now() })
        return { ok: true, id }
      }

      case 'get_shared_group': {
        const g = this.groups.find((x) => x.share_token && x.share_token === a.p_token)
        if (!g) return { error: 'share_link_invalid' }
        return { ok: true, group: { id: g.id, name: g.name } }
      }

      case 'get_invite':
      case 'accept_invite': {
        if (fn === 'accept_invite' && !c.userId) return { error: 'not_signed_in' }
        const i = this.invites.find((x) => x.token === a.p_token && !x.revoked && x.expires_at > '2026-12-31')
        if (!i) return { error: 'invite_invalid' }
        const current = this.roleOf(c, i.group_id)
        if (fn === 'get_invite') {
          return {
            ok: true,
            groupId: i.group_id,
            groupName: this.groups.find((g) => g.id === i.group_id)!.name,
            role: i.role,
            expiresAt: i.expires_at,
            currentRole: current,
          }
        }
        if (current) return { ok: true, groupId: i.group_id, role: current, joined: false }
        this.members.push({ group_id: i.group_id, user_id: c.userId!, role: i.role, joined_at: this.now() })
        i.use_count++
        return { ok: true, groupId: i.group_id, role: i.role, joined: true }
      }

      // ---------- 牌群設定（管理員） ----------
      case 'get_group_settings': {
        const error = this.checkRole(c, groupId, ['admin'])
        if (error) return { error }
        const g = this.groups.find((x) => x.id === groupId)!
        return { ok: true, name: g.name, shareToken: g.share_token }
      }

      case 'rename_group': {
        const error = this.checkRole(c, groupId, ['admin'])
        if (error) return { error }
        const name = String(a.p_name ?? '').trim()
        if (!name || name.length > 30) return { error: 'invalid_name' }
        this.groups.find((x) => x.id === groupId)!.name = name
        return { ok: true }
      }

      case 'set_share_link': {
        const error = this.checkRole(c, groupId, ['admin'])
        if (error) return { error }
        const token = a.p_enabled ? `share-${this.seq++}` : null
        this.groups.find((x) => x.id === groupId)!.share_token = token
        return { ok: true, shareToken: token }
      }

      // ---------- 成員 ----------
      case 'list_members': {
        const error = this.checkRole(c, groupId, ['admin', 'member', 'viewer'])
        if (error) return { error }
        const admin = this.roleOf(c, groupId) === 'admin'
        const members = this.members
          .filter((m) => m.group_id === groupId)
          .sort((x, y) => x.joined_at.localeCompare(y.joined_at))
          .map((m) => {
            const u = this.users.find((x) => x.id === m.user_id)!
            return {
              userId: u.id,
              name: u.name,
              email: admin ? u.email : null,
              avatarUrl: null,
              role: m.role,
              joinedAt: m.joined_at,
              isMe: u.id === c.userId,
              playerName: this.players.find((p) => this.inGroup(p, groupId!) && p.user_id === u.id)?.name ?? null,
            }
          })
        return { ok: true, members }
      }

      case 'set_member_role':
      case 'remove_member': {
        const self = fn === 'remove_member' && a.p_user_id === c.userId
        const error = this.checkRole(c, groupId, self ? ['admin', 'member', 'viewer'] : ['admin'])
        if (error) return { error }
        const role = a.p_role as Role
        if (fn === 'set_member_role' && !['admin', 'member', 'viewer'].includes(role)) return { error: 'invalid_role' }
        const target = this.members.find((m) => m.group_id === groupId && m.user_id === a.p_user_id)
        if (!target) return { error: 'member_not_found' }
        const lastAdmin =
          target.role === 'admin' && this.members.filter((m) => m.group_id === groupId && m.role === 'admin').length === 1
        if (lastAdmin && (fn === 'remove_member' || role !== 'admin')) return { error: 'last_admin' }
        if (fn === 'set_member_role') target.role = role
        else {
          this.members = this.members.filter((m) => m !== target)
          for (const p of this.players) if (this.inGroup(p, groupId!) && p.user_id === target.user_id) p.user_id = null
        }
        return { ok: true }
      }

      // ---------- 牌咖連結 ----------
      case 'link_player':
      case 'set_player_link': {
        const error = this.checkRole(c, groupId, fn === 'link_player' ? ['admin', 'member', 'viewer'] : ['admin'])
        if (error) return { error }
        const roster = this.players.filter((p) => this.inGroup(p, groupId!))
        const player = roster.find((p) => p.name === String(a.p_name ?? '').trim())
        if (!player) return { error: 'player_not_found' }
        const who = fn === 'link_player' ? c.userId! : ((a.p_user_id as string | null) ?? null)
        if (fn === 'link_player' && player.user_id && player.user_id !== who) return { error: 'player_taken' }
        if (who && !this.members.some((m) => m.group_id === groupId && m.user_id === who))
          return { error: 'member_not_found' }
        if (who) for (const p of roster) if (p.user_id === who) p.user_id = null
        player.user_id = who
        return { ok: true }
      }

      case 'set_player_avatar': {
        const avatar = (a.p_avatar as string | null) ?? null
        if (avatar !== null && !/^[a-z]+-[a-z0-9]+$/.test(avatar)) return { error: 'invalid_avatar' }
        const error = this.checkRole(c, groupId, ['admin', 'member', 'viewer'])
        if (error) return { error }
        const name = String(a.p_name ?? '').trim()
        const player = this.players.find((p) => this.inGroup(p, groupId!) && p.name === name)
        if (!player) {
          if (this.checkRole(c, groupId, ['admin', 'member'])) return { error: 'player_not_found' }
          if (!name || name.length > 30) return { error: 'invalid_name' }
          this.players.push({ name, last_used: null, created_at: this.now(), group_id: groupId, avatar })
          return { ok: true, added: true }
        }
        if (player.user_id !== c.userId && this.checkRole(c, groupId, ['admin', 'member'])) return { error: 'forbidden' }
        player.avatar = avatar
        return { ok: true }
      }

      case 'unlink_player': {
        const error = this.checkRole(c, groupId, ['admin', 'member', 'viewer'])
        if (error) return { error }
        for (const p of this.players) if (this.inGroup(p, groupId!) && p.user_id === c.userId) p.user_id = null
        return { ok: true }
      }

      case 'my_players': {
        if (!c.userId) return { error: 'not_signed_in' }
        const players = this.members
          .filter((m) => m.user_id === c.userId)
          .sort((x, y) => x.joined_at.localeCompare(y.joined_at))
          .flatMap((m) => {
            const p = this.players.find((x) => this.inGroup(x, m.group_id) && x.user_id === c.userId)
            const g = this.groups.find((x) => x.id === m.group_id)!
            return p ? [{ groupId: g.id, groupName: g.name, playerName: p.name }] : []
          })
        return { ok: true, players }
      }

      // ---------- 邀請 ----------
      case 'create_invite': {
        const error = this.checkRole(c, groupId, ['admin'])
        if (error) return { error }
        const role = a.p_role as Role
        if (!['admin', 'member', 'viewer'].includes(role)) return { error: 'invalid_role' }
        const token = this.addInvite(role, groupId!)
        const i = this.invites.find((x) => x.token === token)!
        return { ok: true, id: i.id, token, role, expiresAt: i.expires_at }
      }

      case 'list_invites': {
        const error = this.checkRole(c, groupId, ['admin'])
        if (error) return { error }
        const invites = this.invites
          .filter((i) => i.group_id === groupId && !i.revoked && i.expires_at > '2026-12-31')
          .sort((x, y) => y.created_at.localeCompare(x.created_at))
          .map((i) => ({
            id: i.id,
            token: i.token,
            role: i.role,
            createdAt: i.created_at,
            expiresAt: i.expires_at,
            useCount: i.use_count,
          }))
        return { ok: true, invites }
      }

      case 'revoke_invite': {
        if (!c.userId) return { error: 'not_signed_in' }
        const i = this.invites.find((x) => x.id === a.p_invite_id)
        if (!i) return { error: 'invite_invalid' }
        const error = this.checkRole(c, i.group_id, ['admin'])
        if (error) return { error }
        i.revoked = true
        return { ok: true }
      }
    }
    return { error: 'unknown' }
  }
}
