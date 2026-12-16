// 牌群權限 0008_group_permissions.sql：誰讀得到、誰能寫（設計見 docs/groups-design.md〈角色與權限〉）
// 執行：pnpm test:db

import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { asRequest, createDb, createUser, rpc } from './db'

type Who = { userId: string | null; shareToken?: string }
type Res = { ok?: boolean; error?: string; [key: string]: unknown }

let db: PGlite
/** 樹兔姆聯盟這一群的人 */
let admin: string, alice: string, bob: string, viewer: string
/** 另一群的管理員 */
let outsider: string
let group: string, otherGroup: string
let shareToken: string

const as = (userId: string | null): Who => ({ userId })
const call = (who: Who, sql: string, params: unknown[] = []) => rpc<Res>(db, who, sql, params)

const PLAYERS = (prefix = '') =>
  JSON.stringify([
    { name: `${prefix}阿明`, score: 300, rounds: 2 },
    { name: `${prefix}小美`, score: -100, rounds: 2 },
    { name: `${prefix}老王`, score: -100, rounds: 2 },
    { name: `${prefix}阿華`, score: -100, rounds: 2 },
  ])

const saveRecord = (who: Who, groupId: string, recordId: string | null = null, players = PLAYERS()) =>
  call(who, `public.save_record($1, $2, '2026-12-16', '兔窩', null, false, $3::jsonb)`, [groupId, recordId, players])

const startGame = (who: Who, groupId: string) =>
  call(who, `public.start_live_game($1, '2026-12-16', '兔窩', 100, 20, 0, $2::text[], 'none', null, null, false)`, [
    groupId,
    ['阿明', '小美', '老王', '阿華'],
  ])

const selfDraw = (who: Who, gameId: string, handNo: number) =>
  call(who, `public.save_hand($1, $2, $3::text[], 'self_draw', '{1}', '{0}', null, '{0,0,0,0}')`, [
    gameId,
    handNo,
    ['阿明', '小美', '老王', '阿華'],
  ])

/** 以某個身分查詢，回傳筆數 */
const visible = (who: Who, sql: string, params: unknown[] = []) =>
  asRequest(db, who, async () => (await db.query(sql, params)).rows.length)

const createInvite = async (role: string) =>
  (await call(as(admin), `public.create_invite($1, $2)`, [group, role])).token as string

beforeAll(async () => {
  db = await createDb()
  admin = await createUser(db, 'admin@example.com', '姆斯')
  alice = await createUser(db, 'alice@example.com', '鈺芸')
  bob = await createUser(db, 'bob@example.com')
  viewer = await createUser(db, 'viewer@example.com', '觀眾')
  outsider = await createUser(db, 'outsider@example.com', '外人')

  group = (await call(as(admin), `public.create_group('樹兔姆聯盟')`)).id as string
  otherGroup = (await call(as(outsider), `public.create_group('別的牌群')`)).id as string
  const memberInvite = await createInvite('member')
  await call(as(alice), `public.accept_invite($1)`, [memberInvite])
  await call(as(bob), `public.accept_invite($1)`, [memberInvite])
  await call(as(viewer), `public.accept_invite($1)`, [await createInvite('viewer')])
  shareToken = (await call(as(admin), `public.get_group_settings($1)`, [group])).shareToken as string
}, 60_000)

describe('牌群', () => {
  it('任何登入的人都能建立牌群，建立的人是管理員；沒登入不行，名稱要 1～30 個字', async () => {
    expect(await call(as(null), `public.create_group('x')`)).toEqual({ error: 'not_signed_in' })
    expect(await call(as(bob), `public.create_group('  ')`)).toEqual({ error: 'invalid_name' })
    const mine = await call(as(admin), `public.my_groups()`)
    expect(mine.groups).toEqual([{ id: group, name: '樹兔姆聯盟', role: 'admin' }])
    expect((await call(as(viewer), `public.my_groups()`)).groups).toEqual([{ id: group, name: '樹兔姆聯盟', role: 'viewer' }])
    expect(await call(as(null), `public.my_groups()`)).toEqual({ error: 'not_signed_in' })
  })

  it('看板連結：用字串找到牌群；管理員才看得到設定、才能改名與開關', async () => {
    expect(shareToken).toMatch(/^[0-9a-f]{32}$/)
    expect(await call(as(null), `public.get_shared_group($1)`, [shareToken])).toEqual({
      ok: true,
      group: { id: group, name: '樹兔姆聯盟' },
    })
    expect(await call(as(null), `public.get_shared_group('nope')`)).toEqual({ error: 'share_link_invalid' })
    expect(await call(as(alice), `public.get_group_settings($1)`, [group])).toEqual({ error: 'forbidden' })
    expect(await call(as(alice), `public.rename_group($1, '改名')`, [group])).toEqual({ error: 'forbidden' })
    expect(await call(as(alice), `public.set_share_link($1, false)`, [group])).toEqual({ error: 'forbidden' })
    expect(await call(as(admin), `public.rename_group($1, '樹兔姆聯盟')`, [group])).toEqual({ ok: true })
  })
})

