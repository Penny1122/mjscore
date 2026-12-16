-- ============================================================
-- 0007 牌群（第一步：只加表與欄位）
--
-- 設計見 docs/groups-design.md。
--   - 新增 groups、group_members、group_invites。
--   - records、known_players、venues、live_games 加上 group_id，現有資料全部歸到「樹兔姆聯盟」。
--   - records、live_games 加上 created_by（記錄者／開局的人），舊資料為 null。
--   - 產生第一個管理員邀請（30 天），最後一行查詢會顯示邀請網址的路徑。
--
-- 這一步不改權限：原本的畫面、唯讀瀏覽、編輯密碼照常可用。
--   - 新欄位 group_id 暫時預設為樹兔姆聯盟，舊的 RPC 不用改也會寫進這一群。
--   - known_players、venues 的主鍵仍是 name（舊 RPC 用 on conflict (name)），
--     改成 (group_id, name) 與 RLS、新 RPC 一起在下一步做。
--   - 三張新表開 RLS、不給任何讀寫權限，下一步才開放。
-- ============================================================

-- ---------- 新資料表 ----------

create table public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(btrim(name)) between 1 and 30),
  share_token text unique,          -- 看板連結字串；null = 關閉
  created_by  uuid references auth.users on delete set null,
  created_at  timestamptz not null default now()
);

create table public.group_members (
  group_id  uuid not null references public.groups on delete cascade,
  user_id   uuid not null references auth.users on delete cascade,
  role      text not null check (role in ('admin', 'member', 'viewer')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index group_members_user_idx on public.group_members (user_id);

create table public.group_invites (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups on delete cascade,
  token      text not null unique,   -- 邀請字串
  role       text not null check (role in ('admin', 'member', 'viewer')),
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  use_count  integer not null default 0 check (use_count >= 0)
);

create index group_invites_group_idx on public.group_invites (group_id);

alter table public.groups        enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invites enable row level security;
revoke all on public.groups, public.group_members, public.group_invites from anon, authenticated;

-- ---------- 現有資料表加上牌群與記錄者 ----------

alter table public.records       add column group_id uuid references public.groups;
alter table public.known_players add column group_id uuid references public.groups;
alter table public.venues        add column group_id uuid references public.groups;
alter table public.live_games    add constraint live_games_group_id_fkey
  foreign key (group_id) references public.groups;

alter table public.records    add column created_by uuid references auth.users on delete set null;
alter table public.live_games add column created_by uuid references auth.users on delete set null;

-- ---------- 搬進樹兔姆聯盟 ----------

do $$
declare
  v_group uuid;
begin
  insert into public.groups (name, share_token)
  values ('樹兔姆聯盟', encode(extensions.gen_random_bytes(16), 'hex'))
  returning id into v_group;

  update public.records       set group_id = v_group;
  update public.known_players set group_id = v_group;
  update public.venues        set group_id = v_group;
  update public.live_games    set group_id = v_group;

  -- 舊的 RPC 不帶 group_id，暫時預設寫進這一群（下一步換新 RPC 時拿掉預設）
  execute format('alter table public.records       alter column group_id set default %L::uuid', v_group);
  execute format('alter table public.known_players alter column group_id set default %L::uuid', v_group);
  execute format('alter table public.venues        alter column group_id set default %L::uuid', v_group);
  execute format('alter table public.live_games    alter column group_id set default %L::uuid', v_group);

  -- 第一個管理員邀請：登入後打開 /join/<token>，成為樹兔姆聯盟的管理員
  insert into public.group_invites (group_id, token, role, expires_at)
  values (v_group, encode(extensions.gen_random_bytes(16), 'hex'), 'admin', now() + interval '30 days');
end
$$;

alter table public.records       alter column group_id set not null;
alter table public.known_players alter column group_id set not null;
alter table public.venues        alter column group_id set not null;
alter table public.live_games    alter column group_id set not null;

create index records_group_idx    on public.records (group_id);
create index live_games_group_idx on public.live_games (group_id);

-- ---------- 結果：每張表搬了幾筆、管理員邀請網址 ----------

select
  g.name                                                           as 牌群,
  (select count(*) from public.records r       where r.group_id = g.id) as 紀錄,
  (select count(*) from public.known_players p where p.group_id = g.id) as 牌咖,
  (select count(*) from public.venues v        where v.group_id = g.id) as 場地,
  (select count(*) from public.live_games l    where l.group_id = g.id) as 逐把牌局,
  '/join/' || i.token                                              as 管理員邀請網址,
  i.expires_at                                                     as 邀請到期
from public.groups g
join public.group_invites i on i.group_id = g.id and i.role = 'admin';
