# MS Progress / Monthly Report / Revision Loop 仕様

D-2 MS 進捗、 M-1 月次報告書、 月次ノート、 つくよみ修正依頼 loop の正本仕様。 cockpit の月次モーダル正本を含む。

## MS Progress (= D-2)

`milestone_monthly_progress` (= 月次 % キャッシュ) と `progress_estimate_state` (= 抽出 state) が中核。

> **2026-06-12 全面改訂 (schedule_default_revision_v3)**: AI が進捗を直接書き込む方式を廃止。
> **「N か月計画の MS は 1 か月あたり 100/N % の累積進捗がデフォルトで入る。L2 データからズレが検知されたら通知に確認が来て、まさが認めない限りデフォルト通り」** が基本契約。確定仕様は [`/spec` 3-10 章](../spec/3-10-l2-ms-progress-current-spec.md)。

### `milestone_monthly_progress` 列

| column | 用途 |
|---|---|
| `milestone_key` / `ym` | UNIQUE |
| `progress_pct` | 当月の進捗 % (= 累積) |
| `consumed_pt` | 消費 pt (= reward 計算に使う) |
| `source` | `routine_auto` (= デフォルト月割り、自動) / `pm_manual` / `pm_confirmed` / `pm_rejected` / `criteria_toggle` / `tsukuyomi_revision` (= 人間確定系)。**AI 直接書き込み系 (`tsukuyomi_estimate` 等) は廃止** |
| `confirmed_at` | 確定時刻 (= 人間確定系のみ set) |
| `note` | 月次の動き要約 (= 自然文) |

### `progress_estimate_state` 列 (= 冪等性 state)

| column | 用途 |
|---|---|
| `project_id` / `ym` | UNIQUE |
| `source_hash` | 入力データの hash (= 差分検知) |
| `saved_count` / `skipped_count` / `total_count` | 抽出件数 |
| `llm_model` | 使用 model |
| `message` | エラー / state メッセージ |
| `last_processed_at` | 直近 |

### 進捗の書き込みフロー (= 2026-06-12 schedule_default_revision_v3)

進捗 % の writer は 2 系統に分かれる。**LLM は `milestone_monthly_progress` を一切書かない**。

```mermaid
flowchart LR
  subgraph default[デフォルト按分 — 非LLM]
    A[value_milestones の期間] --> B[Vercel cron ms-schedule-progress 02:30 JST]
    B --> C[全MS スケジュール按分を計算]
    C --> D[milestone_monthly_progress upsert source='routine_auto']
  end
  subgraph revision[ズレ検知 — LLM は提案のみ]
    E[monthly_reports + project_meeting_summaries] --> F[MMOマシン automation 毎時0分]
    F --> G[source_hash 差分検知 + Sonnet 4.6 推定]
    G --> H{デフォルトとの乖離 ±10pt 以上?}
    H -->|no| I[何もしない デフォルト有効]
    H -->|yes| J[ms_progress_revisions INSERT status='pending']
    J --> K[l2_notifications 通知 l2_kind='ms_progress_revision']
    K --> L{まさが はい/いいえ}
    L -->|はい| M[milestone_monthly_progress upsert source='tsukuyomi_revision']
    L -->|いいえ| N[status='discarded' デフォルト有効のまま]
  end
```

- **デフォルト按分**: `/api/cron/ms-schedule-progress` (= Vercel cron、毎日 02:30 JST、非LLM)。active PJ × {当月, 前月} の全MSへ `source='routine_auto'` でスケジュール按分の累積 % を upsert。人間確定系 (PM locked) の行は上書きしない
- **LLM 推定**: MMOマシン automation `amd-os-l3-ms-progress-extract` (毎時 0 分、[8-3 章 §D-2](8-3-l2-extraction-routines-spec.md))。L2 データから推定し、デフォルト按分との乖離が ±10pt 以上のときだけ `ms_progress_revisions` (pending) + 通知を積む。`project_monthly_notes` / `progress_estimate_state` の更新は従来通り
- 旧 PWA `/api/cron/hourly-estimate` は 2026-05-29 に停止済みで、`ALLOW_PWA_LLM_CRONS=1` なしでは disabled response のみ返す

### デフォルト月割り (= 全MS共通、アンカー方式)

