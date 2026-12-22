# 麻將記分系統 開發 Task List

需求規格見 [mahjong-score-system.md](mahjong-score-system.md)。

狀態：`[ ]` 未開始 · `[x]` 完成

## 0. 專案設定

- [x] 0.1 移除 Vite 範本內容（範例 App、`App.css`、`assets/`）
- [x] 0.2 頁面標題改為「麻將記分」，`lang` 改為 `zh-Hant`
- [x] 0.3 全域深色主題（`color-scheme: dark`、深色背景）
- [x] 0.4 手機 viewport 設定，含 safe-area

## 1. 型別與工具函式

- [x] 1.1 型別定義 `src/types.ts`：`PlayerResult`、`GameRecord`、`RankedPlayerResult`、`KnownPlayer`
- [x] 1.2 排名計算 `src/lib/ranking.ts`：依分數高到低、同分同名次、下一名跳號
- [x] 1.3 驗證 `src/lib/validation.ts`
  - [x] 人數 ≥ 4
  - [x] 名字必填、同筆不可重複
  - [x] 分數為整數（可負）
  - [x] 將數為正整數
  - [x] 東錢為非負整數（選填）
  - [x] 加總必須為 0，回傳差額
  - [x] 東錢計入加總時，玩家金額 + 東錢 = 0
- [x] 1.4 金額格式 `src/lib/format.ts`：正負號、不加千分位（`+1200`、`-800`、`0`）
- [x] 1.5 localStorage 存取 `src/lib/storage.ts`
  - [x] `mjscore.records`：讀取、新增、更新、刪除紀錄
  - [x] `mjscore.players`：讀取、存檔時合併名字並更新 `lastPlayedAt`、刪除單一名字
  - [x] 讀取失敗或資料損壞時回傳空值，不讓頁面壞掉

## 2. 新增紀錄頁

- [x] 2.1 日期欄位，預設今天
- [x] 2.2 玩家列：名字／分數／將數，預設 4 列
- [x] 2.3 新增玩家列、移除玩家列（少於 4 列時不可移除）
- [x] 2.4 數字輸入框：大尺寸、手機數字鍵盤，用 ± 按鈕切換負號（手機數字鍵盤多半沒有負號）
- [x] 2.5 東錢欄位
- [x] 2.5a 「東錢計入加總」開關，預設關閉
- [x] 2.6 即時顯示分數總和，不為 0 時明顯提示差額
- [x] 2.7 即時排名預覽，正分綠、負分紅
- [x] 2.8 欄位錯誤提示
- [x] 2.9 存檔：驗證通過才會存檔（未通過時按鈕變灰，按下會列出所有錯誤），存檔後到該筆明細

## 3. 常用玩家

- [x] 3.1 名字欄位聚焦時顯示常用玩家，點一下帶入
- [x] 3.2 依 `lastPlayedAt` 排序，最近的排前面
- [x] 3.3 本筆已選過的名字不再顯示
- [x] 3.4 輸入文字時即時篩選
- [x] 3.5 常用玩家管理：可刪除單一名字

## 4. 歷史紀錄頁

- [x] 4.1 卡片列表，依日期新到舊（同日期依建立時間）
- [x] 4.2 卡片內容：日期、第一名與金額、所有玩家名次／金額／將數、東錢（有填才顯示）
- [x] 4.3 沒有紀錄時顯示空狀態
- [x] 4.4 點卡片進入明細

## 5. 紀錄明細與刪除

- [x] 5.1 明細頁：完整排名結果、東錢（含是否計入加總）、建立／修改時間
- [x] 5.1a 總將數 = 玩家將數的最大值
- [x] 5.2 刪除按鈕，需二次確認

## 6. 編輯紀錄

- [x] 6.1 從明細進入編輯，重用新增表單並帶入既有資料
- [x] 6.2 可修改所有欄位、增減人數，驗證規則同新增
- [x] 6.3 存檔後更新 `updatedAt`，`createdAt` 不變
- [x] 6.4 取消編輯回到明細，資料不變

