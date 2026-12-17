// 牌咖頭像 0012_player_avatars.sql
// 執行：pnpm test:db

import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { createDb, createUser, rpc } from './db'

type Res = { ok?: boolean; error?: string; [key: string]: unknown }

let db: PGlite
let admin: string, alice: string, viewer: string, outsider: string
let group: string

const call = (userId: string | null, sql: string, params: unknown[] = []) => rpc<Res>(db, { userId }, sql, params)
const avatarOf = async (name: string) =>
  (await db.query<{ avatar: string | null }>(`select avatar from public.known_players where group_id = $1 and name = $2`, [
    group,
    name,
  ])).rows[0]?.avatar ?? null
const setAvatar = (by: string | null, name: string, avatar: string | null) =>
  call(by, `public.set_player_avatar($1, $2, $3)`, [group, name, avatar])

beforeAll(async () => {
  db = await createDb()
  admin = await createUser(db, 'admin@example.com', '姆斯')
  alice = await createUser(db, 'alice@example.com', '鈺芸')
  viewer = await createUser(db, 'viewer@example.com', '觀眾')
  outsider = await createUser(db, 'outsider@example.com', '外人')
  group = (await call(admin, `public.create_group('樹兔姆聯盟')`)).id as string
  const invite = async (role: string) => (await call(admin, `public.create_invite($1, $2)`, [group, role])).token as string
  await call(alice, `public.accept_invite($1)`, [await invite('member')])
  await call(viewer, `public.accept_invite($1)`, [await invite('viewer')])
  for (const n of ['AA', 'BB', 'CC', 'DD']) await call(admin, `public.add_player($1, $2)`, [group, n])
  await call(viewer, `public.link_player($1, 'CC')`, [group])
}, 60_000)

describe('設定頭像', () => {
  it('管理員可以改任何牌咖；null 是拿掉', async () => {
    expect(await setAvatar(admin, 'AA', 'lucky-cat')).toEqual({ ok: true })
    expect(await avatarOf('AA')).toBe('lucky-cat')
    expect(await setAvatar(admin, 'AA', null)).toEqual({ ok: true })
    expect(await avatarOf('AA')).toBeNull()
  })

  it('一般成員可以改任何牌咖；唯讀成員只能改連結到自己的', async () => {
    expect(await setAvatar(alice, 'BB', 'man-2')).toEqual({ ok: true })
    expect(await avatarOf('BB')).toBe('man-2')
    expect(await setAvatar(viewer, 'CC', 'man-1')).toEqual({ ok: true })
    expect(await avatarOf('CC')).toBe('man-1')
    expect(await setAvatar(viewer, 'BB', 'man-3')).toEqual({ error: 'forbidden' })
    expect(await avatarOf('BB')).toBe('man-2')
    await setAvatar(admin, 'BB', null)
  })

  it('不是成員、沒登入、找不到牌咖、代號格式不對都不行', async () => {
    expect(await setAvatar(outsider, 'AA', 'man-1')).toEqual({ error: 'forbidden' })
    expect(await setAvatar(null, 'AA', 'man-1')).toEqual({ error: 'not_signed_in' })
    expect(await setAvatar(viewer, '沒這個人', 'man-1')).toEqual({ error: 'player_not_found' })
    expect(await setAvatar(admin, '   ', 'man-1')).toEqual({ error: 'invalid_name' })
    expect(await setAvatar(admin, 'AA', '<script>')).toEqual({ error: 'invalid_avatar' })
    expect(await setAvatar(admin, 'AA', 'https://x.test/a.png')).toEqual({ error: 'invalid_avatar' })
  })
})

describe('新玩家', () => {
  it('名單上沒有時，管理員、一般成員設定頭像會新增這位牌咖', async () => {
    expect(await setAvatar(alice, ' 小陳 ', 'lucky-star')).toEqual({ ok: true, added: true })
    expect(await avatarOf('小陳')).toBe('lucky-star')
    // 之後存紀錄時名字已在名單，不會重複
    expect(await setAvatar(alice, '小陳', 'lucky-koi')).toEqual({ ok: true })
    expect(await avatarOf('小陳')).toBe('lucky-koi')
    await call(admin, `public.forget_player($1, '小陳')`, [group])
  })
})

describe('改名、合併', () => {
  it('改名時頭像跟著', async () => {
    await setAvatar(admin, 'AA', 'tree-oak')
    expect(await call(admin, `public.rename_player($1, 'AA', 'AA2')`, [group])).toMatchObject({ ok: true, merged: false })
    expect(await avatarOf('AA2')).toBe('tree-oak')
  })

  it('合併時保留新名字的頭像；新名字沒有才用舊的', async () => {
    await setAvatar(admin, 'BB', 'pin-1')
    expect(await call(admin, `public.rename_player($1, 'BB', 'AA2')`, [group])).toMatchObject({ merged: true })
    expect(await avatarOf('AA2')).toBe('tree-oak')
    await setAvatar(admin, 'DD', 'sou-1')
    await call(admin, `public.add_player($1, 'EE')`, [group])
    expect(await call(admin, `public.rename_player($1, 'DD', 'EE')`, [group])).toMatchObject({ merged: true })
    expect(await avatarOf('EE')).toBe('sou-1')
  })
})
