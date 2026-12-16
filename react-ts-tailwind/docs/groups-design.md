# 牌群與登入 設計

需求規格見 [mahjong-score-system.md](mahjong-score-system.md)，雲端設計見 [supabase-design.md](supabase-design.md)，逐把計台見 [hand-by-hand-design.md](hand-by-hand-design.md)。

狀態：**規則已確認，尚未實作**。

## 目的

現在整個 mjscore 只有一群人的資料：任何人打開網址都能看，知道「編輯密碼」就能寫。這份設計加上：

- **牌群**：每一群的紀錄、牌咖、場地、逐把牌局各自分開。一個人可以同時在好幾個牌群。
- **登入**：用帳號取代編輯密碼，知道是誰在記。
- **角色**：邀請好友時先選角色（管理員、一般成員、唯讀成員），不同角色能做的事不同。

現有的 76 筆紀錄、牌咖、場地全部歸到同一個牌群「樹兔姆聯盟」。

## 已確認的決定

1. **登入用 Google**：點一下就登入，不用記密碼。用 Supabase Auth 內建的 Google 登入。
2. **有分享連結就能唯讀看**：每個牌群有一個看板連結，丟到群組裡，大家不用登入也能看戰績。要記帳、改資料才需要登入。
3. **邀請時先選角色**：管理員產生邀請連結前，先選這個連結的人加入後是什麼角色。
4. **三種角色**：管理員、一般成員、唯讀成員。
5. **一般成員只能編輯、刪除自己記的紀錄**；別人記的只有管理員能改、能刪。
6. **原本的牌群叫「樹兔姆聯盟」**。
7. **任何登入的人都能建立新牌群**，建立的人就是那一群的管理員。

## 名詞

| 名詞 | 意思 |
| --- | --- |
| 帳號 | 用 Google 登入的人（Supabase 的 `auth.users`） |
| 牌群 | 一群一起打牌的人，資料彼此分開 |
| 成員 | 已經加入某個牌群的帳號，有一個角色 |
| 牌咖 | 紀錄上的名字。**牌咖不等於帳號**：沒有帳號的人也能是牌咖，跟現在一樣 |
| 看板連結 | 唯讀的分享連結，不用登入 |
| 邀請連結 | 加入牌群用的連結，綁定一個角色，要登入才能用 |

## 角色與權限

三種角色，每個牌群至少要有一位管理員。

| 能做的事 | 看板連結（沒登入） | 唯讀成員 | 一般成員 | 管理員 |
| --- | :---: | :---: | :---: | :---: |
| 看總覽、歷史紀錄、個人頁、進行中的牌局 | ✓ | ✓ | ✓ | ✓ |
| 看看板連結關掉的牌群 | | ✓ | ✓ | ✓ |
| 新增紀錄（只記結果） | | | ✓ | ✓ |
| 編輯、刪除**自己記的**紀錄 | | | ✓ | ✓ |
| 編輯、刪除**別人記的**紀錄 | | | | ✓ |
| 開逐把牌局、記一把、改一把、刪一把、結束牌局 | | | ✓ | ✓ |
| 放棄牌局 | | | 自己開的 | ✓ |
| 牌咖改名、管理場地 | | | | ✓ |
| 產生／作廢邀請連結（選角色） | | | | ✓ |
| 改成員角色、移除成員 | | | | ✓ |
| 開關／重新產生看板連結、改牌群名稱 | | | | ✓ |

規則：

- **「自己記的」**看紀錄上的記錄者（`created_by`）：
  - 只記結果：按存檔的人。
  - 逐把牌局結束產生的紀錄：**建立牌局（開局）的人**，不是按「存成紀錄」的人。
  - 搬過來的舊紀錄沒有記錄者，只有管理員能改、能刪。
- **逐把牌局是大家一起記的**：同桌的一般成員都可以記一把、改一把、刪一把，不分是誰記的；只有「放棄牌局」限開局的人或管理員。
- 最後一位管理員不能退出牌群，也不能被降級。要先指定另一位管理員。
- 任何登入的人都可以建立新牌群，建立的人就是那一群的管理員。
- 一般成員、唯讀成員可以自己退出牌群。

## 加入牌群：邀請連結

1. 管理員在「成員」頁按「邀請」，**先選角色**（管理員／一般成員／唯讀成員），再產生連結。
2. 連結丟到 LINE 群。對方點開，還沒登入就先用 Google 登入，登入後看到「加入〇〇牌群（一般成員）」，按確認就加入。
3. 邀請連結的規則：
   - 7 天後失效，期限內可以多人使用。
   - 管理員看得到目前有效的邀請（角色、建立時間、到期時間、用過幾次），可以隨時作廢。
   - 已經是成員的人點邀請連結，角色不變（不會因為點了一般成員、唯讀成員的連結就被降級；要升級由管理員改角色）。

