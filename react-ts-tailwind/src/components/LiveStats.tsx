import { useState, type ReactNode } from 'react'
import type { ReplayedHand } from '../lib/handReplay'
import { amountColorClass, formatAmount } from '../lib/format'
import {
  gameSummary,
  handsInRange,
  highlights,
  jiangsOf,
  playerRows,
  ratio,
  scoreTrend,
  type Leader,
  type LiveRange,
  type PlayerRow,
  type TrendUnit,
} from '../lib/liveStats'
import { PlayerAvatar } from './PlayerAvatar'

type Sub = 'players' | 'game'

/** 走勢每條線的顏色：深淺主題都看得清楚的中間色，另外有圖例對照名字 */
const SERIES_COLORS = ['#22c55e', '#3b82f6', '#ef4444', '#a855f7', '#f59e0b', '#14b8a6', '#ec4899', '#64748b']

/** 數據統計：玩家（每人勝率與攻守）、牌局（分數走勢、牌局數據、玩家表現） */
export function LiveStats({ hands, order }: { hands: ReplayedHand[]; order: string[] }) {
  const [sub, setSub] = useState<Sub>('players')
  const [range, setRange] = useState<LiveRange>('all')
  const jiangs = jiangsOf(hands)
  // 選的將不存在了（例如刪掉一把）就回到全部
  const shownRange = range !== 'all' && !jiangs.includes(range) ? 'all' : range
  const shown = handsInRange(hands, shownRange)
  const rows = playerRows(shown, order)

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="數據統計" className="flex overflow-hidden rounded-xl border border-slate-700">
        {(
          [
            ['players', '玩家'],
            ['game', '牌局'],
          ] as const
        ).map(([value, label], i) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={sub === value}
            onClick={() => setSub(value)}
            className={`h-10 flex-1 text-sm ${i > 0 ? 'border-l border-slate-700' : ''} ${
              sub === value ? 'bg-cyan-400 font-semibold text-slate-950' : 'text-slate-300 active:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <label className="flex items-center justify-between gap-3 text-sm">
        <span className="text-slate-400">數據區間</span>
        <select
          value={String(shownRange)}
          onChange={(e) => setRange(e.target.value === 'all' ? 'all' : Number(e.target.value))}
          className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-slate-100"
        >
          <option value="all">全部牌局</option>
          {jiangs.map((j) => (
            <option key={j} value={j}>
              第 {j} 將
            </option>
          ))}
        </select>
      </label>

      {sub === 'players' ? <PlayerTable rows={rows} /> : <GamePanel hands={shown} rows={rows} />}
    </div>
  )
}

const percent = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`)

type Line = {
  label: string
  /** 第二行小字（例如「自摸率」） */
  sub?: string
  value: (r: PlayerRow) => ReactNode
  /** 數字顏色 */
  tone?: (r: PlayerRow) => string
}

const tone = (v: number) => (v > 0 ? 'text-green-400 font-semibold' : v < 0 ? 'text-red-400' : '')

const GROUPS: { title: string; lines: Line[] }[] = [
  {
    title: '戰績',
    lines: [
      { label: '分數', value: (r) => formatAmount(r.score), tone: (r) => `font-semibold ${amountColorClass(r.score)}` },
      { label: '勝率', value: (r) => percent(ratio(r.won, r.hands)) },
      { label: '淨勝率', value: (r) => percent(ratio(r.won - r.lost, r.hands)), tone: (r) => tone(r.won - r.lost) },
      { label: '摸魚率', value: (r) => percent(ratio(r.even, r.hands)) },
    ],
  },
  {
    title: '進攻',
    lines: [
      { label: '自摸', sub: '自摸率', value: (r) => <Count n={r.selfDraws} of={r.hands} /> },
      { label: '胡牌', sub: '胡牌率', value: (r) => <Count n={r.wins} of={r.hands} /> },
    ],
  },
  {
    title: '防守',
    lines: [
      { label: '放槍', sub: '放槍率', value: (r) => <Count n={r.discards} of={r.hands} /> },
      { label: '被自摸', value: (r) => r.selfDrawn },
      { label: '詐胡', value: (r) => r.falseWins },
      { label: '罰台', value: (r) => r.penalties },
    ],
  },
]

function Count({ n, of }: { n: number; of: number }) {
  return (
    <>
      {n}
      <span className="block text-xs font-normal text-slate-500">({percent(ratio(n, of))})</span>
    </>
  )
}

function PlayerTable({ rows }: { rows: PlayerRow[] }) {
  if (rows.length === 0) return <Empty />
  // 每項最高的人標出來（自摸、胡牌越多越好；放槍越多越要小心）
  const max = (pick: (r: PlayerRow) => number) => Math.max(...rows.map(pick))
  const best: Record<string, number> = {
    勝率: max((r) => ratio(r.won, r.hands) ?? 0),
    自摸: max((r) => r.selfDraws),
    胡牌: max((r) => r.wins),
    放槍: max((r) => r.discards),
  }
  const highlight = (label: string, r: PlayerRow) => {
    const v = { 勝率: ratio(r.won, r.hands) ?? 0, 自摸: r.selfDraws, 胡牌: r.wins, 放槍: r.discards }[label]
    if (v === undefined || best[label] <= 0 || v !== best[label]) return ''
    return label === '放槍' ? 'text-red-400 font-semibold' : 'text-green-400 font-semibold'
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
      <table aria-label="玩家數據" className="w-full min-w-max border-collapse text-center tabular-nums">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 w-20 bg-slate-900 px-3 py-3 text-left text-xs font-normal text-slate-500">
              <span className="sr-only">項目</span>
            </th>
            {rows.map((r) => (
              <th key={r.name} scope="col" className="min-w-16 px-2 py-3 font-semibold">
                <span className="flex flex-col items-center gap-1">
                  <span aria-hidden="true">
                    <PlayerAvatar name={r.name} size="size-9" />
                  </span>
                  <span className="max-w-20 truncate text-sm">{r.name}</span>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        {GROUPS.map((g) => (
          <tbody key={g.title}>
            <tr>
              <th
                scope="colgroup"
                colSpan={rows.length + 1}
                className="bg-slate-800/60 px-3 py-1.5 text-left text-xs font-normal text-slate-400"
              >
                {g.title}
              </th>
            </tr>
            {g.lines
              .filter((l) => !['詐胡', '罰台'].includes(l.label) || rows.some((r) => (l.label === '詐胡' ? r.falseWins : r.penalties) > 0))
              .map((l) => (
                <tr key={l.label} className="border-t border-slate-800">
                  <th scope="row" className="sticky left-0 bg-slate-900 px-3 py-2.5 text-left text-sm font-semibold">
                    {l.label}
                    {l.sub && <span className="block text-xs font-normal text-slate-500">({l.sub})</span>}
                  </th>
                  {rows.map((r) => (
                    <td key={r.name} className={`px-2 py-2.5 text-sm ${l.tone?.(r) ?? highlight(l.label, r)}`}>
                      {l.value(r)}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        ))}
      </table>
    </div>
  )
}

function Empty() {
  return (
    <p className="rounded-2xl border border-dashed border-slate-800 p-4 text-center text-sm text-slate-500">這個區間還沒有記任何一把</p>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
      <h3 className="mb-3 text-center font-semibold">{title}</h3>
      {children}
    </section>
  )
}

function GamePanel({ hands, rows }: { hands: ReplayedHand[]; rows: PlayerRow[] }) {
  const [unit, setUnit] = useState<TrendUnit>('hand')
  if (hands.length === 0) return <Empty />
  const summary = gameSummary(hands)
  const h = highlights(hands, rows)
  const trend = scoreTrend(
    hands,
    rows.map((r) => r.name),
    unit,
  )
  const cell = (label: string, n: number, showRate = true) => (
    <div className="flex flex-col items-center gap-0.5 border-slate-800 [&:not(:first-child)]:border-l">
      <span className="text-xs text-slate-400">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{n} 次</span>
      <span className="text-xs text-slate-500 tabular-nums">{showRate && n > 0 ? `(${percent(ratio(n, summary.hands))})` : '—'}</span>
    </div>
  )
  return (
    <div className="space-y-3">
      <Card title="分數走勢">
        <TrendChart series={trend.series} points={trend.points} />
        <div role="radiogroup" aria-label="走勢單位" className="mt-3 flex overflow-hidden rounded-xl border border-slate-700">
          {(
            [
              ['hand', '局數'],
              ['round', '圈數'],
              ['jiang', '將數'],
            ] as const
          ).map(([value, label], i) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={unit === value}
              onClick={() => setUnit(value)}
              className={`h-9 flex-1 text-sm ${i > 0 ? 'border-l border-slate-700' : ''} ${
                unit === value ? 'bg-cyan-400 font-semibold text-slate-950' : 'text-slate-300 active:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </Card>

      <Card title="牌局數據">
        <div className="grid grid-cols-4">
          {cell('自摸', summary.selfDraws)}
          {cell('胡牌', summary.wins)}
          {cell('流局', summary.draws)}
          {cell('詐胡', summary.falseWins)}
        </div>
        <p className="mt-2 text-center text-xs text-slate-500">共 {summary.hands} 把（罰台不算一把）</p>
      </Card>

      <Card title="玩家表現">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-800">
          <Award title="自摸王" leader={h.selfDraw} unit="次" />
          <Award title="胡牌王" leader={h.win} unit="次" />
          <Award title="放槍王" leader={h.discard} unit="次" />
          <Award title="單局最高分" leader={h.bestHand} unit="分" />
          <Award title="最高連莊" leader={h.longestStreak} unit="連莊" />
          <Award title="連莊王" leader={h.streakKing} format={(v) => `共 ${v} 局`} />
          <Award title="最高台數" leader={h.maxTai} unit="台" wide />
        </dl>
      </Card>
    </div>
  )
}

function Award({
  title,
  leader,
  unit,
  format,
  wide = false,
}: {
  title: string
  leader: Leader
  unit?: string
  format?: (v: number) => string
  /** 佔滿一列（單數格時最後一格） */
  wide?: boolean
}) {
  const none = leader.names.length === 0
  return (
    <div className={`flex flex-col items-center gap-1 bg-slate-900 px-2 py-4 text-center ${wide ? 'col-span-2' : ''}`}>
      <dt className="text-sm text-slate-400">{title}</dt>
      <dd className="text-xl font-semibold tabular-nums">{none ? '0' : format ? format(leader.value) : `${leader.value} ${unit}`}</dd>
      <dd className="text-sm text-cyan-300">{none ? '—' : leader.names.join('、')}</dd>
    </div>
  )
}

/** 每人一條累計分數線；x 從 0 開始 */
function TrendChart({ series, points }: { series: { name: string; values: number[] }[]; points: number }) {
  const W = 320
  const H = 180
  const pad = { top: 10, right: 10, bottom: 22, left: 40 }
  const all = series.flatMap((s) => s.values)
  const max = Math.max(0, ...all)
  const min = Math.min(0, ...all)
  const span = max - min || 1
  const last = Math.max(1, points - 1)
  const x = (i: number) => pad.left + (i / last) * (W - pad.left - pad.right)
  const y = (v: number) => pad.top + ((max - v) / span) * (H - pad.top - pad.bottom)
  const ticks = [...new Set([max, 0, min])]
  const xTicks = [...new Set([0, Math.round(last / 2), last])]
  return (
    <figure>
      <ul aria-label="圖例" className="mb-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
        {series.map((s, i) => (
          <li key={s.name} className="flex items-center gap-1.5">
            <span className="h-1 w-4 rounded-full" style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
            {s.name}
          </li>
        ))}
      </ul>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full"
        role="img"
        aria-label={`分數走勢：${series.map((s) => `${s.name} ${formatAmount(s.values.at(-1) ?? 0)}`).join('、')}`}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--chart-grid)' }} strokeDasharray={t === 0 ? undefined : '3 3'} />
            <text x={pad.left - 6} y={y(t) + 4} textAnchor="end" className="fill-slate-400 text-[10px] tabular-nums">
              {t}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={t} x={x(t)} y={H - 6} textAnchor="middle" className="fill-slate-400 text-[10px] tabular-nums">
            {t}
          </text>
        ))}
        {series.map((s, i) => (
          <polyline
            key={s.name}
            points={s.values.map((v, j) => `${x(j).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}
            fill="none"
            stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
      </svg>
    </figure>
  )
}