## 7. 導覽

- [x] 7.1 底部導覽列：總覽／新增紀錄／歷史紀錄／名單（唯讀：總覽／歷史紀錄／名單／解鎖）
- [x] 7.2 用 React state 切換頁面（不引入 router）

## 8. 驗證

- [x] 8.1 `pnpm build` 通過（含型別檢查）
- [x] 8.2 `pnpm lint` 通過
- [x] 8.3 排名、驗證、格式、儲存函式的單元測試（`pnpm test`，Vitest）
- [x] 8.4 瀏覽器驗證（手機寬度，`pnpm test:e2e`，Playwright + 系統內建 Edge）
  - [x] 新增一筆超過 4 人的紀錄
  - [x] 總和不為 0 時無法存檔
  - [x] 東錢計入加總時的平衡檢查，編輯時保留設定
  - [x] 總將數為最高將數
  - [x] 常用玩家可點選帶入
  - [x] 編輯後資料正確
  - [x] 刪除需確認
  - [x] 重新整理後歷史紀錄仍在
  - [x] 取消編輯不變動資料
  - [x] 頁面沒有橫向捲動

## 9. 雲端儲存（Supabase）

設計見 [supabase-design.md](supabase-design.md)。

### 9.1 資料庫

- [x] 9.1.1 建立 Supabase 專案
- [x] 9.1.2 migration SQL（`supabase/migrations/0001_init.sql`）：`records`、`record_players`、`known_players`、`private.settings`
- [x] 9.1.3 RLS：anon 只能讀，不能直接寫
- [x] 9.1.4 RPC：`verify_edit_password`、`save_record`、`delete_record`、`forget_player`、`change_edit_password`
- [x] 9.1.5 `save_record` 在資料庫端驗證規則（人數、名字不重複、將數、加總為 0）
- [x] 9.1.6 依 IP 限制密碼失敗次數
- [x] 9.1.7 設定密碼的 SQL（`supabase/set-password.sql`）
- [x] 9.1.8 在 Supabase SQL Editor 執行 `0001_init.sql`
- [x] 9.1.9 在 Supabase SQL Editor 執行 `set-password.sql` 設定密碼

### 9.2 前端

- [x] 9.2.1 安裝 `@supabase/supabase-js`，`.env.local` 放連線設定（範本 `.env.example`）
- [x] 9.2.2 資料存取改為 `src/lib/api.ts` 呼叫 Supabase，移除 localStorage 存取
- [x] 9.2.3 載入中、網路錯誤（可重試）的畫面；切回分頁時自動重新載入
- [x] 9.2.4 唯讀模式：隱藏新增、編輯、刪除；導覽列顯示「解鎖」，標題列顯示「唯讀」
- [x] 9.2.5 解鎖畫面：輸入密碼、密碼錯誤提示、記住此裝置
- [x] 9.2.6 鎖定此裝置：原本在設定頁，現改為標題列「已解鎖」按鈕，確認後鎖定
- [x] 9.2.7 密碼失效（啟動時或寫入時）→ 自動回到唯讀並提示
- [x] ~~9.2.8 設定頁的「更改編輯密碼」~~（已移除；要改密碼用 `supabase/set-password.sql`）
- [x] ~~9.2.9 設定頁的「匯入本機紀錄」~~（舊資料只是測試資料，已移除此功能）

### 9.3 驗證

