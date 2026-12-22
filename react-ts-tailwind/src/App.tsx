import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import type { GameRecord, GameRecordInput, KnownPlayer, LiveGame, LiveGameInput, LiveHand, Venue } from './types'
import { api, auth, createShareApi } from './lib/supabase'
import { useAuth } from './lib/useAuth'
import { isAuthError, toApiError, type Api, type GroupRole, type MyGroup } from './lib/api'
import { loadLastGroup, saveLastGroup, useRoute } from './lib/route'
import { canChange, canManage, canWrite } from './lib/roles'
import { AccountMenu, Avatar } from './components/AccountMenu'
import { userName } from './lib/userName'
import { LoginPage } from './pages/LoginPage'
import { JoinPage } from './pages/JoinPage'
import { CreateGroupPage } from './pages/CreateGroupPage'
import { GroupPage } from './pages/GroupPage'
import { RecordForm } from './components/RecordForm'
import { HistoryPage } from './pages/HistoryPage'
import { DetailPage } from './pages/DetailPage'
import { RosterPage } from './pages/RosterPage'
import { countHands } from './lib/handReplay'
import { MePage } from './pages/MePage'
import { ThemePicker } from './components/ThemePicker'
import { SignInButtons, type SignIn } from './components/SignInButtons'
import { LinkPlayerDialog } from './components/LinkPlayerDialog'
import { AvatarContext, RememberAvatarContext } from './lib/avatarContext'
import { dismissLinkPrompt, isLinkPromptDismissed, unlinkedPlayers } from './lib/linkPrompt'
import { adoptAccountTheme, chooseTheme, loadTheme, setAccountThemeSaver } from './lib/theme'
import { OverviewPage } from './pages/OverviewPage'
import { PlayerPage } from './pages/PlayerPage'
import { LiveSetupForm } from './components/LiveSetupForm'
import { LivePage } from './pages/LivePage'
import { savePendingSeats } from './lib/handDraft'
import type { FinishInput } from './lib/liveResult'
import { formatDate } from './lib/format'

type View =
  | { name: 'overview' }
  | { name: 'new' }
  | { name: 'live'; id: string }
  | { name: 'history' }
  | { name: 'roster' }
  | { name: 'detail'; id: string }
  | { name: 'edit'; id: string }
  | { name: 'player'; player: string }
  /** focus：一進來捲到邀請區塊（頭像選單的「邀請朋友」） */
  | { name: 'group'; focus?: 'invite' }

type Tab = 'overview' | 'new' | 'history' | 'roster'

/** 導覽列圖示（24×24 線條圖，跟著文字顏色） */
const ICON_PATHS: Record<Tab, string> = {
  overview: 'M3 20h18M6 20V11M11 20V5M16 20v-6M21 20V9',
  new: 'M12 5v14M5 12h14',
  history: 'M4 6h16M4 12h16M4 18h10',
  roster:
    'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6M22 19v-1a4 4 0 0 0-3-3.87M16 4.13a3 3 0 0 1 0 5.74',
}

const EDIT_TABS: { tab: Tab; label: string }[] = [
  { tab: 'overview', label: '總覽' },
  { tab: 'new', label: '新增紀錄' },
  { tab: 'history', label: '歷史紀錄' },
  { tab: 'roster', label: '名單' },
]

const READ_ONLY_TABS: { tab: Tab; label: string }[] = [
  { tab: 'overview', label: '總覽' },
  { tab: 'history', label: '歷史紀錄' },
  { tab: 'roster', label: '名單' },
]

const TITLES: Record<View['name'], string> = {
  overview: '總覽',
  new: '新增紀錄',
  live: '牌局進行中',
  history: '歷史紀錄',
  roster: '牌咖與場地',
  detail: '紀錄明細',
  edit: '編輯紀錄',
  player: '牌咖',
  group: '牌群成員與設定',
}

/** 一般成員以上才能進入的頁面 */
const EDIT_ONLY = new Set<View['name']>(['new', 'edit'])

/** 底部導覽亮哪一個：看這一串頁面是從哪個分頁開始的 */
function activeTab(root: View): Tab {
  if (root.name === 'detail' || root.name === 'edit') return 'history'
  if (root.name === 'player' || root.name === 'live' || root.name === 'group') return 'overview'
  return root.name
}

/** 沒有上一頁可回時，返回鍵要去的地方 */
function fallbackBack(view: View): View | undefined {
  if (view.name === 'detail') return { name: 'history' }
  if (view.name === 'edit') return { name: 'detail', id: view.id }
  if (view.name === 'player' || view.name === 'live' || view.name === 'group') {
    return { name: 'overview' }
  }
  return undefined
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="py-20 text-center text-slate-400">{children}</div>
}

