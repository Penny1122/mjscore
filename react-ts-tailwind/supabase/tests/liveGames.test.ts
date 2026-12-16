// 逐把計台：前端 src/lib/handReplay.ts 與資料庫 0005_live_games.sql 的比對測試。
// 在 PGlite（瀏覽器／Node 用的 PostgreSQL）載入全部 migration，同一組牌局兩邊各算一次，
// 結果（每人總輸贏、預填將數、東錢、下一把狀態）與錯誤訊息都要完全一樣。
// 執行：pnpm test:db

import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { replayHands } from '../../src/lib/handReplay'
import type { LiveGameSettings, LiveHand } from '../../src/types'
import { createDb, createUser, rpc } from './db'

let db: PGlite
let groupId: string
let admin: string

beforeAll(async () => {
  db = await createDb()
  // 以管理員身分建一個牌群，下面的牌局都開在這一群
  admin = await createUser(db, 'admin@example.com', '管理員')
  groupId = (await rpc<{ id: string }>(db, { userId: admin }, `public.create_group('測試群')`)).id
  // 之後的查詢都帶著管理員的登入身分（auth.uid()）；角色維持超級使用者，方便直接查資料表比對
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [admin])
}, 60_000)

// ---------- 資料庫操作 ----------

type DbReplay = {
  handCount: number
  totals: { name: string; score: number; suggestedRounds: number }[]
  houseFeeTotal: number
  next: { jiang: number; position: number; dealerSeat: number; streak: number; houseFeeCount: number }
}
type DbResult = { ok: true; replay: DbReplay } | { ok: false; message: string }

async function startGame(s: LiveGameSettings, seats: string[]): Promise<string> {
  const fee = s.houseFee
  const { rows } = await db.query<{ r: { id: string } }>(
    `select public.start_live_game($1, '2026-12-15', '測試場', $2, $3, $4, $5::text[], $6, $7, $8, $9) as r`,
    [
      groupId,
      s.baseAmount,
      s.taiAmount,
      s.firstDealer,
      seats,
      fee.mode,
      fee.mode === 'per_jiang' ? fee.amount : null,
      fee.mode === 'per_jiang' ? fee.times : null,
      s.allowMultiWin,
    ],
  )
  return rows[0].r.id
}

async function call(sql: string, params: unknown[]): Promise<DbResult> {
  try {
    const { rows } = await db.query<{ r: { ok: boolean; replay: DbReplay } }>(sql, params)
    return { ok: true, replay: rows[0].r.replay }
  } catch (e) {
    return { ok: false, message: (e as Error).message.replace(/^invalid_hand: /, '') }
  }
}

const saveHand = (gameId: string, handNo: number, h: LiveHand) =>
  call(`select public.save_hand($1, $2, $3::text[], $4, $5::int[], $6::int[], $7, $8::int[]) as r`, [
    gameId,
    handNo,
    h.seats,
    h.result,
    h.wins.map((w) => w.seat),
    h.wins.map((w) => w.tai),
    h.loserSeat ?? null,
    h.topUp,
  ])

const deleteHand = (gameId: string, handNo: number) =>
  call(`select public.delete_hand($1, $2) as r`, [gameId, handNo])

/** 兩邊結果要一樣；回傳前端是否接受 */
function expectSame(ts: ReturnType<typeof replayHands>, dbResult: DbResult, label: string): boolean {
  if (!ts.ok) {
    expect(dbResult, label).toEqual({ ok: false, message: ts.message })
    return false
  }
  expect(dbResult.ok, `${label}：資料庫拒絕 ${dbResult.ok ? '' : dbResult.message}`).toBe(true)
  if (!dbResult.ok) return false
  expect(dbResult.replay, label).toEqual({
    handCount: ts.hands.length,
    totals: ts.totals,
    houseFeeTotal: ts.houseFeeTotal,
    next: ts.next,
  })
  return true
}

/** 依序新增每一把，每一步都比對 */
async function runSequence(s: LiveGameSettings, hands: LiveHand[], label: string) {
  const gameId = await startGame(s, [...hands[0].seats])
  const accepted: LiveHand[] = []
  for (const h of hands) {
    const candidate = [...accepted, h]
    const ok = expectSame(replayHands(s, candidate), await saveHand(gameId, candidate.length, h), label)
    if (ok) accepted.push(h)
  }
  return { gameId, accepted }
}

// ---------- 固定案例（與 handReplay.test.ts 相同的牌局） ----------