- [x] 9.3.1 單元測試：`api.ts` 用模擬的 Supabase client 測試
- [x] 9.3.2 瀏覽器測試改用假的 Supabase（`e2e/fakeSupabase.ts`），不會碰到真實資料庫
- [x] 9.3.3 瀏覽器測試：唯讀看不到編輯按鈕、密碼錯誤、解鎖後可新增／編輯／刪除、鎖定後恢復唯讀、改密碼
- [x] 9.3.4 兩台裝置看到同一份資料（假的 Supabase）
- [x] 9.3.0 migration 先在 PGlite 模擬環境跑過（38 項檢查：規則、權限、密碼、失敗次數限制）
- [x] 9.3.5 對真實 Supabase 驗證：可讀；直接新增／修改／刪除被拒；讀不到 private schema；密碼錯誤或不帶密碼寫入被拒；沒有沿用範本密碼
- [ ] 9.3.6 對真實 Supabase 實際新增、編輯、刪除一筆（需要你用密碼在畫面上操作）

## 10. 部署

- [x] 10.1 選擇平台：Vercel（Root Directory 設為 `react-ts-tailwind`）
- [ ] 10.2 設定環境變數並部署
- [ ] 10.3 手機實機測試

## 11. 牌咖與場地

- [x] 11.1 migration `0002_venues_and_players.sql`：`venues` 資料表、`records.venue`、牌咖可手動新增
- [x] 11.2 RPC：`add_player`、`add_venue`、`forget_venue`；`save_record` 加上 `p_venue`
- [x] 11.3 migration 在 PGlite 模擬環境驗證（0001 → 0002 升級、舊資料保留、權限、名稱規則）
- [x] 11.4 在 Supabase SQL Editor 執行 `0002_venues_and_players.sql`
- [x] 11.5 「名單」頁：牌咖／場地分頁，新增、刪除；唯讀只能看
- [x] 11.6 新增紀錄：場地欄位與場地快選，預設帶入最近用過的場地，可清除
- [x] 11.7 紀錄卡片與明細顯示場地
- [x] 11.8 名字與場地最多 30 字，前端與資料庫一致
- [x] 11.9 單元測試與瀏覽器測試（新增牌咖／場地、點選場地、預設場地、輸入新場地、清除場地、刪除場地不影響紀錄）
- [x] 11.10 對真實 Supabase 驗證權限：直接新增場地、直接改紀錄被拒；錯密碼呼叫 `add_venue` 被拒；舊版 `save_record` 已移除

## 12. 總覽

- [x] 12.1 一進來就是總覽頁（唯讀與解鎖都是），底部導覽第一個為「總覽」
- [x] 12.2 摘要：總場數、總將數、最近一場
- [x] 12.3 戰績排行：依總分排名（同分同名次），顯示總分、場數、總將數、勝率（贏錢場數／出場場數）、每將平均
- [x] 12.4 牌咖、場地以卡片＋標籤顯示，標籤上標出場數
- [x] 12.5 密碼失效時在總覽上方顯示提示，點了進解鎖頁
- [x] 12.6 單元測試（`src/lib/stats.ts`）與瀏覽器測試
- [x] 12.7 戰績排行顯示連勝／連敗標籤（🔥 N 連勝、❄️ N 連敗）：從最近一場往回數，2 場以上才顯示，打平中斷
- [x] 12.8 稱號標籤 15 種（`src/lib/titles.ts`）：排行類、紀錄保持類、風格類、新手／好久不見、場地地頭蛇（原本的最長連勝／連敗稱號已移除，名字旁的目前連勝／連敗標籤就夠了）
- [x] 12.9 「稱號說明」可展開，列出每個稱號的條件
- [x] 12.10 稱號規則單元測試（含不該頒的情況）與瀏覽器測試
- [x] 12.11 每人最多顯示 4 個稱號，其他收成「+N」可展開／收合；顯示順序：金色榮譽類 → 綠／紅 → 灰色中性類

## 13. 調整

- [x] 13.1 移除更改密碼畫面與「設定」分頁；鎖定改到標題列「已解鎖」按鈕（需確認）
- [x] 13.2 場地改為必填：前端驗證、資料庫 `0003_venue_required.sql`（已在 PGlite 驗證：舊的無場地紀錄保留，編輯時需補上）
- [x] 13.3 在 Supabase SQL Editor 執行 `0003_venue_required.sql`