/** 唯讀時進到要記帳的頁面：沒登入請他登入，唯讀成員說明沒有權限 */
function NoPermission({ signedIn, onSignIn }: { signedIn: boolean; onSignIn: SignIn }) {
  return (
    <div className="space-y-4 py-16 text-center">
      <p className="text-4xl">🔒</p>
      {signedIn ? (
        <p className="text-slate-300">你在這個牌群是唯讀成員，不能新增或修改紀錄。</p>
      ) : (
        <>
          <p className="text-slate-300">登入並加入牌群後才能記帳。</p>
          <div className="mx-auto max-w-xs">
            <SignInButtons onSignIn={onSignIn} />
          </div>
        </>
      )}
    </div>
  )
}

/** 不在牌群畫面裡的整頁訊息（載入中、找不到牌群） */
function FullPage({ children }: { children: ReactNode }) {
  return <div className="min-h-dvh bg-slate-950 px-4 text-slate-100">{children}</div>
}

/** 進行中的逐把牌局卡片：總覽（大家都看得到）與新增紀錄頁上方 */
function LiveGameCards({ games, onOpen }: { games: LiveGame[]; onOpen: (id: string) => void }) {
  if (games.length === 0) return null
  return (
    <section aria-label="進行中的牌局" className="mb-5 space-y-2">
      {games.map((g) => (
        <button
          key={g.id}
          type="button"
          onClick={() => onOpen(g.id)}
          className="block w-full rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-left text-amber-100 active:bg-amber-500/20"
        >
          <span className="block text-xs text-amber-300">牌局進行中</span>
          <span className="block text-sm">
            {formatDate(g.date)}・{g.venue}・已記 {countHands(g.hands)} 把 ›
          </span>
        </button>
      ))}
    </section>
  )
}

type RecordMode = 'simple' | 'live'

const RECORD_MODES: { value: RecordMode; label: string; hint: string }[] = [
  { value: 'simple', label: '只記結果', hint: '打完填每人輸贏' },
  { value: 'live', label: '逐把計台', hint: '每把記胡牌與台數，自動算錢' },
]

/** 新增紀錄：選只記結果（原本的表單，預設）或逐把計台（開新牌局）。兩個表單都保留，切換不會清掉已填的內容 */
function NewRecordPage({ simple, live }: { simple: ReactNode; live: ReactNode }) {
  const [mode, setMode] = useState<RecordMode>('simple')
  return (
    <>
      <div role="radiogroup" aria-label="記錄方式" className="mb-5 grid grid-cols-2 gap-2">
        {RECORD_MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={mode === m.value}
            onClick={() => setMode(m.value)}
            className={`rounded-xl border px-3 py-2 text-left ${
              mode === m.value
                ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                : 'border-slate-700 text-slate-300 active:bg-slate-900'
            }`}
          >
            <span className="block font-semibold">{m.label}</span>
            <span className="block text-xs text-slate-400">{m.hint}</span>
          </button>
        ))}
      </div>
      <div hidden={mode !== 'simple'}>{simple}</div>
      <div hidden={mode !== 'live'}>{live}</div>
    </>
  )
}

export default function App() {
  if (!api) {
    return (
      <div className="min-h-dvh bg-slate-950 px-4 py-20 text-center text-slate-300">
        <p>尚未設定 Supabase 連線。</p>
        <p className="mt-2 text-sm text-slate-500">
          請複製 .env.example 為 .env.local 並填入專案的 URL 與 publishable key，然後重新啟動。
        </p>
      </div>
    )
  }
  return <Root api={api} />
}

/** 帳號相關的動作，牌群畫面的頁首用 */
type Account = {
  user: User | null
  groups: MyGroup[]
  onSwitch: (groupId: string) => void
  onCreate: () => void
  onSignIn: SignIn
  onSignOut: () => void
  /** 重新讀取我的牌群（改名、改角色、退出後） */
  refreshGroups: () => Promise<void>
  /** 回首頁（退出牌群後） */
  onHome: () => void
  /** 我的戰績 */
  onOpenMe: () => void
}

