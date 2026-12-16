// PGlite（Node 用的 PostgreSQL）模擬 Supabase，載入 supabase/migrations 的 SQL。
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const PASSWORD = 'test-password-123'
const MIGRATIONS = join(import.meta.dirname, '..', 'migrations')

/** migration 檔名，依順序 */
export const migrationFiles = () =>
  readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()

export const readMigration = (file: string) => readFileSync(join(MIGRATIONS, file), 'utf8')

/**
 * 建一個模擬 Supabase 的資料庫：anon／authenticated 角色、auth.users 與 auth.uid()，
 * 再依序執行 migration（until：只執行檔名小於它的）；還有編輯密碼（0008 以前）就設定好。
 */
export async function createDb({
  until,
  legacyGrants = false,
}: {
  until?: string
  /** 模擬舊的 Supabase 專案（正式專案）：public 的資料表自動授權給 anon／authenticated */
  legacyGrants?: boolean
} = {}): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } })
  // 較新的 Supabase 專案不會自動授權 public 的資料表給 anon／authenticated，
  // 這裡也不授權：migration 要自己 grant，否則讀不到（舊專案有自動授權，grant 多做一次沒關係）
  await db.exec(`
    create role anon; create role authenticated; create schema extensions;
    grant usage on schema public to anon, authenticated;
    create schema auth;
    create table auth.users (
      id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb not null default '{}'
    );
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
  `)
  if (legacyGrants) {
    await db.exec(`alter default privileges in schema public grant all on tables to anon, authenticated`)
  }
  for (const file of migrationFiles().filter((f) => !until || f < until)) {
    await db.exec(readMigration(file))
  }
  const { rows } = await db.query<{ exists: boolean }>(`select to_regclass('private.settings') is not null as exists`)
  if (rows[0].exists) {
    await db.query(
      `insert into private.settings (password_hash) values (extensions.crypt($1, extensions.gen_salt('bf', 4)))`,
      [PASSWORD],
    )
  }
  return db
}

/** 建一個 Google 帳號（auth.users），回傳 id */
export async function createUser(db: PGlite, email: string, name?: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id`,
    [email, JSON.stringify(name ? { full_name: name } : {})],
  )
  return rows[0].id
}

/**
 * 模擬一個請求：userId 為 null 是沒登入（anon），否則是登入的帳號（authenticated）；
 * shareToken 會放進 x-share-token 標頭。結束後回到測試用的超級使用者。
 */
export async function asRequest<T>(
  db: PGlite,
  who: { userId: string | null; shareToken?: string },
  fn: () => Promise<T>,
): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.headers', $2, false)`, [
    who.userId ?? '',
    JSON.stringify(who.shareToken ? { 'x-share-token': who.shareToken } : {}),
  ])
  await db.exec(`set role ${who.userId ? 'authenticated' : 'anon'}`)
  try {
    return await fn()
  } finally {
    await db.exec(`reset role`)
    await db.query(`select set_config('request.jwt.claim.sub', '', false), set_config('request.headers', '', false)`)
  }
}

/** 以某個身分呼叫 RPC，回傳它的 jsonb 結果 */
export async function rpc<T = Record<string, unknown>>(
  db: PGlite,
  who: { userId: string | null; shareToken?: string },
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  return asRequest(db, who, async () => (await db.query<{ r: T }>(`select ${sql} as r`, params)).rows[0].r)
}