const SEATS: LiveHand['seats'] = ['A', 'B', 'C', 'D']
const base: LiveGameSettings = {
  baseAmount: 100,
  taiAmount: 20,
  firstDealer: 0,
  houseFee: { mode: 'none' },
  allowMultiWin: false,
}
const fee = (amount: number, times: number): LiveGameSettings => ({
  ...base,
  houseFee: { mode: 'per_jiang', amount, times },
})
const zero: LiveHand['topUp'] = [0, 0, 0, 0]
const sd = (seat: number, tai: number, x: Partial<LiveHand> = {}): LiveHand => ({
  seats: SEATS, result: 'self_draw', wins: [{ seat, tai }], topUp: zero, ...x,
})
const dc = (loserSeat: number, wins: [number, number][], x: Partial<LiveHand> = {}): LiveHand => ({
  seats: SEATS, result: 'discard', wins: wins.map(([seat, tai]) => ({ seat, tai })), loserSeat, topUp: zero, ...x,
})
const dr = (x: Partial<LiveHand> = {}): LiveHand => ({ seats: SEATS, result: 'draw', wins: [], topUp: zero, ...x })
const fw = (seat: number, tai: number, x: Partial<LiveHand> = {}): LiveHand => ({
  seats: SEATS, result: 'false_win', wins: [{ seat, tai }], topUp: zero, ...x,
})
const pn = (loserSeat: number, to: number, x: Partial<LiveHand> = {}): LiveHand => ({
  seats: SEATS, result: 'penalty', wins: [{ seat: to, tai: 1 }], loserSeat, topUp: zero, ...x,
})
const passDealer = (dealer: number) => dc((dealer + 1) % 4, [[(dealer + 2) % 4, 1]])

const cases: [string, LiveGameSettings, LiveHand[]][] = [
  ['莊家自摸', base, [sd(0, 5)]],
  ['閒家自摸莊家多付 1 台', base, [sd(1, 3)]],
  ['莊家連 1 被自摸多付 3 台', base, [sd(0, 3), sd(2, 3)]],
  ['放槍與流局', base, [dc(0, [[2, 4]]), dr(), dr()]],
  ['0 台胡牌', base, [dc(3, [[1, 0]])]],
  ['莊家台數不足被拒', base, [sd(0, 3), sd(0, 2), sd(0, 5)]],
  ['起莊不是東家', { ...base, firstDealer: 3 }, [sd(1, 2), sd(0, 1)]],
  ['一將打完進入第 2 將', base, Array.from({ length: 18 }, (_, i) => passDealer(i % 4))],
  ['雙響、三響', { ...base, allowMultiWin: true }, [dc(3, [[1, 2], [2, 5]]), dc(0, [[0, 2], [1, 1]]), dc(0, [[1, 1], [2, 1], [3, 1]])]],
  ['截胡拒絕多響', base, [dc(3, [[1, 2], [2, 5]])]],
  ['放槍者不能是胡牌者', { ...base, allowMultiWin: true }, [dc(1, [[1, 1], [2, 1]])]],
  ['自摸抽東收滿為止', fee(100, 2), [sd(0, 1), sd(0, 3), sd(0, 5)]],
  ['補東算進次數', fee(100, 3), [sd(0, 1), dr({ topUp: [0, 200, 0, 0] }), sd(0, 5)]],
  ['補東零頭累計', fee(100, 3), [dr({ topUp: [50, 0, 0, 0] }), dr({ topUp: [0, 0, 80, 0] })]],
  ['下一將東錢次數歸 0', fee(100, 3), [sd(1, 1), ...Array.from({ length: 15 }, (_, i) => passDealer((1 + i) % 4)), sd(0, 1)]],
  ['東錢計入總和', fee(100, 3), [sd(1, 3), dc(2, [[3, 4]]), sd(2, 2, { topUp: [0, 0, 0, 100] })]],
  ['不計入時拒絕補東', base, [dr({ topUp: [100, 0, 0, 0] })]],
  ['換人', base, [dc(3, [[1, 1]]), dc(3, [[1, 1]], { seats: ['A', 'B', 'C', 'E'] })]],
  ['同一把重複的人', base, [dr(), dr({ seats: ['A', 'B', 'A', 'D'] })]],
  ['名字超過 30 字', base, [dr(), dr({ seats: ['A', 'B', 'C', '一'.repeat(31)] })]],
  ['詐胡賠三家、莊家連莊', fee(100, 2), [fw(2, 3), fw(0, 0, { topUp: [0, 100, 0, 0] }), sd(0, 5)]],
  ['詐胡只能一位、不能有放槍者', base, [fw(1, 1), { ...fw(1, 1), loserSeat: 2 }]],
  ['罰台只算台數、不算一把', fee(100, 2), [dr(), pn(2, 0), pn(0, 3), sd(1, 2), pn(1, 2)]],
  ['罰台的人要選對、不能補東', fee(100, 2), [pn(2, 2), { ...pn(2, 0), loserSeat: undefined }, pn(2, 0, { topUp: [100, 0, 0, 0] }), { ...pn(2, 0), wins: [{ seat: 0, tai: 0 }] }]],
]