describe('邀請', () => {
  it('邀請資訊不用登入就能看；加入後算一次使用，再點一次角色不變', async () => {
    const token = await createInvite('member')
    expect(await call(as(null), `public.get_invite($1)`, [token])).toMatchObject({
      ok: true,
      groupId: group,
      groupName: '樹兔姆聯盟',
      role: 'member',
      currentRole: null,
    })
    const carol = await createUser(db, 'carol@example.com')
    expect(await call(as(carol), `public.accept_invite($1)`, [token])).toEqual({
      ok: true,
      groupId: group,
      role: 'member',
      joined: true,
    })
    expect(await call(as(carol), `public.accept_invite($1)`, [token])).toMatchObject({ role: 'member', joined: false })
    expect(await call(as(carol), `public.get_invite($1)`, [token])).toMatchObject({ currentRole: 'member' })
    const invites = (await call(as(admin), `public.list_invites($1)`, [group])).invites as { token: string; useCount: number }[]
    expect(invites.find((i) => i.token === token)?.useCount).toBe(1)
    await call(as(admin), `public.remove_member($1, $2)`, [group, carol])
  })

  it('管理員點了唯讀成員的邀請也不會被降級', async () => {
    const token = await createInvite('viewer')
    expect(await call(as(admin), `public.accept_invite($1)`, [token])).toMatchObject({ role: 'admin', joined: false })
  })

  it('只有管理員能產生、查看、作廢邀請；作廢或過期就不能用', async () => {
    expect(await call(as(alice), `public.create_invite($1, 'member')`, [group])).toEqual({ error: 'forbidden' })
    expect(await call(as(admin), `public.create_invite($1, 'owner')`, [group])).toEqual({ error: 'invalid_role' })
    expect(await call(as(alice), `public.list_invites($1)`, [group])).toEqual({ error: 'forbidden' })

    const created = await call(as(admin), `public.create_invite($1, 'member')`, [group])
    expect(await call(as(alice), `public.revoke_invite($1)`, [created.id])).toEqual({ error: 'forbidden' })
    expect(await call(as(admin), `public.revoke_invite($1)`, [created.id])).toEqual({ ok: true })
    expect(await call(as(null), `public.get_invite($1)`, [created.token])).toEqual({ error: 'invite_invalid' })
    const dave = await createUser(db, 'dave@example.com')
    expect(await call(as(dave), `public.accept_invite($1)`, [created.token])).toEqual({ error: 'invite_invalid' })
    const listed = (await call(as(admin), `public.list_invites($1)`, [group])).invites as { id: string }[]
    expect(listed.some((i) => i.id === created.id)).toBe(false)

    const expired = await createInvite('member')
    await db.query(`update public.group_invites set expires_at = now() - interval '1 minute' where token = $1`, [expired])
    expect(await call(as(dave), `public.accept_invite($1)`, [expired])).toEqual({ error: 'invite_invalid' })
    expect(await call(as(null), `public.accept_invite($1)`, [await createInvite('member')])).toEqual({
      error: 'not_signed_in',
    })
  })

  it('預設 7 天到期', async () => {
    const created = await call(as(admin), `public.create_invite($1, 'viewer')`, [group])
    const days = (new Date(created.expiresAt as string).getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(6.99)
    expect(days).toBeLessThan(7.01)
  })
})

describe('成員', () => {
  it('成員都看得到名單；email 只給管理員；非成員看不到', async () => {
    const forViewer = (await call(as(viewer), `public.list_members($1)`, [group])).members as Record<string, unknown>[]
    expect(forViewer.map((m) => [m.name, m.role, m.email])).toEqual([
      ['姆斯', 'admin', null],
      ['鈺芸', 'member', null],
      ['bob', 'member', null],
      ['觀眾', 'viewer', null],
    ])
    expect(forViewer.find((m) => m.isMe)?.name).toBe('觀眾')
    const forAdmin = (await call(as(admin), `public.list_members($1)`, [group])).members as Record<string, unknown>[]
    expect(forAdmin[1].email).toBe('alice@example.com')
    expect(await call(as(outsider), `public.list_members($1)`, [group])).toEqual({ error: 'forbidden' })
  })

  it('只有管理員能改角色；最後一位管理員不能降級', async () => {
    expect(await call(as(alice), `public.set_member_role($1, $2, 'admin')`, [group, alice])).toEqual({ error: 'forbidden' })
    expect(await call(as(admin), `public.set_member_role($1, $2, 'member')`, [group, admin])).toEqual({ error: 'last_admin' })
    expect(await call(as(admin), `public.set_member_role($1, $2, 'boss')`, [group, bob])).toEqual({ error: 'invalid_role' })
    expect(await call(as(admin), `public.set_member_role($1, $2, 'admin')`, [group, outsider])).toEqual({
      error: 'member_not_found',
    })

    // 有兩位管理員時，可以把自己降級
    expect(await call(as(admin), `public.set_member_role($1, $2, 'admin')`, [group, bob])).toEqual({ ok: true })
    expect(await call(as(bob), `public.set_member_role($1, $2, 'member')`, [group, bob])).toEqual({ ok: true })
    expect((await call(as(bob), `public.my_groups()`)).groups).toEqual([{ id: group, name: '樹兔姆聯盟', role: 'member' }])
  })

  it('管理員能移除成員；任何人都能自己退出；最後一位管理員不能退出', async () => {
    const erin = await createUser(db, 'erin@example.com')
    await call(as(erin), `public.accept_invite($1)`, [await createInvite('member')])
    expect(await call(as(alice), `public.remove_member($1, $2)`, [group, erin])).toEqual({ error: 'forbidden' })
    expect(await call(as(erin), `public.remove_member($1, $2)`, [group, erin])).toEqual({ ok: true })
    expect((await call(as(erin), `public.my_groups()`)).groups).toEqual([])

    await call(as(erin), `public.accept_invite($1)`, [await createInvite('viewer')])
    expect(await call(as(admin), `public.remove_member($1, $2)`, [group, erin])).toEqual({ ok: true })
    expect(await call(as(admin), `public.remove_member($1, $2)`, [group, admin])).toEqual({ error: 'last_admin' })
  })
})

describe('讀取', () => {
  let recordId: string
  let gameId: string

  beforeAll(async () => {
    recordId = (await saveRecord(as(alice), group)).id as string
    await saveRecord(as(outsider), otherGroup, null, PLAYERS('外'))
    gameId = (await startGame(as(alice), group)).id as string
    await selfDraw(as(alice), gameId, 1)
  })

  const records = (who: Who) => visible(who, `select id from public.records`)

  it('沒登入、沒有看板字串什麼都讀不到', async () => {
    for (const table of ['records', 'record_players', 'known_players', 'venues', 'live_games', 'live_game_hands']) {
      expect(await visible(as(null), `select * from public.${table}`)).toBe(0)
    }
  })

  it('帶看板字串只讀得到那一群；字串錯誤讀不到', async () => {
    const share = { userId: null, shareToken }
    expect(await visible(share, `select id from public.records where id = $1`, [recordId])).toBe(1)
    expect(await records(share)).toBe(1)
    expect(await visible(share, `select * from public.record_players`)).toBe(4)
    expect(await visible(share, `select * from public.known_players where name like '外%'`)).toBe(0)
    expect(await visible(share, `select * from public.live_game_hands`)).toBe(1)
    expect(await records({ userId: null, shareToken: 'wrong' })).toBe(0)
  })

  it('成員（含唯讀成員）讀得到自己的群，讀不到別群', async () => {
    expect(await records(as(viewer))).toBe(1)
    expect(await visible(as(viewer), `select * from public.live_games`)).toBe(1)
    expect(await visible(as(outsider), `select id from public.records where id = $1`, [recordId])).toBe(0)
    expect(await records(as(outsider))).toBe(1)
  })

  it('新的三張表直接讀不到，一律透過 RPC', async () => {
    for (const table of ['groups', 'group_members', 'group_invites']) {
      await expect(asRequest(db, as(admin), () => db.query(`select * from public.${table}`))).rejects.toThrow(
        /permission denied/,
      )
    }
  })

  it('關掉看板連結後舊字串失效，重新開啟是新字串', async () => {
    expect(await call(as(admin), `public.set_share_link($1, false)`, [group])).toEqual({ ok: true, shareToken: null })
    expect(await records({ userId: null, shareToken })).toBe(0)
    const reopened = await call(as(admin), `public.set_share_link($1, true)`, [group])
    expect(reopened.shareToken).not.toBe(shareToken)
    expect(await records({ userId: null, shareToken: reopened.shareToken as string })).toBe(1)
    shareToken = reopened.shareToken as string
  })
})

describe('紀錄', () => {
  it('沒登入、唯讀成員、別群的人不能新增', async () => {
    expect(await saveRecord(as(null), group)).toEqual({ error: 'not_signed_in' })
    expect(await saveRecord(as(viewer), group)).toEqual({ error: 'forbidden' })
    expect(await saveRecord(as(outsider), group)).toEqual({ error: 'forbidden' })
  })

  it('一般成員只能改、刪自己記的；管理員都可以，改了記錄者不變', async () => {
    const id = (await saveRecord(as(alice), group)).id as string
    const owner = async () =>
      (await db.query<{ created_by: string; group_id: string }>(`select created_by, group_id from public.records where id = $1`, [id])).rows[0]
    expect(await owner()).toEqual({ created_by: alice, group_id: group })

    expect(await saveRecord(as(bob), group, id)).toEqual({ error: 'forbidden' })
    expect(await call(as(bob), `public.delete_record($1)`, [id])).toEqual({ error: 'forbidden' })
    expect(await call(as(viewer), `public.delete_record($1)`, [id])).toEqual({ error: 'forbidden' })
    expect(await saveRecord(as(alice), group, id)).toEqual({ ok: true, id })
    expect(await saveRecord(as(admin), group, id)).toEqual({ ok: true, id })
    expect((await owner()).created_by).toBe(alice)

    expect(await call(as(alice), `public.delete_record($1)`, [id])).toEqual({ ok: true })
    await expect(saveRecord(as(alice), group, id)).rejects.toThrow(/record_not_found/)
  })

  it('沒有記錄者的舊紀錄只有管理員能改', async () => {
    const id = (await saveRecord(as(admin), group)).id as string
    await db.query(`update public.records set created_by = null where id = $1`, [id])
    expect(await saveRecord(as(alice), group, id)).toEqual({ error: 'forbidden' })
    expect(await call(as(admin), `public.delete_record($1)`, [id])).toEqual({ ok: true })
  })

  it('不能把別群的紀錄改到自己的群', async () => {
    const theirs = (await saveRecord(as(outsider), otherGroup, null, PLAYERS('外'))).id as string
    expect(await saveRecord(as(admin), group, theirs)).toEqual({ error: 'forbidden' })
    expect(await call(as(admin), `public.delete_record($1)`, [theirs])).toEqual({ error: 'forbidden' })
  })

  it('紀錄的牌咖與場地記在該群的名單；兩群可以有同名的牌咖', async () => {
    await saveRecord(as(outsider), otherGroup)
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.known_players where name = '阿明'`)
    expect(rows[0].n).toBe(2)
  })
})

describe('名單（管理員）', () => {
  it('一般成員不能新增、移除、改名牌咖或場地', async () => {
    expect(await call(as(alice), `public.add_player($1, '新人')`, [group])).toEqual({ error: 'forbidden' })
    expect(await call(as(alice), `public.forget_player($1, '阿明')`, [group])).toEqual({ error: 'forbidden' })
    expect(await call(as(alice), `public.add_venue($1, '貓窩')`, [group])).toEqual({ error: 'forbidden' })
    expect(await call(as(alice), `public.forget_venue($1, '兔窩')`, [group])).toEqual({ error: 'forbidden' })
    expect(await call(as(alice), `public.rename_player($1, '阿明', '明明')`, [group])).toEqual({ error: 'forbidden' })
  })

  it('管理員新增、改名、移除只影響自己的群', async () => {
    expect(await call(as(admin), `public.add_player($1, '新人')`, [group])).toEqual({ ok: true, existed: false })
    expect(await call(as(admin), `public.add_player($1, '新人')`, [group])).toEqual({ ok: true, existed: true })
    expect(await call(as(admin), `public.add_venue($1, '貓窩')`, [group])).toEqual({ ok: true, existed: false })

    const renamed = await call(as(admin), `public.rename_player($1, '阿華', '華華')`, [group])
    expect(renamed).toMatchObject({ ok: true, merged: false })
    expect(Number(renamed.records)).toBeGreaterThan(0)
    const names = async (groupId: string) =>
      (await db.query<{ name: string }>(
        `select distinct p.name from public.record_players p join public.records r on r.id = p.record_id
         where r.group_id = $1 and p.name in ('阿華', '華華') order by 1`,
        [groupId],
      )).rows.map((r) => r.name)
    expect(await names(group)).toEqual(['華華'])
    expect(await names(otherGroup)).toEqual(['阿華'])

    expect(await call(as(admin), `public.forget_venue($1, '貓窩')`, [group])).toEqual({ ok: true })
    expect(await call(as(admin), `public.forget_player($1, '新人')`, [group])).toEqual({ ok: true })
  })
})

describe('逐把牌局', () => {
  it('唯讀成員、別群的人不能開局；開局的人記在牌局上', async () => {
    expect(await startGame(as(viewer), group)).toEqual({ error: 'forbidden' })
    expect(await startGame(as(outsider), group)).toEqual({ error: 'forbidden' })
    const id = (await startGame(as(alice), group)).id as string
    const { rows } = await db.query<{ created_by: string; group_id: string }>(
      `select created_by, group_id from public.live_games where id = $1`,
      [id],
    )
    expect(rows[0]).toEqual({ created_by: alice, group_id: group })
  })

  it('同群的一般成員都能記一把、刪一把；唯讀成員不行；別群的人找不到這場', async () => {
    const id = (await startGame(as(alice), group)).id as string
    expect(await selfDraw(as(bob), id, 1)).toMatchObject({ ok: true })
    expect(await selfDraw(as(viewer), id, 2)).toEqual({ error: 'forbidden' })
    expect(await selfDraw(as(null), id, 2)).toEqual({ error: 'not_signed_in' })
    await expect(selfDraw(as(outsider), id, 2)).rejects.toThrow(/live_game_not_found/)
    expect(await call(as(admin), `public.delete_hand($1, 1)`, [id])).toMatchObject({ ok: true })
  })

  it('放棄只限開局的人或管理員', async () => {
    const id = (await startGame(as(alice), group)).id as string
    expect(await call(as(bob), `public.abandon_live_game($1)`, [id])).toEqual({ error: 'forbidden' })
    expect(await call(as(alice), `public.abandon_live_game($1)`, [id])).toEqual({ ok: true })
    const other = (await startGame(as(alice), group)).id as string
    expect(await call(as(admin), `public.abandon_live_game($1)`, [other])).toEqual({ ok: true })
  })

  it('別人結束牌局，產生的紀錄記錄者仍是開局的人', async () => {
    const id = (await startGame(as(alice), group)).id as string
    await selfDraw(as(alice), id, 1)
    const rounds = JSON.stringify(['阿明', '小美', '老王', '阿華'].map((name) => ({ name, rounds: 1 })))
    const res = await call(as(bob), `public.finish_live_game($1, null, $2::jsonb)`, [id, rounds])
    expect(res.ok).toBe(true)
    const { rows } = await db.query<{ created_by: string; group_id: string }>(
      `select created_by, group_id from public.records where id = $1`,
      [res.recordId],
    )
    expect(rows[0]).toEqual({ created_by: alice, group_id: group })
    // 所以 bob 不能改這筆，alice 可以
    expect(await call(as(bob), `public.delete_record($1)`, [res.recordId])).toEqual({ error: 'forbidden' })
    expect(await call(as(alice), `public.delete_record($1)`, [res.recordId])).toEqual({ ok: true })
  })
})

describe('編輯密碼已拿掉', () => {
  it('舊的密碼函式與設定都不在了', async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
       where s.nspname in ('public', 'private') and p.proname in ('verify_edit_password', 'change_edit_password', 'check_password')`,
    )
    expect(rows[0].n).toBe(0)
    expect((await db.query(`select to_regclass('private.settings') as t`)).rows[0]).toEqual({ t: null })
  })
})
