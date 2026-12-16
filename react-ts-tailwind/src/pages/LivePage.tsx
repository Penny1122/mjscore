import { useState, type ReactNode } from 'react'
import type { KnownPlayer, LiveGame, LiveHand } from '../types'
import { amountColorClass, formatAmount, formatDate } from '../lib/format'
import { POSITIONS_PER_JIANG, positionLabel, replayHands } from '../lib/handReplay'
import {
  draftForWinner,
  draftFromHand,
  loadPendingSeats,
  savePendingSeats,
  type HandDraft,
  type Seats,
} from '../lib/handDraft'
import { ScoreDialog } from '../components/ScoreDialog'
import { ResultDialog } from '../components/ResultDialog'
import { rulesSummary, type FinishInput } from '../lib/liveResult'
import { HandList } from '../components/LiveSummary'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { MahjongTable } from '../components/MahjongTable'
import { WINDS } from '../lib/liveSetup'
import { SeatAdjustDialog } from '../components/SeatDialogs'

type LivePageProps = {
  game: LiveGame
  canEdit: boolean
  busy: boolean
  knownPlayers: KnownPlayer[]
  /** 把號從 1 開始；成功回傳 true */
  onSaveHand: (handNo: number, hand: LiveHand) => Promise<boolean>
  onDeleteHand: (handNo: number) => Promise<boolean>
  /** 結束牌局，產生紀錄 */
  onFinish: (input: FinishInput) => void
  /** 最近一次寫入失敗的訊息 */
  writeError?: string | null
}

type Confirming = { kind: 'delete'; index: number } | { kind: 'draw' } | null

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

export function LivePage({ game, canEdit, busy, knownPlayers, onSaveHand, onDeleteHand, onFinish, writeError }: LivePageProps) {
  const { settings, hands } = game
  const fee = settings.houseFee
  const lastSeats = (hands.at(-1)?.seats ?? game.seats) as Seats
  const [pendingSeats, setPendingSeats] = useState<Seats | null>(() => loadPendingSeats(game.id))
  /** 計算分數對話框：記新的一把（index = 把數）或修改第 index 把（0 起算） */
  const [scoring, setScoring] = useState<{ index: number; initial: HandDraft } | null>(null)
  const [adjusting, setAdjusting] = useState(false)
  const [confirming, setConfirming] = useState<Confirming>(null)
  const [rotation, setRotation] = useState(0)
  const [showLast, setShowLast] = useState(false)
  const [showResult, setShowResult] = useState(false)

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
    const ok = await onSaveHand(hands.length + 1, hand)
    if (ok) changeSeats(null)
    return ok
  }
  const saveScored = async (index: number, hand: LiveHand) => {
    const ok = index === hands.length ? await saveNew(hand) : await onSaveHand(index + 1, hand)
    if (ok) setScoring(null)
  }
  const confirm = async () => {
    const c = confirming
    setConfirming(null)
    if (c?.kind === 'delete') {
      if (await onDeleteHand(c.index + 1)) setScoring(null)
    } else if (c?.kind === 'draw') {
      await saveNew({ seats, result: 'draw', wins: [], topUp: [0, 0, 0, 0] })
    }
  }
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
      </section>

      <div className="grid grid-cols-4 border-y border-slate-800 py-1" role="toolbar" aria-label="牌局工具">
        <ToolButton
          icon="↶"
          label="復原操作"
          disabled={!canEdit || hands.length === 0 || busy}
          onClick={() => setConfirming({ kind: 'delete', index: hands.length - 1 })}
        />
        <ToolButton icon="⇄" label="調整位置" disabled={!canEdit} onClick={() => setAdjusting(true)} />
        <ToolButton icon="⟳" label="旋轉視角" onClick={() => setRotation((r) => (r + 1) % 4)} />
        <ToolButton icon="∑" label="統計/結算" disabled={hands.length === 0} onClick={() => setShowResult(true)} />
      </div>

      <MahjongTable
        seats={seats.map((name) => {
          const score = scoreOf(name)
          return {
            name,
            detail: (
              <span className={`text-lg font-semibold tabular-nums ${amountColorClass(score)}`}>
                {formatAmount(score)}
              </span>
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
        <p className="text-center text-xs text-slate-500">點胡牌或詐胡的人開始計算分數；沒人胡點中間「流局」</p>
      )}

      <section aria-label="逐把紀錄">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-sm text-slate-400">逐把紀錄</h2>
          <span className="text-xs text-slate-500">
            已記 {hands.length} 把{canEdit && hands.length > 0 && '・點一把可修改'}
          </span>
        </div>
        {hands.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-800 p-4 text-center text-sm text-slate-500">
            還沒有記任何一把
          </p>
        ) : (
          <HandList
            hands={replay.hands}
            onOpen={canEdit ? (index) => setScoring({ index, initial: draftFromHand(hands[index]) }) : undefined}
          />
        )}
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-400">
        {rulesSummary(settings)}
      </section>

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

      {showResult && (
        <ResultDialog
          settings={settings}
          replay={replay}
          canEdit={canEdit}
          busy={busy}
          onClose={() => setShowResult(false)}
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

      <ConfirmDialog
        open={confirming !== null}
        title={
          confirming?.kind === 'draw'
            ? '記一把流局？'
            : confirming?.kind === 'delete' && confirming.index === hands.length - 1 && scoring === null
              ? `復原：刪除第 ${confirming.index + 1} 把？`
              : `刪除第 ${(confirming?.kind === 'delete' ? confirming.index : 0) + 1} 把？`
        }
        message={
          confirming?.kind === 'draw'
            ? `莊家 ${seats[next.dealerSeat]} 連莊。`
            : '後面的把號會往前補，莊家與金額會重新計算。'
        }
        confirmLabel={confirming?.kind === 'draw' ? '流局' : '刪除'}
        onConfirm={() => void confirm()}
        onCancel={() => setConfirming(null)}
      />
    </div>
  )
}
