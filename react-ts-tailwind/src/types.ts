export type PlayerResult = {
  id: string
  name: string
  /** 最終金額（元），所有玩家加總必須為 0 */
  score: number
  /** 打幾將 */
  rounds: number
}

export type GameRecord = {
  id: string
  /** YYYY-MM-DD */
  date: string
  players: PlayerResult[]
  /** 在哪裡打，未指定為 undefined */
  venue?: string
  /** 東錢（元），整筆一個數字，不計入勝負 */
  houseFee?: number
  /** 東錢是否算進「加總為 0」：true 時玩家金額 + 東錢 = 0。舊資料沒有此欄位視為 false */
  houseFeeInTotal?: boolean
  createdAt: string
  updatedAt: string
  /** 記錄者（帳號 id）；舊資料沒有 */
  createdBy?: string | null
  /** 所屬牌群（跨牌群讀取時才有） */
  groupId?: string
}

/** 新增或編輯時送出的內容 */
export type GameRecordInput = Pick<
  GameRecord,
  'date' | 'venue' | 'players' | 'houseFee' | 'houseFeeInTotal'
>

export type RankedPlayerResult = PlayerResult & {
  rank: number
  isTied: boolean
}

/** 牌咖名單 */
export type KnownPlayer = {
  name: string
  /** 最近一次出現在紀錄中的時間；手動新增、還沒上過桌為 null */
  lastPlayedAt: string | null
  /** 連結的帳號（「這是我」）；沒連結為 null */
  userId?: string | null
  /** 頭像代號（見 lib/avatars.ts）；沒選為 null */
  avatar?: string | null
}

/**
 * 逐把計台：一把的結果；false_win = 詐胡（詐胡者賠三家）；
 * penalty = 罰台（喊碰不碰：loserSeat 賠被喊碰的 wins[0] 台數 × 每台，不算一把、不換莊）
 */
export type HandResultType = 'discard' | 'self_draw' | 'draw' | 'false_win' | 'penalty'

/** 逐把計台：一位胡牌者 */
export type HandWin = {
  /** 座位 0～3（東南西北） */
  seat: number
  /** 總台數，可為 0 */
  tai: number
}

/** 逐把計台：一把的事實（只存這些，其他由重播算出） */
export type LiveHand = {
  /** 這一把四個座位的人，依逆時針排列 */
  seats: [string, string, string, string]
  result: HandResultType
  /** 流局為空、自摸 1 位、放槍 1～3 位；詐胡 1 位（詐胡者與要賠的台數）；罰台 1 位（被喊碰的人與罰的台數） */
  wins: HandWin[]
  /** 放槍者座位；罰台時是被罰的人；自摸、流局、詐胡為 undefined */
  loserSeat?: number
  /** 各座位這一把補東的金額（元） */
  topUp: [number, number, number, number]
}

export type HouseFeeSetting =
  | { mode: 'none' }
  /** 每將抽 times 次、每次 amount 元，由自摸的人出，不足用補東 */
  | { mode: 'per_jiang'; amount: number; times: number }

/** 逐把計台：開局設定 */
export type LiveGameSettings = {
  /** 底（元） */
  baseAmount: number
  /** 每台（元） */
  taiAmount: number
  /** 起莊座位 0～3 */
  firstDealer: number
  houseFee: HouseFeeSetting
  /** 允許一炮多響 */
  allowMultiWin: boolean
}

/** 逐把計台：一場牌局 */
export type LiveGame = {
  id: string
  /** YYYY-MM-DD */
  date: string
  venue: string
  settings: LiveGameSettings
  /** 開局時的四個座位（東南西北） */
  seats: [string, string, string, string]
  status: 'playing' | 'finished' | 'abandoned'
  /** 依把號排序 */
  hands: LiveHand[]
  createdAt: string
  updatedAt: string
  /** 記錄者（帳號 id）；舊資料沒有 */
  createdBy?: string | null
}

/** 開局時送出的內容 */
export type LiveGameInput = Pick<LiveGame, 'date' | 'venue' | 'settings' | 'seats'>

/** 場地名單 */
export type Venue = {
  name: string
  /** 最近一次被紀錄使用的時間；還沒用過為 null */
  lastUsedAt: string | null
}