2026-06-12 以降、月割りデフォルトは `tag='routine'` 限定ではなく **全MS共通**。「N か月計画の MS なら 1 か月あたり 100/N % の累積進捗がデフォルトで入る」が基本契約。

**さらに同日追補 (アンカー方式)**: まさが確定した月がある MS は、その確定値が按分の起点 (= アンカー) になる。

- `value_milestones.period_start_ym`〜`target_ym` の月数で 100% を割る (1年MSなら毎月 `100/12%`)
- **アンカーが無い MS**: 期間開始前の月は 0%、最終月以降は 100% (従来按分)
- **アンカーがある MS**: その月より前の最新の確定値 (PM locked 行) を起点に `アンカー% + (100/N) × 経過月数` (100 で cap)。例: 3か月MSを 5月に 15% で確定したら、6月デフォルトは 15 + 33.3 = **48.3%** — スケジュール表上は最終月でも勝手に 100% に飛ばない
- **アンカーがある MS は target_ym を過ぎても**、確定アンカーからの月割りで淡々と積み続ける。100% にしたければまさが確定するか、つくよみの修正提案に「はい」と答える
- Vercel cron `/api/cron/ms-schedule-progress` が対象月までの各月を `milestone_monthly_progress.source='routine_auto'` で upsert する (`consumed_pt` も points × 按分%で同時計算)
- PMが `pm_manual` / `pm_confirmed` / `pm_rejected` / `criteria_toggle` / `tsukuyomi_revision` で確定済みの月 (= PM locked) は上書きしない
- `ms_progress_revisions.status='confirmed'` がある月は、その修正値を `tsukuyomi_revision` として再適用し、デフォルトより優先する
- `/api/progress/ms-schedule` のMS別期待進捗も同じアンカー方式で計算する (表示と writer が一致)
- 報酬計算 (`reward-summary.ts`) の非確定月デフォルトも同じアンカー方式 (= 表示と支払いが一致)
- **巻き戻りはこの設計上起きない**: デフォルトは月が進むほど単調増加、AI が直接書く経路は無い。過去に AI 直書きで巻き戻った行 (`source='tsukuyomi_estimate'` / `l2_routine`) も cron が `routine_auto` で自然修復する

### 計画遅延通知 (= l2_kind 'ms_schedule_delay')

`target_ym` を過ぎたのに進捗が 100% 未満の MS は、毎日の cron が通知カード「**D-2 MS計画遅延**」を `/notifications` に積む (importance 2)。

- 検知対象は当月分のみ。「⏰ {PJ名} / {MS名} が計画遅延 (期限 {target_ym}, 現在 {pct}%)」形式
- 期限後の当月行が無いMS、または翌月以降の初期値0%行だけがあるMSは、その月以前の最新進捗を現在値として見る。target_ym 月に100%まで進んでいるMSを、翌月の行が無い/初期0%なだけで0%遅延扱いしない。
- 対応方法: 月次進捗モーダルで実態の % を確定するか、つくよみの修正提案に「はい」、あるいは MS の `target_ym` を見直す
- 100% に到達するなど遅延が解消したら、翌日の cron が同じ通知を自動で消す
- アンカーが無い MS は最終月に 100% になる (按分の自然な帰結) ので、遅延通知の対象にならない

### LLM 推定の役割 (= 提案のみ)

LLM (Sonnet 4.6) は L2 データから累積進捗を推定するが、**書くのは `ms_progress_revisions` (pending) と通知だけ**。

- デフォルト按分との乖離が ±10pt 未満なら何もしない (= デフォルトのまま)
- ±10pt 以上で `ms_progress_revisions` INSERT + `l2_notifications` (l2_kind=`ms_progress_revision`) を upsert
- PM locked の月は提案も skip。discarded 済みと同値の再提案、pending 重複も抑止
- 80%以上・100% の提案には、成果物が完成・完了・確定・提出・承認済・レビュー可能になった直接証拠が必要。面談、関心表明、VC/DD開始、準備、着手、進行中だけでは高進捗を提案しない
- まさが通知の「はい」または revision PATCH で confirm するまで、進捗はデフォルト月割りのまま

### `milestone_responsibility` (= per-MS のメンバーシェア)

