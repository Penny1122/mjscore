-- ============================================================
-- 0008 牌群第二步：權限
--
-- 設計見 docs/groups-design.md〈角色與權限〉。
--   - 讀取：牌群成員（登入）或帶著看板字串（x-share-token 標頭）才讀得到該群的資料。
--   - 寫入：全部改成依登入帳號與角色檢查，拿掉編輯密碼。
--   - 新增牌群、成員、邀請、看板連結的 RPC。
--   - known_players、venues 主鍵改成 (group_id, name)，拿掉 0007 暫時的 group_id 預設值。
--
-- ⚠ 要等前端的登入與牌群畫面完成後才執行：執行後舊畫面的編輯密碼、唯讀瀏覽都不能用。
--
-- 錯誤：
--   - 權限類回傳 {"error": code}：not_signed_in、forbidden、group_not_found、
--     invite_invalid、share_link_invalid、last_admin、invalid_name、invalid_role、
--     name_conflict、member_not_found
--   - 資料內容類照舊 raise：invalid_record: …、invalid_live_game: …、invalid_hand: …、
--     record_not_found、live_game_not_found、live_game_not_playing
-- ============================================================

-- ---------- 主鍵與預設值 ----------

alter table public.known_players drop constraint known_players_pkey;
alter table public.known_players add primary key (group_id, name);
alter table public.venues drop constraint venues_pkey;
alter table public.venues add primary key (group_id, name);

alter table public.records       alter column group_id drop default;
alter table public.known_players alter column group_id drop default;
alter table public.venues        alter column group_id drop default;
alter table public.live_games    alter column group_id drop default;

-- ---------- 拿掉編輯密碼 ----------

drop function public.verify_edit_password(text);
drop function public.change_edit_password(text, text);
drop function public.save_record(text, uuid, date, text, integer, boolean, jsonb);
drop function public.delete_record(text, uuid);
drop function public.forget_player(text, text);
drop function public.add_player(text, text);
drop function public.add_venue(text, text);
drop function public.forget_venue(text, text);
drop function public.rename_player(text, text, text);
drop function public.start_live_game(text, date, text, integer, integer, integer, text[], text, integer, integer, boolean);
drop function public.save_hand(text, uuid, integer, text[], text, integer[], integer[], integer, integer[]);
drop function public.delete_hand(text, uuid, integer);
drop function public.finish_live_game(text, uuid, integer, jsonb);
drop function public.abandon_live_game(text, uuid);
drop function private.check_password(text);
drop table private.password_attempts;
drop table private.settings;

-- ============================================================
-- 權限工具（內部使用）
-- RLS 的條件會呼叫這幾個函式，所以 anon／authenticated 要能使用 private schema；
-- private 的資料表一律不授權。
-- ============================================================

revoke all on all tables in schema private from anon, authenticated;
grant usage on schema private to anon, authenticated;

-- 看板連結開啟時，前端每個請求都帶 x-share-token 標頭
create function private.share_token()
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-share-token', '')
$$;