describe('固定案例：前端與資料庫結果一致', () => {
  it.each(cases)('%s', async (label, s, hands) => {
    await runSequence(s, hands, label)
  }, 60_000)

  it('修改中間一把後重算，或讓後面不合法時被拒', async () => {
    const { gameId } = await runSequence(base, [sd(0, 2), sd(2, 3)], '修改')
    const edited = [dc(0, [[1, 1]]), sd(2, 3)]
    expectSame(replayHands(base, edited), await saveHand(gameId, 1, edited[0]), '改第 1 把')
    const { gameId: g2 } = await runSequence(base, [sd(0, 2), sd(0, 3)], '修改被拒')
    // 第 2 把莊家連 1，改成只填 2 台 → 被拒，資料不變
    const bad = [sd(0, 2), sd(0, 2)]
    expectSame(replayHands(base, bad), await saveHand(g2, 2, bad[1]), '改第 2 把台數不足')
  }, 60_000)

  it('刪除中間一把後重算', async () => {
    const hands = [dc(3, [[1, 1]]), dr(), dc(3, [[1, 3]], { seats: ['A', 'B', 'C', 'E'] })]
    const { gameId } = await runSequence(base, hands, '刪除')
    expectSame(replayHands(base, [hands[0], hands[2]]), await deleteHand(gameId, 2), '刪第 2 把')
  }, 60_000)
})

// ---------- 隨機牌局 ----------

function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const NAMES = ['阿明', '小華', '阿珍', '老王', '小美', '阿德']

