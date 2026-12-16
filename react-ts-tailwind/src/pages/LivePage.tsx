import { useState, type ReactNode } from 'react'
import type { KnownPlayer, LiveGame, LiveHand } from '../types'
import { amountColorClass, formatAmount, formatDate } from '../lib/format'
import { countHands, handLabel, POSITIONS_PER_JIANG, positionLabel, replayHands } from '../lib/handReplay'
import {
  draftForWinner,
  draftFromHand,
  loadPendingSeats,
  savePendingSeats,
  type HandDraft,
  type Seats,
} from '../lib/handDraft'
import { ScoreDialog } from '../components/ScoreDialog'
import { PenaltyDialog } from '../components/PenaltyDialog'
import { ResultDialog } from '../components/ResultDialog'
import { playerStats, rulesSummary, settle, type FinishInput } from '../lib/liveResult'
import { HandList, SettleList, StatsList } from '../components/LiveSummary'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { MahjongTable } from '../components/MahjongTable'
import { WINDS } from '../lib/liveSetup'
import { SeatAdjustDialog } from '../components/SeatDialogs'

type LivePageProps = {
  game: LiveGame
  canEdit: boolean
  /** 能放棄這場牌局（管理員或開局的人）；沒給時同 canEdit */
  canAbandon?: boolean
  busy: boolean
  knownPlayers: KnownPlayer[]
  /** 把號從 1 開始；成功回傳 true */
  onSaveHand: (handNo: number, hand: LiveHand) => Promise<boolean>
  onDeleteHand: (handNo: number) => Promise<boolean>
  /** 結束牌局，產生紀錄 */
  onFinish: (input: FinishInput) => void
  /** 最近一次寫入失敗的訊息 */
  writeError?: string | null
  /** 放棄這場，不產生紀錄 */
  onAbandon: () => void
}

type LiveTab = 'table' | 'hands' | 'stats'

/** 牌局畫面下方的分頁（取代 App 的導覽列） */
const LIVE_TABS: { value: LiveTab; label: string; icon: string }[] = [
  { value: 'table', label: '牌桌', icon: 'M9 3h6v6H9zM3 9h6v6H3zM15 9h6v6h-6zM9 15h6v6H9z' },
  { value: 'hands', label: '逐把紀錄', icon: 'M4 6h16M4 12h16M4 18h10' },
  { value: 'stats', label: '本場統計', icon: 'M3 20h18M6 20V11M11 20V5M16 20v-6M21 20V9' },
]

type Confirming = { kind: 'delete'; index: number } | { kind: 'draw' } | { kind: 'abandon' } | null

function ToolButton({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: ReactNode
  label: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex flex-col items-center gap-1 rounded-xl py-2 text-xs text-slate-300 active:bg-slate-800 disabled:text-slate-600"
    >
      <span className="text-xl leading-6" aria-hidden="true">
        {icon}
      </span>
      {label}
    </button>
  )
}

const circle =
  'flex size-20 flex-col items-center justify-center rounded-full border-4 text-center text-sm leading-tight'