| column | 用途 |
|---|---|
| `milestone_id` / `member_id` / `role` | UNIQUE |
| `share` | 0.0-1.0 (= per-MS のシェア) |
| `role` | `担当` / `補助` 等 |
| `task_description` | 担当領域 |

GAS `rv2_calcRewardSummary` が報酬計算時に `share` を掛けて per-member 配分を出す。

### `milestone_sub_items` (= MS のサブアイテム)

| column | 用途 |
|---|---|
| `sub_item_id` | text PK |
| `milestone_id` | 親 MS |
| `title` | サブアイテム名 |
| `weight` | 重み (= デフォルト 1) |
| `status` | `open` / `done` |
| `assignee` | 担当者 |

進捗 % の集計に使う (= sub_items の `status='done'` の重み比率)。

## 月次報告書 (= M-1、 `monthly_reports`)

`monthly_reports` の primary writer は Claude Code Routine `amd-os-l2-monthend-evidence` の M-1 phase。毎月25日に、5 生データと OS 内 L2 を材料として LLM がナラティブ本文を生成し、validated outbox 経由で非 LLM helper が Supabase に反映する。旧 Codex automation `AMD OS M-1 月次報告抽出` (`amd-os-l2`) は **PAUSED** で、定期 writer として復活させない。

対外提出版は、外部関係者の個人別活動報告にしない。共同研究者・大学教員・協力先のフルネームを本文・表・打合せ名に置かず、PJの進展、研究チーム・関係機関との協議、共同で確認する条件として記述する。氏名が様式上必要な場合も本人・提出先と合意した表記または姓＋敬称・役職に留める。個人名＋敬称・役職、候補者ラベル、外部関係者を「巻き込む」「動かす」表現は、Fableの自己検査と保存前validatorの両方で拒否する。

提出版PDFは同じPJの前月実提出書式を継承する。KUTEは2026年8月の修正版の書体・表幅・余白・見出しを使い、前月にないヘッダーを追加しない。SOLは2026年8月31日に愛媛大学へ送付した添付PDFの書式を使い、提出先・対象月・取扱注意の上部ヘッダーを維持する。Driveにある別組版の6ページ版を基準にしない。CXは章立てのOS報告書とNIMSへ送付した従事時間表を区別する。下部フッター・ページ番号は表示せず、本文終了後にヘッダーやフッターだけの空白最終ページを生成しない。実装はCSSの名前付き `@page` を使わず、文書内で唯一の既定 `@page` を `isSubmission` に応じて丸ごと差し替える。名前付き `@page` と `page` プロパティを本文要素にだけ適用すると、指定が途切れた場所で常に既定 `@page` (社内版仕様) へフォールバックし、本文終了後に社内版のヘッダー・フッターだけの余分な最終ページが出る事故になるため、名前付き `@page` は使わない。

**🚨 課金注意 (2026-05-29 訂正)**: R313 は単なる deterministic 集約ではない。AMD-Report GAS 現物では、未生成レポートや差分ありレポートのときに R303 generator 経由で Anthropic Claude API を呼ぶ。`run_monthlyReportCron` trigger が有効なら token 課金が発生しうるため、「R313 = LLM 不使用」と書かない。2026-05-29 実画面確認時点では `run_monthlyReportCron` / `run_L2CronDaily` trigger は存在しない。

これは月次報告書の生成停止ではない。`monthly_reports` は OS の必須データで、定期生成は月末の Claude task が担う。月次モーダルは非 LLM の直接編集・保存・確定だけを提供する。旧 `/api/report/generate` と `/api/monthly-report/edit-by-tsukuyomi` は 410 で停止し、旧 daily Codex automation や、対象範囲・費用意図が曖昧な有料 API trigger を復活させない。backfill route は通常 UI へ出さず、対象と費用を確認した手動復旧に限定する。

