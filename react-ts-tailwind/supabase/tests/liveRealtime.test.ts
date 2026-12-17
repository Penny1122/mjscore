import { describe, expect, it } from 'vitest'
import { createDb } from './db'

describe('0013 逐把牌局即時同步', () => {
  it('live_games 在 supabase_realtime publication 裡，live_game_hands 不在', async () => {
    const db = await createDb()
    const { rows } = await db.query<{ tablename: string }>(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename`,
    )
    expect(rows.map((r) => r.tablename)).toEqual(['live_games'])
  })
})