## 14. 牌咖個人頁

- [x] 14.1 計算（`src/lib/profile.ts`）：每場名次與累計、名次分布、平均名次、對戰（同一場金額高者勝）、剋星／提款機、場地表現、主場／客場魔咒、每月表現
- [x] 14.2 戰績排行顯示 😈 剋星、🏧 提款機（同桌至少 3 場，淨勝場最差／最好，取一位）
- [x] 14.3 個人頁 A 頁首（名次、總分、連勝、剋星／提款機、全部稱號）
- [x] 14.4 B 數據格：場數、總將數、勝率、每將、平均名次、冠軍、單場最高／最低
- [x] 14.5 C 名次分布橫條
- [x] 14.6 D 累計輸贏走勢圖（SVG，按住或滑過看每一場；讀數固定在圖上方不蓋線）
- [x] 14.7 E 最近 10 場，點了進紀錄明細
- [x] 14.8 F 對戰分析表，點對手進對手的個人頁
- [x] 14.9 G 場地表現、🏠 主場／👻 客場魔咒（場地至少 2 場）
- [x] 14.10 H 每月表現（以零為中心的長條，贏右輸左，數字帶正負號）
- [x] 14.11 入口：戰績排行點名字、總覽牌咖標籤、名單頁牌咖名字（沒上過桌的不能點）
- [x] 14.12 返回鍵改為頁面堆疊：從哪裡進來就回哪裡
- [x] 14.13 圖表顏色經色盲檢查：贏／輸用 green-400／red-400，並一定搭配正負號與零線位置
- [x] 14.14 單元測試與瀏覽器測試

## 15. 牌咖改名

- [x] 15.1 migration `0004_rename_player.sql`：`rename_player` 更新所有紀錄與名單；新名字已存在時合併，同一筆有兩人時回傳 `name_conflict`
- [x] 15.2 「名單」頁牌咖列「改名」按鈕與對話框，合併時提示
- [x] 15.3 migration 在 PGlite 模擬環境驗證（改名、合併、衝突、錯密碼、空名字）
- [x] 15.4 在 Supabase SQL Editor 執行 `0004_rename_player.sql`
- [x] 15.5 瀏覽器測試（改名、合併、衝突）

## 16. 底色主題

- [x] 16.1 頁首調色盤按鈕，選單可選「深色」（預設）／「淺藍」／「薰衣草」（#E3C8FF）／「薄荷」（#D0EAEA），每台裝置各自記住（localStorage `mjscore.theme`）
- [x] 16.2 淺色主題以 `html[data-theme]` 覆寫 Tailwind 顏色變數，元件 class 不變，深色版不受影響
- [x] 16.3 `index.html` 內嵌 script 在畫面出來前套用，避免閃一下深色；網址列顏色跟著換
- [x] 16.4 圖表與名次徽章改用 CSS 變數（徽章金銀銅不隨主題變）
- [x] 16.5 瀏覽器測試（切換、重新整理後記住、換回深色）

## 17. 逐把計台

設計見 [hand-by-hand-design.md](hand-by-hand-design.md)。