内部保存版と提出版は同じ帳票ではない。内部版は従来の固定8見出しで `monthly_reports` に保存し、PWAの社内レビュー帳票で確認する。提出版は `monthly_reports_external.body_md` に保存し、KUTEでは2026年8月の実提出修正版を基準とする6章の連続文書として印刷する。月次モーダル右上の `社内版を確認・編集` / `提出版を確認・編集` は同格の入口で、それぞれを開いた紙面上で見出し・段落・表だけをその位置で編集する。提出版の保存内容は提出版の正本へ直接反映され、社内版本文は変わらない。社内版はまず draft に保存し、確定版を置き換えるのは明示的な `確定版に反映` だけとする。生成時は内部版だけでなく当月source bundleと前月実提出版も渡し、前月版は構成・文体・情報密度だけを参照する。外部版helperは主要章、表、本文長、末尾定型、生データ残骸、姓表記、e-Rad表記を検査してから反映する。

内部版 LLM の入力は `evidence_bundle` / `previous_internal_md` / `members` / `audit_metadata` に分ける。本文に使えるのは確認済み事実をまとめた `evidence_bundle` と前月版の構成参照だけ。`audit_metadata` の件数、source refs、既存 draft の処理経緯は検証・readback 用であり、本文へ書かない。出力は会議順や source 順ではなく業務領域ごとに統合し、概要は当月の主進展、並行進展、判断・リスク、来月の焦点を3〜5文でまとめる。

### 編集履歴 (v0.34.0 追加、校正台帳)

印刷ビュー (`/project/[projectId]/report/[ym]/print`) の固定ツールバー直下に、社内版・提出版それぞれの最終更新帯 (更新者・日時・操作) と「編集履歴を見る」ボタンを常時表示する。開くとdesktopは右側パネル、mobileは下からのシートで、社内版・提出版タブ、時系列一覧 (更新者・日時・操作・自動生成か人編集か・変更した章) を表示し、行を開くと変更前後の正確な差分を確認できる (復元操作は無し)。

正本テーブルは `monthly_report_edit_history`。本文保存 (draft_save / confirm / external_save) と履歴追記は RPC (`monthly_report_internal_save` / `monthly_report_external_save`) 内で1トランザクションにまとめ、一方だけ成功する状態を作らない。RPCを経由しない直接書込みも AFTER トリガーが `automation` として最低限捕捉する安全網を持つ。過去の手動編集差分は復元不能なため、migration 適用時点の既存行は「詳細差分なし」の legacy 記録として安全にseed済み。`manual-update` (社内版直接編集) は印刷ビューと同じ admin-only に統一し、`report/fix` (確定操作) は `confirmed_by` を必ず保存する。詳細は [`/spec` 3-2 章「編集履歴」節](../spec/3-2-monthly-reports-current-spec.md) が正本。

印刷用PDFの旧「改訂履歴」は「版・発行履歴」に改名し、確定・発行など大きな節目だけを残す。個別の編集履歴はPDFへ出さない。

### `monthly_reports` 列

| column | 用途 |
|---|---|
| `report_id` | UNIQUE text PK |
| `project_id` / `ym` | UNIQUE |
| `draft_content` | draft 段階の markdown |
| `final_content` | 確定版 markdown |
| `status` | `pending` / `draft` / `final` |
| `collection_summary_json` | 5 生データ集計の jsonb |
| `generated_at` / `fixed_at` | 生成 / 確定時刻 |
| `slide_file_id` | Slide file ID (= Drive) |
| `pdf_file_id` | PDF file ID (= Drive) |
| `last_cron_at` | 直近 cron 実行 |
| `section_members` | 担当メンバーセクション |
| `pl_review_requested_at` / `pl_review_requested_by` | PL レビュー依頼 |
| `confirmed_by` | 確定者 |

### 生成フロー

```mermaid
flowchart TD
  A[5 生データ + OS内L2] --> B[Claude task L2M-1 月次報告書生成]
  B --> C[amd-os-ms/outbox monthlyReports JSON]
  C --> D[非LLM applier + 品質検査]
  D --> E[monthly_reports.status='draft']
  E --> F[PWA cockpit 月次モーダル]
  F --> G[PL レビュー依頼]
  G --> H[修正依頼ループ &lpar;monthly_report_revisions&rpar;]
  H --> I[final_content 確定]
  I --> J[status='final', fixed_at set]
```

### Backfill

休止期間 (= `project_freeze_periods.status='active'`) の PJ は monthly reports が空欄になる。 `/api/cron/freeze-period-backfill` (= manual operation) が Sonnet で休止期間サマリを生成、 `freeze_period_backfills` に保存する。

