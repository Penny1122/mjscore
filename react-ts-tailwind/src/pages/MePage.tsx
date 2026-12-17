import type { User } from '@supabase/supabase-js'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Api, MyGroup, MyPlayer } from '../lib/api'
import { toApiError } from '../lib/api'
import type { GameRecord, KnownPlayer } from '../types'
import { amountColorClass, formatAmount, todayString } from '../lib/format'
import { formatPercent } from '../lib/stats'
import { computeProfile } from '../lib/profile'
import { ME, monthGrid, myGames, myRecords, summarize, totalsBy, type MyGame, type Scope } from '../lib/myStats'
import { Avatar } from '../components/AccountMenu'
import { userName } from '../lib/userName'
import { LinkPlayerDialog } from '../components/LinkPlayerDialog'
import { dismissLinkPrompt } from '../lib/linkPrompt'
import { CumulativeChart } from '../components/Charts'
import { ThemePicker } from '../components/ThemePicker'
import { PlayerPage } from './PlayerPage'

type MePageProps = {
  api: Api
  user: User
  groups: MyGroup[]
  onBack: () => void
  onOpenRecord: (groupId: string, recordId: string) => void
}

/** 最近牌局預設顯示幾筆 */
const RECENT = 5
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

const cardClass = 'rounded-2xl border border-slate-800 bg-slate-900 p-4'

/** 日曆格的底色：贏綠、輸紅、打平灰 */
const cellTone = (total: number) =>
  total > 0 ? 'bg-emerald-500/15' : total < 0 ? 'bg-rose-500/15' : 'bg-slate-800'

/** 個人戰績：跨牌群（設計見 docs/personal-stats-design.md） */
export function MePage({ api, user, groups, onBack, onOpenRecord }: MePageProps) {
  const [links, setLinks] = useState<MyPlayer[] | null>(null)
  const [records, setRecords] = useState<GameRecord[]>([])
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [scope, setScope] = useState<Scope>('all')
  const [detail, setDetail] = useState(false)
  /** 正在選哪個牌群的牌咖，與那一群的名單（讀取中為 null） */
  const [linking, setLinking] = useState<{ group: MyGroup; players: KnownPlayer[] | null } | null>(null)

  const openLink = (group: MyGroup) => {
    setLinking({ group, players: null })
    api.fetchKnownPlayers(group.id).then(
      (players) => setLinking((cur) => (cur?.group.id === group.id ? { group, players } : cur)),
      (e) => {
        setLinking(null)
        setError(toApiError(e).message)
      },
    )
  }

  useEffect(() => {
    let active = true
    api
      .myPlayers()
      .then(async (list) => {
        const recs = await api.fetchRecordsInGroups([...new Set(list.map((l) => l.groupId))])
        if (!active) return
        setLinks(list)
        setRecords(recs)
        setError(null)
      })
      .catch((e) => active && setError(toApiError(e).message))
    return () => {
      active = false
    }
  }, [api, reload])

  const scoped = useMemo(() => (links ? myRecords(records, links, scope) : []), [records, links, scope])
  const games = useMemo(() => (links ? myGames(scoped, links) : []), [scoped, links])

  const openRecord = (recordId: string) => {
    const r = records.find((x) => x.id === recordId)
    if (r?.groupId) onOpenRecord(r.groupId, recordId)
  }

  let content: ReactNode
  if (error) {
    content = (
      <div className="py-16 text-center text-slate-400">
        <p>{error}</p>
        <button
          type="button"
          onClick={() => setReload((n) => n + 1)}
          className="mt-4 h-12 rounded-xl border border-slate-700 px-6 text-slate-200 active:bg-slate-800"
        >
          重試
        </button>
      </div>
    )
  } else if (!links) {
    content = <p className="py-16 text-center text-slate-400">載入中…</p>
  } else if (detail) {
    content = <PlayerPage records={scoped} name={ME} onOpenRecord={openRecord} onOpenPlayer={() => undefined} />
  } else {
    const linkedGroups = groups.filter((g) => links.some((l) => l.groupId === g.id))
    content = (
      <div className="space-y-4">
        <ProfileCard user={user} groups={groups} links={links} onLink={openLink} />
        {links.length === 0 ? (
          <div className="space-y-3 rounded-2xl border border-dashed border-slate-700 p-5" data-testid="link-empty">
            <p className="text-sm leading-6 text-slate-400">
              {groups.length === 0
                ? '還沒有加入任何牌群。加入牌群後，選出名單上的你，紀錄就會算進這裡。'
                : '還沒有連結任何牌咖。選出你在牌群名單上的名字，那個牌群的紀錄就會算進這裡。'}
            </p>
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => openLink(g)}
                className="h-11 w-full rounded-xl bg-cyan-400/10 px-3 text-left text-cyan-100 active:bg-cyan-400/20"
              >
                選擇我在「{g.name}」的牌咖 ›
              </button>
            ))}
          </div>
        ) : (
          <>
            <Overview
              games={games}
              scope={scope}
              groups={linkedGroups}
              onScope={setScope}
              onDetail={() => setDetail(true)}
              records={scoped}
            />
            <Calendar key={scope} games={games} />
            <Recent games={games} showGroup={scope === 'all' && linkedGroups.length > 1} onOpen={openRecord} />
          </>
        )}
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100">
      <header className="app-header sticky top-[env(safe-area-inset-top,0px)] z-20 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-xl items-center gap-2 px-4">
          <button
            type="button"
            onClick={detail ? () => setDetail(false) : onBack}
            aria-label="返回"
            className="-ml-2 flex size-10 items-center justify-center rounded-lg text-2xl text-slate-300 active:bg-slate-800"
          >
            ‹
          </button>
          <h1 className="truncate text-lg font-semibold">{detail ? '詳細數據' : '我的戰績'}</h1>
          <div className="ml-auto">
            <ThemePicker />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pt-4 pb-10">{content}</main>
      {linking && (
        <LinkPlayerDialog
          groupName={linking.group.name}
          players={linking.players}
          accountName={userName(user)}
          onPick={async (name) => {
            try {
              await api.linkPlayer(linking.group.id, name)
              return null
            } catch (e) {
              return toApiError(e).message
            }
          }}
          onSetAvatar={async (name, avatar) => {
            try {
              await api.setPlayerAvatar(linking.group.id, name, avatar)
              return null
            } catch (e) {
              return toApiError(e).message
            }
          }}
          onDone={() => {
            setLinking(null)
            setReload((n) => n + 1)
          }}
          onNotListed={() => {
            dismissLinkPrompt(user.id, linking.group.id)
            setLinking(null)
          }}
          onLater={() => setLinking(null)}
        />
      )}
    </div>
  )
}