- [x] 17.1 重播計算 `src/lib/handReplay.ts`（移植自 JueSuan 的 `scoreRound`／`applyRound`／`windRound`）：換莊、連莊（連 N 拉 N）、風圈、將數、金額（閒家自摸時莊家多付莊台）、一炮多響、東錢（自摸抽東、補東、本將收滿 N 次）與單元測試
- [x] 17.2 migration `0005_live_games.sql`：`live_games`（含預留的 `group_id`，先不加外鍵）、`live_game_hands`、RLS、RPC（`start_live_game`、`save_hand`、`delete_hand`、`finish_live_game`、`abandon_live_game`）
- [x] 17.3 migration 在 PGlite 模擬環境驗證，並和 `handReplay.ts` 用同一組案例比對金額：`supabase/tests/liveGames.test.ts`（`pnpm test:db`），20 個固定案例＋修改／刪除＋60 場隨機牌局（新增、修改、刪除、結算），每一步比對每人輸贏、預填將數、東錢、下一把狀態與錯誤訊息；故意改錯莊家加成時會失敗
- [x] 17.4 在 Supabase SQL Editor 執行 `0005_live_games.sql`
- [x] 17.5 開局畫面：日期、場地、底、每台、四座位、起莊、東錢方式、一炮多響
- [x] 17.6 進行中畫面：風圈／將／莊家連莊、累計輸贏、本將東錢 k / N、記一把（含補東）、逐把列表可修改刪除、換人
- [x] 17.6a 計算分數對話框（仿麻將計分王：點人開啟、雙響、胡牌／自摸／詐胡、台數 －／＋、算式與每人金額）；加入詐胡（賠三家）與 migration `0006_live_false_win.sql`
- [x] 17.6b 在 Supabase SQL Editor 執行 `0006_live_false_win.sql`
- [x] 17.7 結算畫面：本場結果（成績統計、誰付誰）、結束牌局（總輸贏、預填將數、東錢），產生紀錄
- [x] 17.8 新增紀錄頁上方二選一「只記結果」（預設，原本的表單）／「逐把計台」（開局）；「牌局進行中」卡片顯示在新增紀錄頁與總覽
- [x] 17.9 紀錄明細顯示逐把明細（逐把、成績統計、結算；紀錄事後改過會提示）
- [x] 17.10 瀏覽器測試（假的 Supabase）：`e2e/live.spec.ts` 19 個，涵蓋設計文件列的情境，另加詐胡、一將打完進第 2 將、存檔失敗；存檔失敗的訊息改成在對話框裡也顯示
- [x] 17.11 進行中畫面下方「放棄這場牌局」：確認後呼叫 `abandon_live_game`（軟刪除），不產生紀錄，回總覽
- [x] 17.12 牌局畫面下方改成自己的分頁列：牌桌／逐把紀錄／本場統計；座位顯示摸／胡／槍次數

## 18. 牌群與登入

設計見 [groups-design.md](groups-design.md)。