通常月の backfill は `/api/cron/monthly-reports-backfill` (= manual operation、 [6-1 章](6-1-operations-settings-spec.md))。Vercel cron には登録しない。必要な月・件数を確認してから手動で使う。

## 月次ノート (= `project_monthly_notes`)

MS 管理対象外 PJ (= `project_category='advisor'`) 用、 およびすべての PJ で MS 進捗とは別に「その月の動き要約」を残す。

### `project_monthly_notes` 列

| column | 用途 |
|---|---|
| `project_id` / `ym` | UNIQUE |
| 内容列 (= `note_md` 等) | jsonb / text |

`progress-estimator` が `monthly_reports` + `project_meeting_summaries` を寄せて `project_monthly_notes` を更新する (= advisor 系 PJ や MS 不在月の補助情報源)。

## 修正依頼 Loop (= つくよみとのチャット)

MS 進捗の修正依頼と、 月次報告書の修正依頼は **チャット型 loop**。 単発の「これに直して」ではなく、 つくよみとの往復で固める。

### MS 進捗修正 (= `ms_progress_revisions` + `ms_revision_messages`)

```mermaid
flowchart LR
  A[まさ: 90% は違う、 70% にして] --> B[ms_progress_revisions INSERT]
  B --> C[つくよみ: なぜ 70%? 根拠は?]
  C --> D[ms_revision_messages 蓄積]
  D --> E[まさ: 根拠回答]
  E --> F[つくよみ: revised_pct 提案]
  F --> G{まさ確認}
  G -->|OK| H[ms_progress_revisions.status='confirmed']
  H --> I[milestone_monthly_progress.progress_pct 更新]
  G -->|追加修正| C
```

### `ms_progress_revisions` 列

| column | 用途 |
|---|---|
| `project_id` / `milestone_id` / `ym` | 対象 MS |
| `current_pct` / `current_note` | 修正前 |
| `revised_pct` / `revised_note` | 修正後 |
| `status` | `pending` / `confirmed` / `discarded` |
| `requested_by` / `confirmed_by` | アクター。つくよみ自動提案は `requested_by='system:tsukuyomi-estimate'` |

### つくよみ自動提案の confirm/discard (= 通知の「はい/いいえ」)

LLM がデフォルト按分との乖離 ±10pt 以上を検知して積んだ revision は、`l2_notifications` に **`l2_kind='ms_progress_revision'`** (= ラベル「D-2 MS進捗修正提案」) で通知される。通知カードの「はい/いいえ」で完結する:

- **はい** → revision confirm。`milestone_monthly_progress` に `source='tsukuyomi_revision'` (= PM locked) で upsert、`consumed_pt` 再計算、`tsukuyomi_learnings` / `member_ms_activities.learned_addendum` 蓄積、報酬 summary 再同期まで一括実行
- **いいえ** → `status='discarded'`。`milestone_monthly_progress` は触らない (= デフォルト月割りが有効のまま)。同値の再提案は抑止される
- `/api/progress/revisions` の PATCH (confirm/discard) でも同じ処理になる (= 通知経路と revision 画面経路は等価)

### `ms_revision_messages` 列 (= conversation)

| column | 用途 |
|---|---|
| `revision_id` | 紐付け `ms_progress_revisions` |
| `sender_kind` | `user` / `tsukuyomi` / `system` |
| `body` | メッセージ本文 |
| `created_at` | 時系列 |

### MS 進捗の「メンバー提案」 (= `ms_progress_proposals` + `ms_proposal_messages`)

mypage で SU 側メンバーが「自分はこの MS を 50% やったよ」と提案する経路 (= まだ未確定):

| `ms_progress_proposals` | 用途 |
|---|---|
| `member_id` | 提案者 |
| `project_id` / `milestone_id` / `ym` | 対象 |
| `suggested_pct` / `suggested_text` | 提案 |
| `status` | `pending` / `accepted` / `rejected` |
| `reject_reason_raw` | 却下理由 |
| `reviewed_by` / `reviewed_at` | レビュー |

提案 → admin or PM が confirm → `ms_progress_revisions` 経由で `milestone_monthly_progress` に反映。自動推定が後から走っても、confirmed revision が対象月のロックとして再適用される。

