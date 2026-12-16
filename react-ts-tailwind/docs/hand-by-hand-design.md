# 逐把計台 設計

需求規格見 [mahjong-score-system.md](mahjong-score-system.md)，雲端設計見 [supabase-design.md](supabase-design.md)，參考對象見 [reference-score-king.md](reference-score-king.md)。

狀態：**規則已確認，尚未實作**。

## 目的

現在的 mjscore 只記一場打完後每個人的最終金額。這份設計新增「逐把計台」：牌局進行中每打完一把就記一次，系統自動算金額、換莊、記連莊；牌局結束時，再轉成現有格式的一筆紀錄。

## 已確認的規則

1. **台數直接填總台數**：使用者自己算好這一把的總台數（含牌型台、自摸台，以及莊家胡或莊家放槍時的莊台）。系統不提供勾選牌型。
2. **莊台只在「莊家被自摸」時自動加**：閒家自摸時，莊家要比其他兩家多付莊台，這部分由系統自動加上。其他情況（莊家胡、莊家放槍、莊家自摸）的莊台已含在使用者填的總台數裡，系統不再加。
3. **莊台採「連 N 拉 N」**：莊台 = 1 ＋ 2 × 連莊次數。例：剛坐莊 1 台；連 1 拉 1 為 3 台；連 2 拉 2 為 5 台。
4. **東錢在開局時決定要不要計入**，計入時採「每將抽 N 次、每次 X 元」，由自摸的人出，不夠的用補東補，見下方〈東錢〉。
5. **一炮多響在開局時設定**：可選「截胡（一把只有一位胡牌者）」或「允許雙響、三響」，見下方〈一炮多響〉。
6. **一桌固定 4 個座位**：可在把與把之間換人，所以整場可超過 4 人。不支援 2～3 人。
7. **結束後自動產生一筆現有格式的紀錄**：總覽、稱號、個人頁都不用改；逐把明細另外保存，可以回顧。
8. **進行中的牌局存 Supabase**：每把存檔就寫進雲端，換裝置、重新整理都不會掉；需解鎖才能記。
9. **流局時莊家連莊**：連莊次數 +1，不算錢。
10. **允許 0 台胡牌**：只收底。但莊家胡牌時仍受台數下限限制（見〈實作參考：JueSuan〉）。
11. **詐胡**：詐胡者賠另外三家，每家一份「底＋台數×每台」；閒家詐胡時，賠莊家的那份另加莊台（1 ＋ 2 × 連莊），莊家詐胡不加。不抽東；比照流局，莊家連莊。詐胡不受莊家台數下限限制。資料庫 migration `0006_live_false_win.sql`，莊台規則在 `0009_false_win_dealer_tai.sql`。
12. **罰台（喊碰不碰）**：喊碰不碰的人賠被喊碰的那家 1 台 × 每台（不加底、不加莊台、不抽東、不能補東）。罰台不算一把：不換莊、不加連莊、局數不動，逐把列表顯示「罰台」、不佔把號；成績統計多一欄「罰台」（有人被罰才顯示）。牌桌中間「流局」下方的「罰台」按鈕記一筆，點列表那筆可以修改或刪除。資料庫 migration `0011_live_penalty.sql`。
13. **一將打完的提示**：記完北風北那一把、換莊進入下一將時，跳出「第 N 將打完了」，可以「繼續打」或「結束牌局」（直接打開結束牌局）。修改、刪除前面的把不跳。

## 計算規則

每場開局時設定：

- **底**（元）：例 100
- **每台**（元）：例 20
- **起莊**：誰先坐莊
- **一炮多響**：截胡／允許多響（預設截胡）

每把的結果只有三種：

| 結果 | 要填的欄位 |
| --- | --- |
| 放槍 | 放槍者、胡牌者與各自的總台數（允許多響時可選 1～3 位胡牌者） |
| 自摸 | 胡牌者、總台數 |
| 流局 | 不用填 |
| 詐胡 | 詐胡者、要賠的台數 |

### 金額

設底為 B、每台為 T、總台數為 n、目前莊台為 D（= 1 ＋ 2 × 連莊次數）。

| 情況 | 誰付錢 | 每人付 |
| --- | --- | --- |
| 放槍 | 放槍者 | B ＋ n × T |
| 莊家自摸 | 三位閒家 | B ＋ n × T |
| 閒家自摸 | 另外兩位閒家 | B ＋ n × T |
| 閒家自摸 | 莊家 | B ＋ (n ＋ D) × T |
| 流局 | 無 | 0 |
| 詐胡 | 詐胡者，賠另外三家 | B ＋ n × T；閒家詐胡時賠莊家那份 B ＋ (n ＋ D) × T（莊家詐胡不加） |
| 罰台（喊碰不碰） | 喊碰不碰的人，賠被喊碰的那家 | 1 × T（不加底、不加莊台；不算一把） |

