// 牌群 0007_groups.sql：先建好舊資料（0001～0006），再執行 0007，
// 確認全部搬進「樹兔姆聯盟」、產生管理員邀請，而且舊的 RPC 照常可用、新表沒有對外開放。
// 執行：pnpm test:db

import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { createDb, PASSWORD, readMigration } from './db'

let db: PGlite
let groupId: string
let migrationResult: Record<string, unknown>[]

const count = async (sql: string, params: unknown[] = []) =>
  Number((await db.query<{ n: number }>(sql, params)).rows[0].n)

const saveRecord = (date: string, players: { name: string; score: number; rounds: number }[]) =>
  db.query<{ r: { id: string } }>(`select public.save_record($1, null, $2, '兔窩', null, false, $3::jsonb) as r`, [
    PASSWORD,
    date,
    JSON.stringify(players),
  ])

const FOUR = (a: number, b: number, c: number) => [
  { name: '阿明', score: a, rounds: 2 },
  { name: '小美', score: b, rounds: 2 },
  { name: '老王', score: c, rounds: 2 },
  { name: '阿華', score: -(a + b + c), rounds: 2 },
]

beforeAll(async () => {
  // 0007 跑在正式專案（舊專案，有自動授權）
  db = await createDb({ until: '0007', legacyGrants: true })

  // 舊資料：3 筆紀錄（其中 1 筆已刪除）、名單上多一位沒打過的牌咖、多一個場地、1 場進行中的逐把牌局
  await saveRecord('2026-12-01', FOUR(100, 200, -50))
  await saveRecord('2026-12-02', FOUR(-300, 100, 100))
  const { rows } = await saveRecord('2026-12-03', FOUR(10, 20, 30))
  await db.query(`select public.delete_record($1, $2)`, [PASSWORD, rows[0].r.id])
  await db.query(`select public.add_player($1, '路人甲')`, [PASSWORD])
  await db.query(`select public.add_venue($1, '鳥窩')`, [PASSWORD])
  await db.query(
    `select public.start_live_game($1, '2026-12-16', '兔窩', 100, 20, 0, $2::text[], 'none', null, null, false)`,
    [PASSWORD, ['阿明', '小美', '老王', '阿華']],
  )

  const results = await db.exec(readMigration('0007_groups.sql'))
  migrationResult = results.at(-1)!.rows as Record<string, unknown>[]
  groupId = (await db.query<{ id: string }>(`select id from public.groups`)).rows[0].id
}, 60_000)

describe('搬進樹兔姆聯盟', () => {
  it('只有一個牌群，叫樹兔姆聯盟，看板連結已開啟', async () => {
    const { rows } = await db.query<{ name: string; share_token: string | null }>(
      `select name, share_token from public.groups`,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].name).toBe('樹兔姆聯盟')
    expect(rows[0].share_token).toMatch(/^[0-9a-f]{32}$/)
  })

  it('紀錄（含已刪除）、牌咖、場地、逐把牌局全部歸到這一群', async () => {
    for (const table of ['records', 'known_players', 'venues', 'live_games']) {
      expect(await count(`select count(*) as n from public.${table} where group_id is distinct from $1`, [groupId])).toBe(0)
    }
    expect(await count(`select count(*) as n from public.records`)).toBe(3)
    expect(await count(`select count(*) as n from public.known_players`)).toBe(5)
    expect(await count(`select count(*) as n from public.venues`)).toBe(2)
    expect(await count(`select count(*) as n from public.live_games`)).toBe(1)
  })

  it('舊資料沒有記錄者', async () => {
    expect(await count(`select count(*) as n from public.records where created_by is not null`)).toBe(0)
    expect(await count(`select count(*) as n from public.live_games where created_by is not null`)).toBe(0)
  })

  it('產生一個 30 天的管理員邀請，結果列出搬了幾筆與邀請網址', async () => {
    const { rows } = await db.query<{ role: string; days: number; token: string; use_count: number }>(
      `select role, token, use_count, round(extract(epoch from expires_at - now()) / 86400) as days
       from public.group_invites`,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ role: 'admin', use_count: 0 })
    expect(Number(rows[0].days)).toBe(30)
    expect(migrationResult).toHaveLength(1)
    expect(migrationResult[0]).toMatchObject({
      牌群: '樹兔姆聯盟',
      紀錄: 3,
      牌咖: 5,
      場地: 2,
      逐把牌局: 1,
      管理員邀請網址: `/join/${rows[0].token}`,
    })
  })

  it('牌群欄位不能是空的', async () => {
    await expect(
      db.query(`insert into public.records (date, venue, group_id) values ('2026-12-20', '兔窩', null)`),
    ).rejects.toThrow(/null value/)
  })
})

describe('舊的畫面照常可用', () => {
  it('新增紀錄、牌咖、場地、開逐把牌局都寫進樹兔姆聯盟', async () => {
    const { rows } = await saveRecord('2026-12-17', [...FOUR(50, 50, 50).slice(0, 3), { name: '新朋友', score: -150, rounds: 2 }])
    expect(await count(`select count(*) as n from public.records where id = $1 and group_id = $2`, [rows[0].r.id, groupId])).toBe(1)
    expect(await count(`select count(*) as n from public.known_players where name = '新朋友' and group_id = $1`, [groupId])).toBe(1)

    await db.query(`select public.add_venue($1, '貓窩')`, [PASSWORD])
    expect(await count(`select count(*) as n from public.venues where name = '貓窩' and group_id = $1`, [groupId])).toBe(1)

    const game = await db.query<{ r: { id: string } }>(
      `select public.start_live_game($1, '2026-12-17', '貓窩', 100, 20, 0, $2::text[], 'none', null, null, false) as r`,
      [PASSWORD, ['阿明', '小美', '老王', '新朋友']],
    )
    expect(await count(`select count(*) as n from public.live_games where id = $1 and group_id = $2`, [game.rows[0].r.id, groupId])).toBe(1)
  })

  it('沒登入的人照樣讀得到紀錄', async () => {
    await db.exec('set role anon')
    try {
      expect(await count(`select count(*) as n from public.records`)).toBe(3) // 已刪除的看不到：2 筆舊的＋1 筆新的
    } finally {
      await db.exec('reset role')
    }
  })
})

describe('新表還沒對外開放', () => {
  for (const role of ['anon', 'authenticated']) {
    for (const table of ['groups', 'group_members', 'group_invites']) {
      it(`${role} 讀不到 ${table}`, async () => {
        await db.exec(`set role ${role}`)
        try {
          await expect(db.query(`select * from public.${table}`)).rejects.toThrow(/permission denied/)
        } finally {
          await db.exec('reset role')
        }
      })
    }
  }
})