### 月次報告書修正 (= `monthly_report_revisions` + `monthly_report_revision_messages`)

同じパターン。

| column | 用途 |
|---|---|
| `project_id` / `ym` | 対象 monthly_report |
| `instruction` | 修正指示 (= 自然文) |
| `requested_by` | 依頼者 |
| `revised_content` | つくよみ提案の修正版 |
| `status` | `pending` / `applied` / `discarded` |

confirm されたら `monthly_reports.draft_content` を `revised_content` で置き換え。 `applied_at` セット。

## Cockpit 月次モーダル

`/project/[projectId]/cockpit` で月見出し (= `YYYY.MM稼働分`) クリック → `CockpitMonthlyModal` が開く。 ここでまさ / PM が見るもの:

| ブロック | 内容 |
|---|---|
| 月次報告書 | `monthly_reports.draft_content` / `final_content` と `monthly_reports_external.body_md`。`社内版を確認・編集` / `提出版を確認・編集` は同格の印刷表示リンク (`template=internal`/`submission`) で、開いた紙面上の見出し・段落・表をその場で編集する。提出版は提出版の正本へ保存し、社内版は下書き保存後に明示操作でのみ確定版へ反映する |
| MS 進捗 (per-MS) | `milestone_monthly_progress.progress_pct`、 cumulative bar、 修正依頼ボタン |
| MTG サマリ (当月) | `project_meeting_summaries` で当月 ym のもの |
| 経営ハイライト (当月) | `project_strategy_signals` で当月 ym のもの |
| 月次ノート | `project_monthly_notes` |

PM routine step 行や `?step=` query からこのモーダルを開いてはいけない。月次モーダルは月次カードから開く現行導線に限定し、stepId 別モーダルを再導入しない。

## 抽出 cron / Run Now

| operation | 役割 | cadence |
|---|---|---|
| `amd-os-l2-monthend-evidence` M-1 phase | M-1 Claude Code Routine (= primary、内部版→提出版→PDF) | 毎月25日 16:00 JST |
| `AMD OS M-1 月次報告抽出` (`amd-os-l2`) | 旧 Codex automation | **PAUSED / 復活禁止** |
| `/api/cron/ms-schedule-progress` | D-2 デフォルト按分 writer (= Vercel cron、非LLM) | daily 02:30 JST |
| `claude-l3-ms-progress-extract` | D-2 ズレ検知 → revision 提案 (= MMOマシン automation) | 毎時 0 分 |
| `pwa-hourly-estimate` | 旧 PWA fallback。停止中 | disabled |
| `manual-monthly-reports-backfill` | 月次報告書を Sonnet で生成 | 手動 |
| `manual-freeze-period-backfill` | 休止期間 PJ の reports + meetings 統合 | 手動 |

[6-1 章](6-1-operations-settings-spec.md) に詳細。定期 cron として PWA hourly-estimate は使わない。月次モーダルの「AIで再推定」は `POST /api/progress/estimate` の明示操作で、定期抽出とは別導線。

## トラブル時

| 症状 | 確認場所 |
|---|---|
| 月次モーダルで MS 進捗が出ない | `milestone_monthly_progress` の該当 ym 行、 `value_milestones.is_active=true`、 `value_milestones.period_start_ym`/`target_ym` が入っているか (= 按分計算の入力) |
| 進捗 % が更新されない | `/api/cron/ms-schedule-progress` の実行ログ (= デフォルト按分 writer)。LLM 側は `progress_estimate_state.source_hash` / `amd-os-l3-ms-progress-extract` 実行履歴 (= 提案のみで % は書かない) |
| 進捗が想定よりズレてる | 通知の `ms_progress_revision` (= D-2 MS進捗修正提案) が pending で待ってないか。「はい」で confirm するまでデフォルト月割りのまま。確定済みの月があるなら、その確定値起点のアンカー按分になっているか (= 進みすぎに見えるときは過去の低い確定値が無いか) |
| 期限切れMSが 100% にならない | 仕様通り。アンカーがある MS は target_ym 超過後も確定値起点の月割りを継続する。「D-2 MS計画遅延」通知が出るので、実態に合わせて確定するか target_ym を見直す |
| 修正依頼が反映されない | `ms_progress_revisions.status='confirmed'`、 `milestone_monthly_progress` 該当行が `source='tsukuyomi_revision'` で更新されているか |
| 月次報告書が空 | `amd-os-l2m1-monthly-report` の実行履歴、`amd-os-ms/outbox` の applied/failed、`monthly_reports.collection_summary_json`。旧 `amd-os-l2` / R313 trigger は復活させない |
| 休止 PJ の月が空 | `project_freeze_periods.status='active'`、 `manual-freeze-period-backfill` 実行 |
| advisor PJ で MS が出る | `projects.project_category='advisor'` の判定、 月次ノート側に寄せる ([2-6 章](2-6-admin-ops.md)) |

