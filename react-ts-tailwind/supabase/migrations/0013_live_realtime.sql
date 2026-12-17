-- ============================================================
-- 0013 逐把牌局即時同步（Supabase Realtime）
--   - 把 live_games 加進 supabase_realtime publication：記一把、刪一把、開局、結束、放棄都會更新 live_games
--     （save_hand、delete_hand 會順便更新 updated_at），前端收到變更就重新抓牌局。
--   - 收得到哪些牌局照 live_games 的 RLS（牌群成員）；看板連結沒登入的人收不到，仍是切回畫面時重新讀。
--   - live_game_hands 不加：一把的細節前端重新抓就有，少一份訊息量。
-- 在 0012 之後執行。
-- ============================================================

-- Supabase 專案本來就有這個 publication；本機測試資料庫沒有時才建立
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end
$$;

alter publication supabase_realtime add table public.live_games;