- [x] 18.1 Google 登入設定（要你操作）：Google Cloud OAuth 用戶端、Supabase 開啟 Google、允許的網址；本機「名單」頁最下方的登入測試（只在開發時顯示）登入成功
- [x] 18.2 migration `0007_groups.sql`：`groups`、`group_members`、`group_invites`（開 RLS、先不開放讀寫）；`records`、`known_players`、`venues`、`live_games` 加 `group_id`（暫時預設樹兔姆聯盟，舊 RPC 照常）、`records`、`live_games` 加 `created_by`；產生 30 天管理員邀請。PGlite 測試 `supabase/tests/groups.test.ts`（測試共用的模擬資料庫移到 `supabase/tests/db.ts`）
- [x] 18.2a 在 Supabase SQL Editor 執行 `0007_groups.sql`（紀錄 80 筆含已刪除、牌咖 57、場地 3、逐把牌局 1），管理員邀請已產生（30 天）
- [x] 18.3 migration `0008_group_permissions.sql`（**先不執行**，等 18.4～18.7 完成）：RLS 改成成員或看板字串（`x-share-token`）才能讀；寫入 RPC 拿掉密碼、改依登入與角色（一般成員只能改刪自己記的、放棄限開局的人）；牌群、成員、邀請、看板連結 RPC；`known_players`、`venues` 主鍵改成 `(group_id, name)`、拿掉 `group_id` 預設值；刪掉編輯密碼。PGlite 測試 `supabase/tests/permissions.test.ts`（26 個），`liveGames.test.ts` 改成用登入身分呼叫
- [x] 18.4 前端登入、牌群切換、建立牌群、網址路徑（`/g/`、`/s/`、`/join/`）：拿掉編輯密碼與解鎖頁；頁首頭像打開「帳號與牌群」（切換、建立、登出），看板連結顯示「登入」；唯讀成員與看板只能看；`vercel.json` 讓這些網址都回到 index.html。假的 Supabase 改成模擬 Google 登入、牌群、角色與看板字串，瀏覽器測試改成登入身分（新增登入、看板、邀請、建立牌群、角色測試）
- [x] 18.5 成員頁：邀請（選角色）、改角色、移除、退出；牌群設定（名稱、看板連結）。從頭像選單的「牌群成員與設定」進入；所有成員看得到名單、可以退出，email、改角色、移除、邀請、改名、看板連結只有管理員；把自己降級、移除、作廢、關閉或重新產生看板連結前都會確認
- [x] 18.6 依角色與記錄者顯示或隱藏編輯、刪除、記帳按鈕；紀錄明細顯示記錄者。一般成員只看得到自己記的紀錄的編輯、刪除（別人記的顯示說明），放棄牌局限開局的人與管理員，名單的新增、改名、刪除只有管理員；明細顯示「記錄者：名字」（舊資料顯示沒有記錄者，看板連結不顯示）
- [x] 18.7 瀏覽器測試（假的 Supabase 模擬登入與角色）：登入、看板、邀請、建立牌群、成員頁、依角色隱藏按鈕之外，補上使用中被改成唯讀或移出牌群（寫入被擋下後重新讀取角色）、唯讀成員看牌局、管理員結束一般成員的牌局（紀錄算開局的人）、上一頁回到前一個牌群、邀請打開後被作廢
- [x] 18.7a 閒家詐胡賠莊家那份另加莊台（莊家詐胡不加）：`handReplay.ts`、計算分數對話框算式、migration `0009_false_win_dealer_tai.sql`；`0008` 補上明確的讀取授權（新的 Supabase 專案不會自動授權）
- [x] 18.7b 牌咖連結帳號與跨牌群個人戰績（設計 `docs/personal-stats-design.md`）：migration `0010_player_links.sql`（PGlite 測試 `supabase/tests/playerLinks.test.ts`）、名單「這是我」、成員頁改對應的牌咖、`/me` 我的戰績（總覽、走勢、日曆、最近牌局、詳細數據）
- [x] 18.7c 罰台（喊碰不碰）：賠被喊碰的那家 1 台、不算一把；牌桌「罰台」按鈕與對話框、逐把列表、成績統計；migration `0011_live_penalty.sql`
- [x] 18.7d 逐把計台：一將打完的提示；頭像選單「邀請朋友」；總覽戰績排行加賽季（一年一季，預設本賽季，可選往年或全部）
- [x] 18.8 上線（2026-12-17 完成）：部署新前端的同時在 Supabase 依序執行 `0008_group_permissions.sql`、`0009_false_win_dealer_tai.sql`、`0010_player_links.sql`、`0011_live_penalty.sql`（分開執行），你用管理員邀請加入樹兔姆聯盟；`supabase/set-password.sql` 不再需要。Supabase → Authentication → URL Configuration 的 Redirect URLs 要加正式網址的 `https://<網域>/**`（登入後會回到 `/join/…`、`/g/…`）

## 19. 介面

