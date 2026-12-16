-- ============================================================
-- 0011 罰台（喊碰不碰）
--   live_game_hands.result 多一種 'penalty'：loser_seat 是喊碰不碰的人，winner_seats[1] 是被喊碰的人，
--   tais[1] 是罰的台數（目前固定 1）。只算台數 × 每台，賠被喊碰的那家；不加底、不加莊台、不抽東，
--   不算一把（不換莊、不加連莊、局數不動）。規則與 src/lib/handReplay.ts 一致。
--   在 0009 之後執行（重播函式以 0009 為基礎）。
-- ============================================================

alter table public.live_game_hands drop constraint live_game_hands_result_check;
alter table public.live_game_hands
  add constraint live_game_hands_result_check
  check (result in ('discard', 'self_draw', 'draw', 'false_win', 'penalty'));

create or replace function private.replay_live_game(p_game_id uuid)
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
    elsif h.result = 'false_win' then
      if v_n_wins <> 1 then
        raise exception '%詐胡只能有一位詐胡者', v_prefix;
      end if;
      if h.loser_seat is not null then
        raise exception '%詐胡不能有放槍者', v_prefix;
      end if;
    elsif h.result = 'penalty' then
      -- 罰台（喊碰不碰）不是一把，只是一筆罰款
      if h.loser_seat is null or h.loser_seat not between 0 and 3 then
        raise exception '%請選擇喊碰不碰的人', v_prefix;
      end if;
      if v_n_wins <> 1 then
        raise exception '%請選擇被喊碰的人', v_prefix;
      end if;
      if h.winner_seats[1] = h.loser_seat then
        raise exception '%被罰的人和被喊碰的人不能是同一位', v_prefix;
      end if;
      if h.tais[1] < 1 then
        raise exception '%罰的台數至少 1 台', v_prefix;
      end if;
      if exists (select 1 from unnest(h.top_up) as t where t > 0) then
        raise exception '%罰台不能補東', v_prefix;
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

    -- 莊家胡牌時，填的總台數要含莊台（詐胡不是真的胡牌，不檢查）
    if h.result not in ('false_win', 'penalty') then
      v_min_tai := v_streak * 2 + 1;
      for i in 1 .. v_n_wins loop
        if h.winner_seats[i] = v_dealer and h.tais[i] < v_min_tai then
          raise exception '%莊家胡牌的台數不能少於 % 台（含莊台）', v_prefix, v_min_tai;
        end if;
      end loop;
    end if;

    -- ---------- 計分（與 handReplay.ts 的 scoreHand 一致） ----------
    v_amounts := array[0, 0, 0, 0];

    -- 罰台：只算台數賠被喊碰的那家（不加底、不加莊台、沒有東錢），牌局狀態不變
    if h.result = 'penalty' then
      v_pay := h.tais[1] * g.tai_amount;
      v_amounts[h.loser_seat + 1] := -v_pay;
      v_amounts[h.winner_seats[1] + 1] := v_pay;
      for s in 1 .. 4 loop
        a_names := a_names || v_names[s];
        a_amounts := a_amounts || v_amounts[s];
        a_jiangs := a_jiangs || v_jiang;
      end loop;
      continue;
    end if;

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
    elsif h.result = 'false_win' then
      -- 詐胡者賠另外三家，每家一份；閒家詐胡時賠莊家那份另加莊台（2 × 連莊 ＋ 1），莊家詐胡不加
      v_winner := h.winner_seats[1];
      v_bonus := 0;
      if v_winner <> v_dealer then
        v_bonus := v_streak * 2 + 1;
      end if;
      for s in 0 .. 3 loop
        if s <> v_winner then
          v_pay := g.base_amount + h.tais[1] * g.tai_amount;
          if s = v_dealer then
            v_pay := v_pay + v_bonus * g.tai_amount;
          end if;
          v_amounts[s + 1] := v_amounts[s + 1] + v_pay;
          v_amounts[v_winner + 1] := v_amounts[v_winner + 1] - v_pay;
        end if;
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

    -- ---------- 換莊與局數；北底之後進入下一將。詐胡比照流局 ----------
    v_keeps := h.result in ('draw', 'false_win') or v_dealer = any (h.winner_seats);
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