/** 頭像、名字、每個牌群連結的牌咖 */
function ProfileCard({
  user,
  groups,
  links,
  onLink,
}: {
  user: User
  groups: MyGroup[]
  links: MyPlayer[]
  onLink: (group: MyGroup) => void
}) {
  return (
    <section className={cardClass} aria-label="我的牌咖">
      <div className="flex items-center gap-3">
        <Avatar user={user} size="size-14" />
        <p className="min-w-0 flex-1 truncate text-xl font-semibold text-slate-50">{userName(user)}</p>
      </div>
      <ul className="mt-3 divide-y divide-slate-800 border-t border-slate-800">
        {groups.map((g) => {
          const link = links.find((l) => l.groupId === g.id)
          return (
            <li key={g.id} className="flex items-center gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-slate-400">{g.name}</span>
              {link ? (
                <span className="truncate text-slate-200" data-testid="my-player">
                  牌咖：{link.playerName}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onLink(g)}
                  className="-my-1 h-9 rounded-lg px-2 text-cyan-400 active:bg-cyan-400/10"
                >
                  去連結 ›
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Overview({
  games,
  records,
  scope,
  groups,
  onScope,
  onDetail,
}: {
  games: MyGame[]
  records: GameRecord[]
  scope: Scope
  groups: MyGroup[]
  onScope: (scope: Scope) => void
  onDetail: () => void
}) {
  const s = summarize(games)
  // 走勢圖沿用個人頁的累計圖
  const profile = useMemo(() => computeProfile(records, ME), [records])
  return (
    <section className={cardClass} aria-label="總覽">
      <div className="flex items-center justify-between gap-2">
        <select
          aria-label="範圍"
          value={scope}
          onChange={(e) => onScope(e.target.value)}
          className="h-10 max-w-[60%] rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100"
        >
          <option value="all">全部</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        {games.length > 0 && (
          <button
            type="button"
            onClick={onDetail}
            className="h-10 rounded-lg px-2 text-sm text-cyan-400 active:bg-cyan-400/10"
          >
            詳細數據 ›
          </button>
        )}
      </div>

      <div className="mt-4 text-center">
        <p className={`text-4xl font-bold tabular-nums ${amountColorClass(s.total)}`} data-testid="my-total">
          {formatAmount(s.total)}
        </p>
        <p className="mt-1 text-sm text-slate-500">總分數 · {s.games} 場</p>
      </div>
      <dl className="mt-4 grid grid-cols-3 text-center">
        <div>
          <dt className="text-xs text-slate-500">勝場數</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums">{s.wins}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">敗場數</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums">{s.losses}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">勝場率</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums">{formatPercent(s.winRate)}</dd>
        </div>
      </dl>

      {games.length > 0 ? (
        <div className="mt-4 border-t border-slate-800 pt-4">
          <h2 className="mb-2 text-center text-sm font-medium text-slate-300">分數走勢</h2>
          <CumulativeChart games={profile.games} />
        </div>
      ) : (
        <p className="mt-4 border-t border-slate-800 pt-4 text-center text-sm text-slate-500">這個範圍還沒有紀錄</p>
      )}
    </section>
  )
}

/** 分數日曆：看月（每天）或看年（每月） */
function Calendar({ games }: { games: MyGame[] }) {
  const start = games[0]?.date ?? todayString()
  const [unit, setUnit] = useState<'month' | 'year'>('month')
  const [year, setYear] = useState(Number(start.slice(0, 4)))
  const [month, setMonth] = useState(Number(start.slice(5, 7)))
  const daily = useMemo(() => totalsBy(games, 'day'), [games])
  const monthly = useMemo(() => totalsBy(games, 'month'), [games])

  const shift = (delta: number) => {
    if (unit === 'year') return setYear((y) => y + delta)
    const m = month + delta
    setYear((y) => y + Math.floor((m - 1) / 12))
    setMonth(((m - 1 + 12) % 12) + 1)
  }

  const pad = (n: number) => String(n).padStart(2, '0')

  return (
    <section className={cardClass} aria-label="分數日曆">
      <div className="flex items-center gap-2">
        <div role="tablist" className="flex rounded-lg bg-slate-950 p-0.5 text-sm">
          {(['month', 'year'] as const).map((u) => (
            <button
              key={u}
              type="button"
              role="tab"
              aria-selected={unit === u}
              onClick={() => setUnit(u)}
              className={`h-8 rounded-md px-3 ${unit === u ? 'bg-slate-700 text-slate-50' : 'text-slate-400'}`}
            >
              {u === 'month' ? '月' : '年'}
            </button>
          ))}
        </div>
        <h2 className="flex-1 text-center font-medium text-slate-100">分數日曆</h2>
        <div className="flex items-center">
          <button
            type="button"
            aria-label={unit === 'month' ? '上個月' : '去年'}
            onClick={() => shift(-1)}
            className="size-8 rounded-lg text-slate-300 active:bg-slate-800"
          >
            ‹
          </button>
          <span className="min-w-[5.5rem] text-center text-sm tabular-nums text-slate-300" data-testid="calendar-title">
            {unit === 'month' ? `${year} 年 ${month} 月` : `${year} 年`}
          </span>
          <button
            type="button"
            aria-label={unit === 'month' ? '下個月' : '明年'}
            onClick={() => shift(1)}
            className="size-8 rounded-lg text-slate-300 active:bg-slate-800"
          >
            ›
          </button>
        </div>
      </div>

      {unit === 'month' ? (
        <div className="mt-3 grid grid-cols-7 gap-1 text-center" data-testid="calendar-month">
          {WEEKDAYS.map((d) => (
            <span key={d} className="py-1 text-xs text-slate-500">
              {d}
            </span>
          ))}
          {monthGrid(year, month).map(({ date, inMonth }) => {
            const total = daily.get(date)
            return (
              <div
                key={date}
                aria-label={total === undefined ? undefined : `${date} ${formatAmount(total)}`}
                className={`flex h-12 flex-col items-center justify-center rounded-lg ${
                  total === undefined ? '' : cellTone(total)
                } ${inMonth ? 'text-slate-300' : 'text-slate-700'}`}
              >
                <span className="text-xs">{Number(date.slice(8))}</span>
                {total !== undefined && (
                  <span className={`text-xs font-semibold tabular-nums ${amountColorClass(total)}`}>
                    {formatAmount(total)}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-4 gap-1.5 text-center" data-testid="calendar-year">
          {Array.from({ length: 12 }, (_, i) => {
            const key = `${year}-${pad(i + 1)}`
            const total = monthly.get(key)
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setMonth(i + 1)
                  setUnit('month')
                }}
                aria-label={total === undefined ? `${i + 1} 月` : `${i + 1} 月 ${formatAmount(total)}`}
                className={`flex h-14 flex-col items-center justify-center rounded-lg ${
                  total === undefined ? 'bg-slate-950/40' : cellTone(total)
                }`}
              >
                <span className="text-xs text-slate-400">{i + 1} 月</span>
                {total !== undefined && (
                  <span className={`text-sm font-semibold tabular-nums ${amountColorClass(total)}`}>
                    {formatAmount(total)}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}

function Recent({ games, showGroup, onOpen }: { games: MyGame[]; showGroup: boolean; onOpen: (recordId: string) => void }) {
  const [all, setAll] = useState(false)
  if (games.length === 0) return null
  const shown = all ? games : games.slice(0, RECENT)
  return (
    <section className={cardClass} aria-label="最近牌局">
      <h2 className="mb-2 font-medium text-slate-100">
        {all ? `全部牌局（${games.length} 筆）` : `最近牌局（近 ${Math.min(RECENT, games.length)} 筆）`}
      </h2>
      <ul className="-mx-2 divide-y divide-slate-800">
        {shown.map((g) => (
          <li key={g.recordId}>
            <button
              type="button"
              onClick={() => onOpen(g.recordId)}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left active:bg-slate-800"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-slate-200">
                  {g.venue ?? '未指定場地'}
                  {showGroup && <span className="text-slate-500"> · {g.groupName}</span>}
                </span>
                <span className="block text-xs text-slate-500">
                  {Number(g.date.slice(5, 7))}/{Number(g.date.slice(8))} · {g.rounds} 將
                </span>
              </span>
              <span className={`shrink-0 font-semibold tabular-nums ${amountColorClass(g.score)}`}>
                {formatAmount(g.score)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {games.length > RECENT && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="mt-2 h-10 w-full rounded-lg text-sm text-cyan-400 active:bg-cyan-400/10"
        >
          {all ? '收起' : '查看全部'}
        </button>
      )}
    </section>
  )
}