## 看板連結

- 每個牌群一個，網址裡帶一組隨機字串（不是牌群 id），例：`/s/8f3k…`。
- 打開後是現在的唯讀畫面，只顯示這一群的資料。
- 管理員可以關掉看板連結，或重新產生（舊連結立刻失效）。
- 登入的成員直接從自己的牌群進去，不需要看板連結。

## 畫面

| 畫面 | 內容 |
| --- | --- |
| 登入 | 「用 Google 登入」按鈕。從邀請連結進來時，上方說明要加入哪個牌群、什麼角色 |
| 牌群切換 | 頁首顯示目前牌群名稱，點了可以切換到其他牌群，或建立新牌群。只有一個牌群時不用選 |
| 成員 | 名單頁多一個分頁：成員名單（名字、角色），管理員可以改角色、移除、邀請 |
| 紀錄明細 | 顯示記錄者；不能改、刪的人看不到編輯和刪除按鈕 |
| 牌群設定 | 管理員才有：改名稱、看板連結（複製、關閉、重新產生） |
| 帳號 | 頁首的「已解鎖」換成帳號頭像，點了可以登出 |

現在的「解鎖」頁和編輯密碼都拿掉。

網址會開始有路徑（現在只有一頁，靠畫面內的狀態切換）：

| 網址 | 用途 |
| --- | --- |
| `/` | 登入後進入上次用的牌群；沒登入就是登入頁 |
| `/g/<牌群 id>` | 某個牌群（成員用） |
| `/s/<看板字串>` | 看板連結（唯讀） |
| `/join/<邀請字串>` | 邀請連結 |

部署時主機要設定「找不到的路徑都回 `index.html`」，這些網址才能直接打開。

## 資料庫

### 新資料表

```sql
create table public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(btrim(name)) between 1 and 30),
  share_token text unique,          -- 看板連結字串；null = 關閉
  created_by  uuid references auth.users,
  created_at  timestamptz not null default now()
);

create table public.group_members (
  group_id  uuid not null references public.groups on delete cascade,
  user_id   uuid not null references auth.users on delete cascade,
  role      text not null check (role in ('admin', 'member', 'viewer')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table public.group_invites (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups on delete cascade,
  token      text not null unique,   -- 邀請字串
  role       text not null check (role in ('admin', 'member', 'viewer')),
  created_by uuid references auth.users,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  use_count  integer not null default 0
);
```

成員的顯示名稱先用 Google 帳號的名字（`auth.users` 的 metadata），不另外存。

### 現有資料表加上牌群

| 資料表 | 改法 |
| --- | --- |
| `records` | 加 `group_id uuid not null references groups`；加 `created_by uuid references auth.users`（記錄者，舊紀錄為 null） |
| `record_players` | 不加，跟著 `records` |
| `known_players` | 加 `group_id`；主鍵從 `name` 改成 `(group_id, name)`，不同牌群可以有同名的牌咖 |
| `venues` | 同上，主鍵改成 `(group_id, name)` |
| `live_games` | 已經有 `group_id`（可為 null），改成 `not null` 並補外鍵；加 `created_by`（開局的人，判斷誰能放棄；結束牌局時複製到產生的紀錄的 `created_by`） |
| `live_game_hands` | 不加，跟著 `live_games` |
| `private.settings`（編輯密碼）、`private.password_attempts` | 不再使用，最後一步刪掉 |

### 讀取權限（RLS）

現在的規則是「任何人都能讀」。改成：某一列可以讀，條件是下面任一項成立：

- 登入的人是這個牌群的成員（`auth.uid()` 在 `group_members` 裡）。
- 請求帶了這個牌群的看板字串。前端用看板連結開啟時，每個請求都加上 `x-share-token` 標頭，RLS 用 `current_setting('request.headers')` 讀出來比對 `groups.share_token`。

沒有成員身分、也沒有正確看板字串的人，什麼都讀不到。看板字串不能用來列出其他牌群。

### 寫入（RPC）

所有寫入 RPC 都拿掉 `p_password` 參數，改成：

1. 用 `auth.uid()` 確認已登入。
2. 確認這個人是該牌群的成員，角色符合〈角色與權限〉表格；改、刪紀錄時一般成員還要是記錄者本人。
3. 不符合就丟出 `forbidden: …` 錯誤，前端顯示「你沒有權限做這件事」。

新增的 RPC：

