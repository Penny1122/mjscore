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
 * 再依序執行 migration（until：只執行檔名小於它的）；最後設定編輯密碼。
 */
export async function createDb({ until }: { until?: string } = {}): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } })
  // public 資料表預設對 anon／authenticated 開放（migration 再自行收回），和 Supabase 一樣
  await db.exec(`
    create role anon; create role authenticated; create schema extensions;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
  `)
  for (const file of migrationFiles().filter((f) => !until || f < until)) {
    await db.exec(readMigration(file))
  }
  await db.query(
    `insert into private.settings (password_hash) values (extensions.crypt($1, extensions.gen_salt('bf', 4)))`,
    [PASSWORD],
  )
  return db
}
