-- ============================================================
-- 0010 牌咖連結帳號（個人戰績用）
-- 設計見 docs/personal-stats-design.md。
--   - known_players.user_id：這位牌咖是哪個帳號；每個牌群裡一個帳號只對應一位牌咖。
--   - 成員可以把自己連到還沒被連結的牌咖（換一位時舊的自動取消）；管理員可以幫任何成員連結或取消。
--   - 成員離開牌群時連結一起取消；牌咖合併時連結跟著保留，兩位連到不同帳號就不能合併。
--   - 名字照牌群名單，不影響權限。
-- 在 0008 之後執行。
-- 錯誤（{"error": code}）：not_signed_in、forbidden、group_not_found、player_not_found、
--   player_taken（已連結別人）、member_not_found、link_conflict（合併的兩位連到不同帳號）
-- ============================================================

alter table public.known_players
  add column user_id uuid references auth.users (id) on delete set null;

create unique index known_players_group_user_idx
  on public.known_players (group_id, user_id) where user_id is not null;

-- 成員離開牌群（被移除、自己退出）時取消連結
create function private.unlink_departed_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.known_players set user_id = null
  where group_id = old.group_id and user_id = old.user_id;
  return old;
end;
$$;

revoke all on function private.unlink_departed_member() from public, anon, authenticated;

create trigger group_members_unlink_player
  after delete on public.group_members
  for each row execute function private.unlink_departed_member();

-- ---------- 連結 ----------

-- 把自己連到這位牌咖（任何角色的成員都可以）；本來連到別位的話改過來
create function public.link_player(p_group_id uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_role(p_group_id, array['admin', 'member', 'viewer']);
  v_owner uuid;
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  select user_id into v_owner from public.known_players
  where group_id = p_group_id and name = btrim(coalesce(p_name, ''));
  if not found then
    return jsonb_build_object('error', 'player_not_found');
  end if;
  if v_owner is not null and v_owner <> auth.uid() then
    return jsonb_build_object('error', 'player_taken');
  end if;

  update public.known_players set user_id = null where group_id = p_group_id and user_id = auth.uid();
  update public.known_players set user_id = auth.uid()
  where group_id = p_group_id and name = btrim(p_name);
  return jsonb_build_object('ok', true);
end;
$$;

-- 取消自己在這個牌群的連結
create function public.unlink_player(p_group_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_error text := private.check_role(p_group_id, array['admin', 'member', 'viewer']);
begin
  if v_error is not null then
    return jsonb_build_object('error', v_error);
  end if;
  update public.known_players set user_id = null where group_id = p_group_id and user_id = auth.uid();
  return jsonb_build_object('ok', true);
end;
$$;

-- 管理員：把牌咖連到某位成員（p_user_id 為 null 是取消這位牌咖的連結）
create function public.set_player_link(p_group_id uuid, p_name text, p_user_id uuid)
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
  if not exists (
    select 1 from public.known_players where group_id = p_group_id and name = btrim(coalesce(p_name, ''))
  ) then
    return jsonb_build_object('error', 'player_not_found');
  end if;
  if p_user_id is not null then
    if not exists (select 1 from public.group_members where group_id = p_group_id and user_id = p_user_id) then
      return jsonb_build_object('error', 'member_not_found');
    end if;
    update public.known_players set user_id = null where group_id = p_group_id and user_id = p_user_id;
  end if;
  update public.known_players set user_id = p_user_id
  where group_id = p_group_id and name = btrim(p_name);
  return jsonb_build_object('ok', true);
end;
$$;

-- 我在每個牌群連結的牌咖（個人戰績用）
create function public.my_players()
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
  return jsonb_build_object('ok', true, 'players', coalesce((
    select jsonb_agg(jsonb_build_object('groupId', g.id, 'groupName', g.name, 'playerName', k.name)
                     order by m.joined_at)
    from public.known_players k
    join public.groups g on g.id = k.group_id
    join public.group_members m on m.group_id = k.group_id and m.user_id = k.user_id
    where k.user_id = auth.uid()
  ), '[]'::jsonb));
end;
$$;

-- ---------- 成員名單多回傳對應的牌咖 ----------

create or replace function public.list_members(p_group_id uuid)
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
             'isMe', m.user_id = auth.uid(),
             'playerName', (select k.name from public.known_players k
                            where k.group_id = m.group_id and k.user_id = m.user_id)
           ) order by m.joined_at)
    from public.group_members m
    join auth.users u on u.id = m.user_id
    where m.group_id = p_group_id
  ));
end;
$$;

-- ---------- 改名、合併時保留連結 ----------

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
        created_at = least(k.created_at, o.created_at)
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

-- ---------- 執行權限 ----------

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.link_player(uuid, text)',
    'public.unlink_player(uuid)',
    'public.set_player_link(uuid, text, uuid)',
    'public.my_players()'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end
$$;