-- 目前登入的人在這個牌群的角色；不是成員為 null
create function private.member_role(p_group uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role from public.group_members m
  where m.group_id = p_group and m.user_id = auth.uid()
$$;

-- 讀得到這個牌群：是成員，或帶著正確的看板字串
create function private.can_read(p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.member_role(p_group) is not null
      or exists (
        select 1 from public.groups g
        where g.id = p_group and g.share_token is not null and g.share_token = private.share_token()
      )
$$;

-- 寫入前檢查：回傳錯誤代碼，通過回傳 null
create function private.check_role(p_group uuid, p_roles text[])
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
begin
  if auth.uid() is null then
    return 'not_signed_in';
  end if;
  if p_group is null or not exists (select 1 from public.groups where id = p_group) then
    return 'group_not_found';
  end if;
  v_role := private.member_role(p_group);
  if v_role is null or not (v_role = any (p_roles)) then
    return 'forbidden';
  end if;
  return null;
end;
$$;

create function private.random_token()
returns text
language sql
volatile
set search_path = ''
as $$
  select encode(extensions.gen_random_bytes(16), 'hex')
$$;

-- 帳號的顯示名稱：Google 的名字，沒有就用 email @ 前面
create function private.display_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
    split_part(u.email, '@', 1)
  )
  from auth.users u where u.id = p_user
$$;

revoke all on function private.share_token() from public;
revoke all on function private.member_role(uuid) from public;
revoke all on function private.can_read(uuid) from public;
revoke all on function private.check_role(uuid, text[]) from public, anon, authenticated;
revoke all on function private.random_token() from public, anon, authenticated;
revoke all on function private.display_name(uuid) from public, anon, authenticated;
grant execute on function private.share_token() to anon, authenticated;
grant execute on function private.member_role(uuid) to anon, authenticated;
grant execute on function private.can_read(uuid) to anon, authenticated;

-- ============================================================
-- 讀取（RLS）
-- ============================================================

drop policy "anyone can read" on public.records;
drop policy "anyone can read" on public.record_players;
drop policy "anyone can read" on public.known_players;
drop policy "anyone can read" on public.venues;
drop policy "anyone can read" on public.live_games;
drop policy "anyone can read" on public.live_game_hands;

create policy "group readers" on public.records
  for select to anon, authenticated
  using (deleted_at is null and private.can_read(group_id));

create policy "group readers" on public.record_players
  for select to anon, authenticated
  using (exists (
    select 1 from public.records r
    where r.id = record_id and r.deleted_at is null and private.can_read(r.group_id)
  ));

create policy "group readers" on public.known_players
  for select to anon, authenticated
  using (private.can_read(group_id));

create policy "group readers" on public.venues
  for select to anon, authenticated
  using (private.can_read(group_id));

create policy "group readers" on public.live_games
  for select to anon, authenticated
  using (deleted_at is null and private.can_read(group_id));

create policy "group readers" on public.live_game_hands
  for select to anon, authenticated
  using (exists (
    select 1 from public.live_games g
    where g.id = game_id and g.deleted_at is null and private.can_read(g.group_id)
  ));

-- 明確授權讀取：較新的 Supabase 專案不會自動把 public 的資料表授權給 anon／authenticated，
-- 沒有這行會整個 permission denied（能讀哪幾筆仍由上面的 RLS 決定）；寫入一律透過 RPC
grant select on public.records, public.record_players, public.known_players, public.venues,
  public.live_games, public.live_game_hands to anon, authenticated;
revoke insert, update, delete, truncate on public.records, public.record_players, public.known_players,
  public.venues, public.live_games, public.live_game_hands from anon, authenticated;

-- groups、group_members、group_invites 維持不開放，一律透過下面的 RPC

-- ============================================================
-- 紀錄
-- ============================================================

-- 存一筆紀錄（新增或修改），驗證規則與前端 src/lib/validation.ts 一致；呼叫前要先檢查權限
-- p_players: [{"name": "阿明", "score": 1200, "rounds": 2}, ...]，依陣列順序存 position
create function private.save_record_core(
  p_group              uuid,
  p_record_id          uuid,
  p_created_by         uuid,
  p_date               date,
  p_venue              text,
  p_house_fee          integer,
  p_house_fee_in_total boolean,
  p_players            jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id       uuid;
  v_venue    text := nullif(btrim(coalesce(p_venue, '')), '');
  v_count    integer;
  v_distinct integer;
  v_total    bigint;
  v_balance  bigint;
begin
  if p_date is null then
    raise exception 'invalid_record: 缺少日期';
  end if;
  if v_venue is null then
    raise exception 'invalid_record: 請選擇場地';
  end if;
  if length(v_venue) > 30 then
    raise exception 'invalid_record: 場地名稱最多 30 個字';
  end if;
  if p_house_fee is not null and p_house_fee < 0 then
    raise exception 'invalid_record: 東錢不可為負';
  end if;
  if p_players is null or jsonb_typeof(p_players) <> 'array' then
    raise exception 'invalid_record: 玩家資料格式錯誤';
  end if;

  select count(*), count(distinct btrim(p ->> 'name')), coalesce(sum((p ->> 'score')::integer), 0)
    into v_count, v_distinct, v_total
  from jsonb_array_elements(p_players) as p;

  if v_count < 4 then
    raise exception 'invalid_record: 至少要 4 位玩家';
  end if;
  if v_distinct <> v_count then
    raise exception 'invalid_record: 玩家名字重複';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_players) as p
    where coalesce(btrim(p ->> 'name'), '') = ''
       or length(btrim(p ->> 'name')) > 30
       or jsonb_typeof(p -> 'score') <> 'number'
       or jsonb_typeof(p -> 'rounds') <> 'number'
       or (p ->> 'score')::numeric <> trunc((p ->> 'score')::numeric)
       or (p ->> 'rounds')::numeric <> trunc((p ->> 'rounds')::numeric)
       or (p ->> 'rounds')::integer < 1
  ) then
    raise exception 'invalid_record: 名字、金額或將數不正確';
  end if;

  -- 注意：if 條件裡不能放 case ... then，PL/pgSQL 會把 case 的 then 當成 if 的 then
  v_balance := v_total;
  if p_house_fee_in_total then
    v_balance := v_balance + coalesce(p_house_fee, 0);
  end if;
  if v_balance <> 0 then
    raise exception 'invalid_record: 加總不為 0';
  end if;

  if p_record_id is null then
    insert into public.records (group_id, created_by, date, venue, house_fee, house_fee_in_total)
    values (p_group, p_created_by, p_date, v_venue, p_house_fee, coalesce(p_house_fee_in_total, false))
    returning id into v_id;
  else
    update public.records
    set date = p_date,
        venue = v_venue,
        house_fee = p_house_fee,
        house_fee_in_total = coalesce(p_house_fee_in_total, false),
        updated_at = now()
    where id = p_record_id and group_id = p_group and deleted_at is null
    returning id into v_id;

    if v_id is null then
      raise exception 'record_not_found';
    end if;

    delete from public.record_players where record_id = v_id;
  end if;

  insert into public.record_players (record_id, position, name, score, rounds)
  select v_id, t.ord, btrim(t.p ->> 'name'), (t.p ->> 'score')::integer, (t.p ->> 'rounds')::integer
  from jsonb_array_elements(p_players) with ordinality as t (p, ord);

  insert into public.known_players (group_id, name, last_played_at)
  select p_group, btrim(p ->> 'name'), now()
  from jsonb_array_elements(p_players) as p
  on conflict (group_id, name) do update set last_played_at = excluded.last_played_at;

  insert into public.venues (group_id, name, last_used_at)
  values (p_group, v_venue, now())
  on conflict (group_id, name) do update set last_used_at = excluded.last_used_at;

  return v_id;
