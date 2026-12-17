-- ============================================================
-- 0012 牌咖頭像
--   - known_players.avatar：頭像代號（例如 lucky-cat、man-1、honor-red），圖在前端 public/avatars/；沒選為 null。
--   - 管理員、一般成員可以改任何牌咖的頭像（記錄時會新增牌咖）；唯讀成員只能改連結到自己的那位牌咖。
--   - 名單上還沒有這位牌咖時，管理員、一般成員設定頭像會順便新增（開局時新增的玩家要到存紀錄才會進名單）。
--   - 改名時頭像跟著；合併兩位時保留新名字的頭像，新名字沒有才用舊的。
-- 在 0010 之後執行。
-- 錯誤（{"error": code}）：not_signed_in、forbidden、group_not_found、player_not_found、invalid_avatar、invalid_name
-- ============================================================

alter table public.known_players
  add column avatar text check (avatar ~ '^[a-z]+-[a-z0-9]+$' and length(avatar) <= 40);

-- 設定牌咖頭像；p_avatar 為 null 是拿掉；名單上沒有這個名字時新增（唯讀成員不行）
create function public.set_player_avatar(p_group_id uuid, p_name text, p_avatar text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name   text := btrim(coalesce(p_name, ''));
  v_avatar text := nullif(btrim(coalesce(p_avatar, '')), '');
  v_owner  uuid;
  v_error  text;
begin
  if v_avatar is not null and (v_avatar !~ '^[a-z]+-[a-z0-9]+$' or length(v_avatar) > 40) then
    return jsonb_build_object('error', 'invalid_avatar');
  end if;
  v_error := private.check_role(p_group_id, array['admin', 'member', 'viewer']);
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  select user_id into v_owner from public.known_players where group_id = p_group_id and name = v_name;
  if not found then
    if private.check_role(p_group_id, array['admin', 'member']) is not null then
      return jsonb_build_object('error', 'player_not_found');
    end if;
    if length(v_name) not between 1 and 30 then
      return jsonb_build_object('error', 'invalid_name');
    end if;
    insert into public.known_players (group_id, name, last_played_at, avatar)
    values (p_group_id, v_name, null, v_avatar);
    return jsonb_build_object('ok', true, 'added', true);
  end if;
  -- 唯讀成員只能改自己的牌咖
  if v_owner is distinct from auth.uid() and private.check_role(p_group_id, array['admin', 'member']) is not null then
    return jsonb_build_object('error', 'forbidden');
  end if;
  update public.known_players set avatar = v_avatar where group_id = p_group_id and name = v_name;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.set_player_avatar(uuid, text, text) from public;
grant execute on function public.set_player_avatar(uuid, text, text) to anon, authenticated;

-- ---------- 合併時保留頭像（其餘與 0010 相同） ----------

create or replace function public.rename_player(p_group_id uuid, p_old_name text, p_new_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error    text := private.check_role(p_group_id, array['admin']);
  v_old      text := btrim(coalesce(p_old_name, ''));
  v_new      text := btrim(coalesce(p_new_name, ''));
  v_merged   boolean;
  v_count    integer;
  v_old_user uuid;
  v_new_user uuid;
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

  select user_id into v_old_user from public.known_players where group_id = p_group_id and name = v_old;
  select user_id into v_new_user from public.known_players where group_id = p_group_id and name = v_new;
  if v_old_user is not null and v_new_user is not null and v_old_user <> v_new_user then
    return jsonb_build_object('error', 'link_conflict');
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
        created_at = least(k.created_at, o.created_at),
        avatar = coalesce(k.avatar, o.avatar)
    from public.known_players o
    where k.group_id = p_group_id and k.name = v_new
      and o.group_id = p_group_id and o.name = v_old;

    delete from public.known_players where group_id = p_group_id and name = v_old;
    -- 只有舊名字有連結時，連結搬到合併後的牌咖
    if v_new_user is null and v_old_user is not null then
      update public.known_players set user_id = v_old_user where group_id = p_group_id and name = v_new;
    end if;
  else
    update public.known_players set name = v_new where group_id = p_group_id and name = v_old;
  end if;

  return jsonb_build_object('ok', true, 'merged', v_merged, 'records', v_count);
end;
$$;