胡牌者收到的金額 = 所有付款加總。東錢不計入時，每一把四人金額加總一定為 0；計入時，四人加總 ＋ 這一把的東錢 = 0（見〈東錢〉）。

**例**：底 100、每台 20，莊家目前連 1（莊台 D = 3），閒家自摸、總台數 3：

- 另外兩位閒家各付 100 ＋ 3 × 20 = 160
- 莊家付 100 ＋ (3 ＋ 3) × 20 = 220
- 胡牌者收 160 ＋ 160 ＋ 220 = 540

### 換莊與連莊

- 莊家胡牌、流局或詐胡：莊家連莊，連莊次數 +1。一炮多響時，只要莊家是其中一位胡牌者，就算莊家胡牌。
- 閒家胡牌：莊位換到莊家的下家，連莊次數歸 0。

### 一炮多響

開局時設定「截胡」或「允許多響」。允許多響時：

- 只有放槍會多響；自摸一定只有一位胡牌者。
- 放槍者對每位胡牌者**各付一次**：B ＋ 該胡牌者的總台數 × T。每位胡牌者各自填台數。
- 莊家放槍時，各胡牌者填的總台數照規則 1 各自含莊台。
- 換莊照上一節：胡牌者中有莊家就連莊，沒有就換莊。
- 東錢：放槍不抽東，多響也一樣。

**例**：底 100、每台 20，放槍給兩家，A 胡 2 台、B 胡 5 台：放槍者付 A 140、付 B 200，共 340。
- 莊位繞完一圈（四個座位各當過一次莊，不算連莊），風圈前進一格：東 → 南 → 西 → 北。
- 打完北風圈即為 1 將，下一將從東風圈重新開始。

### 東錢

開局時選擇東錢方式：

| 方式 | 說明 |
| --- | --- |
| 不計入 | 和現在一樣：結算時填一個東錢金額，只做紀錄，不影響任何人的輸贏 |
| 計入 | 設定**每次 X 元、每將 N 次**。東錢從玩家的輸贏中扣，結算產生的紀錄為「東錢計入加總」（玩家合計 ＋ 東錢 = 0） |

計入時：

- **自摸抽東**：每一將中，自摸的人從收到的錢裡付 X 元東錢，直到本將收滿 N 次。放槍、流局、詐胡不抽（詐胡那把仍可補東）。
- **補東**：每記一把時，表單上都有「補東」欄位，可選一位或多位玩家並填金額（提供「＋1 次」按鈕，一次加 X 元）。誰補、補多少都由你決定，系統不自動分攤。
- **補東也算進本將已收的次數**：每補 X 元算 1 次（本將補東總額 ÷ X，無條件捨去）。本將收滿 N 次後，之後的自摸就不再抽東。
- 進行中頁面顯示「本將東錢 已收 k / N 次」，一將快打完還沒收滿時提醒要補東。
- 打不滿一將就結束時，系統不自動補，要補就在最後一把的補東欄位填。

**例**：每次 100 元、每將 3 次。東風圈有人自摸，系統從他收到的錢扣 100（已收 1/3）。一將打完只有 2 次自摸（已收 2/3），在最後一把的補東欄位點「＋1 次」讓某位玩家補 100，本將收滿 3/3。

### 將數

結算時預填每位玩家「上桌期間完成的將數」，至少 1，可手動修改後再存。換人時打不滿一將的情況很常見，所以不硬算小數，交給使用者決定。

## 資料結構

原則：**只存每一把的事實，莊家、連莊、風圈、金額都由「依序重播每一把」算出來**。這樣編輯或刪除中間任何一把，後面自動跟著重算，不會有狀態對不上的問題。

