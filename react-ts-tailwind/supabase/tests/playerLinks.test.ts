// 牌咖連結帳號 0010_player_links.sql（設計見 docs/personal-stats-design.md）
// 執行：pnpm test:db

import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { createDb, createUser, rpc } from './db'

type Res = { ok?: boolean; error?: string; [key: string]: unknown }

let db: PGlite
let admin: string, alice: string, viewer: string, outsider: string
let group: string, otherGroup: string

const as = (userId: string | null) => ({ userId })
const call = (userId: string | null, sql: string, params: unknown[] = []) => rpc<Res>(db, as(userId), sql, params)

const linkOf = async (groupId: string, name: string) =>
  (await db.query<{ user_id: string | null }>(`select user_id from public.known_players where group_id = $1 and name = $2`, [
    groupId,
    name,
  ])).rows[0]?.user_id ?? null

const addPlayers = async (groupId: string, by: string, names: string[]) => {
  for (const n of names) await call(by, `public.add_player($1, $2)`, [groupId, n])
}

beforeAll(async () => {
  db = await createDb()
  admin = await createUser(db, 'admin@example.com', '姆斯')
  alice = await createUser(db, 'alice@example.com', '鈺芸')
  viewer = await createUser(db, 'viewer@example.com', '觀眾')
  outsider = await createUser(db, 'outsider@example.com', '外人')
  group = (await call(admin, `public.create_group('樹兔姆聯盟')`)).id as string
  otherGroup = (await call(outsider, `public.create_group('別的牌群')`)).id as string
  const invite = async (role: string) =>
    (await call(admin, `public.create_invite($1, $2)`, [group, role])).token as string
  await call(alice, `public.accept_invite($1)`, [await invite('member')])
  await call(viewer, `public.accept_invite($1)`, [await invite('viewer')])
  await addPlayers(group, admin, ['AA', 'BB', 'CC', 'DD'])
  await addPlayers(otherGroup, outsider, ['AA'])
}, 60_000)

describe('自己連結', () => {
  it('成員（含唯讀）可以把自己連到還沒被連結的牌咖；換一位時舊的取消', async () => {
    expect(await call(alice, `public.link_player($1, 'AA')`, [group])).toEqual({ ok: true })
    expect(await linkOf(group, 'AA')).toBe(alice)
    expect(await call(alice, `public.link_player($1, 'BB')`, [group])).toEqual({ ok: true })
    expect(await linkOf(group, 'AA')).toBeNull()
    expect(await linkOf(group, 'BB')).toBe(alice)
    expect(await call(viewer, `public.link_player($1, 'CC')`, [group])).toEqual({ ok: true })
  })

  it('已連結別人的牌咖不能搶；找不到的牌咖、不是成員、沒登入都不行', async () => {
    expect(await call(admin, `public.link_player($1, 'BB')`, [group])).toEqual({ error: 'player_taken' })
    expect(await call(admin, `public.link_player($1, '沒這個人')`, [group])).toEqual({ error: 'player_not_found' })
    expect(await call(outsider, `public.link_player($1, 'DD')`, [group])).toEqual({ error: 'forbidden' })
    expect(await call(null, `public.link_player($1, 'DD')`, [group])).toEqual({ error: 'not_signed_in' })
    expect(await linkOf(group, 'DD')).toBeNull()
  })

  it('取消自己的連結', async () => {
    await call(viewer, `public.unlink_player($1)`, [group])
    expect(await linkOf(group, 'CC')).toBeNull()
  })
})

describe('管理員修正', () => {
  it('管理員可以幫成員連結、改掉、取消；一般成員不行；對象要是成員', async () => {
    expect(await call(alice, `public.set_player_link($1, 'DD', $2)`, [group, viewer])).toEqual({ error: 'forbidden' })
    expect(await call(admin, `public.set_player_link($1, 'DD', $2)`, [group, outsider])).toEqual({
      error: 'member_not_found',
    })
    expect(await call(admin, `public.set_player_link($1, 'DD', $2)`, [group, viewer])).toEqual({ ok: true })
    expect(await linkOf(group, 'DD')).toBe(viewer)
    // 改連到別位：原本那位的連結取消（一個帳號只對應一位）
    expect(await call(admin, `public.set_player_link($1, 'CC', $2)`, [group, viewer])).toEqual({ ok: true })
    expect(await linkOf(group, 'DD')).toBeNull()
    expect(await linkOf(group, 'CC')).toBe(viewer)
    expect(await call(admin, `public.set_player_link($1, 'CC', null)`, [group])).toEqual({ ok: true })
    expect(await linkOf(group, 'CC')).toBeNull()
  })
})

describe('我的牌咖與成員名單', () => {
  it('my_players 列出我在每個牌群連結的牌咖；成員名單顯示對應的牌咖', async () => {
    // outsider 也在別的牌群連了 AA
    await call(outsider, `public.link_player($1, 'AA')`, [otherGroup])
    expect((await call(alice, `public.my_players()`)).players).toEqual([
      { groupId: group, groupName: '樹兔姆聯盟', playerName: 'BB' },
    ])
    expect((await call(outsider, `public.my_players()`)).players).toEqual([
      { groupId: otherGroup, groupName: '別的牌群', playerName: 'AA' },
    ])
    expect((await call(viewer, `public.my_players()`)).players).toEqual([])
    expect(await call(null, `public.my_players()`)).toEqual({ error: 'not_signed_in' })

    const members = (await call(admin, `public.list_members($1)`, [group])).members as { userId: string; playerName: string | null }[]
    expect(members.find((m) => m.userId === alice)?.playerName).toBe('BB')
    expect(members.find((m) => m.userId === admin)?.playerName).toBeNull()
  })
})

describe('改名、合併、離開牌群', () => {
  it('改名保留連結', async () => {
    await call(admin, `public.rename_player($1, 'BB', 'BB2')`, [group])
    expect(await linkOf(group, 'BB2')).toBe(alice)
  })

  it('合併：只有舊名字有連結時搬過去；兩位連到不同帳號不能合併', async () => {
    await call(admin, `public.add_player($1, 'EE')`, [group])
    expect(await call(admin, `public.rename_player($1, 'BB2', 'EE')`, [group])).toMatchObject({ ok: true, merged: true })
    expect(await linkOf(group, 'EE')).toBe(alice)

    await call(admin, `public.add_player($1, 'FF')`, [group])
    await call(admin, `public.set_player_link($1, 'FF', $2)`, [group, viewer])
    expect(await call(admin, `public.rename_player($1, 'EE', 'FF')`, [group])).toEqual({ error: 'link_conflict' })
    expect(await linkOf(group, 'EE')).toBe(alice)
  })

  it('離開牌群時連結取消，my_players 不再列出', async () => {
    expect(await call(alice, `public.remove_member($1, $2)`, [group, alice])).toEqual({ ok: true })
    expect(await linkOf(group, 'EE')).toBeNull()
    expect((await call(alice, `public.my_players()`)).players).toEqual([])
  })
})
