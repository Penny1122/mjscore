-- 逐把計台：進行中的牌局、每一把、重播計算、寫入函式
-- 在 Supabase 後台 SQL Editor 整段執行一次（要先執行過 0001～0004）
-- 設計說明見 docs/hand-by-hand-design.md
--
-- 原則：只存每一把的事實（誰坐哪、放槍／自摸／流局、胡牌者、台數、補東），
-- 莊家、連莊、局數、金額、東錢都由 private.replay_live_game 從第一把依序重播算出。
-- 重播規則與前端 src/lib/handReplay.ts 一致，兩邊要一起改。
--
-- 寫入函式沿用 0001 的慣例：
--   成功：{"ok": true, ...}；密碼問題回傳 {"error": ...}；資料不合法 raise exception。
--   新增或修改某一把後會整場重播一次，任何一把變得不合法（例如改了前面，後面莊家胡牌台數不夠）
--   就 raise，整筆交易回滾，資料不會變。

-- ============================================================
-- 資料表
-- ============================================================

create table public.live_games (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid,           -- 預留給未來的牌群；目前一律為 null，先不加外鍵
  date             date not null,
  venue            text not null check (length(btrim(venue)) between 1 and 30),
  base_amount      integer not null check (base_amount >= 0),     -- 底
  tai_amount       integer not null check (tai_amount > 0),       -- 每台
  first_dealer     integer not null check (first_dealer between 0 and 3),
  seats            text[] not null check (array_length(seats, 1) = 4), -- 開局時的四個座位（東南西北）
  house_fee_mode   text not null default 'none' check (house_fee_mode in ('none', 'per_jiang')),
  house_fee_amount integer check (house_fee_amount > 0),          -- 每次 X 元
  house_fee_times  integer check (house_fee_times > 0),           -- 每將 N 次
  allow_multi_win  boolean not null default false,                -- 允許一炮多響
  status           text not null default 'playing' check (status in ('playing', 'finished', 'abandoned')),
  record_id        uuid references public.records (id),           -- 結算後產生的紀錄
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  check (
    house_fee_mode = 'none'
    or (house_fee_amount is not null and house_fee_times is not null)
  )
);

create index live_games_list_idx on public.live_games (created_at desc)
  where deleted_at is null;

create table public.live_game_hands (
  id           uuid primary key default gen_random_uuid(),
  game_id      uuid not null references public.live_games (id) on delete cascade,
  hand_no      integer not null check (hand_no > 0),
  seats        text[] not null check (array_length(seats, 1) = 4), -- 這一把四個座位的人
  result       text not null check (result in ('discard', 'self_draw', 'draw')),
  winner_seats integer[] not null default '{}',   -- 流局為空、自摸 1 位、放槍 1～3 位
  tais         integer[] not null default '{}',   -- 與 winner_seats 一一對應，可為 0
  loser_seat   integer check (loser_seat between 0 and 3),
  top_up       integer[] not null default '{0,0,0,0}' check (array_length(top_up, 1) = 4), -- 補東（元）
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (game_id, hand_no) deferrable initially immediate
);

-- ============================================================
-- RLS：anon 只能讀
-- ============================================================

alter table public.live_games      enable row level security;
alter table public.live_game_hands enable row level security;

create policy "anyone can read" on public.live_games
  for select to anon, authenticated
  using (deleted_at is null);

create policy "anyone can read" on public.live_game_hands
  for select to anon, authenticated
  using (exists (
    select 1 from public.live_games g
    where g.id = game_id and g.deleted_at is null
  ));

revoke insert, update, delete, truncate on public.live_games, public.live_game_hands
  from anon, authenticated;

-- ============================================================
-- 重播（內部使用）
-- ============================================================