```sql
-- 進行中或已結束的逐把牌局
create table public.live_games (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid,                                        -- 預留給未來的牌群；目前一律為 null，見〈預留：多群〉
  date          date not null,
  venue         text not null,
  base_amount   integer not null check (base_amount >= 0),  -- 底
  tai_amount    integer not null check (tai_amount > 0),    -- 每台
  first_dealer  integer not null check (first_dealer between 0 and 3), -- 起莊座位
  seats         text[] not null,                             -- 開局時的四個座位（第一把開打前畫面要用）
  house_fee_mode   text not null default 'none'
                   check (house_fee_mode in ('none', 'per_jiang')), -- 東錢不計入／計入
  house_fee_amount integer check (house_fee_amount > 0),  -- 每次 X 元（計入時必填）
  house_fee_times  integer check (house_fee_times > 0),   -- 每將 N 次（計入時必填）
  allow_multi_win  boolean not null default false,        -- 允許一炮多響
  status        text not null default 'playing'
                check (status in ('playing', 'finished', 'abandoned')),
  record_id     uuid references public.records(id),          -- 結算後產生的紀錄
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

-- 每一把
create table public.live_game_hands (
  id          uuid primary key default gen_random_uuid(),
  game_id     uuid not null references public.live_games(id) on delete cascade,
  hand_no     integer not null check (hand_no > 0),
  seats       text[] not null check (array_length(seats, 1) = 4), -- 這一把四個座位的人（東南西北順序）
  result      text not null check (result in ('discard', 'self_draw', 'draw')),
  winner_seats integer[] not null default '{}',   -- 胡牌者座位；流局為空、自摸 1 位、放槍 1～3 位
  tais         integer[] not null default '{}',   -- 與 winner_seats 一一對應的總台數（皆 >= 0，允許 0 台）
  loser_seat   integer check (loser_seat between 0 and 3), -- 放槍者；自摸、流局為 null
  top_up      integer[] not null default '{0,0,0,0}'
              check (array_length(top_up, 1) = 4),     -- 各座位這一把補東的金額（元，非負）
  created_at  timestamptz not null default now(),
  unique (game_id, hand_no)
);
```

- 每一把都存四個座位的人名，換人只要從下一把開始改名字，不需要另外記「換人事件」。
- 欄位組合的規則在資料庫用 check 與 RPC 驗證：`winner_seats` 與 `tais` 長度相同、胡牌者不重複；放槍要有放槍者且不在胡牌者之中；牌局設定截胡時放槍只能有 1 位胡牌者；自摸恰好 1 位；流局兩個陣列都為空。
- RLS 與現有資料表一樣：anon 只能讀，寫入都經過要密碼的 RPC。

### 預留：多群

未來會有多個牌群（每群資料分開，需搭配帳號登入），但這次不做。為了之後整合省事，先在 `live_games` 預留 `group_id`：

- 型別為 `uuid`、可為 null，**先不加外鍵**（`groups` 資料表還不存在）。
- 目前所有 RPC 都寫入 null、讀取時也不篩選；前端不顯示。
- `live_game_hands` 透過 `game_id` 跟著牌局歸屬，不另外加。
- 之後做牌群時：建 `groups` 資料表、把 null 改成預設群、補上外鍵與 RLS。現有的 `records`、`known_players`、`venues` 屆時一起加 `group_id`。

```ts
type HandResult = 'discard' | 'self_draw' | 'draw'

type LiveHand = {
  id: string
  handNo: number
  seats: [string, string, string, string]
  result: HandResult
  wins: { seat: number; tai: number }[] // 流局為空、自摸 1 筆、放槍 1～3 筆
  loserSeat?: number
  topUp: [number, number, number, number] // 補東金額
}

// 重播後算出的每把狀態（不存資料庫）
type ReplayedHand = LiveHand & {
  dealerSeat: number
  streak: number          // 連莊次數
  wind: 'E' | 'S' | 'W' | 'N'
  jiang: number           // 第幾將
  amounts: [number, number, number, number] // 各座位這一把的輸贏（已扣自摸抽東與補東）
  houseFee: number        // 這一把收到的東錢（自摸抽東 ＋ 補東）
  houseFeeCount: number   // 本將到這一把為止已收幾次
}
```

## 資料庫函式（RPC）

| 函式 | 用途 |
| --- | --- |
| `start_live_game(password, date, venue, base, tai, first_dealer, seats, house_fee_mode, house_fee_amount, house_fee_times, allow_multi_win)` | 開一場牌局 |
| `save_hand(password, game_id, hand_no, seats, result, winner_seats, tais, loser, top_up)` | 新增或修改某一把 |
| `delete_hand(password, game_id, hand_no)` | 刪除某一把，後面的把號往前補 |
| `finish_live_game(password, game_id, house_fee, rounds)` | 重播算出每人總金額，呼叫現有 `save_record` 的同一套驗證寫入一筆紀錄，並把牌局標為 finished。東錢計入時 `house_fee` 由重播算出，傳入的值忽略；不計入時用傳入的值 |
| `abandon_live_game(password, game_id)` | 放棄這場（軟刪除） |