export function LivePage({ game, canEdit, canAbandon = canEdit, busy, knownPlayers, onSaveHand, onDeleteHand, onFinish, writeError, onAbandon }: LivePageProps) {
  const { settings, hands } = game
  const fee = settings.houseFee
  const lastSeats = (hands.at(-1)?.seats ?? game.seats) as Seats
  const [pendingSeats, setPendingSeats] = useState<Seats | null>(() => loadPendingSeats(game.id))
  /** 計算分數對話框：記新的一把（index = 把數）或修改第 index 把（0 起算） */
  const [scoring, setScoring] = useState<{ index: number; initial: HandDraft } | null>(null)
  /** 罰台對話框：新增（index = 筆數）或修改第 index 筆 */
  const [penalty, setPenalty] = useState<{ index: number } | null>(null)
  const [adjusting, setAdjusting] = useState(false)
  /** 剛打完的將數：跳出「第 N 將打完了」 */
  const [jiangDone, setJiangDone] = useState<number | null>(null)
  const [confirming, setConfirming] = useState<Confirming>(null)
  const [rotation, setRotation] = useState(0)
  const [showLast, setShowLast] = useState(false)
  /** 本場結果對話框；finishing = 直接打開「結束牌局」 */
  const [showResult, setShowResult] = useState<null | { finishing: boolean }>(null)
  const [tab, setTab] = useState<LiveTab>('table')

  const replay = replayHands(settings, hands)
  if (!replay.ok) {
    return (
      <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300">
        這場牌局的資料無法計算：{replay.message}
      </p>
    )
  }

  // 換人後的座位和最後一把一樣時（例如已經記下一把），就不用再保留
  const seats =
    pendingSeats && pendingSeats.some((s, i) => s !== lastSeats[i]) ? pendingSeats : lastSeats
  const changeSeats = (next: Seats | null) => {
    setPendingSeats(next)
    savePendingSeats(game.id, next)
  }

  const { next } = replay
  const lastHand = replay.hands.at(-1)
  /** 整場累計的自摸、胡牌、放槍次數（座位上顯示） */
  const stats = playerStats(replay)
  const statsByName = new Map(stats.map((s) => [s.name, s]))
  const scoreOf = (name: string) => {
    if (!showLast) return replay.totals.find((t) => t.name === name)?.score ?? 0
    if (!lastHand) return 0
    const i = lastHand.hand.seats.indexOf(name)
    return i < 0 ? 0 : lastHand.amounts[i]
  }
  const seatedNames = new Set<string>(seats)
  const benched = replay.totals.filter((t) => !seatedNames.has(t.name))
  const roundWind = WINDS[Math.floor(next.position / 4) % 4]

  const saveNew = async (hand: LiveHand) => {
    const after = replayHands(settings, [...hands, hand])
    const ok = await onSaveHand(hands.length + 1, hand)
    if (ok) {
      changeSeats(null)
      // 北風北換莊：這一將打完了
      if (after.ok && after.next.jiang > next.jiang) setJiangDone(next.jiang)
    }
    return ok
  }
  const saveScored = async (index: number, hand: LiveHand) => {
    const ok = index === hands.length ? await saveNew(hand) : await onSaveHand(index + 1, hand)
    if (ok) setScoring(null)
  }
  const savePenalty = async (index: number, hand: LiveHand) => {
    const ok = index === hands.length ? await saveNew(hand) : await onSaveHand(index + 1, hand)
    if (ok) setPenalty(null)
  }
  /** 點逐把列表的一筆：罰台開罰台對話框，其他開計算分數 */
  const openHand = (index: number) => {
    if (hands[index].result === 'penalty') setPenalty({ index })
    else setScoring({ index, initial: draftFromHand(hands[index]) })
  }
  const played = countHands(hands)
  const confirm = async () => {
    const c = confirming
    setConfirming(null)
    if (c?.kind === 'delete') {
      if (await onDeleteHand(c.index + 1)) {
        setScoring(null)
        setPenalty(null)
      }
    } else if (c?.kind === 'draw') {
      await saveNew({ seats, result: 'draw', wins: [], topUp: [0, 0, 0, 0] })
    } else if (c?.kind === 'abandon') {
      onAbandon()
    }
  }
  const confirmText = (c: Confirming): { title: string; message: string; label: string } => {
    if (c?.kind === 'draw') return { title: '記一把流局？', message: `莊家 ${seats[next.dealerSeat]} 連莊。`, label: '流局' }
    if (c?.kind === 'abandon') {
      return {
        title: '放棄這場牌局？',
        message: `${hands.length > 0 ? `已記的 ${played} 把${hands.length > played ? '與罰台' : ''}會一起刪除，` : ''}不會產生紀錄，也不會算進戰績。`,
        label: '放棄',
      }
    }
    const index = c?.kind === 'delete' ? c.index : 0
    const undo = index === hands.length - 1 && scoring === null && penalty === null
    const label = handLabel(hands, index)
    return {
      title: undo ? `復原：刪除${label}？` : `刪除${label}？`,
      message:
        hands[index]?.result === 'penalty' ? '金額會重新計算。' : '後面的把號會往前補，莊家與金額會重新計算。',
      label: '刪除',
    }
  }
  const confirmShown = confirmText(confirming)
  const scored = scoring && scoring.index < hands.length ? replay.hands[scoring.index] : null

  return (
    <div className="space-y-4">
      <section aria-label="牌局狀態" className="text-center">
        <p className="text-sm text-slate-400">
          {formatDate(game.date)}・{game.venue}
        </p>
        <p className="mt-0.5 text-xl font-semibold" data-testid="live-position">
          第 {next.jiang} 將 {positionLabel(next.position, next.streak)}
        </p>
        <p className="text-sm text-slate-400">
          {roundWind}風圈・第 {(next.position % POSITIONS_PER_JIANG) + 1} 局・莊：
          <span className="text-amber-300">{seats[next.dealerSeat]}</span>
          {fee.mode === 'per_jiang' && `・本將東錢 已收 ${next.houseFeeCount} / ${fee.times} 次`}
        </p>
        <p className="text-xs text-slate-500">
          已記 {played} 把{hands.length > played && `・罰台 ${hands.length - played} 次`}
        </p>
      </section>

      {tab === 'table' && (
        <>
          <div className="grid grid-cols-4 border-y border-slate-800 py-1" role="toolbar" aria-label="牌局工具">
            <ToolButton
              icon="↶"
              label="復原操作"
              disabled={!canEdit || hands.length === 0 || busy}
              onClick={() => setConfirming({ kind: 'delete', index: hands.length - 1 })}
            />
            <ToolButton icon="⇄" label="調整位置" disabled={!canEdit} onClick={() => setAdjusting(true)} />
            <ToolButton icon="⟳" label="旋轉視角" onClick={() => setRotation((r) => (r + 1) % 4)} />
            <ToolButton icon="∑" label="統計/結算" disabled={hands.length === 0} onClick={() => setShowResult({ finishing: false })} />
          </div>

          <MahjongTable
            seats={seats.map((name) => {
              const score = scoreOf(name)
              const st = statsByName.get(name.trim())
              return {
                name,
                detail: (
                  <>
                    <span className={`block text-lg font-semibold tabular-nums ${amountColorClass(score)}`}>
                      {formatAmount(score)}
                    </span>
                    <span
                      data-testid="seat-stats"
                      aria-label={`自摸 ${st?.selfDraws ?? 0} 次、胡牌 ${st?.wins ?? 0} 次、放槍 ${st?.discards ?? 0} 次${
                        st?.falseWins ? `、詐胡 ${st.falseWins} 次` : ''
                      }${st?.penalties ? `、罰台 ${st.penalties} 次` : ''}`}
                      className="mt-0.5 flex justify-center gap-2.5 text-xs text-slate-400 tabular-nums"
                    >
                      <span>摸 {st?.selfDraws ?? 0}</span>
                      <span>胡 {st?.wins ?? 0}</span>
                      <span>槍 {st?.discards ?? 0}</span>
                      {st?.falseWins ? <span className="text-rose-400">詐 {st.falseWins}</span> : null}
                      {st?.penalties ? <span className="text-rose-400">罰 {st.penalties}</span> : null}
                    </span>
                  </>
                ),
              }
            })}
            dealerSeat={next.dealerSeat}
            streak={next.streak}
            rotation={rotation}
            label={canEdit ? '記一把' : undefined}
            onSeatClick={
              canEdit
                ? (seat) =>
                    setScoring({ index: hands.length, initial: draftForWinner(seat, next.dealerSeat, next.streak) })
                : undefined
            }
            center={
              <>
                <span
                  className="flex size-12 items-center justify-center rounded-xl bg-slate-700 text-2xl font-bold"
                  aria-label={`${roundWind}風圈`}
                >
                  {roundWind}
                </span>
                {canEdit && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirming({ kind: 'draw' })}
                    className="w-12 rounded-xl bg-slate-600/60 py-2 text-base leading-tight text-slate-100 active:bg-slate-500 disabled:opacity-50"
                  >
                    流<br />局
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label="罰台"
                    onClick={() => setPenalty({ index: hands.length })}
                    className="w-12 rounded-xl bg-rose-500/20 py-2 text-base leading-tight text-rose-300 active:bg-rose-500/30 disabled:opacity-50"
                  >
                    罰<br />台
                  </button>
                )}
              </>
            }
            bottomLeft={
              <button
                type="button"
                aria-label={`顯示模式：${showLast ? '上一把' : '累計'}`}
                onClick={() => setShowLast((v) => !v)}
                className={`${circle} border-slate-600 bg-slate-800 text-slate-200 active:bg-slate-700`}
              >
                <span className="text-xs text-slate-400">顯示</span>
                {showLast ? '上一把' : '累計'}
              </button>
            }
            bottomRight={
              fee.mode === 'per_jiang' ? (
                <div
                  className={`${circle} border-amber-500/50 bg-amber-500/10 text-amber-100`}
                  data-testid="house-fee-total"
                >
                  <span className="text-xs text-amber-300">東錢</span>
                  <span className="text-base font-semibold tabular-nums">{replay.houseFeeTotal}</span>
                </div>
              ) : undefined
            }
          />

          {(benched.length > 0 || seats !== lastSeats) && (
            <div className="space-y-1 text-center text-sm">
              {benched.length > 0 && (
                <p className="text-slate-400" data-testid="benched">
                  已下桌：
                  {benched.map((t, i) => (
                    <span key={t.name}>
                      {i > 0 && '、'}
                      {t.name} <span className={amountColorClass(t.score)}>{formatAmount(t.score)}</span>
                    </span>
                  ))}
                </p>
              )}
              {seats !== lastSeats && (
                <p className="text-xs text-cyan-300">
                  已調整位置，下一把生效。
                  <button type="button" className="ml-2 underline" onClick={() => changeSeats(null)}>
                    還原
                  </button>
                </p>
              )}
            </div>
          )}

          {canEdit && (
            <p className="text-center text-xs text-slate-500">點胡牌或詐胡的人開始計算分數；沒人胡點中間「流局」；喊碰不碰點「罰台」</p>
          )}

        </>
      )}

      {tab === 'hands' && (
        <section aria-label="逐把紀錄">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-sm text-slate-400">逐把紀錄</h2>
            {canEdit && hands.length > 0 && <span className="text-xs text-slate-500">點一把可修改</span>}
          </div>
          {hands.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-800 p-4 text-center text-sm text-slate-500">
              還沒有記任何一把
            </p>
          ) : (
            <HandList
              hands={replay.hands}
              onOpen={canEdit ? openHand : undefined}
            />
          )}
        </section>
      )}

      {tab === 'stats' && (
        <>
          {hands.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-800 p-4 text-center text-sm text-slate-500">
              還沒有記任何一把
            </p>
          ) : (
            <>
              <section aria-label="本場統計" className="space-y-2">
                <h2 className="text-sm text-slate-400">成績統計・共 {played} 把</h2>
                <StatsList stats={stats} />
              </section>
              <section aria-label="誰付誰" className="space-y-2">
                <h2 className="text-sm text-slate-400">結算</h2>
                <SettleList transfers={settle(stats, fee.mode === 'per_jiang' ? replay.houseFeeTotal : 0)} />
              </section>
            </>
          )}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-400">
            {rulesSummary(settings)}
          </section>
          {canEdit && hands.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowResult({ finishing: true })}
              className="h-12 w-full rounded-xl bg-cyan-400 font-semibold text-slate-950 active:bg-cyan-300 disabled:opacity-60"
            >
              結束牌局…
            </button>
          )}
          {canAbandon && (
            <div className="text-center">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming({ kind: 'abandon' })}
                className="h-11 px-4 text-sm text-rose-400 underline-offset-4 active:underline disabled:opacity-50"
              >
                放棄這場牌局
              </button>
            </div>
          )}
        </>
      )}

      {scoring && (
        <ScoreDialog
          key={`${scoring.index}-${hands.length}`}
          settings={settings}
          hands={hands}
          index={scoring.index}
          seats={scored ? (scored.hand.seats as Seats) : seats}
          before={scored ? scored.before : next}
          initial={scoring.initial}
          busy={busy}
          onSave={(hand) => void saveScored(scoring.index, hand)}
          onCancel={() => setScoring(null)}
          onDelete={scored ? () => setConfirming({ kind: 'delete', index: scoring.index }) : undefined}
          saveError={writeError}
        />
      )}

      {penalty && (
        <PenaltyDialog
          key={`${penalty.index}-${hands.length}`}
          settings={settings}
          hands={hands}
          index={penalty.index}
          seats={penalty.index < hands.length ? (hands[penalty.index].seats as Seats) : seats}
          busy={busy}
          onSave={(hand) => void savePenalty(penalty.index, hand)}
          onCancel={() => setPenalty(null)}
          onDelete={penalty.index < hands.length ? () => setConfirming({ kind: 'delete', index: penalty.index }) : undefined}
          saveError={writeError}
        />
      )}

      {showResult && (
        <ResultDialog
          settings={settings}
          replay={replay}
          canEdit={canEdit}
          busy={busy}
          onClose={() => setShowResult(null)}
          initialFinishing={showResult.finishing}
          onFinish={onFinish}
          saveError={writeError}
        />
      )}

      {adjusting && (
        <SeatAdjustDialog
          seats={seats}
          dealerSeat={next.dealerSeat}
          canSetDealer={false}
          knownPlayers={knownPlayers}
          note="從下一把生效"
          onCancel={() => setAdjusting(false)}
          onSave={(s) => {
            const nextSeats = s as Seats
            changeSeats(nextSeats.some((n, i) => n !== lastSeats[i]) ? nextSeats : null)
            setAdjusting(false)
          }}
        />
      )}

      <nav
        aria-label="牌局分頁"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-950 pb-[env(safe-area-inset-bottom,0px)]"
      >
        <div className="mx-auto grid h-[var(--nav-h)] max-w-xl grid-cols-3">
          {LIVE_TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => {
                setTab(t.value)
                window.scrollTo({ top: 0 })
              }}
              aria-current={tab === t.value ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 text-xs ${
                tab === t.value ? 'text-cyan-300' : 'text-slate-500'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="size-6 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]"
              >
                <path d={t.icon} />
              </svg>
              {t.label}
            </button>
          ))}
        </div>
      </nav>

      <ConfirmDialog
        open={jiangDone !== null && confirming === null && scoring === null}
        title={`第 ${jiangDone ?? ''} 將打完了`}
        message={`接下來是第 ${next.jiang} 將東起，莊：${seats[next.dealerSeat]}。要繼續打，還是結束牌局？`}
        confirmLabel="結束牌局"
        cancelLabel="繼續打"
        tone="primary"
        onCancel={() => setJiangDone(null)}
        onConfirm={() => {
          setJiangDone(null)
          setShowResult({ finishing: true })
        }}
      />

      <ConfirmDialog
        open={confirming !== null}
        title={confirmShown.title}
        message={confirmShown.message}
        confirmLabel={confirmShown.label}
        onConfirm={() => void confirm()}
        onCancel={() => setConfirming(null)}
      />
    </div>
  )
}