/** 依網址決定畫面：登入、加入牌群、看板連結、牌群 */
function Root({ api }: { api: Api }) {
  const authState = useAuth(auth)
  const { route, goTo } = useRoute()
  const user = authState.user
  const [groups, setGroups] = useState<{ userId: string; list: MyGroup[] } | null>(null)
  const [groupsError, setGroupsError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  const loadGroups = useCallback(
    async (userId: string) => {
      setGroupsError(null)
      try {
        const list = await api.myGroups()
        setGroups({ userId, list })
        return list
      } catch (e) {
        setGroupsError(toApiError(e).message)
        return null
      }
    },
    [api],
  )

  const userId = user?.id ?? null
  useEffect(() => {
    // loadGroups 的 setState 都在 await 之後
    // oxlint-disable-next-line react/set-state-in-effect
    if (userId) void loadGroups(userId)
  }, [userId, loadGroups])

  const myGroups = user && groups?.userId === user.id ? groups.list : null

  // 主題同步到帳號：登入後帳號有存就套用帳號的；帳號還沒存而這台選過，就把這台的存上去
  const accountTheme: unknown = user?.user_metadata?.theme
  useEffect(() => {
    if (!userId || !auth) {
      setAccountThemeSaver(null)
      return
    }
    const authClient = auth
    setAccountThemeSaver((id) => void authClient.updateUser({ data: { theme: id } }))
    if (!adoptAccountTheme(accountTheme) && accountTheme === undefined && loadTheme() !== 'dark')
      chooseTheme(loadTheme())
    return () => setAccountThemeSaver(null)
  }, [userId, accountTheme])

  // 首頁：登入後直接進上次看的牌群（沒有就第一個）
  useEffect(() => {
    if (route.name !== 'home' || !myGroups || myGroups.length === 0 || creating) return
    const last = loadLastGroup()
    const target = myGroups.find((g) => g.id === last) ?? myGroups[0]
    goTo({ name: 'group', id: target.id }, { replace: true })
  }, [route.name, myGroups, creating, goTo])

  const signOut = async () => {
    await authState.signOut()
    setGroups(null)
    goTo({ name: 'home' })
  }

  const account: Account = {
    user,
    groups: myGroups ?? [],
    onSwitch: (id) => goTo({ name: 'group', id }),
    onCreate: () => setCreating(true),
    onSignIn: authState.signIn,
    onSignOut: () => void signOut(),
    refreshGroups: async () => {
      if (user) await loadGroups(user.id)
    },
    onHome: () => goTo({ name: 'home' }, { replace: true }),
    onOpenMe: () => goTo({ name: 'me' }),
  }

  if (authState.loading) return <FullPage><Centered>載入中…</Centered></FullPage>

  if (creating && user) {
    return (
      <FullPage>
        <CreateGroupPage
          onCancel={myGroups && myGroups.length > 0 ? () => setCreating(false) : undefined}
          onCreate={async (name) => {
            try {
              const id = await api.createGroup(name)
              await loadGroups(user.id)
              setCreating(false)
              goTo({ name: 'group', id })
              return null
            } catch (e) {
              return toApiError(e).message
            }
          }}
        />
      </FullPage>
    )
  }

  switch (route.name) {
    case 'join':
      return (
        <FullPage>
          <JoinPage
            api={api}
            token={route.token}
            userId={userId}
            onSignIn={authState.signIn}
            onHome={() => goTo({ name: 'home' })}
            onEnter={(id) => {
              // 剛加入：進到牌群後問是名單上的哪一位
              const enter = () => goTo({ name: 'group', id, askLink: true }, { replace: true })
              if (userId) void loadGroups(userId).then(enter)
              else enter()
            }}
          />
        </FullPage>
      )
    case 'share':
      return <ShareRoot key={route.token} token={route.token} account={account} />
    case 'me':
      if (!user) {
        return (
          <FullPage>
            <LoginPage notice="登入後查看你的戰績。" onSignIn={authState.signIn} />
          </FullPage>
        )
      }
      return (
        <MePage
          api={api}
          user={user}
          groups={myGroups ?? []}
          onBack={() => {
            if (window.history.length > 1) window.history.back()
            else goTo({ name: 'home' })
          }}
          onOpenRecord={(id, record) => goTo({ name: 'group', id, record })}
        />
      )
    case 'group':
    case 'home': {
      if (!user) {
        return (
          <FullPage>
            <LoginPage
              notice={route.name === 'group' ? '登入後查看這個牌群。' : undefined}
              onSignIn={authState.signIn}
            />
          </FullPage>
        )
      }
      if (!myGroups) {
        return (
          <FullPage>
            <Centered>
              {groupsError ? (
                <>
                  <p>{groupsError}</p>
                  <button
                    type="button"
                    onClick={() => void loadGroups(user.id)}
                    className="mt-4 h-12 rounded-xl border border-slate-700 px-6 text-slate-200 active:bg-slate-800"
                  >
                    重試
                  </button>
                </>
              ) : (
                '載入中…'
              )}
            </Centered>
          </FullPage>
        )
      }
      if (myGroups.length === 0) {
        return (
          <FullPage>
            <CreateGroupPage
              intro="你還沒有加入任何牌群。建立一個，或請朋友傳邀請連結給你。"
              onCreate={async (name) => {
                try {
                  const id = await api.createGroup(name)
                  await loadGroups(user.id)
                  goTo({ name: 'group', id })
                  return null
                } catch (e) {
                  return toApiError(e).message
                }
              }}
            />
          </FullPage>
        )
      }
      if (route.name === 'home') return <FullPage><Centered>載入中…</Centered></FullPage>
      const group = myGroups.find((g) => g.id === route.id)
      if (!group) {
        return (
          <FullPage>
            <Centered>
              <p>你不是這個牌群的成員，或牌群不存在。</p>
              <button
                type="button"
                onClick={() => goTo({ name: 'group', id: myGroups[0].id })}
                className="mt-4 h-12 rounded-xl border border-slate-700 px-6 text-slate-200 active:bg-slate-800"
              >
                回到我的牌群
              </button>
            </Centered>
          </FullPage>
        )
      }
      saveLastGroup(group.id)
      return (
        <GroupApp
          key={`${group.id}/${route.record ?? ''}`}
          api={api}
          group={group}
          role={group.role}
          account={account}
          initialRecord={route.record}
          askLink={route.askLink}
        />
      )
    }
  }
}

/** 看板連結：不用登入、唯讀 */
function ShareRoot({ token, account }: { token: string; account: Account }) {
  const shareApi = useMemo(() => createShareApi(token), [token])
  const [shared, setShared] = useState<{ id: string; name: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!shareApi) return
    let active = true
    shareApi.getSharedGroup(token).then(
      (g) => active && setShared(g),
      (e) => active && setError(toApiError(e).message),
    )
    return () => {
      active = false
    }
  }, [shareApi, token])

  if (!shareApi) return null
  if (error) {
    return (
      <FullPage>
        <Centered>
          <p role="alert">{error}</p>
          <p className="mt-2 text-sm text-slate-500">請向牌群的人要新的看板連結。</p>
        </Centered>
      </FullPage>
    )
  }
  if (!shared) return <FullPage><Centered>載入中…</Centered></FullPage>
  return <GroupApp api={shareApi} group={shared} role={null} account={account} />
}