金額計算在前端（即時預覽）和資料庫（結算）各寫一份，用同一組測試案例確認兩邊算出一樣的結果：`supabase/tests/liveGames.test.ts`，執行 `pnpm test:db`（用 PGlite 在本機載入全部 migration，不會碰到真的 Supabase）。改其中一邊的規則時，一定要跑這個測試。

實作見 `supabase/migrations/0005_live_games.sql`，補充：

- 重播在 `private.replay_live_game`（anon 不能直接呼叫）。`save_hand`、`delete_hand` 寫入後都會整場重播一次並回傳結果；任何一把因此變得不合法（例如改了前面一把，後面莊家胡牌的台數就不夠），就 raise 並整筆回滾，資料不會變。
- 錯誤訊息格式為 `invalid_hand: 第 N 把：…`，內容與前端 `validateHand` 相同。
- `finish_live_game` 直接呼叫 `save_record` 寫入紀錄，所以人數、名字、將數、加總為 0 的檢查和一般新增紀錄完全一樣，牌咖與場地名單也會一起更新。
- 寫入時用 `select … for update` 鎖住牌局，避免兩台裝置同時記同一把。

## 畫面

| 頁面 | 內容 |
| --- | --- |
| 開局 | 兩步（版面參考麻將計分王）：① 規則：日期、場地、底、每台、東錢方式（不計入／計入：每次 X 元、每將 N 次）、一炮多響（截胡／允許多響）；② 十字牌桌：點空位從牌咖名單選人或新增，「調整位置」可設為莊家、交換座位、更換玩家，四位坐滿才「開始牌局」（這時才寫入資料庫） |
| 牌桌 | 座位 0～3 依逆時針排列：畫面上、左、下、右（「旋轉視角」只改畫面）。門風跟著莊家走：莊家是東，逆時針依序南、西、北。中間是圈風與「流局」，左下切換顯示累計／上一把，右下是東錢累計；上方工具列：復原操作（刪最後一把）、調整位置、旋轉視角、統計/結算 |
| 牌局進行中 | 上方：目前風圈、第幾將、莊家與連莊（例「第 1 將 東三連一｜莊：小明」）、四人目前累計輸贏、本將東錢已收 k / N 次；記一把：點牌桌上胡牌（或詐胡）的人，打開「計算分數」：胡牌玩家（允許多響時可「＋雙響」「＋三響」）、胡牌方式（胡牌／自摸／詐胡）、放槍人、台數（－／＋，莊家預設帶入含莊台的最少台數）、本將東錢已累積 k / N 次與補東、算式（例「每家付 底 100 ＋ 台 40（莊家另加莊 20）＝ 140」）與每人金額，按確定存檔；沒人胡按牌桌中間「流局」；下方：逐把列表，點開用同一個對話框修改或刪除 |
| 牌局分頁 | 牌局畫面下方換成自己的分頁列（原本的總覽／新增紀錄／歷史紀錄／名單在牌局裡不顯示，按左上返回才出去）：「牌桌」十字牌桌、工具列與每個座位的累計輸贏和摸／胡／槍次數；「逐把紀錄」每一把的列表，點一把可修改；「本場統計」成績統計、結算、規則摘要，以及「結束牌局…」與「放棄這場牌局」 |
| 換人 | 「調整位置」裡交換座位或更換玩家，從下一把生效；開打後莊家依規則輪替，不能手動設為莊家 |
| 本場結果 | 工具列「統計/結算」打開，隨時可看（記過至少一把）。分頁「成績統計」：依輸贏排名（同分同名次），每人把數、自摸、胡牌、放槍（有詐胡才顯示詐胡），每項最多的人標顏色；分頁「結算」：誰付誰多少，欠最多的先付給收最多的，筆數少；東錢計入時東錢也算一個收款者 |
| 結算 | 本場結果的「結束牌局…」：每人總輸贏、預填將數（可改）、東錢（計入時顯示總共收了多少；不計入時手動填，只記錄），存成紀錄後跳到該筆明細，牌局不再出現在總覽 |
| 放棄 | 「本場統計」分頁最下方「放棄這場牌局」（解鎖才有），確認後軟刪除（`abandon_live_game`），已記的把一起消失，不產生紀錄，回總覽 |
| 紀錄明細 | 由逐把牌局產生的紀錄（`live_games.record_id`），多一個「逐把明細」區塊，分頁：逐把（唯讀，不能從這裡改）、成績統計、結算。唯讀也看得到。紀錄在結算後被手動改過時（分數和逐把算的不同）顯示提示。手動新增的紀錄和讀不到牌局時都不顯示 |

入口在「新增紀錄」頁（要解鎖）：