## 関連

- 設計: [`pwa/design/ms_progress.md`](../design/ms_progress.md) (= MS 進捗詳細)
- 設計: [`pwa/design/progress_estimation.md`](../design/progress_estimation.md) (= つくよみ MS 推定アルゴリズム)
- 設計: [`pwa/design/meeting_summaries.md`](../design/meeting_summaries.md) (= MTG サマリ正本)
- 8-3 章 [L2 Extraction Routines §D-2](8-3-l2-extraction-routines-spec.md) (= D-2 抽出 routine)
- 2-3 章 [PJ コックピットの見方](2-3-pj-cockpit.md) (= 月次モーダル UI)
- 6-6 章 [Member Ops / 請求書発行 / Prompt](6-6-member-billing-prompts-spec.md) (= mypage 月次進捗表示)
- 8-1 章 [Knowledge Admin / Tsukuyomi](8-1-knowledge-admin-tsukuyomi-spec.md) (= dialog 対話型ループ全体)
- 6-1 章 [Operations Settings](6-1-operations-settings-spec.md) (= cron Run Now)

### 2026-10-04 月次報告書の対象期間

月次報告書の対象期間は、社内版・提出版とも対象月の1日〜末日とする。末日は暦から計算し、30日・31日・2月28日／うるう年29日に対応する。生成日・作成日・証跡の確認日とは分け、25日に生成しても対象期間を25日で切らない。本文には生成時点で確認済みの実績だけを記載し、未実施の予定を実績化しない。26日〜末日の実績は当月分の追補対象とし、翌月分へ移さない。既存の確定稿は自動上書きせず、必要な追補は既存の編集・保存経路で行う。

生成日は毎月25日16:00 JSTを維持する。

### 2026-10-05 月報を選ぶ・直す・保存する

「PJ管理 → 月次報告書」の上部で対象月と社内版/提出版をプルダウンで選び、同じ行の「編集する」から紙面を直す。提出版の保存、社内版の下書き保存・確定版反映に合わせてPDFをOSドライブと共有ドライブへ自動保存する。PDF専用の保存ボタンはない。OSドライブでは「月次報告書 → 対象月 → 提出版.pdf / 社内版.pdf」から開く。PDFの配置に失敗しても本文は保存済みなので、表示された理由を確認して同じ保存ボタンを押すとPDFだけを再試行できる。編集履歴は紙面の末尾から開く。最終更新者・日時・変更箇所・差分は履歴内で確認できる。

PDF参照の記録は本文一致条件付きの `monthly_report_pdf_record` RPCで更新する。長文本文はPOST bodyへ渡し、URL長制限でPDF保存だけが失敗する状態を防ぐ。失敗後の再試行でも本文と編集履歴を増やさない。

サーバーPDFでは同梱日本語fontの読み込み完了を確認してから出力する。Macの日本語fontへのfallbackに依存せず、生成後のPDFを画像化して文字の欠落がないことを検収する。

社内版PDFの表紙は、画面余白を印刷余白に重ねず1ページに収める。

2026-10-06: 月次報告書を開くと、日本時間で毎月24日までは前月、25日からは当月が選ばれる。たとえば10月6日は9月、10月25日は10月。未生成の月は未生成と表示され、別の月はプルダウンから選べる。手動選択は更新で戻らない。

2026-11-30：月次報告書の作成日は、対象月の末日。11月分なら11月30日が社内版の表紙と提出版の作成日欄、新しく出力するPDFに表示される。
