-- 2026-11-29 まさ確定: あびの11月以降の稼働報酬は毎月税抜40,200円。
-- 63,960円はポイント方式の旧試算であり、固定報酬の正本から除く。
update public.project_fixed_monthly_rewards
set member_amounts_json = jsonb_set(member_amounts_json, '{ID009}', '40200'::jsonb),
    reason = '2026-11-29 まさ確定。2026年11月以降、あびの稼働報酬は毎月税抜40,200円固定。こうは19,500円。ポイント方式の63,960円試算は適用しない。'
where project_id = 'p19' and effective_from_ym = '202611'
  and member_amounts_json->>'ID009' = '63960';
