-- 2026-11-29 まさ指示: SOLの9・10月計算分を、本人向け配分額で月次確定する。
-- 通知書の発行・送付や振込済みの登録は行わない。保存済み配分は報酬再計算から保護される。
-- かるは2026-10-02の計算記録、ちこは2026-10-08の本人宛画像とも照合済み。
do $$
declare
  matched_count integer;
begin
  with expected(ym, member_id, total_pay) as (
    values
      ('202609', 'ID003', 136400::numeric),
      ('202609', 'ID007',  92300::numeric),
      ('202610', 'ID003', 118200::numeric),
      ('202610', 'ID007',  80000::numeric)
  )
  select count(*) into matched_count
  from expected e
  join public.billing_cycles b on b.project_id = 'p21' and b.ym = e.ym
  cross join lateral jsonb_array_elements(coalesce(b.reward_summary_json->'members', '[]'::jsonb)) m
  where m->>'memberId' = e.member_id
    and (m->>'totalPay')::numeric = e.total_pay
    and (m->>'regularPaidYen')::numeric = e.total_pay
    and (m->>'extraPaidYen')::numeric = 0;
  if matched_count <> 4 then
    raise exception 'SOL 2026/09-10 payout cache does not match the four reviewed amounts';
  end if;

  insert into public.monthly_reward_payout
    (project_id, ym, member_id, earned_pt, base_pay, bonus_pt, total_pay)
  select b.project_id, b.ym, m->>'memberId',
    (m->>'earnedPt')::numeric, (m->>'basePay')::numeric,
    (m->>'bonusPt')::numeric, (m->>'totalPay')::numeric
  from public.billing_cycles b
  cross join lateral jsonb_array_elements(b.reward_summary_json->'members') m
  where b.project_id = 'p21'
    and ((b.ym = '202609' and m->>'memberId' in ('ID003', 'ID007'))
      or (b.ym = '202610' and m->>'memberId' in ('ID003', 'ID007')))
  on conflict (project_id, ym, member_id) do nothing;

  with expected(ym, member_id, total_pay) as (
    values
      ('202609', 'ID003', 136400::numeric),
      ('202609', 'ID007',  92300::numeric),
      ('202610', 'ID003', 118200::numeric),
      ('202610', 'ID007',  80000::numeric)
  )
  select count(*) into matched_count
  from expected e
  join public.monthly_reward_payout p
    on p.project_id = 'p21' and p.ym = e.ym and p.member_id = e.member_id
  where p.total_pay = e.total_pay;
  if matched_count <> 4 then
    raise exception 'SOL 2026/09-10 saved payout allocations do not match the reviewed amounts';
  end if;
end $$;
