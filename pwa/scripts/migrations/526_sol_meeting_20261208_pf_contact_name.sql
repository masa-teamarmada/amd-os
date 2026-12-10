-- 526: SOL（p21）2026-12-08 定例MTGの会議カードで、パートナーズファンドの担当者名を直す。
--   自動要約が担当者を「谷内さん」と書いていた。まさの確認（2026-12-10）で正しくは「種市さん」。
--   対象: project_meeting_summaries の meeting_id = qpnjdh9aa2fbpmhl1srp29dv1c_20261208T020000Z
--         next_actions（2か所）と narrative_md（3か所）。ほかの列は変えない。
-- 生成: えいみ 2026-12-10（SOLセッション）。
begin;

do $do$ begin
  if not exists (select 1 from project_meeting_summaries
                 where meeting_id = 'qpnjdh9aa2fbpmhl1srp29dv1c_20261208T020000Z'
                   and (next_actions::text like '%谷内さん%' or narrative_md like '%谷内さん%')) then
    raise exception '526: 直す対象の記載が見つからない';
  end if;
end $do$;

update project_meeting_summaries
   set next_actions = replace(next_actions::text, '谷内さん', '種市さん')::jsonb,
       narrative_md = replace(narrative_md, '谷内さん', '種市さん'),
       updated_at = now()
 where meeting_id = 'qpnjdh9aa2fbpmhl1srp29dv1c_20261208T020000Z';

do $do$ begin
  if exists (select 1 from project_meeting_summaries
             where meeting_id = 'qpnjdh9aa2fbpmhl1srp29dv1c_20261208T020000Z'
               and (next_actions::text like '%谷内%' or narrative_md like '%谷内%')) then
    raise exception '526: 置き換えが残っている';
  end if;
end $do$;

commit;