- [x] 19.1 新增底色主題：計分王（淺灰底、深綠頁首）、奶茶（淺）、牌桌綠（深）、紅金（深）；登入時主題存到帳號（Supabase user_metadata.theme，不用 migration），換裝置登入會套用，帳號沒存時把這台的存上去；沒登入只記在這台
- [x] 19.2 LINE 登入：登入頁、加入牌群頁、看板連結的登入多一顆「用 LINE 登入」（Supabase 自訂供應商 `custom:line`）；Vercel 設 `VITE_LINE_LOGIN=1` 才顯示，要等 LINE Developers 與 Supabase 設好。用 Google 和 LINE 登入是兩個不同帳號（email 相同且都驗證過才會合併）
  - 設定（2026-12-17 在正式站試成功）：LINE Developers 的 LINE Login channel，Callback URL 是 `https://<project>.supabase.co/auth/v1/callback`；Supabase 自訂供應商要**一開始就選 Manual configuration (OAuth2)**（建好後不能改類型），Issuer URL 留空，Authorization `https://access.line.me/oauth2/v2.1/authorize`、Token `https://api.line.me/oauth2/v2.1/token`、Userinfo `https://api.line.me/oauth2/v2.1/userinfo`，Scopes `openid,profile`（逗號分隔），打開 Allow users without email
  - LINE Login channel 要 **Publish**（2026-12-18 發布）：還在 Developing 時只有 channel 管理員與測試人員能登入，其他人在 LINE 登入頁會看到「錯誤 無法正常執行！」
  - 不能用 Auto-discovery (OIDC)：LINE 網頁登入的 ID token 是 HS256，Supabase 只收 ES256，會出現 `unexpected signature algorithm "HS256"`
  - LINE 登入的帳號 user_metadata 只有 name、picture（沒申請 email 權限就沒有 email）；成員清單的頭像只讀 avatar_url，LINE 帳號先顯示名字第一個字
- [x] 19.3 在 LINE 內建瀏覽器按 Google 登入：改用手機瀏覽器開同一頁（網址加 `openExternalBrowser=1`，打開後自動拿掉），因為 Google 不允許在 App 內建瀏覽器登入
- [x] 19.4 引導連結牌咖：剛加入時問「你是名單上的哪一位？」、依帳號名字猜、總覽提醒（可關掉）、我的戰績沒連結時直接選（見 personal-stats-design.md〈引導成員連結〉）
- [x] 19.5 牌咖頭像：50 個手繪頭像（吉祥物 16、萬筒索各 9、字牌 7），新增牌咖、名單、選人時可以選；牌桌、選人名單、名單顯示頭像，沒選的顯示名字第一個字
  - 資料庫：`0012_player_avatars.sql`（known_players.avatar、set_player_avatar；名單沒有這個名字時順便新增；合併時保留頭像）。正式站已執行 0012（2026-12-18 上線）
  - 權限：管理員、一般成員可以改任何牌咖；唯讀成員只能改連結到自己的牌咖
  - 圖由 `scripts/make-avatars.py` 產生，清單在 `src/lib/avatars.ts`
- [x] 19.6 逐把牌局即時同步：migration `0013_live_realtime.sql` 把 `live_games` 加進 Supabase Realtime；登入的成員停在牌群裡時，別人開局、記一把、刪一把、結束，畫面自動重新抓（約 0.3 秒合併一次）。看板連結沒登入收不到，仍是切回畫面時重新讀。免費方案每月 200 萬則訊息、同時 200 連線，一場約幾百則。正式站已執行 0013（2026-12-17）
- [x] 19.7 牌局畫面下方分頁改成「目前牌局／牌局紀錄／數據統計」（參考麻將計分王）。數據統計分「玩家」（每人分數、勝率、淨勝率、摸魚率、自摸、胡牌、放槍、被自摸）與「牌局」（分數走勢可切局數／圈數／將數、牌局數據、玩家表現），可選數據區間（全部或第 N 將）；計算在 `src/lib/liveStats.ts`。勝率＝贏錢的把數比例、淨勝率＝（贏－輸）÷把數、摸魚率＝沒輸沒贏的比例；罰台不算一把
- [x] 19.8 管理員在名單的「⋯」選單可以解除別人的牌咖連結（先確認）；沿用 `set_player_link`，不用 migration

## 之後再做

- 新增紀錄填到一半切換頁籤時保留草稿（目前會清空）
- 存檔時才發現密碼失效，目前會回到解鎖頁、填好的內容會清空；可改成保留草稿
- 淺色模式
- 進階統計（依場地或期間篩選、個人趨勢圖）
- 匯出資料備份（CSV）