type GroupAppProps = {
  api: Api
  group: { id: string; name: string }
  /** 自己在這一群的角色；看板連結為 null */
  role: GroupRole | null
  account: Account
  /** 一進來直接看這筆紀錄（從個人戰績點進來），返回到歷史紀錄 */
  initialRecord?: string
  /** 剛加入：問「你是名單上的哪一位？」 */
  askLink?: boolean
}

function GroupApp({ api, group, role, account, initialRecord, askLink }: GroupAppProps) {
  const groupId = group.id
  // 一進來先看總覽
  // 頁面堆疊：最後一個是目前頁面；點進去用 push，返回用 pop，切換分頁就重設
  const [stack, setStack] = useState<View[]>(() =>
    initialRecord ? [{ name: 'history' }, { name: 'detail', id: initialRecord }] : [{ name: 'overview' }],
  )
  const view = stack[stack.length - 1]
  const [records, setRecords] = useState<GameRecord[]>([])
  const [knownPlayers, setKnownPlayers] = useState<KnownPlayer[]>([])
  const [venues, setVenues] = useState<Venue[]>([])
  const [liveGames, setLiveGames] = useState<LiveGame[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [signInOpen, setSignInOpen] = useState(false)
  const loadedOnce = useRef(false)

  const canEdit = canWrite(role)
  const userId = role ? (account.user?.id ?? null) : null
  // 連結「這位牌咖是我」的引導：剛加入時問一次；還沒連結時總覽上方提醒，可以關掉
  const [askPending, setAskPending] = useState(Boolean(askLink))
  const [linkOpen, setLinkOpen] = useState(false)
  const [promptDismissed, setPromptDismissed] = useState(() =>
    userId ? isLinkPromptDismissed(userId, groupId) : true,
  )
  const canPromptLink =
    userId !== null &&
    status === 'ready' &&
    !knownPlayers.some((p) => p.userId === userId) &&
    unlinkedPlayers(knownPlayers).length > 0
  const showLinkDialog = canPromptLink && (linkOpen || askPending)
  const closeLinkDialog = () => {
    setLinkOpen(false)
    setAskPending(false)
  }
  const dismissLink = () => {
    if (userId) dismissLinkPrompt(userId, groupId)
    setPromptDismissed(true)
    closeLinkDialog()
  }


  /** 帳號 id → 名字，紀錄明細顯示記錄者用（只有成員讀得到） */
  const [memberNames, setMemberNames] = useState<Map<string, string> | null>(null)
  useEffect(() => {
    if (!role) return
    let active = true
    api.listMembers(groupId).then(
      (list) => active && setMemberNames(new Map(list.map((m) => [m.userId, m.name]))),
      () => undefined,
    )
    return () => {
      active = false
    }
  }, [api, groupId, role])

  /** 記錄者的名字；看板連結不顯示（undefined），舊資料為 null */
  const recorderName = (createdBy: string | null | undefined): string | null | undefined => {
    if (!role) return undefined
    if (!createdBy) return null
    return memberNames?.get(createdBy) ?? (memberNames ? '已退出的成員' : '…')
  }

  /** 紀錄明細的逐把明細：讀產生這筆紀錄的牌局 */
  const loadLiveGame = useCallback((recordId: string) => api.fetchLiveGameByRecord(recordId), [api])

  /** 逐把牌局每次重新抓的編號：只採用最新一次的回應 */
  const liveFetchSeq = useRef(0)
  const refresh = useCallback(async () => {
    try {
      // 逐把牌局另外抓：讀不到也不影響原本的紀錄功能
      const seq = ++liveFetchSeq.current
      const live = api.fetchLiveGames(groupId).then(
        (games) => {
          if (seq === liveFetchSeq.current) setLiveGames(games)
        },
        () => undefined,
      )
      const [r, k, v] = await Promise.all([
        api.fetchRecords(groupId),
        api.fetchKnownPlayers(groupId),
        api.fetchVenues(groupId),
      ])
      setRecords(r)
      setKnownPlayers(k)
      setVenues(v)
      setStatus('ready')
      loadedOnce.current = true
      // 畫面先出來；存檔後的重新載入仍等牌局讀完，才看得到剛記的一把
      await live
    } catch (e) {
      if (loadedOnce.current) setError(toApiError(e).message)
      else setStatus('error')
    }
  }, [api, groupId])

  // 啟動時載入；切回這個分頁時重新載入，才看得到別人剛存的紀錄
  useEffect(() => {
    // refresh 的 setState 都在 await 之後，不是在 effect 中同步更新
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh])

  const navigate = (next: View[]) => {
    setError(null)
    setStack(next)
    window.scrollTo({ top: 0 })
  }
  /** 切換到某一頁（清掉返回紀錄） */
  const go = (next: View) => navigate([next])
  /** 點進下一層 */
  const push = (next: View) => navigate([...stack, next])
  /** 回上一頁 */
  const pop = () => {
    if (stack.length > 1) navigate(stack.slice(0, -1))
    else {
      const fallback = fallbackBack(view)
      if (fallback) go(fallback)
    }
  }

  /** 逐把牌局另外重新抓（不等，畫面先用本機算好的結果） */
  const refreshLive = useCallback(() => {
    // 連續記好幾把時，只採用最後一次的結果，舊的回應晚到不會蓋掉剛記的一把
    const seq = ++liveFetchSeq.current
    api.fetchLiveGames(groupId).then(
      (games) => {
        if (seq === liveFetchSeq.current) setLiveGames(games)
      },
      () => undefined,
    )
  }, [api, groupId])

  // 別人開局、記一把：Realtime 通知牌局有變就重新抓（看板連結沒登入收不到，仍是切回畫面時重新讀）
  useEffect(() => {
    if (!role) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = api.watchLiveGames(groupId, () => {
      // 一次動作可能連續通知好幾次，合併成一次重新抓
      clearTimeout(timer)
      timer = setTimeout(refreshLive, 300)
    })
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [api, groupId, role, refreshLive])

  /**
   * 寫入。預設寫完等全部資料重新載入；記一把／刪一把只動到逐把牌局，
   * 傳 onlyLive：寫完就結束，牌局在背景重新抓，不用等紀錄、名單那些；
   * anyMember：唯讀成員也可以（連結自己的牌咖）
   */
  const runWrite = async (
    action: () => Promise<void>,
    { onlyLive = false, anyMember = false }: { onlyLive?: boolean; anyMember?: boolean } = {},
  ): Promise<boolean> => {
    if (!(anyMember ? role !== null : canEdit) || busy) return false
    setBusy(true)
    setError(null)
    try {
      await action()
      return true
    } catch (e) {
      // 角色可能在別處被改了或被移出牌群：重新讀取，按鈕跟著新角色
      if (isAuthError(e)) void account.refreshGroups()
      setError(toApiError(e).message)
      window.scrollTo({ top: 0 })
      return false
    } finally {
      if (onlyLive) refreshLive()
      else await refresh()
      setBusy(false)
    }
  }

  /** 記一把／刪一把成功後，先把結果放進本機的牌局，畫面立刻更新 */
  const updateLiveHands = (gameId: string, change: (hands: LiveHand[]) => LiveHand[]) =>
    setLiveGames((games) => games.map((g) => (g.id === gameId ? { ...g, hands: change(g.hands) } : g)))

  const handleCreate = async (input: GameRecordInput) => {
    let id = ''
    if (await runWrite(async () => void (id = await api.saveRecord(groupId, null, input)))) {
      // 存檔後看明細，返回到歷史紀錄
      navigate([{ name: 'history' }, { name: 'detail', id }])
    }
  }

  const handleStartLive = async (input: LiveGameInput) => {
    let id = ''
    if (await runWrite(async () => void (id = await api.startLiveGame(groupId, input)))) {
      // 返回時回新增紀錄（上方有進行中卡片），開局表單重新開始
      navigate([{ name: 'new' }, { name: 'live', id }])
    }
  }

  const handleFinishLive = async (gameId: string, input: FinishInput) => {
    let id = ''
    if (await runWrite(async () => void (id = await api.finishLiveGame(gameId, input)))) {
      savePendingSeats(gameId, null)
      // 結束後看產生的紀錄，返回到歷史紀錄
      navigate([{ name: 'history' }, { name: 'detail', id }])
    }
  }

  const handleAbandonLive = async (gameId: string) => {
    if (await runWrite(() => api.abandonLiveGame(gameId))) {
      savePendingSeats(gameId, null)
      navigate([{ name: 'overview' }])
    }
  }

  const handleUpdate = async (id: string, input: GameRecordInput) => {
    if (await runWrite(() => api.saveRecord(groupId, id, input).then(() => undefined))) pop()
  }

  const handleDelete = async (id: string) => {
    // 刪除後回到上一頁（歷史紀錄或牌咖頁）；直接打開明細時回歷史紀錄
    if (await runWrite(() => api.deleteRecord(id))) {
      if (stack.length > 1) pop()
      else go({ name: 'history' })
    }
  }

  const shown: View = view
  const blocked = !canEdit && EDIT_ONLY.has(view.name)
  const current =
    shown.name === 'detail' || shown.name === 'edit'
      ? records.find((r) => r.id === shown.id)
      : undefined

  const back = stack.length > 1 || fallbackBack(view) ? pop : undefined

  let content
  if (status === 'loading') {
    content = <Centered>載入中…</Centered>
  } else if (status === 'error') {
    content = (
      <Centered>
        <p>無法載入紀錄，請檢查網路。</p>
        <button
          type="button"
          onClick={() => {
            setStatus('loading')
            void refresh()
          }}
          className="mt-4 h-12 rounded-xl border border-slate-700 px-6 text-slate-200 active:bg-slate-800"
        >
          重試
        </button>
      </Centered>
    )
  } else if (blocked) {
    content = <NoPermission signedIn={account.user !== null} onSignIn={account.onSignIn} />
  } else {
    switch (shown.name) {
      case 'new':
        content = (
          <>
            <LiveGameCards games={liveGames} onOpen={(id) => push({ name: 'live', id })} />
            <NewRecordPage
              simple={
                <RecordForm
                  knownPlayers={knownPlayers}
                  venues={venues}
                  submitLabel="存檔"
                  busy={busy}
                  onSubmit={handleCreate}
                />
              }
              live={
                <LiveSetupForm
                  knownPlayers={knownPlayers}
                  venues={venues}
                  busy={busy}
                  onSubmit={(input) => void handleStartLive(input)}
                />
              }
            />
          </>
        )
        break
      case 'live': {
        const game = liveGames.find((g) => g.id === shown.id)
        content = game ? (
          <LivePage
            key={game.id}
            game={game}
            canEdit={canEdit}
            canAbandon={canChange(role, userId, game.createdBy)}
            busy={busy}
            knownPlayers={knownPlayers}
            onSaveHand={(handNo, hand) =>
              runWrite(
                async () => {
                  await api.saveHand(game.id, handNo, hand)
                  updateLiveHands(game.id, (hs) => [...hs.slice(0, handNo - 1), hand, ...hs.slice(handNo)])
                },
                { onlyLive: true },
              )
            }
            onDeleteHand={(handNo) =>
              runWrite(
                async () => {
                  await api.deleteHand(game.id, handNo)
                  updateLiveHands(game.id, (hs) => hs.filter((_, i) => i !== handNo - 1))
                },
                { onlyLive: true },
              )
            }
            onFinish={(input) => void handleFinishLive(game.id, input)}
            writeError={error}
            onAbandon={() => void handleAbandonLive(game.id)}
          />
        ) :<Centered>找不到這場牌局，可能已經結束或被放棄</Centered>
        break
      }
      case 'overview':
        content = (
          <>
            <p className="mb-3 text-sm text-slate-400" data-testid="group-name">
              {group.name}
            </p>
            {canPromptLink && !promptDismissed && (
              <div
                className="mb-4 flex items-center gap-2 rounded-2xl border border-cyan-400/40 bg-cyan-400/10 p-3"
                data-testid="link-banner"
              >
                <p className="min-w-0 flex-1 text-sm leading-6 text-slate-200">
                  連結你的牌咖，就能在「我的戰績」看到自己的數據
                </p>
                <button
                  type="button"
                  onClick={() => setLinkOpen(true)}
                  className="h-9 shrink-0 rounded-lg bg-cyan-400 px-3 text-sm font-semibold text-slate-950 active:bg-cyan-300"
                >
                  選擇
                </button>
                <button
                  type="button"
                  aria-label="不再提醒連結牌咖"
                  onClick={dismissLink}
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-400 active:bg-slate-800"
                >
                  ✕
                </button>
              </div>
            )}
            <LiveGameCards games={liveGames} onOpen={(id) => push({ name: 'live', id })} />
            <OverviewPage
              records={records}
              players={knownPlayers}
              venues={venues}
              onOpenPlayer={(player) => push({ name: 'player', player })}
            />
          </>
        )
        break
      case 'player':
        content = (
          <PlayerPage
            key={shown.player}
            records={records}
            name={shown.player}
            onOpenRecord={(id) => push({ name: 'detail', id })}
            onOpenPlayer={(player) => push({ name: 'player', player })}
          />
        )
        break
      case 'history':
        content = (
          <HistoryPage
            records={records}
            canEdit={canEdit}
            onOpen={(id) => push({ name: 'detail', id })}
            onCreate={() => go({ name: 'new' })}
          />
        )
        break
      case 'group':
        content = role ? (
          <GroupPage
            api={api}
            groupId={groupId}
            groupName={group.name}
            role={role}
            onGroupsChanged={account.refreshGroups}
            onLeft={account.onHome}
            players={knownPlayers}
            focus={view.name === 'group' ? view.focus : undefined}
            key={view.name === 'group' ? (view.focus ?? 'all') : undefined}
            onLinksChanged={refresh}
          />
        ) : (
          <NoPermission signedIn={account.user !== null} onSignIn={account.onSignIn} />
        )
        break
      case 'roster':
        content = (
          <RosterPage
            onOpenPlayer={(player) => push({ name: 'player', player })}
            players={knownPlayers}
            venues={venues}
            canEdit={canManage(role)}
            busy={busy}
            onAdd={(kind, name, avatar) =>
              runWrite(async () => {
                if (kind === 'venues') return api.addVenue(groupId, name)
                await api.addPlayer(groupId, name)
                if (avatar) await api.setPlayerAvatar(groupId, name, avatar)
              })
            }
            avatarEdit={canWrite(role) ? 'all' : role ? 'mine' : 'none'}
            onSetAvatar={(name, avatar) =>
              runWrite(() => api.setPlayerAvatar(groupId, name, avatar), { anyMember: true })
            }
            onForget={(kind, name) =>
              void runWrite(() =>
                kind === 'players' ? api.forgetPlayer(groupId, name) : api.forgetVenue(groupId, name),
              )
            }
            onRenamePlayer={(oldName, newName) =>
              runWrite(() => api.renamePlayer(groupId, oldName, newName))
            }
            myUserId={userId}
            memberNames={memberNames}
            onLinkSelf={(name) => runWrite(() => api.linkPlayer(groupId, name), { anyMember: true })}
            onUnlinkSelf={() => runWrite(() => api.unlinkPlayer(groupId), { anyMember: true })}
            onUnlinkOther={
              canManage(role) ? (name) => runWrite(() => api.setPlayerLink(groupId, name, null)) : undefined
            }
          />
        )
        break
      case 'detail':
        content = current ? (
          <DetailPage
            record={current}
            canEdit={canChange(role, userId, current.createdBy)}
            recordedBy={recorderName(current.createdBy)}
            othersRecord={role === 'member'}
            busy={busy}
            onEdit={() => push({ name: 'edit', id: current.id })}
            onDelete={() => void handleDelete(current.id)}
            loadLiveGame={loadLiveGame}
          />
        ) : (
          <Centered>找不到這筆紀錄</Centered>
        )
        break
      case 'edit':
        content = current && !canChange(role, userId, current.createdBy) ? (
          <Centered>只有記錄者和管理員能修改這筆紀錄</Centered>
        ) : current ? (
          <RecordForm
            key={current.id}
            initial={current}
            knownPlayers={knownPlayers}
            venues={venues}
            submitLabel="儲存修改"
            busy={busy}
            onSubmit={(input) => void handleUpdate(current.id, input)}
            onCancel={pop}
          />
        ) : (
          <Centered>找不到這筆紀錄</Centered>
        )
        break
    }
  }

  const tab = activeTab(stack[0])
  const tabs = canEdit ? EDIT_TABS : READ_ONLY_TABS
  /** 牌咖名字 → 頭像，牌桌、選人名單用；還沒存進名單的新玩家用記住的頭像 */
  /**
   * 選人時新增的玩家選了頭像：馬上存（名單上還沒有就順便新增，開局的新玩家要到存紀錄才會進名單）；
   * 存好之前先用記住的頭像顯示
   */
  const [pendingAvatars, setPendingAvatars] = useState<ReadonlyMap<string, string>>(new Map())
  const rememberAvatar = useCallback(
    (name: string, avatar: string | null) => {
      if (!avatar || !canWrite(role)) return
      setPendingAvatars((m) => new Map(m).set(name, avatar))
      void api
        .setPlayerAvatar(groupId, name, avatar)
        .then(() => refresh())
        .catch((e) => setError(toApiError(e).message))
        .finally(() =>
          setPendingAvatars((m) => {
            const next = new Map(m)
            next.delete(name)
            return next
          }),
        )
    },
    [api, groupId, role, refresh],
  )
  const avatarMap = useMemo(() => {
    const map = new Map(pendingAvatars)
    for (const p of knownPlayers) if (p.avatar) map.set(p.name, p.avatar)
    return map
  }, [knownPlayers, pendingAvatars])

  return (
    <AvatarContext.Provider value={avatarMap}>
    <RememberAvatarContext.Provider value={rememberAvatar}>
    <div
      className="min-h-dvh bg-slate-950 text-slate-100"
      style={{ '--nav-h': '4rem' } as CSSProperties}
    >
      <header className="app-header sticky top-[env(safe-area-inset-top,0px)] z-20 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-xl items-center gap-2 px-4">
          {back && (
            <button
              type="button"
              onClick={back}
              aria-label="返回"
              className="-ml-2 flex size-10 items-center justify-center rounded-lg text-2xl text-slate-300 active:bg-slate-800"
            >
              ‹
            </button>
          )}
          <h1 className="truncate text-lg font-semibold">
            {shown.name === 'player' ? shown.player : TITLES[shown.name]}
          </h1>
          <div className="ml-auto flex items-center gap-2">
            {shown.name === 'history' && records.length > 0 && (
              <span className="text-sm text-slate-500">{records.length} 筆</span>
            )}
            <ThemePicker />
            {!canEdit && (
              <span className="rounded-full border border-slate-700 px-2.5 py-1 text-xs text-slate-400">唯讀</span>
            )}
            {account.user ? (
              <button
                type="button"
                aria-label="帳號與牌群"
                onClick={() => setMenuOpen(true)}
                className="rounded-full active:opacity-70"
              >
                <Avatar user={account.user} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSignInOpen(true)}
                className="rounded-full border border-cyan-400/40 bg-cyan-400/10 px-2.5 py-1 text-xs text-cyan-200 active:bg-cyan-400/20"
              >
                登入
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 pt-4 pb-[calc(var(--nav-h)+env(safe-area-inset-bottom,0px)+1.5rem)]">
        {error && (
          <p
            role="alert"
            className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-300"
          >
            {error}
          </p>
        )}
        {content}
      </main>

      {shown.name !== 'live' && (
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-950 pb-[env(safe-area-inset-bottom,0px)]">
        <div
          className="mx-auto grid h-[var(--nav-h)] max-w-xl"
          style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
        >
          {tabs.map((t) => (
            <button
              key={t.tab}
              type="button"
              onClick={() => go({ name: t.tab } as View)}
              aria-current={tab === t.tab ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 text-xs ${
                tab === t.tab ? 'text-cyan-300' : 'text-slate-500'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="size-6 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]"
              >
                <path d={ICON_PATHS[t.tab]} />
              </svg>
              {t.label}
            </button>
          ))}
        </div>
      </nav>
      )}
      {showLinkDialog && account.user && (
        <LinkPlayerDialog
          groupName={group.name}
          players={knownPlayers}
          accountName={userName(account.user)}
          onPick={async (name) => {
            try {
              await api.linkPlayer(groupId, name)
              return null
            } catch (e) {
              return toApiError(e).message
            }
          }}
          onSetAvatar={async (name, avatar) => {
            try {
              await api.setPlayerAvatar(groupId, name, avatar)
              return null
            } catch (e) {
              return toApiError(e).message
            }
          }}
          onDone={() => {
            closeLinkDialog()
            void refresh()
          }}
          onNotListed={dismissLink}
          onLater={closeLinkDialog}
        />
      )}
      {signInOpen && !account.user && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
          onClick={() => setSignInOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sign-in-title"
            className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="sign-in-title" className="text-lg font-semibold text-slate-100">
              登入
            </h2>
            <SignInButtons onSignIn={account.onSignIn} />
            <button
              type="button"
              onClick={() => setSignInOpen(false)}
              className="h-11 w-full rounded-xl border border-slate-700 text-slate-300 active:bg-slate-800"
            >
              取消
            </button>
          </div>
        </div>
      )}
      {menuOpen && account.user && (
        <AccountMenu
          user={account.user}
          groups={account.groups}
          currentGroupId={role ? groupId : null}
          onSwitch={(id) => {
            setMenuOpen(false)
            account.onSwitch(id)
          }}
          onCreate={() => {
            setMenuOpen(false)
            account.onCreate()
          }}
          onOpenMe={() => {
            setMenuOpen(false)
            account.onOpenMe()
          }}
          onOpenGroup={
            role
              ? () => {
                  setMenuOpen(false)
                  push({ name: 'group' })
                }
              : undefined
          }
          onInvite={
            role === 'admin'
              ? () => {
                  setMenuOpen(false)
                  push({ name: 'group', focus: 'invite' })
                }
              : undefined
          }
          onSignOut={() => {
            setMenuOpen(false)
            account.onSignOut()
          }}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </div>
    </RememberAvatarContext.Provider>
    </AvatarContext.Provider>
  )
}