-- 從第一把依序重播。任何一把不合法就 raise 'invalid_hand: 第 N 把：…'
-- 回傳：
--   {"handCount": n,
--    "totals": [{"name": "阿明", "score": 540, "suggestedRounds": 1}, ...],  -- 依第一次上桌的順序
--    "houseFeeTotal": 300,
--    "next": {"jiang": 1, "position": 3, "dealerSeat": 2, "streak": 0, "houseFeeCount": 1}}
create function private.replay_live_game(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  g            public.live_games%rowtype;
  h            public.live_game_hands%rowtype;
  v_jiang      integer := 1;
  v_pos        integer := 0;
  v_dealer     integer;
  v_streak     integer := 0;
  v_fee_count  integer := 0;
  v_topup_sum  integer := 0;
  v_fee_total  integer := 0;
  v_hand_count integer := 0;
  v_amounts    integer[];
  v_names      text[];
  v_n_wins     integer;
  v_winner     integer;
  v_pay        integer;
  v_bonus      integer;
  v_min_tai    integer;
  v_before     integer;
  v_keeps      boolean;
  v_prefix     text;
  -- 每把每個座位一列，最後彙總
  a_names      text[] := '{}';
  a_amounts    integer[] := '{}';
  a_jiangs     integer[] := '{}';
  v_totals     jsonb;
begin
  select * into g from public.live_games where id = p_game_id;
  if g.id is null then
    raise exception 'live_game_not_found';
  end if;
  v_dealer := g.first_dealer;

  for h in
    select * from public.live_game_hands where game_id = p_game_id order by hand_no
  loop
    v_hand_count := v_hand_count + 1;
    v_prefix := 'invalid_hand: 第 ' || v_hand_count || ' 把：';
    if h.hand_no <> v_hand_count then
      raise exception '%把號不連續', v_prefix;
    end if;

    -- ---------- 驗證（與 handReplay.ts 的 validateHand 一致） ----------
    v_names := array(
      select btrim(coalesce(x.s, '')) from unnest(h.seats) with ordinality as x (s, ord) order by x.ord
    );
    if exists (select 1 from unnest(v_names) as n where n = '') then
      raise exception '%四個座位都要有人', v_prefix;
    end if;
    if exists (select 1 from unnest(v_names) as n where length(n) > 30) then
      raise exception '%名字最多 30 個字', v_prefix;
    end if;
    if (select count(distinct n) from unnest(v_names) as n) <> 4 then
      raise exception '%同一把不能有重複的人', v_prefix;
    end if;
    if exists (select 1 from unnest(h.top_up) as t where t is null or t < 0) then
      raise exception '%補東必須是 0 以上的整數', v_prefix;
    end if;
    if g.house_fee_mode = 'none' and exists (select 1 from unnest(h.top_up) as t where t > 0) then
      raise exception '%東錢不計入時不能補東', v_prefix;
    end if;

    v_n_wins := coalesce(array_length(h.winner_seats, 1), 0);
    if v_n_wins <> coalesce(array_length(h.tais, 1), 0) then
      raise exception '%胡牌者與台數數量不符', v_prefix;
    end if;
    if exists (select 1 from unnest(h.winner_seats) as s where s is null or s not between 0 and 3) then
      raise exception '%胡牌者座位不正確', v_prefix;
    end if;
    if (select count(distinct s) from unnest(h.winner_seats) as s) <> v_n_wins then
      raise exception '%胡牌者不能重複', v_prefix;
    end if;
    if exists (select 1 from unnest(h.tais) as t where t is null or t < 0) then
      raise exception '%台數必須是 0 以上的整數', v_prefix;
    end if;

    if h.result = 'draw' then
      if v_n_wins > 0 or h.loser_seat is not null then
        raise exception '%流局不能有胡牌者或放槍者', v_prefix;
      end if;
    elsif h.result = 'self_draw' then
      if v_n_wins <> 1 then
        raise exception '%自摸只能有一位胡牌者', v_prefix;
      end if;
      if h.loser_seat is not null then
        raise exception '%自摸不能有放槍者', v_prefix;
      end if;
    else
      if h.loser_seat is null then
        raise exception '%請選擇放槍者', v_prefix;
      end if;
      if v_n_wins = 0 then
        raise exception '%請選擇胡牌者', v_prefix;
      end if;
      if not g.allow_multi_win and v_n_wins > 1 then
        raise exception '%這場設定截胡，只能有一位胡牌者', v_prefix;
      end if;
      if v_n_wins > 3 then
        raise exception '%最多三位胡牌者', v_prefix;
      end if;
      if h.loser_seat = any (h.winner_seats) then
        raise exception '%放槍者不能同時是胡牌者', v_prefix;
      end if;
    end if;

    -- 莊家胡牌時，填的總台數要含莊台
    v_min_tai := v_streak * 2 + 1;
    for i in 1 .. v_n_wins loop
      if h.winner_seats[i] = v_dealer and h.tais[i] < v_min_tai then
        raise exception '%莊家胡牌的台數不能少於 % 台（含莊台）', v_prefix, v_min_tai;
      end if;
    end loop;

    -- ---------- 計分（與 handReplay.ts 的 scoreHand 一致） ----------
    v_amounts := array[0, 0, 0, 0];

    if h.result = 'self_draw' then
      v_winner := h.winner_seats[1];
      v_bonus := 0;
      if v_winner <> v_dealer then
        v_bonus := v_streak * 2 + 1;   -- 閒家自摸：莊家多付 2 × 連莊 ＋ 1 台
      end if;
      for s in 0 .. 3 loop
        if s <> v_winner then
          v_pay := g.base_amount + h.tais[1] * g.tai_amount;
          if s = v_dealer then
            v_pay := v_pay + v_bonus * g.tai_amount;
          end if;
          v_amounts[s + 1] := v_amounts[s + 1] - v_pay;
          v_amounts[v_winner + 1] := v_amounts[v_winner + 1] + v_pay;
        end if;
      end loop;
    elsif h.result = 'discard' then
      for i in 1 .. v_n_wins loop
        v_pay := g.base_amount + h.tais[i] * g.tai_amount;
        v_amounts[h.loser_seat + 1] := v_amounts[h.loser_seat + 1] - v_pay;
        v_amounts[h.winner_seats[i] + 1] := v_amounts[h.winner_seats[i] + 1] + v_pay;
      end loop;
    end if;

    -- 東錢：先算自摸抽東，再算補東，兩者都計入本將已收次數
    if g.house_fee_mode = 'per_jiang' then
      if h.result = 'self_draw' and v_fee_count < g.house_fee_times then
        v_amounts[v_winner + 1] := v_amounts[v_winner + 1] - g.house_fee_amount;
        v_fee_total := v_fee_total + g.house_fee_amount;
        v_fee_count := v_fee_count + 1;
      end if;
      v_before := v_topup_sum / g.house_fee_amount;
      for s in 0 .. 3 loop
        if h.top_up[s + 1] > 0 then
          v_amounts[s + 1] := v_amounts[s + 1] - h.top_up[s + 1];
          v_fee_total := v_fee_total + h.top_up[s + 1];
          v_topup_sum := v_topup_sum + h.top_up[s + 1];
        end if;
      end loop;
      v_fee_count := v_fee_count + v_topup_sum / g.house_fee_amount - v_before;
    end if;

    for s in 1 .. 4 loop
      a_names := a_names || v_names[s];
      a_amounts := a_amounts || v_amounts[s];
      a_jiangs := a_jiangs || v_jiang;
    end loop;

    -- ---------- 換莊與局數；北底之後進入下一將 ----------
    v_keeps := h.result = 'draw' or v_dealer = any (h.winner_seats);
    if v_keeps then
      v_streak := v_streak + 1;
    elsif v_pos + 1 < 16 then
      v_pos := v_pos + 1;
      v_dealer := (v_dealer + 1) % 4;
      v_streak := 0;
    else
      v_jiang := v_jiang + 1;
      v_pos := 0;
      v_dealer := (v_dealer + 1) % 4;
      v_streak := 0;
      v_fee_count := 0;
      v_topup_sum := 0;
    end if;
  end loop;

  select coalesce(jsonb_agg(
           jsonb_build_object('name', name, 'score', score, 'suggestedRounds', greatest(1, finished))
           order by first_ord), '[]'::jsonb)
    into v_totals
  from (
    select t.name,
           sum(t.amount)::integer as score,
           (count(distinct t.jiang) filter (where t.jiang < v_jiang))::integer as finished,
           min(t.ord) as first_ord
    from unnest(a_names, a_amounts, a_jiangs) with ordinality as t (name, amount, jiang, ord)
    group by t.name
  ) x;

  return jsonb_build_object(
    'handCount', v_hand_count,
    'totals', v_totals,
    'houseFeeTotal', v_fee_total,
    'next', jsonb_build_object(
      'jiang', v_jiang,
      'position', v_pos,
      'dealerSeat', v_dealer,
      'streak', v_streak,
      'houseFeeCount', v_fee_count
    )
  );
end;
$$;

revoke all on function private.replay_live_game(uuid) from public, anon, authenticated;

-- 取得可寫入的牌局（進行中、未刪除），並鎖住避免同時寫入
create function private.lock_playing_game(p_game_id uuid)
returns public.live_games
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.live_games%rowtype;
begin
  select * into g from public.live_games
  where id = p_game_id and deleted_at is null
  for update;
  if g.id is null then
    raise exception 'live_game_not_found';
  end if;
  if g.status <> 'playing' then
    raise exception 'live_game_not_playing';
  end if;
  return g;
end;
$$;

revoke all on function private.lock_playing_game(uuid) from public, anon, authenticated;

-- ============================================================
-- 對外函式
-- ============================================================

-- 開一場牌局。p_seats：四個座位的人（東南西北），p_first_dealer：起莊座位 0～3
create function public.start_live_game(
  p_password         text,
  p_date             date,
  p_venue            text,
  p_base_amount      integer,
  p_tai_amount       integer,
  p_first_dealer     integer,
  p_seats            text[],
  p_house_fee_mode   text,
  p_house_fee_amount integer,
  p_house_fee_times  integer,
  p_allow_multi_win  boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text := private.check_password(p_password);
  v_venue  text := nullif(btrim(coalesce(p_venue, '')), '');
  v_seats  text[];
  v_id     uuid;
begin
  if v_status <> 'ok' then
    return jsonb_build_object('error', v_status);
  end if;

  -- 規則與 handReplay.ts 的 validateSettings 一致
  if p_date is null then
    raise exception 'invalid_live_game: 缺少日期';
  end if;
  if v_venue is null or length(v_venue) > 30 then
    raise exception 'invalid_live_game: 請選擇場地（最多 30 個字）';
  end if;
  if p_base_amount is null or p_base_amount < 0 then
    raise exception 'invalid_live_game: 底必須是 0 以上的整數';
  end if;
  if p_tai_amount is null or p_tai_amount <= 0 then
    raise exception 'invalid_live_game: 每台必須是正整數';
  end if;
  if p_first_dealer is null or p_first_dealer not between 0 and 3 then
    raise exception 'invalid_live_game: 請選擇起莊';
  end if;
  if p_house_fee_mode is null or p_house_fee_mode not in ('none', 'per_jiang') then
    raise exception 'invalid_live_game: 東錢方式不正確';
  end if;
  if p_house_fee_mode = 'per_jiang' then
    if p_house_fee_amount is null or p_house_fee_amount <= 0 then
      raise exception 'invalid_live_game: 東錢每次金額必須是正整數';
    end if;
    if p_house_fee_times is null or p_house_fee_times <= 0 then
      raise exception 'invalid_live_game: 東錢每將次數必須是正整數';
    end if;
  end if;

  v_seats := array(
    select btrim(coalesce(x.s, '')) from unnest(p_seats) with ordinality as x (s, ord) order by x.ord
  );
  if coalesce(array_length(v_seats, 1), 0) <> 4
     or exists (select 1 from unnest(v_seats) as n where n = '' or length(n) > 30)
     or (select count(distinct n) from unnest(v_seats) as n) <> 4 then
    raise exception 'invalid_live_game: 四個座位都要有人、不能重複、名字最多 30 個字';
  end if;

  insert into public.live_games (
    date, venue, base_amount, tai_amount, first_dealer, seats,
    house_fee_mode, house_fee_amount, house_fee_times, allow_multi_win
  ) values (
    p_date, v_venue, p_base_amount, p_tai_amount, p_first_dealer, v_seats,
    p_house_fee_mode,
    case when p_house_fee_mode = 'per_jiang' then p_house_fee_amount end,
    case when p_house_fee_mode = 'per_jiang' then p_house_fee_times end,
    coalesce(p_allow_multi_win, false)
  )
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- 新增（p_hand_no = 目前把數 + 1）或修改（p_hand_no ≤ 目前把數）某一把
-- 回傳重播結果：{"ok": true, "replay": {...}}
create function public.save_hand(
  p_password     text,
  p_game_id      uuid,
  p_hand_no      integer,
  p_seats        text[],
  p_result       text,
  p_winner_seats integer[],
  p_tais         integer[],
  p_loser_seat   integer,
  p_top_up       integer[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text := private.check_password(p_password);
  g        public.live_games%rowtype;
  v_count  integer;
begin
  if v_status <> 'ok' then
    return jsonb_build_object('error', v_status);
  end if;

  g := private.lock_playing_game(p_game_id);

  select count(*) into v_count from public.live_game_hands where game_id = g.id;
  if p_hand_no is null or p_hand_no < 1 or p_hand_no > v_count + 1 then
    raise exception 'invalid_hand: 把號不正確';
  end if;

  if p_hand_no = v_count + 1 then
    insert into public.live_game_hands (game_id, hand_no, seats, result, winner_seats, tais, loser_seat, top_up)
    values (g.id, p_hand_no, p_seats, p_result,
            coalesce(p_winner_seats, '{}'), coalesce(p_tais, '{}'), p_loser_seat,
            coalesce(p_top_up, '{0,0,0,0}'));
  else
    update public.live_game_hands
    set seats = p_seats,
        result = p_result,
        winner_seats = coalesce(p_winner_seats, '{}'),
        tais = coalesce(p_tais, '{}'),
        loser_seat = p_loser_seat,
        top_up = coalesce(p_top_up, '{0,0,0,0}'),
        updated_at = now()
    where game_id = g.id and hand_no = p_hand_no;
  end if;

  update public.live_games set updated_at = now() where id = g.id;

  -- 整場重播一次；不合法會 raise，上面的寫入一起回滾
  return jsonb_build_object('ok', true, 'replay', private.replay_live_game(g.id));
end;
$$;

-- 刪除某一把，後面的把號往前補
create function public.delete_hand(p_password text, p_game_id uuid, p_hand_no integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text := private.check_password(p_password);
  g        public.live_games%rowtype;
begin
  if v_status <> 'ok' then
    return jsonb_build_object('error', v_status);
  end if;

  g := private.lock_playing_game(p_game_id);

  delete from public.live_game_hands where game_id = g.id and hand_no = p_hand_no;
  if not found then
    raise exception 'invalid_hand: 找不到第 % 把', p_hand_no;
  end if;

  set constraints all deferred;
  update public.live_game_hands set hand_no = hand_no - 1
  where game_id = g.id and hand_no > p_hand_no;
  set constraints all immediate;

  update public.live_games set updated_at = now() where id = g.id;

  return jsonb_build_object('ok', true, 'replay', private.replay_live_game(g.id));
end;
$$;

-- 結算：重播算出每人總輸贏，寫入一筆紀錄（沿用 save_record 的驗證），牌局標為 finished
-- p_rounds: [{"name": "阿明", "rounds": 1}, ...]，要涵蓋所有上過桌的人
-- p_house_fee: 東錢不計入時用這個值（可為 null）；計入時忽略，改用重播算出的東錢
create function public.finish_live_game(
  p_password  text,
  p_game_id   uuid,
  p_house_fee integer,
  p_rounds    jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status    text := private.check_password(p_password);
  g           public.live_games%rowtype;
  v_replay    jsonb;
  v_players   jsonb;
  v_fee       integer;
  v_in_total  boolean;
  v_saved     jsonb;
  v_record_id uuid;
begin
  if v_status <> 'ok' then
    return jsonb_build_object('error', v_status);
  end if;

  g := private.lock_playing_game(p_game_id);
  v_replay := private.replay_live_game(g.id);

  if (v_replay ->> 'handCount')::integer = 0 then
    raise exception 'invalid_live_game: 還沒有記任何一把';
  end if;
  if p_rounds is null or jsonb_typeof(p_rounds) <> 'array' then
    raise exception 'invalid_live_game: 將數資料格式錯誤';
  end if;

  -- 依重播的人名組出 save_record 要的玩家清單；每個人都要有將數
  select jsonb_agg(
           jsonb_build_object('name', e.val ->> 'name', 'score', (e.val ->> 'score')::integer, 'rounds', r.rounds)
           order by e.ord)
    into v_players
  from jsonb_array_elements(v_replay -> 'totals') with ordinality as e (val, ord)
  left join lateral (
    select (x.val ->> 'rounds')::integer as rounds
    from jsonb_array_elements(p_rounds) as x (val)
    where btrim(x.val ->> 'name') = e.val ->> 'name'
    limit 1
  ) r on true;

  if exists (select 1 from jsonb_array_elements(v_players) as p where p -> 'rounds' = 'null'::jsonb) then
    raise exception 'invalid_live_game: 每位上過桌的人都要填將數';
  end if;

  if g.house_fee_mode = 'per_jiang' then
    v_fee := (v_replay ->> 'houseFeeTotal')::integer;
    v_in_total := true;
  else
    v_fee := p_house_fee;
    v_in_total := false;
  end if;

  v_saved := public.save_record(p_password, null, g.date, g.venue, v_fee, v_in_total, v_players);
  if v_saved ? 'error' then
    return v_saved;
  end if;
  v_record_id := (v_saved ->> 'id')::uuid;

  update public.live_games
  set status = 'finished', record_id = v_record_id, updated_at = now()
  where id = g.id;

  return jsonb_build_object('ok', true, 'recordId', v_record_id);
end;
$$;

-- 放棄這場（軟刪除，誤刪可從後台救回）
create function public.abandon_live_game(p_password text, p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text := private.check_password(p_password);
begin
  if v_status <> 'ok' then
    return jsonb_build_object('error', v_status);
  end if;

  update public.live_games
  set status = 'abandoned', deleted_at = now(), updated_at = now()
  where id = p_game_id and deleted_at is null and status = 'playing';

  return jsonb_build_object('ok', true);
end;
$$;

-- 函式預設對 public 開放執行；明確限定給 anon / authenticated
revoke all on function public.start_live_game(text, date, text, integer, integer, integer, text[], text, integer, integer, boolean) from public;
revoke all on function public.save_hand(text, uuid, integer, text[], text, integer[], integer[], integer, integer[]) from public;
revoke all on function public.delete_hand(text, uuid, integer) from public;
revoke all on function public.finish_live_game(text, uuid, integer, jsonb) from public;
revoke all on function public.abandon_live_game(text, uuid) from public;

grant execute on function public.start_live_game(text, date, text, integer, integer, integer, text[], text, integer, integer, boolean) to anon, authenticated;
grant execute on function public.save_hand(text, uuid, integer, text[], text, integer[], integer[], integer, integer[]) to anon, authenticated;
grant execute on function public.delete_hand(text, uuid, integer) to anon, authenticated;
grant execute on function public.finish_live_game(text, uuid, integer, jsonb) to anon, authenticated;
grant execute on function public.abandon_live_game(text, uuid) to anon, authenticated;