describe('隨機牌局：前端與資料庫結果一致', () => {
  it('60 場隨機牌局（新增、修改、刪除、結算）', async () => {
    const rand = mulberry32(20261215)
    const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1))
    const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)]
    const others = (except: number[]) => [0, 1, 2, 3].filter((s) => !except.includes(s))
    let compared = 0
    let rejected = 0

    for (let game = 0; game < 60; game++) {
      const s: LiveGameSettings = {
        baseAmount: pick([0, 50, 100, 200]),
        taiAmount: pick([10, 20, 50]),
        firstDealer: int(0, 3),
        houseFee: rand() < 0.5 ? { mode: 'none' } : { mode: 'per_jiang', amount: pick([50, 100]), times: int(1, 4) },
        allowMultiWin: rand() < 0.5,
      }
      const initialSeats = NAMES.slice(0, 4) as LiveHand['seats']
      const gameId = await startGame(s, initialSeats)
      let hands: LiveHand[] = []

      const makeHand = (): LiveHand => {
        const ts = replayHands(s, hands)
        const state = ts.ok ? ts.next : { dealerSeat: s.firstDealer, streak: 0 }
        const seats = [...(hands.at(-1)?.seats ?? initialSeats)] as LiveHand['seats']
        if (rand() < 0.1) seats[int(0, 3)] = pick(NAMES.filter((n) => !seats.includes(n)))
        const taiFor = (seat: number) => {
          if (seat !== state.dealerSeat) return int(0, 8)
          const min = state.streak * 2 + 1
          return rand() < 0.05 ? min - 1 : min + int(0, 4) // 偶爾故意不足
        }
        const topUp: LiveHand['topUp'] = [0, 0, 0, 0]
        if (s.houseFee.mode === 'per_jiang' ? rand() < 0.15 : rand() < 0.02) {
          topUp[int(0, 3)] = pick([30, 50, 100, 150])
        }
        const r = rand()
        if (r < 0.15) return { seats, result: 'draw', wins: [], topUp }
        if (r < 0.2) return { seats, result: 'false_win', wins: [{ seat: int(0, 3), tai: int(0, 5) }], topUp }
        if (r < 0.25) {
          // 罰台：偶爾故意選同一位或帶補東
          const loserSeat = int(0, 3)
          const to = rand() < 0.1 ? loserSeat : pick(others([loserSeat]))
          return { seats, result: 'penalty', wins: [{ seat: to, tai: 1 }], loserSeat, topUp: rand() < 0.1 ? topUp : [0, 0, 0, 0] }
        }
        if (r < 0.5) {
          const seat = int(0, 3)
          return { seats, result: 'self_draw', wins: [{ seat, tai: taiFor(seat) }], topUp }
        }
        const loserSeat = int(0, 3)
        const pool = others([loserSeat])
        const count = s.allowMultiWin && rand() < 0.25 ? int(2, 3) : rand() < 0.03 ? 2 : 1
        const winSeats = pool.sort(() => rand() - 0.5).slice(0, count)
        return { seats, result: 'discard', wins: winSeats.map((seat) => ({ seat, tai: taiFor(seat) })), loserSeat, topUp }
      }

      const steps = int(5, 40)
      for (let step = 0; step < steps; step++) {
        const action = rand()
        let candidate: LiveHand[]
        let dbResult: DbResult
        if (action < 0.08 && hands.length > 0) {
          const i = int(0, hands.length - 1)
          const h = makeHand()
          candidate = hands.map((x, j) => (j === i ? h : x))
          dbResult = await saveHand(gameId, i + 1, h)
        } else if (action < 0.15 && hands.length > 0) {
          const i = int(0, hands.length - 1)
          candidate = hands.filter((_, j) => j !== i)
          dbResult = await deleteHand(gameId, i + 1)
        } else {
          const h = makeHand()
          candidate = [...hands, h]
          dbResult = await saveHand(gameId, candidate.length, h)
        }
        const ok = expectSame(replayHands(s, candidate), dbResult, `第 ${game + 1} 場第 ${step + 1} 步`)
        compared++
        if (ok) hands = candidate
        else rejected++
      }

      // 三分之一的牌局結算，紀錄的金額與東錢要和前端一樣
      const ts = replayHands(s, hands)
      if (game % 3 === 0 && hands.length > 0 && ts.ok) {
        const rounds = ts.totals.map((t) => ({ name: t.name, rounds: t.suggestedRounds }))
        const { rows } = await db.query<{ r: { ok: boolean; recordId: string } }>(
          `select public.finish_live_game($1, $2, $3::jsonb) as r`,
          [gameId, 0, JSON.stringify(rounds)],
        )
        const recordId = rows[0].r.recordId
        const players = await db.query<{ name: string; score: number; rounds: number }>(
          `select name, score, rounds from public.record_players where record_id = $1 order by position`,
          [recordId],
        )
        expect(players.rows).toEqual(ts.totals.map((t) => ({ name: t.name, score: t.score, rounds: t.suggestedRounds })))
        const record = await db.query<{ house_fee: number; house_fee_in_total: boolean }>(
          `select house_fee, house_fee_in_total from public.records where id = $1`,
          [recordId],
        )
        expect(record.rows[0]).toEqual(
          s.houseFee.mode === 'per_jiang'
            ? { house_fee: ts.houseFeeTotal, house_fee_in_total: true }
            : { house_fee: 0, house_fee_in_total: false },
        )
      }
    }

    // 確認隨機案例真的有涵蓋到被拒絕的情況，也有足夠的比對次數
    expect(compared).toBeGreaterThan(500)
    expect(rejected).toBeGreaterThan(10)
  }, 300_000)
})

describe('放棄牌局', () => {
  it('放棄後牌局與逐把都讀不到、不能再記，也不會產生紀錄；沒登入不動資料', async () => {
    const gameId = await startGame(base, [...SEATS])
    await saveHand(gameId, 1, dr())
    const records = async () => (await db.query<{ n: number }>('select count(*)::int as n from public.records')).rows[0].n
    const before = await records()

    const anon = await rpc<{ error?: string }>(db, { userId: null }, 'public.abandon_live_game($1)', [gameId])
    expect(anon.error).toBe('not_signed_in')
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [admin])

    const res = await db.query<{ r: { ok: boolean } }>('select public.abandon_live_game($1) as r', [gameId])
    expect(res.rows[0].r).toEqual({ ok: true })
    const { rows } = await db.query<{ status: string; deleted: boolean }>(
      'select status, deleted_at is not null as deleted from public.live_games where id = $1',
      [gameId],
    )
    expect(rows[0]).toEqual({ status: 'abandoned', deleted: true })
    expect(await records()).toBe(before)

    // 連管理員（登入、是成員）也看不到這場和它的逐把
    await db.exec('set role authenticated')
    try {
      const games = await db.query('select id from public.live_games where id = $1', [gameId])
      const hands = await db.query('select id from public.live_game_hands where game_id = $1', [gameId])
      expect(games.rows).toHaveLength(0)
      expect(hands.rows).toHaveLength(0)
    } finally {
      await db.exec('reset role')
    }

    const after = await saveHand(gameId, 2, dr())
    expect(after.ok).toBe(false)
  }, 60_000)
})