- 上方二選一「只記結果」／「逐把計台」，預設只記結果，下面就是原本的表單，完全不變。選逐把計台才出現開局設定。兩個表單都保留在畫面上，切來切去不會清掉已填的內容。
- 開局後返回回到新增紀錄頁，預設又是只記結果。
- 有進行中的牌局時，新增紀錄頁和總覽上方都顯示「牌局進行中」卡片，點了進入牌局。總覽的卡片唯讀也看得到（唯讀只能看，不能記）。
- 逐把牌局讀取失敗時，總覽和其他頁面照常載入。

## 不在這次範圍

- 勾選牌型自動算台數
- 2～3 人麻將
- 即時同步（旁觀的人要重新整理才看到最新一把）
- 帳號、牌群（只預留 `group_id` 欄位，見〈預留：多群〉）

## 實作參考：JueSuan

計分邏輯沿用你的 JueSuan 專案（`C:\Users\penny.chen\JueSuan`，規則見其 `docs/scoring-rules.md`，程式在 `frontend/src/modules/scoring/`），再加上東錢、一炮多響、換人、多將。

### 兩邊已經一致的規則

| 規則 | JueSuan 出處 |
| --- | --- |
| 每筆付款 = 底 ＋ 台數 × 每台 | `scoreRound.ts` 的 `calculateAmount` |
| 只有閒家自摸時，莊家那筆多付 2 × 連莊 ＋ 1 台 | `scoreRound.ts` 的 `calculateStreakBonusTai` |
| 莊家胡牌連莊；閒家胡牌換給下一個座位、連莊歸 0 | `applyRound.ts` 的 `getDealerUpdate`、`getNextDealer` |
| 局數 東起 → 東二 → 東三 → 東底 → 南起 … → 北底，只有換莊時前進 | `windRound.ts` |
| 結算以交易明細（付款者、收款者、金額、原因）表示，玩家輸贏由明細加總 | `types.ts` 的 `ScoreTransaction` |

### 從 JueSuan 多拿進來的規則

- **莊家胡牌的台數下限**：莊家胡牌（自摸或放槍胡）時，填的總台數要含莊台，所以不得小於 2 × 連莊 ＋ 1，否則不能存（JueSuan `applyRound.ts` 的 `validateDealerMinimumTai`）。一炮多響時，對其中是莊家的那位胡牌者檢查。
- **局數顯示**：「東三」、「東三連一」，取代原本的「東風 第 1 將｜莊：小明 連 1 拉 1」中的風圈寫法。

### mjscore 要改或新增的部分

| 項目 | JueSuan | mjscore |
| --- | --- | --- |
| 狀態怎麼來 | 每局套用一次（`applyRound`），存整個 `GameState`；只能復原最後一局 | 只存每把的事實，每次從頭重播；可以修改或刪除中間任何一把。重播就是依序呼叫改寫後的單把計分 |
| 玩家 | 開局固定四人，`Player` 綁座位 | 每把各自記四個座位的人名，可以換人；輸贏依人名彙總 |
| 北底之後 | 牌局結束 | 進入下一將，從東起重新開始 |
| 一炮多響 | 不支援 | 依開局設定，放槍可有 1～3 位胡牌者，各自一筆交易 |
| 東錢 | 沒有 | 交易的收款方可以是「東」（不屬於任何玩家）；原因分「自摸抽東」與「補東」 |
| 流局 | `rules.draw.dealerContinues` 可設定 | 固定連莊 |
| 規則設定 | 底可停用、放槍可設多家付等 | 不需要，固定為上面的規則 |

## 實作步驟

1. `src/lib/handReplay.ts`：從 JueSuan 的 `scoreRound.ts`、`applyRound.ts`、`windRound.ts` 移植單把計分與換莊、局數，改成重播；加上一炮多響、東錢、換人、多將。測試從 JueSuan 對應的 `*.test.ts` 移植案例，再補新規則的案例，先把規則釘死。
2. migration `0005_live_games.sql`：資料表、RLS、RPC；在 PGlite 模擬環境驗證，並和前端用同一組案例比對金額。
3. 開局、進行中、結算三個畫面。
4. 紀錄明細加上逐把明細。
5. 瀏覽器測試（假的 Supabase）：開局、放槍／自摸／流局、閒家自摸時莊家多付莊台、連莊與換莊、雙響／三響（含莊家是其中一位胡牌者時連莊）、截胡設定下不能選多位胡牌者、換人、自摸抽東收滿 N 次後不再抽、補東、修改中間某一把後重算、結算產生紀錄（東錢計入時加總平衡）。