end;
$$;

revoke all on function private.save_record_core(uuid, uuid, uuid, date, text, integer, boolean, jsonb)
  from public, anon, authenticated;

-- 一般成員只能改、刪自己記的；管理員都可以
create function private.check_record_owner(p_record_id uuid, out o_group uuid, out o_error text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_created_by uuid;
begin
  select group_id, created_by into o_group, v_created_by
  from public.records where id = p_record_id and deleted_at is null;
  if o_group is null then
    if auth.uid() is null then
      o_error := 'not_signed_in';
    else
      raise exception 'record_not_found';
    end if;
    return;
  end if;
  o_error := private.check_role(o_group, array['admin', 'member']);
  if o_error is null and private.member_role(o_group) = 'member'
     and v_created_by is distinct from auth.uid() then
    o_error := 'forbidden';
  end if;
end;
$$;

revoke all on function private.check_record_owner(uuid) from public, anon, authenticated;

-- 新增（p_record_id 為 null）或修改一筆紀錄
create function public.save_record(
  p_group_id           uuid,
  p_record_id          uuid,
  p_date               date,
  p_venue              text,
  p_house_fee          integer,
  p_house_fee_in_total boolean,
  p_players            jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text;
  v_group uuid;
begin
  if p_record_id is null then
    v_error := private.check_role(p_group_id, array['admin', 'member']);
  else
    select o_group, o_error into v_group, v_error from private.check_record_owner(p_record_id);
    if v_error is null and v_group is distinct from p_group_id then
      raise exception 'record_not_found';
    end if;
  end if;
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;

  return jsonb_build_object('ok', true, 'id', private.save_record_core(
    p_group_id, p_record_id, auth.uid(), p_date, p_venue, p_house_fee, p_house_fee_in_total, p_players));
end;
$$;

-- 軟刪除：只標記 deleted_at，誤刪可從後台把 deleted_at 設回 null 救回
create function public.delete_record(p_record_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text;
begin
  select o_error into v_error from private.check_record_owner(p_record_id);
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;

  update public.records set deleted_at = now()
  where id = p_record_id and deleted_at is null;

  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================
-- 牌咖與場地名單（管理員）
-- ============================================================

-- 名字已存在時不報錯，回傳 {"ok": true, "existed": true}
create function public.add_player(p_group_id uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_role(p_group_id, array['admin']);
  v_name  text := btrim(coalesce(p_name, ''));
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  if length(v_name) not between 1 and 30 then
    return jsonb_build_object('error', 'invalid_name');
  end if;

  insert into public.known_players (group_id, name, last_played_at) values (p_group_id, v_name, null)
  on conflict (group_id, name) do nothing;

  return jsonb_build_object('ok', true, 'existed', not found);
end;
$$;

-- 從名單移除，不影響已存的紀錄
create function public.forget_player(p_group_id uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_role(p_group_id, array['admin']);
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;

  delete from public.known_players where group_id = p_group_id and name = p_name;

  return jsonb_build_object('ok', true);
end;
$$;

create function public.add_venue(p_group_id uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_role(p_group_id, array['admin']);
  v_name  text := btrim(coalesce(p_name, ''));
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  if length(v_name) not between 1 and 30 then
    return jsonb_build_object('error', 'invalid_name');
  end if;

  insert into public.venues (group_id, name) values (p_group_id, v_name)
  on conflict (group_id, name) do nothing;

  return jsonb_build_object('ok', true, 'existed', not found);
end;
$$;

create function public.forget_venue(p_group_id uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_role(p_group_id, array['admin']);
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;

  delete from public.venues where group_id = p_group_id and name = p_name;

  return jsonb_build_object('ok', true);
end;
$$;

-- 牌咖改名：更新這一群所有紀錄（含已刪除的）裡的名字，以及名單。
-- 新名字已在名單中時視為合併；有紀錄同時出現兩個名字時不能合併，回傳 name_conflict。
create function public.rename_player(p_group_id uuid, p_old_name text, p_new_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error  text := private.check_role(p_group_id, array['admin']);
  v_old    text := btrim(coalesce(p_old_name, ''));
  v_new    text := btrim(coalesce(p_new_name, ''));
  v_merged boolean;
  v_count  integer;
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  if v_old = '' or length(v_new) not between 1 and 30 then
    return jsonb_build_object('error', 'invalid_name');
  end if;
  if v_old = v_new then
    return jsonb_build_object('ok', true, 'merged', false, 'records', 0);
  end if;

  if exists (
    select 1
    from public.record_players a
    join public.record_players b on b.record_id = a.record_id
    join public.records r on r.id = a.record_id
    where r.group_id = p_group_id and a.name = v_old and b.name = v_new
  ) then
    return jsonb_build_object('error', 'name_conflict');
  end if;

  update public.record_players p set name = v_new
  from public.records r
  where r.id = p.record_id and r.group_id = p_group_id and p.name = v_old;
  get diagnostics v_count = row_count;

  v_merged := exists (select 1 from public.known_players where group_id = p_group_id and name = v_new);
  if v_merged then
    -- greatest / least 會略過 null
    update public.known_players k
    set last_played_at = greatest(k.last_played_at, o.last_played_at),
        created_at = least(k.created_at, o.created_at)
    from public.known_players o
    where k.group_id = p_group_id and k.name = v_new
      and o.group_id = p_group_id and o.name = v_old;

    delete from public.known_players where group_id = p_group_id and name = v_old;
  else
    update public.known_players set name = v_new where group_id = p_group_id and name = v_old;
  end if;

  return jsonb_build_object('ok', true, 'merged', v_merged, 'records', v_count);
end;
$$;

-- ============================================================
-- 逐把牌局
-- ============================================================

-- 開一場牌局（一般成員、管理員）。p_seats：四個座位的人（東南西北），p_first_dealer：起莊座位 0～3
create function public.start_live_game(
  p_group_id         uuid,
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
  v_error text := private.check_role(p_group_id, array['admin', 'member']);
  v_venue text := nullif(btrim(coalesce(p_venue, '')), '');
  v_seats text[];
  v_id    uuid;
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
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
    group_id, created_by, date, venue, base_amount, tai_amount, first_dealer, seats,
    house_fee_mode, house_fee_amount, house_fee_times, allow_multi_win
  ) values (
    p_group_id, auth.uid(), p_date, v_venue, p_base_amount, p_tai_amount, p_first_dealer, v_seats,
    p_house_fee_mode,
    case when p_house_fee_mode = 'per_jiang' then p_house_fee_amount end,
    case when p_house_fee_mode = 'per_jiang' then p_house_fee_times end,
    coalesce(p_allow_multi_win, false)
  )
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- 牌局所屬的群（看不到的牌局當作不存在）；沒登入回 null
create function private.live_game_group(p_game_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select group_id from public.live_games where id = p_game_id and deleted_at is null
$$;

revoke all on function private.live_game_group(uuid) from public, anon, authenticated;

-- 寫入某場牌局前檢查：一般成員、管理員都可以記（同桌一起記，不分是誰記的）
create function private.check_live_writer(p_game_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_group uuid := private.live_game_group(p_game_id);
begin
  if auth.uid() is null then
    return 'not_signed_in';
  end if;
  if v_group is null or private.member_role(v_group) is null then
    raise exception 'live_game_not_found';
  end if;
  return private.check_role(v_group, array['admin', 'member']);
end;
$$;

revoke all on function private.check_live_writer(uuid) from public, anon, authenticated;

-- 新增（p_hand_no = 目前把數 + 1）或修改（p_hand_no ≤ 目前把數）某一把
-- 回傳重播結果：{"ok": true, "replay": {...}}
create function public.save_hand(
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
  v_error text := private.check_live_writer(p_game_id);
  g       public.live_games%rowtype;
  v_count integer;
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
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
create function public.delete_hand(p_game_id uuid, p_hand_no integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_live_writer(p_game_id);
  g       public.live_games%rowtype;
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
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

-- 結算：重播算出每人總輸贏，寫入一筆紀錄，牌局標為 finished。
-- 紀錄的記錄者是開局的人（不是按結束的人）。
-- p_rounds: [{"name": "阿明", "rounds": 1}, ...]，要涵蓋所有上過桌的人
-- p_house_fee: 東錢不計入時用這個值（可為 null）；計入時忽略，改用重播算出的東錢
create function public.finish_live_game(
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
  v_error     text := private.check_live_writer(p_game_id);
  g           public.live_games%rowtype;
  v_replay    jsonb;
  v_players   jsonb;
  v_fee       integer;
  v_in_total  boolean;
  v_record_id uuid;
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;

  g := private.lock_playing_game(p_game_id);
  v_replay := private.replay_live_game(g.id);

  if (v_replay ->> 'handCount')::integer = 0 then
    raise exception 'invalid_live_game: 還沒有記任何一把';
  end if;
  if p_rounds is null or jsonb_typeof(p_rounds) <> 'array' then
    raise exception 'invalid_live_game: 將數資料格式錯誤';
  end if;

  -- 依重播的人名組出紀錄的玩家清單；每個人都要有將數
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

  v_record_id := private.save_record_core(
    g.group_id, null, g.created_by, g.date, g.venue, v_fee, v_in_total, v_players);

  update public.live_games
  set status = 'finished', record_id = v_record_id, updated_at = now()
  where id = g.id;

  return jsonb_build_object('ok', true, 'recordId', v_record_id);
end;
$$;

-- 放棄這場（軟刪除，誤刪可從後台救回）：管理員，或開局的一般成員
create function public.abandon_live_game(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_live_writer(p_game_id);
  g       public.live_games%rowtype;
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;

  g := private.lock_playing_game(p_game_id);
  if private.member_role(g.group_id) <> 'admin' and g.created_by is distinct from auth.uid() then
    return jsonb_build_object('error', 'forbidden');
  end if;

  update public.live_games
  set status = 'abandoned', deleted_at = now(), updated_at = now()
  where id = g.id;

  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================
-- 牌群
-- ============================================================

-- 任何登入的人都能建立牌群，建立的人是管理員；看板連結預設開啟
create function public.create_group(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id   uuid;
begin
  if auth.uid() is null then
    return jsonb_build_object('error', 'not_signed_in');
  end if;
  if length(v_name) not between 1 and 30 then
    return jsonb_build_object('error', 'invalid_name');
  end if;

  insert into public.groups (name, share_token, created_by)
  values (v_name, private.random_token(), auth.uid())
  returning id into v_id;
  insert into public.group_members (group_id, user_id, role) values (v_id, auth.uid(), 'admin');

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- 我加入的牌群（先加入的排前面）
create function public.my_groups()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return jsonb_build_object('error', 'not_signed_in');
  end if;
  return jsonb_build_object('ok', true, 'groups', coalesce((
    select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'role', m.role) order by m.joined_at, g.name)
    from public.group_members m
    join public.groups g on g.id = m.group_id
    where m.user_id = auth.uid()
  ), '[]'::jsonb));
end;
$$;

-- 看板連結：用字串找到牌群（不用登入）
create function public.get_shared_group(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  g public.groups%rowtype;
begin
  select * into g from public.groups where share_token is not null and share_token = p_token;
  if g.id is null then
    return jsonb_build_object('error', 'share_link_invalid');
  end if;
  return jsonb_build_object('ok', true, 'group', jsonb_build_object('id', g.id, 'name', g.name));
end;
$$;

-- 牌群設定（管理員）：名稱、看板字串
create function public.get_group_settings(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_role(p_group_id, array['admin']);
  g       public.groups%rowtype;
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  select * into g from public.groups where id = p_group_id;
  return jsonb_build_object('ok', true, 'name', g.name, 'shareToken', g.share_token);
end;
$$;

create function public.rename_group(p_group_id uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_role(p_group_id, array['admin']);
  v_name  text := btrim(coalesce(p_name, ''));
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  if length(v_name) not between 1 and 30 then
    return jsonb_build_object('error', 'invalid_name');
  end if;
  update public.groups set name = v_name where id = p_group_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- 開關看板連結；每次開啟都產生新字串（等於重新產生，舊連結立刻失效）
create function public.set_share_link(p_group_id uuid, p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_role(p_group_id, array['admin']);
  v_token text;
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  if coalesce(p_enabled, false) then
    v_token := private.random_token();
  end if;
  update public.groups set share_token = v_token where id = p_group_id;
  return jsonb_build_object('ok', true, 'shareToken', v_token);
end;
$$;

-- ============================================================
-- 成員
-- ============================================================

-- 成員名單（所有成員都看得到；email 只給管理員）
create function public.list_members(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_role(p_group_id, array['admin', 'member', 'viewer']);
  v_admin boolean;
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  v_admin := private.member_role(p_group_id) = 'admin';
  return jsonb_build_object('ok', true, 'members', (
    select jsonb_agg(jsonb_build_object(
             'userId', m.user_id,
             'name', private.display_name(m.user_id),
             'email', case when v_admin then u.email end,
             'avatarUrl', u.raw_user_meta_data ->> 'avatar_url',
             'role', m.role,
             'joinedAt', m.joined_at,
             'isMe', m.user_id = auth.uid()
           ) order by m.joined_at)
    from public.group_members m
    join auth.users u on u.id = m.user_id
    where m.group_id = p_group_id
  ));
end;
$$;

-- 牌群至少要有一位管理員：p_user 是唯一的管理員時回傳 true
create function private.is_last_admin(p_group uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members where group_id = p_group and user_id = p_user and role = 'admin'
  ) and (
    select count(*) from public.group_members where group_id = p_group and role = 'admin'
  ) = 1
$$;

revoke all on function private.is_last_admin(uuid, uuid) from public, anon, authenticated;

create function public.set_member_role(p_group_id uuid, p_user_id uuid, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_role(p_group_id, array['admin']);
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  if p_role is null or p_role not in ('admin', 'member', 'viewer') then
    return jsonb_build_object('error', 'invalid_role');
  end if;
  if not exists (select 1 from public.group_members where group_id = p_group_id and user_id = p_user_id) then
    return jsonb_build_object('error', 'member_not_found');
  end if;
  if p_role <> 'admin' and private.is_last_admin(p_group_id, p_user_id) then
    return jsonb_build_object('error', 'last_admin');
  end if;

  update public.group_members set role = p_role where group_id = p_group_id and user_id = p_user_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- 移除成員（管理員），或自己退出（任何角色）
create function public.remove_member(p_group_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text;
begin
  if p_user_id is not null and p_user_id = auth.uid() then
    v_error := private.check_role(p_group_id, array['admin', 'member', 'viewer']);
  else
    v_error := private.check_role(p_group_id, array['admin']);
  end if;
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  if not exists (select 1 from public.group_members where group_id = p_group_id and user_id = p_user_id) then
    return jsonb_build_object('error', 'member_not_found');
  end if;
  if private.is_last_admin(p_group_id, p_user_id) then
    return jsonb_build_object('error', 'last_admin');
  end if;

  delete from public.group_members where group_id = p_group_id and user_id = p_user_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================
-- 邀請
-- ============================================================

-- 產生邀請連結（管理員先選角色），7 天內可多人使用
create function public.create_invite(p_group_id uuid, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_role(p_group_id, array['admin']);
  i       public.group_invites%rowtype;
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  if p_role is null or p_role not in ('admin', 'member', 'viewer') then
    return jsonb_build_object('error', 'invalid_role');
  end if;

  insert into public.group_invites (group_id, token, role, created_by, expires_at)
  values (p_group_id, private.random_token(), p_role, auth.uid(), now() + interval '7 days')
  returning * into i;

  return jsonb_build_object('ok', true, 'id', i.id, 'token', i.token, 'role', i.role, 'expiresAt', i.expires_at);
end;
$$;

-- 目前有效的邀請（管理員）
create function public.list_invites(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_role(p_group_id, array['admin']);
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  return jsonb_build_object('ok', true, 'invites', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', i.id, 'token', i.token, 'role', i.role, 'createdAt', i.created_at,
             'expiresAt', i.expires_at, 'useCount', i.use_count
           ) order by i.created_at desc)
    from public.group_invites i
    where i.group_id = p_group_id and i.revoked_at is null and i.expires_at > now()
  ), '[]'::jsonb));
end;
$$;

create function public.revoke_invite(p_invite_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid := (select group_id from public.group_invites where id = p_invite_id);
  v_error text;
begin
  if auth.uid() is null then
    return jsonb_build_object('error', 'not_signed_in');
  end if;
  if v_group is null then
    return jsonb_build_object('error', 'invite_invalid');
  end if;
  v_error := private.check_role(v_group, array['admin']);
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  update public.group_invites set revoked_at = now() where id = p_invite_id and revoked_at is null;
  return jsonb_build_object('ok', true);
end;
$$;

-- 有效的邀請；找不到、過期或已作廢回 null
create function private.valid_invite(p_token text)
returns public.group_invites
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.group_invites
  where token = p_token and revoked_at is null and expires_at > now()
$$;

revoke all on function private.valid_invite(text) from public, anon, authenticated;

-- 邀請資訊（不用登入，給加入頁顯示）；登入時多回傳目前在這一群的角色
create function public.get_invite(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  i public.group_invites%rowtype := private.valid_invite(p_token);
begin
  if i.id is null then
    return jsonb_build_object('error', 'invite_invalid');
  end if;
  return jsonb_build_object(
    'ok', true,
    'groupId', i.group_id,
    'groupName', (select name from public.groups where id = i.group_id),
    'role', i.role,
    'expiresAt', i.expires_at,
    'currentRole', private.member_role(i.group_id)
  );
end;
$$;

-- 加入牌群；已經是成員時角色不變（不會被降級）
create function public.accept_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  i      public.group_invites%rowtype;
  v_role text;
begin
  if auth.uid() is null then
    return jsonb_build_object('error', 'not_signed_in');
  end if;
  i := private.valid_invite(p_token);
  if i.id is null then
    return jsonb_build_object('error', 'invite_invalid');
  end if;

  v_role := private.member_role(i.group_id);
  if v_role is not null then
    return jsonb_build_object('ok', true, 'groupId', i.group_id, 'role', v_role, 'joined', false);
  end if;

  insert into public.group_members (group_id, user_id, role) values (i.group_id, auth.uid(), i.role);
  update public.group_invites set use_count = use_count + 1 where id = i.id;

  return jsonb_build_object('ok', true, 'groupId', i.group_id, 'role', i.role, 'joined', true);
end;
$$;

-- ============================================================
-- 執行權限：函式預設對 public 開放，明確限定給 anon / authenticated
-- ============================================================

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.save_record(uuid, uuid, date, text, integer, boolean, jsonb)',
    'public.delete_record(uuid)',
    'public.add_player(uuid, text)',
    'public.forget_player(uuid, text)',
    'public.add_venue(uuid, text)',
    'public.forget_venue(uuid, text)',
    'public.rename_player(uuid, text, text)',
    'public.start_live_game(uuid, date, text, integer, integer, integer, text[], text, integer, integer, boolean)',
    'public.save_hand(uuid, integer, text[], text, integer[], integer[], integer, integer[])',
    'public.delete_hand(uuid, integer)',
    'public.finish_live_game(uuid, integer, jsonb)',
    'public.abandon_live_game(uuid)',
    'public.create_group(text)',
    'public.my_groups()',
    'public.get_shared_group(text)',
    'public.get_group_settings(uuid)',
    'public.rename_group(uuid, text)',
    'public.set_share_link(uuid, boolean)',
    'public.list_members(uuid)',
    'public.set_member_role(uuid, uuid, text)',
    'public.remove_member(uuid, uuid)',
    'public.create_invite(uuid, text)',
    'public.list_invites(uuid)',
    'public.revoke_invite(uuid)',
    'public.get_invite(text)',
    'public.accept_invite(text)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end
$$;