| RPC | 誰能用 | 做什麼 |
| --- | --- | --- |
| `create_group(name)` | 已登入 | 建牌群，自己成為管理員 |
| `create_invite(group_id, role)` | 管理員 | 產生邀請連結 |
| `revoke_invite(invite_id)` | 管理員 | 作廢邀請 |
| `get_invite(token)` | 任何人 | 讀邀請資訊（牌群名稱、角色、是否有效），給登入頁顯示 |
| `accept_invite(token)` | 已登入 | 加入牌群；已是成員就不變 |
| `set_member_role(group_id, user_id, role)` | 管理員 | 改角色（最後一位管理員不能降） |
| `remove_member(group_id, user_id)` | 管理員；自己退出也用這個 | 移除成員（最後一位管理員不能移除） |
| `set_share_link(group_id, enabled)` | 管理員 | 開關看板連結；開啟時產生新字串 |
| `rename_group(group_id, name)` | 管理員 | 改名稱 |

### 現有資料怎麼搬

分兩步，dev 和正式站連同一個資料庫，每一步跑完舊畫面都要照常能用。

**第一步 `0007_groups.sql`（只加表與欄位）**：

1. 建 `groups`，新增「樹兔姆聯盟」，並產生看板字串。
2. 把現有的 `records`、`known_players`、`venues`、`live_games` 都填上這個牌群的 id，再改成 `not null`。
3. 產生一個**管理員邀請連結**（30 天有效），網址印在 migration 的輸出裡。你登入後打開它，就成為樹兔姆聯盟的第一位管理員，再邀請其他人。
4. 舊的 RPC 不帶 `group_id`，所以四張表的 `group_id` 暫時預設為樹兔姆聯盟。
5. `known_players`、`venues` 的主鍵先維持 `name`（舊 RPC 用 `on conflict (name)`）。三張新表開 RLS，但先不開放任何讀寫。

**第二步 `0008_group_permissions.sql`（權限）**：換成依登入與角色檢查的新 RPC、改 RLS，`known_players`、`venues` 主鍵改成 `(group_id, name)`，拿掉 `group_id` 預設值，刪掉編輯密碼（`private.settings`、`private.password_attempts`、`check_password`）。執行後舊畫面就不能用，所以要和新前端一起上線。

錯誤回應：權限類回傳 `{"error": code}`，代碼有 `not_signed_in`、`forbidden`、`group_not_found`、`invite_invalid`、`share_link_invalid`、`last_admin`、`invalid_name`、`invalid_role`、`name_conflict`、`member_not_found`；資料內容類照舊 raise（`invalid_record: …` 等）。

對外 RPC 一覽（第一個參數多是牌群 id，取代原本的密碼）：

| 類別 | RPC |
| --- | --- |
| 紀錄 | `save_record(group, record, date, venue, house_fee, in_total, players)`、`delete_record(record)` |
| 名單 | `add_player`、`forget_player`、`add_venue`、`forget_venue`、`rename_player`（都是 `(group, …)`） |
| 逐把牌局 | `start_live_game(group, …)`、`save_hand(game, …)`、`delete_hand(game, hand_no)`、`finish_live_game(game, house_fee, rounds)`、`abandon_live_game(game)` |
| 牌群 | `create_group`、`my_groups`、`get_shared_group(token)`、`get_group_settings`、`rename_group`、`set_share_link` |
| 成員 | `list_members`、`set_member_role`、`remove_member` |
| 邀請 | `create_invite`、`list_invites`、`revoke_invite`、`get_invite(token)`、`accept_invite(token)` |

搬完之前和之後，紀錄內容都不變；總覽、稱號、個人頁的算法也不變，只是改成只算目前牌群的資料。

## Google 登入要先準備的設定（要你操作）

1. Google Cloud Console 建一個 OAuth 用戶端（網頁應用程式），授權的重新導向網址填 Supabase 給的 callback。
2. Supabase 後台 Authentication → Providers 開啟 Google，貼上用戶端 ID 和密鑰。
3. Supabase 後台 Authentication → URL Configuration 加上允許的網址：`http://localhost:5173` 和之後部署的正式網址。

## 開發與測試

- 前端：Supabase client 加上登入狀態（`onAuthStateChange`），所有讀取改成帶 `group_id` 篩選。
- 瀏覽器測試：假後端（`e2e/fakeSupabase.ts`）模擬登入、成員、角色、看板字串。
- 資料庫測試（PGlite）：每個 RPC 測「沒登入」「非成員」「唯讀成員」「一般成員（自己記的／別人記的）」「管理員」；RLS 測看板字串對與錯。
- dev 連的是正式資料庫，所以 migration 要分兩步上線：先加表與欄位（舊畫面還能用），前端換好後再拿掉密碼。

## 不在這次範圍

- 其他登入方式（LINE、Email）
- 把帳號和牌咖名字綁在一起（「我是阿明」）、個人跨牌群戰績
- 刪除牌群、刪除帳號
