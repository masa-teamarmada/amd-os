# L2M-1 Monthly Reports 仕様 (v3.1 — 2026-08-29 まさ確定: 毎月25日発火)

> **この章は何か**: `monthly_reports` / `monthly_reports_external` の writer、内部保存版 + 対外提出版の 2 段生成、毎月25日発火の Claude Code Routine、`llm_prompts` DB 管理化、旧 Codex `amd-os-l2` と旧ローカル Scheduled Task の廃止を固定する章。運用者向けの説明は `/manual/3-2-data-and-extraction` と `/manual/8-3-l2-extraction-routines-spec` にも残す。

> **2026-07-31 current**: M-1単独のローカルScheduled Taskは廃止し、Claude Code Routinesの `amd-os-l2-monthend-evidence` にM-1〜M-3を統合する。モデルはFable 5固定で、`claude` CLI、従量課金API、別モデル、subagent/workflowへフォールバックしない。M-1はリポジトリ内の `pwa/scheduled-tasks/shared/kaku-report/SKILL.md` を必読とする。

## v1 → v3 の要点差分 (2026-07-31)

| 観点 | v1 (〜2026-06-30) | v2 (2026-07-01〜) |
|---|---|---|
| primary writer | Codex automation `amd-os-l2` (name="AMD OS M-1 月次報告抽出") | Claude Code Routine `amd-os-l2-monthend-evidence` のM-1 phase |
| 実行環境 | Codex Desktop MMOマシン (gpt-5.5 + reasoning_effort=high) | `claude.ai/code/routines`、Fable 5固定、サブスク定額枠 |
| schedule | daily 05:30 JST (毎日) | **毎月25日 16:00 JST** (cron UTC `0 7 25 * *` + Phase 0 で JST 25日判定。2026-08-29 まさ確定、旧: 月末候補日 `0 7 28-31 * *` + 最終日判定) |
| 出力 | 内部保存版のみ (`monthly_reports.final_content`) | **内部保存版 + 対外提出版**の 2 段生成 (`monthly_reports.final_content` + `monthly_reports_external.body_md` + PDF) |
| 対象判定 | 全 active/sales PJ (対外提出義務の概念なし) | `projects.monthly_report_scope IN ('internal_only','internal_and_external')` の 3 状態 enum |
| プロンプト | SKILL.md / prompt に直書き | `llm_prompts` table 正本 (`prompt_key='l2m1.monthly_report.internal.v2'` / `'l2m1.monthly_report.external.v2'`)、admin UI で編集可能 |
| PDF 生成 | なし | Claude Code Routine が一時ディレクトリでpandoc + Chrome headlessを実行し、提出版検証後にDriveへ配置する。固定ローカルパスへフォールバックしない |
| 品質検証 | なし | `kaku-report` の13項目自己検査に加え、`scripts/ms_progress_review_tool.mjs validate-monthly-report` と PWA の `monthly-report-quality.ts` が固定8章、概要3〜5文、業務領域別の統合、生成ログ・生ログ・途中省略の不在を draft/final 書き込み前に検証し、`eLAD` を `e-Rad` へ正規化する。対外版は外部関係者のフルネーム、個人名＋敬称・役職、候補者ラベル、外部関係者を動かす表現を保存前に拒否し、`strip_internal_jargon.py` が code_name / 内部用語を検査する |
| Slack 通知 | なし (Codex automation は run summary のみ) | まさ DM に集約 (`scripts/send-eimi-slack.mjs` = GAS webapp えいみ persona bot 経由)、PJ チャンネルには投げない |
| 通知タイミング | なし | Phase 2.1 (開始) + Phase 2.7 (PJ 完了、scope 別 4 パターン) + Phase 3 (全体サマリ) |

## 正本テーブル

| table | 用途 |
|---|---|
| `monthly_reports` | 内部保存版の PJ × ym 月次レポート本文。`draft_content` と `final_content` を持つ |
| `monthly_reports_external` | **v2 新設**。対外提出版の PJ × ym レポート本文 (`body_md`) + PDF リンク + jargon check 結果。1 PJ × 1 ym で UNIQUE |
| `monthly_report_edit_history` | **migration 223 新設**。社内版・提出版の生成・保存・確定を、実行者・変更章・変更前後本文とともに append-only で記録する |
| `source_cache` | Gmail / Slack などの source refs / short snippet / hash 証跡。no-data 判定の正本ではない |
| `llm_prompts` | プロンプト本文の正本。`prompt_key='l2m1.monthly_report.internal.v2'` / `'l2m1.monthly_report.external.v2'` の 2 本。admin UI で編集可能 |
| `llm_prompt_revisions` | プロンプト書き換え履歴 (admin UI 経由 save 時に 1 行追加) |
| `projects.monthly_report_scope` | routine 対象範囲 3 状態 enum (`'none'` / `'internal_only'` / `'internal_and_external'`) |
| `projects.work_content` | 業務内容配列 (対外版の第 N 領域章に展開) |
| `projects.report_local_alias` | ローカル output ディレクトリ命名 (KUTE / SX / AMD 等) |
| `projects.report_extra_allow_terms` | 対外版 jargon check の allow_list |
| `contracts.tax_basis` | 税基準 (`'included'` / `'excluded'`)、業務委託料表記に直結 |
| `contracts.recipient_emails` | 送付確認 to: マッチ用 email 一覧 |
| `project_documents.delivered_to_client_at` | 顧客に正式に渡した時刻 |

`monthly_reports` は後続 L2 の一次入力になるため、完全版を待たず、確認済み事実だけでも draft を積む。

`llm_prompts` の 2 本は DB 正本。外部版の2026-07-27時点の本文は `scripts/migrations/194_monthly_report_prompts_v2_rewrite.sql`、内部版の現行本文は `scripts/migrations/195_internal_monthly_report_writer_v3.sql` に記録する。内部版は固定8見出し (概要/今月進んだこと/重要な判断・合意/顧客・共同研究・外部関係者の動き/技術・知財・実験・資料/リスク・未確定事項/来月の焦点/根拠) を維持する。LLMへ渡す `evidence_bundle` と監査用 `audit_metadata` は分離し、件数、source refs、draft更新経緯などの監査メタを本文へ書かない。概要は3〜5文、今月進んだことは会議順・source順ではなく業務領域単位で統合する。

## 現行 writer (v2)

| 項目 | 値 |
|---|---|
| primary writer | Claude Code Routine `amd-os-l2-monthend-evidence` のM-1 phase |
| routine表示名 | `AMD OS L2 月末抽出 (M-1月次レポート/M-2 XRL/M-3経営シグナル)` |
| schedule | cron UTC `0 7 25 * *` (= 毎月25日 16:00 JST) + Phase 0 で「今日 == 25日 JST」判定、25日以外は即 exit。報告対象期間は当月1日〜末日。生成時点の確認済み実績を記載する (2026-10-04 まさ確定) |
| repo 正本 SKILL | `pwa/scheduled-tasks/amd-os-l2-monthend-evidence/SKILL.md` + `pwa/scheduled-tasks/amd-os-l2m1-monthly-report/SKILL.md` + `pwa/scheduled-tasks/shared/kaku-report/SKILL.md` |
| model / effort | Fable 5固定。別モデル、CLI、従量課金API、subagent/workflowへのfallback禁止 |
| input | Gmail / Drive / Calendar / Slack / Notion 5 生データ + L2 スナップショット + contracts + members + AMD Score + XRL + MS 進捗 + action_items + grants + media + documents |
| プロンプト | `llm_prompts` table から fetch (SKILL.md / コードにハードコード禁止) |
| 内部保存版 output | `monthly_reports.final_content` (force なし上書き禁止) |
| 対外提出版 output | `monthly_reports_external.body_md` + PDF (共有 Drive `projects.drive_folder_id / 月次業務報告書 / YYYY-MM/`、生成中だけroutineの一時outbox) |
| Slack 通知 | まさ DM (= `scripts/send-eimi-slack.mjs` 経由、`members` where `code_name='まさ' AND is_admin=true` の `slack_id` を解決) |

## v1 廃止済 writer (参考、復活禁止)

| 項目 | 値 |
|---|---|
| Codex automation | `~/.codex/automations/amd-os-l2/automation.toml` (id=`amd-os-l2`, name="AMD OS M-1 月次報告抽出") — **2026-07-01 に `status = "PAUSED"` に変更、復活禁止** |
| 旧 schedule | daily 05:30 JST |
| 旧 output | `~/.codex/automations/amd-os-ms/outbox/*.json` の `monthlyReports` |
| 旧 applier | LaunchAgent + `pwa/scripts/ms_progress_review_tool.mjs apply-outbox-dir` (= 他 outbox 処理のため LaunchAgent 自体は残存、amd-os-l2 分の入力は絶えるので実質不動) |

## 上書きルール

- 既存 `final_content` がある row は、`force:true` が明示されない限り上書きしない。
- no-data テンプレや未作成 row は、確認済み source refs があれば `draft_content` を暫定更新してよい。
- `projects.start_ym` より前でも、キックオフ / 提案 / 契約前調整など PJ 形成に意味がある月は作成対象にしてよい。
- `sourceChecklist` が 0 のままでも connector で現物が取れた場合は、`raw_data_gap` だけで終えず source refs / L2 候補へ寄せる。

## 生成対象ガード (writer 共通) — 正本原則 (2026-06-03 まさ確定)

**月次サマリを生成するかは「PJ状態」ではなく「その月に実進捗があるか」で決める。** 生成元 (`billing_cycles`) は請求ライフサイクルで動き状態と一致しないため、状態だけで切ると誤生成・誤除外が起きる (2026-06-02〜03 事故)。

| 当月の実進捗 | PJ状態 | 月次サマリ |
|---|---|---|
| **あり** (5生データ / MTGサマリ / メンバー活動のどれかに痕跡) | active / ended / frozen いずれも | **生成する** (中身に実進捗を書く。ended でも清算・株主総会等の進捗は残す) |
| **なし** | active | **生成する** =「進捗なし」テンプレ |
| **なし** | ended / frozen | **生成しない** (捏造の温床) |

実進捗判定 (`hasActivity`) は 3 経路で見る: `source_cache` (5生データ集約) / `project_meeting_summaries` (L2H-1) / `member_activities`。`source_cache` 単独で no-data 判定しない (extraction 不完全で薄いだけのことがある)。

frozen 判定は `projects.status='frozen'` **または** (`projects.freeze_from_ym` があって当月 ym ≥ `freeze_from_ym`) の両方を見る (例: CTB p06 は `status='active'` だが `freeze_from_ym=202605`)。

加えて2つの境界ガード:

| ガード | 規則 | 理由 |
|---|---|---|
| **未来月** | 当月 (JST) より後の ym は生成しない | `billing_cycles` に請求予定の未来 ym があり、無いと未来月を先回り捏造する |
| **開始前** | `projects.start_ym` 前は自動 backfill しない | キックオフ等で意味がある開始前月は手動で作る / 既存 row は残す (例: KUTE p25 / 202604) |

補足:
- **`end_ym` で機械的に切らない**。active PJ は `end_ym` が更新されず古いまま残ることがある (例: LST p07 は `end_ym=202507` だが `status='active'` で継続中・実進捗あり)。`end_ym` 超過でも active なら進捗ありは生成、進捗なしは「進捗なし」テンプレ。
- 進捗なしテンプレの本文は「活動・成果物は検出されていません」と**断定せず**記述し、`collection_summary_json` に `sourceChecklist` / `mtgCount` / `memberActivityCount` / `noActivity:true` を残す。
- これは新規生成 (missing = DB に無い月) のガード。既存 row は対象外なので、過去の捏造 draft は個別にまさ判断で cleanup する。
- この原則は L2M-1 月報だけでなく **L2H-1 MTGサマリ生成にも適用する** (ended/frozen で進捗ゼロなら MTGサマリも作らない)。
- 実装: `pwa/src/app/api/cron/monthly-reports-backfill/route.ts` の missing 抽出フィルタ (`currentYm` / `start_ym` / `projMeta`) と `generateOne` の `hasActivity` 判定 + frozen/ended スキップ分岐。

## 禁止経路

| 経路 | 扱い |
|---|---|
| AMD-Report GAS R313 | 旧経路。定期 trigger を置かない |
| `api_generateMonthlyReport` | L2M-1 automation の定期経路として使わない |
| PWA `/api/report/generate` | **410停止**。従量課金APIをUIから誤実行できないよう復旧経路としても使わない |
| PWA `/api/cron/monthly-reports-backfill` | 重い手動 backfill route。定期 writer にしない。ただし上記「生成対象ガード」の実装はこの route が持つ (進捗ベース判定の正本実装) |
| Codex automation `amd-os-l2` (M-1 月次報告抽出) | **v2 で PAUSED 済 (2026-07-01)**。復活禁止。gpt-5.5 + daily 05:30 の旧 writer |
| Local Scheduled Task `~/.claude/scheduled-tasks/amd-os-l2m1-monthly-report` | **v3 で廃止済 (2026-07-31)**。`claude.ai/code/routines` のFable 5版へ一本化し、遅延発火するローカルtaskへ戻さない |
| MCP `slack_send_message` を bot として直叩き | えいみ persona 通知に使わない。必ず `scripts/send-eimi-slack.mjs` (GAS webapp 経由) |
| Anthropic / OpenAI / Gemini 従量課金 API 直叩き | Claude routine 自身の定額サブスク model 以外の LLM 呼び出しは禁止 |
| Claude Code subagent / workflow | M-1本文の生成を分散しない。Fable 5の単一routine内で1 PJずつ処理する |

> ⚠️ **writer 間のガード整合**: 上記「生成対象ガード」は backfill route だけでなく、primary writer (`amd-os-l2-monthend-evidence` Code RoutineのM-1 phase) も通す必要がある。ガードのコード実装は backfill route にあり、routine側はM-1 SKILLのPhase 1で同等の判定をかける。両 writer が「進捗なし & ended/frozen は生成しない」を守ることが正本。

## 5 生データ確認

月次レポート抽出では、`source_cache` だけで「データなし」と判定しない。Gmail / Drive / Calendar / Slack / Notion の 5 connector を全部確認する。

| source | 見るもの |
|---|---|
| Gmail | 外部連絡、議事録メール、添付、請求/契約前後の文脈 |
| Drive | 提案資料、議事録 docs、試算表、PDF / Office file |
| Calendar | MTG event、attendees、description、色→PJ判定 |
| Slack | channel / thread / file / 長文報告 |
| Notion | 議事録 DB、PJ DB、page 本文 |

## 出力検証

- `monthlyReports` 配列が空のときは、5 生データを確認した範囲と no-data 理由を残す。
- `final_content` 既存行への変更がないことを確認する。
- outbox file は `applied/` / `failed/` のどちらへ移ったか確認する。
- helper failure は `AggregateError` / `EPERM` / `transient_network` など failure type を分けて記録する。

## 月次報告書 印刷出力 (v0.31.0 追加 / v2 で社内版と提出版を分離)

`template=internal` は表紙・要約・工程表等を持つ社内レビュー帳票を使う。大学・研究機関へ渡す `template!=internal` は `monthly_reports_external.body_md` を正本とし、提出先向けの連続文書として別組版する。両者を同じ帳票へ重ねない。

### 章立て (v0.33.0 — 「正式な対外報告書」品質)

| 章 | 内容 | 主データソース |
|---|---|---|
| **§01 表紙** | 機関名・業務名・報告期間・作成日・機密区分 + 業務契約特定ブロック (契約タイトル/相手方/期間/金額 + 契約番号・入札番号・見積書番号・AMD契約番号があれば併記) | `projects` + `contracts (status=signed)` + `contract_terms (status=applied)` |
| **§01 Exec Summary** | 業務遂行レポート見出し文 (「本書は、{機関名}と株式会社チームアルマダの間で締結された「{contract_title}」(期間: …, 金額: …) に基づき、{YYYY年MM月} 稼働分の業務遂行状況を報告するものである。」) / 今月のハイライト 3行 / **RAG 3軸** (SCHEDULE: 期待% vs 実績% / COST: budget vs reported_amount / RISK: ⚠️ signal 件数 × impact) / KPI 3指標 / XRL 主要指標表 (前月→当月) | `monthly_reports` + `billing_cycles` + `project_xrl_log` + `project_strategy_signals` |
| **§02 当月の進捗** | 進捗本文 (markdown) + マイルストーン進捗表 (前月%/当月%/Δ) | `monthly_reports.final_content` + `value_milestones` + `milestone_monthly_progress` |
| **§02b Gantt** | SVG 自前描画。MS 期間バー (period_start_ym→target_ym) + 進捗%fill + 当月マーカー (赤縦線) | `value_milestones.period_start_ym / target_ym` + `value_plan_cycles` |
| **§03 当月の成果** | 主要成果シグナル (polarity🎉/✨ confirmed) + **会議で固まった事項** (会議由来の Decided を出典つきナラティブで列挙) + 公募採択 (当月 adopted_date) + メディア掲載 (当月 occurred_on) | `project_strategy_signals` + `project_meeting_summaries.decided` + `project_grants` + `project_media_mentions` |
| **§04 実施体制** | 担当メンバー表 (PM/PL + 役割 + MS別担当 & share)。**本名表示** (`members.member_name`、フォールバック `code_name`)。Closer タグは内輪呼称のため除外 | `project_members` + `members.member_name` + `milestone_responsibility` + `project_founding_members` |
| **§05 課題・リスク** | Risk Register (⚠️ signal + 会議risks) + Action Items (open due_at順, 12件) + ボトルネック | `project_strategy_signals (polarity=⚠️)` + `project_meeting_summaries.risks` + `action_items` + `project_xrl_log.bottleneck` |
| **§06 次月計画** | 翌月期日アクション + 翌月 upcoming MTG | `action_items (due_at ∈ next_ym)` + `project_meeting_summaries (source_kinds=upcoming, ym=next)` |
| **§07 添付資料・参照** | 当月PJ資料 (`project_documents`) + 契約書 (`contract_documents.is_latest`) + 5生データソース証跡 + 版・発行履歴 (確定・発行など節目のみ、個別編集履歴はPDFへ出さない) | 各 web_view_link |

#### v0.33.0 で削除した章

- **§05 主要会議** (旧 MeetingsSection): 議事録・会議リストは提出物の主役ではないため除外。会議由来の決定事項は §03 当月の成果へ統合
- **§07 財務サマリ** (旧 FinanceSection): 大学・研究機関提出には不要 (契約金額・予算は表紙メタで足りる、まさ確定)
- **§07 添付資料の `meeting_assets` (会議資料)**: 議事録添付を行わない方針

### ルート

| ルート | 役割 |
|---|---|
| `GET /api/project/monthly-report-print?projectId=&ym=` | 章 §01-§07 全ブロックを 1 fetch で返す集約 route。requireAdmin、列名は `pwa/design/db_schema.md` 準拠。**メンバー名は `members.member_name` (本名) を優先、空なら `members.code_name`** |
| `/(app)/project/[projectId]/report/[ym]/print` | 集約 JSON を A4 縦に表示。認証・PJアクセス判定後は通常のOSシェルを経由せず、左メニュー・月初合意・通知・チャットを画面にもPDFにも含めない。名前付き `@page` は使わず、文書内で唯一の既定 `@page` を `isSubmission` に応じて丸ごと差し替える。社内版は既定 `@page` を `A4 / margin 14mm 14mm 18mm 14mm` とし、各sheetの章分離・フッター・ページ番号を維持する。提出版はPJ固有の前月実提出書式を優先する。KUTEは `A4 / margin 14mm 14mm 15mm` を継承し、前月にないヘッダーを追加しない。SOLは2026-08-31の実送付添付PDFに合わせ、CX等と同じ従来の `margin 13mm 0 0 0`、本文の `4mm 14mm 14mm` 余白と上部ヘッダーを維持する。下部フッター・ページ番号は表示しない。名前付き `@page` + `page` プロパティの併用は、フォールバック時に文書内の既定 `@page` (社内版仕様) へ戻り、本文終了後に社内版ヘッダー・フッターだけの余分な最終ページが出る事故につながるため禁止する。ブラウザ既定の日時・ページタイトル・URLは印刷領域へ出さず、印刷開始時だけ `document.title` を空にし、終了後に戻す二重ガードを持つ |
| Cockpit 月次モーダルヘッダの `社内版を確認・編集` | `template=internal` で新規タブに社内レビュー帳票を開く。総合判定・MS前月/当月/差分表・ガント・体制・次月計画を可視化し、紙面上の本文ブロックをその位置で編集できる |
| Cockpit 月次モーダルヘッダの `提出版を確認・編集` | `template=submission` で新規タブに提出版の連続文書を開く。紙面上の本文ブロックをその位置で編集し、保存後に同じ画面からPDFとして保存する |
| 印刷ビューの `編集する` / 保存操作 | 社内版・提出版とも、見出し・段落・Markdown表を押すと該当箇所だけ編集する。社内版の進捗表・ガント等のデータ表示は直接編集しない。提出版は `monthly_reports_external.body_md` へ保存し、同じPJの直前月との構造一致、本文長、末尾定型、内部用語を検査する。社内版はまず `draft_content` へ保存し、`確定版に反映` の明示操作だけが `final_content` を更新する |
| `GET/POST /api/monthly-report/external-manual-update` | `requireAdmin`。GET は `monthly_reports_external` の提出版本文を返す。POST は `YYYYMM` を `YYYY-MM` に変換し、同じPJの直前月版を取得して構造比較してから同表へ保存する。通常は構造差を422で拒否し、人が意図して書式変更するときだけ `allowFormatChange=true` を明示する。既存の生成日時を維持して `updated_at` のみ更新し、LLMは呼ばない |
| `POST /api/report/fix` | `final_content` がある場合は `force:true` を要求する。印刷ビューの確定操作は確認ダイアログを経てこれを送るため、下書き保存だけで確定版を上書きしない |
| `GET /api/monthly-report/history?projectId=&ym=` | `requireAdmin`。`monthly_report_edit_history` の軽量一覧 (本文全文を含まない) を新しい順で返す。社内版・提出版を分けず両方まとめて返し、UIがタブで分ける |
| `GET /api/monthly-report/history?projectId=&ym=&id=` | `requireAdmin`。指定した1行の `content_before` / `content_after` 全文を返す (詳細を開いた時だけ叩く) |

画面上の編集・保存・確定は LLM を呼ばない。旧 `/api/report/generate` と `/api/monthly-report/edit-by-tsukuyomi` は従量課金事故を防ぐため 410 で停止する。自動生成は毎月25日の `amd-os-l2-monthend-evidence` Code RoutineのM-1 phaseに一本化する。

### 編集履歴 (v0.34.0 追加、社内版・提出版共通の校正台帳)

`manual-update` / `external-manual-update` / `report/fix` の3ルートはいずれも `requireAdmin` (admin-only)。本文書き込みと編集履歴の追記は必ず1トランザクションにまとめ、一方だけ成功する状態を作らない。

**書き込み経路 (2系統)**:

| 経路 | 役割 |
|---|---|
| RPC `monthly_report_internal_save` / `monthly_report_external_save` | 本文の insert/update と `monthly_report_edit_history` への INSERT を同一トランザクションで行う正規経路。PWAの手動保存 (draft_save / confirm / external_save) はすべてこれ経由。呼び出し側 (JS) が `changedMonthlyReportSections()` で正確な変更章を計算して渡す |
| AFTER トリガー `monthly_reports_history_capture` / `monthly_reports_external_history_capture` | RPCを経由しない直接 UPDATE/INSERT (将来の routine / GAS / script 等) を取りこぼさない安全網。RPC実行中は transaction-local 設定 `app.mrh_bypass_trigger` でトリガー側の二重挿入を止める。actor情報が `set_config` で渡っていなければ `automation` として記録し、最低限の捕捉は必ず残す |

**`monthly_report_edit_history` 列**:

| column | 用途 |
|---|---|
| `project_id` / `ym` (YYYYMM) / `report_kind` (`internal`/`external`) | 対象特定 |
| `action` | `generate` / `draft_save` / `confirm` / `external_save` / `legacy_seed` |
| `actor_kind` | `member` (`members`解決済み) / `automation` / `system` / `legacy` (migration seed時点で人物解決できなかった過去記録) |
| `actor_member_id` / `actor_label` | actor_kind=member なら `members.member_id`、それ以外は表示用ラベル |
| `content_before` / `content_after` | 変更前後の本文全文。初回生成・legacy seedはNULL |
| `changed_sections` | 変更されたH1/H2見出しの配列 (軽量一覧表示用) |
| `detail_available` | false = legacy seed行で本文全文が無い。UIは「詳細差分なし」を出す |
| `source` | 書き込み元識別子 (`pwa:manual-update` 等) |

過去の手動編集差分は復元不能なため、migration (`scripts/migrations/223_monthly_report_edit_history.sql`) 適用時点の既存 `monthly_reports` / `monthly_reports_external` 行は `content_before/after=NULL`, `detail_available=false` の legacy 記録として安全に1回だけseedした (`confirmed_by` が空だった過去の確定行は「不明」表示になる。これは今後の確定操作で `confirmed_by` を必ず残すことで再発しない)。

**UI**: `/project/[projectId]/report/[ym]/print` の固定ツールバー直下に no-print の最終更新帯 (`MonthlyReportHistoryPanel`、`monthly-report-history-panel.tsx`) を常時表示する。更新者・日時・操作 + 「編集履歴を見る」ボタンを持ち、desktopは右側パネル、mobileは下からのシートで開く。社内版・提出版をタブで分け、一覧は軽量 (before/after本文を含まない)、行を開いた時だけ `id` 指定の detail fetch で全文取得して行単位diffを表示する。印刷本体の **§07 版・発行履歴** (旧 改訂履歴) は確定・発行など大きな節目だけを残し、個別編集履歴はPDFに出さない。

### 設計判断

- **PDF化路線**: Vercel serverless での Puppeteer/Playwright を **採用しない** (bundle/timeout で詰む)。ブラウザの印刷 → PDF 保存に寄せて、HTML レイヤだけを資産化する。後で Puppeteer 化したくなったら同じ HTML を使い回せる
- **削減した国プロ標準要素 (v0.32.0 時点)**: 倫理審査・利益相反 / 論文・学会発表・特許 / 株主構成 / 株主総会履歴 — CX/SX/KUTE は事業化・経営支援系で、研究委託でも会社運営報告でもないため (まさ 2026-06-22 確定)
- **RAG は 3 軸**: スケジュール・コスト・リスクのみ (品質・スコープは判定根拠が曖昧なため削除、まさ 2026-06-22 確定)
- **契約番号の正本化は別タスク**: `contract_terms.contract_no` が空 / `contracts.bid_no` 列なし / AMD 側採番 (`AMD-YYYY-PP-NNN`) 未実装。レポート上は「該当なし」表示で出る。**AMD 契約番号採番システムは別タスク (`AMD-YYYY-PP-NNN`、γ半自動採番、`contracts.bid_no` 列追加、入札番号抽出も同梱) で対応する** (まさ 2026-06-22「後回しでOK、タスクボードに入れて」確定)

### 業務遂行レポート見出し文の自動生成

`leadParagraph()` で contract.title / counterparty / period / value を組み合わせて生成。契約タイトルが取れない場合は `本業務 ({project_name})` にフォールバック。

### `monthly_reports` との関係

`monthly_reports.final_content` (markdown) が社内版 **§C 当月の進捗** 本文の主出力。社内版だけは `draft_content`、`project_monthly_notes.body` の順で画面表示を補助し、それも空なら「未生成」とする。提出版は `monthly_reports_external.body_md` だけを正本にし、未生成時に社内版final/draftへフォールバックしない。`generated_at` / `fixed_at` / `confirmed_by` は **§07 版・発行履歴** に反映される。個別の下書き保存・確定操作の完全な履歴は `monthly_report_edit_history` (「編集履歴」節参照) が正本で、PDFには出さない。

### 外販含む大学・研究機関提出での運用

- **v1**: この印刷ビュー (`/project/[projectId]/report/[ym]/print` + Cmd+P PDF) を対外提出正本にした。
- **v2 (2026-07-01〜)**: Claude routine `amd-os-l2m1-monthly-report` が生成する `monthly_reports_external.body_md` を対外版の正本にする。提出版は社内レビュー用の表紙 / エグゼクティブサマリ / Gantt / 添付資料ラッパーではなく、各PJの実提出書式を継承した連続文書とする。社内版のリッチ帳票は `template=internal` に残す。
- **v2.1 (2026-07-31〜)**: KUTEの9章を全PJへ適用する設計を廃止した。**各PJの直前月実提出版が、そのPJだけのフォーマット正本**である。SXはSX前月版、CXはCX前月版、KUTEはKUTE前月版を使う。

## 対外提出版 (v2 新設、2026-07-01〜)

### 生成経路

1. **Claude Code Routineが毎月25日16:00 JSTにFable 5で発火** (cron UTC `0 7 25 * *`、Phase 0でJST 25日判定)
2. **Phase 2.3**: `monthly_reports.final_content` (内部保存版 markdown) を生成
3. **Phase 2.4**: `scope='internal_and_external'` の PJ のみ、内部版 markdown、当月 source bundle、**同じPJの直前月実提出版**を入力に対外版 markdown を生成する。直前月版から構造だけを継承し、前月事実は当月へ転記しない。直前月版がない初回月は自動生成せず、人がseedを承認する
4. **Phase 2.5**: 禁止語チェック (`scripts/strip_internal_jargon.py`)。hard_fail → PDF 生成停止、まさ DM 通知
5. **Phase 2.6**: PDF 生成。cockpit の提出版リンクはPJ固有書式の `body_md` を1本の連続文書として組版し、章ごとの強制改頁を使わず自然改頁だけで流す。自動生成 (`scripts/generate_monthly_report.py` = pandoc → HTML → Chrome headless) でも明示的なpage breakは入れない。routineの一時ディレクトリで生成し、ローカル固定パスやLaunchAgentへfallbackしない
6. **配置**: 共有 Drive `projects.drive_folder_id / 月次業務報告書 / YYYY-MM/`。一時PDFはroutine終了時に破棄可能で、Drive配置とDB再読込が完了証跡になる

### 対外提出版のフォーマット (PJ別・前月実提出版準拠)

- 正本: `monthly_reports_external` にある**同じ `project_id` の直前月 `body_md`**。DBにない場合、またはDBが提出後の修正を含まない場合は、同じPJの承認済みDrive実提出物を出典つきで使う。他PJの提出版は参照しない
- 固定構造: H1、主要H2の名称・数・順序、表の数・順序・所属章・列名、冒頭項目表の行ラベル、`業務項目` 表の固定行ラベル、末尾定型文
- 当月可変: 日付、対象期間、本文、値セル、打合せ・成果物・予定の明細。H3と通常明細行は当月実績に応じて増減できる
- 品質ゲート: `validate-monthly-report-external` が候補と直前月参照を比較し、`ok=true` かつ `formatMatch=true` のときだけ保存できる。共通の基礎下限はH2 2章以上、Markdown表1点以上、本文3000文字以上、末尾「以上のとおり報告する。」
- 初回・変更: 直前月版がない初回は人がformat seedを承認する。契約変更等による構造変更も人の明示承認が必要。定期routineは `format_seed_approved` と `force` を使わない
- KUTEは9/6確定の6章構成をKUTE自身の前月書式としてのみ継承する。SX/CXへ共通適用しない
- 章間へMarkdown水平線 (`---` / `***` / `___`) を入れない。Fableの生成規範、保存helper、手動保存route、印刷rendererの4境界で除去または非表示にする
- 提出版のH2は `Hiragino Sans` / `Hiragino Kaku Gothic ProN` / `Yu Gothic` / `Meiryo` の順で描画し、丸数字を含む章見出しを直前月実提出版と同じ日本語フォントへ合わせる
- 文体: である体、儀礼挨拶なし、締め「以上のとおり報告する。」
- 対外提出版は、共同研究者、大学教員、協力先のフルネームを記載しない。通常は「大学研究チーム」「関係機関」「弊社」または協議事項を主語にし、氏名が様式上必要な場合も本人・提出先と合意した表記または姓＋敬称・役職に留める。自社メンバーもフルネーム・code_nameを出さず、氏名が必要な欄だけ姓または「担当者」とする
- 外部関係者の働きを提出者が査定する文、人を候補者ラベルだけで呼ぶ文、相手を「巻き込む」「動かす」対象として扱う文を禁止する。PJの進展、参画の意義、共同で確認する条件へ書き換える
- eLAD 等の表記ゆれは e-Rad (府省共通研究開発管理システム) に正規化する (`scripts/strip_internal_jargon.py` --mode normalize が最終ゲート)
- 業務期間・契約金額は `contracts.contract_terms_json` + `contracts.tax_basis` の verbatim
- RAG / XRL / KPI / Gantt は社内版の確認材料であり、提出版の共通ラッパーには出さない。`body_md` に必要な進捗表だけを対外語彙で含め、内部処理語や生成ログを記載しない
- 「お願い・確認」セクション原則なし

### 対外版の allow_list (jargon check)

`projects.report_extra_allow_terms[]` + `projects.project_name` + `contracts.title` の和集合を allow_list として渡す。禁止語リストは有効な外部版プロンプトの制約として読み、`scripts/strip_internal_jargon.py` を決定論的な最終ゲートにする。

### 対象 PJ (2026-07-01 まさ確定)

### 保管場所と主要成果物 (2026-08-31)

- 既存報告書の見出し・項目順・表構造・配色・書体・余白を変更しない。既存欄の日付・本文・リンクだけを修正し、既存のない主要成果物欄を新設しない。「本書」リンクは既存の月次帳票を開き、汎用Markdown readerへ置き換えない。PDFの改訂は元の生成経路・スタイルを維持し、別のデザインコードで作り直さない。
- 月次報告書のUI上の保管先は、各PJコックピットの**ドライブ** `月次報告書 / YYYY年M月`。進捗管理の月次モーダルには社内版・提出版の直接リンクを置かず、ドライブへの入口だけを置く
- `monthly_reports` / `monthly_reports_external` の行が作成・対象月変更された時、DB trigger が内部専用folderを作る。帳票自体は二重保存せず、現在の正本を指す仮想entryとして社内版・提出版を同じ月folderへ表示する
- 主要成果物は同月の `月次報告書 / YYYY年M月` にfile/linkとして置く。社内版・提出版とも、本文にある既存の「主要成果物」表の**成果物名そのもの**をその資料へのリンクにする。表の外に重複した成果物欄は置かない。対外共有可否は各資料の可視性と既存アクセス制御に従う
- 成果日の根拠が日までない場合、画面・帳票とも `YYYY年M月中` と書く。保存日時や月初日を成果日として推測・表示しない

| scope | PJ | 動作 |
|---|---|---|
| `internal_and_external` | p25 KUTE / p21 SOL / p19 ZMP | 内部保存版 + 対外提出版。ZMPの初回提出書式は承認済みseedが必要 |
| `internal_only` | p00 AMD / p07 LST / p10 SE / p20 CX（2026年10月以降）/ p24 CLG / p26 VasculaX | 内部保存版のみ生成。CXのNIMS提出版は2026年9月分で終了し、保存済みの過去月版は残す |
| `none` | p06 CTB | routine 対象外 |

scope は `/admin/projects` の「月報 scope」列でまさが編集可能。


### 2026-10-30 Admin月次報告書一覧

管理者が各PJの月次報告書タブを開いたときは、タブ上部に全PJ一覧への小さな導線を出す。対象月・PJ・社内版/提出版をURLに含め、管理者一覧ではその版を初期選択する。PJコックピットAPIは認証済みメンバーの管理者状態だけを返し、導線の表示判定に使う。管理者一覧の月切替は現在選んでいるPJ・版を引き継ぐ。閲覧中ユーザーは従来どおりページ単位で集計する。

一覧の保存済みセルは状態名でなく「社内版」「提出版」と表示し、文書アイコン・枠・hover/focusで操作可能と示す。アクセシブル名と補足には「保存済み」を残す。未作成・下書き・対象外・記録なしのセルは状態名を保持する。

管理者専用 `/admin/monthly-reports` は上部で対象月を選び、左の状態表からPJと版を直接選んで、社内版・提出版の保存状態と本文を一画面で読む。PJ一覧は1行1PJ、社内版・提出版の2列とし、通常の対象9PJを一覧内スクロールなしで表示する。PJ名は表示専用とし、版が曖昧になる選択操作を置かない。状態セルを選ぶと右側の既存印刷帳票が切り替わり、別画面でも開ける。管理者一覧の埋め込み帳票は `adminPreview=1` の閲覧専用表示とし、独立した月・版の切替や編集・保存操作を出さない。編集・保存は別画面の既存印刷routeで行う。更新日時は選択中の本文見出しと状態セルの補足に表示し、行の高さを増やさない。「要確認のみ」は未作成・下書きのPJを表示する。対象月の件数は現行 `projects.monthly_report_scope` と active/sales 状態で判定し、過去月は保存済みの実記録を表示する。未作成・下書き・対象外・記録なしを分ける。本文の正本は既存の `monthly_reports` と `monthly_reports_external` のままで、報告書本文の保存・生成は一覧から行わない。管理者権限は `/admin` layout と既存印刷routeの両方で検証する。

保存済み本文を選ぶと右側の「PDFをダウンロード」から、そのPJ・版・対象月の現行印刷帳票を取得できる。`GET /api/admin/monthly-reports/download?projectId=&ym=&kind=internal|submission` は管理者権限と対象本文の存在を検証し、既存の印刷HTMLを日本語フォント付きのA4 PDFへ描画して `private, no-store` の添付として返す。下書きだけの社内版は `version=draft` を使う。OSドライブ、共有Drive、月報本文やPDF保存記録へ書き込まない。保存済みPDFがない月もダウンロード可能にする。保存名は `月次業務報告書_YYYY年M月_チームアルマダ.pdf`。未作成・対象外・記録なしにはダウンロード操作を出さず、失敗時は右側に理由を表示する。

CXのNIMS委託契約は2026年9月30日終了。2026年10月からPJ scope は `internal_only` とし、9月までの提出版は履歴として表示する。新たな提出契約が確定した時点で対象設定を見直す。

### 2026-09-26 月次報告書の一覧

`GET /api/project/monthly-reports?projectId=`は既存の印刷ページと同じ管理者権限を検証し、管理者だけへ月・社内版状態・提出版有無・更新時刻を返す。本文や他PJ情報は返さない。通常PJ・研究機関PJの「PJ管理 → 月次報告書」で帳票を埋め込み表示し、未保存の版を未生成として区別する。一覧は利用者別のprivate cacheとクライアント30秒cache、タブhover/focus先読みを使う。生成・保存・確定はこの一覧から実行しない。

### 2026-09-26 実提出版とDB参照の差異

DBの前月版が提出後の修正を含まない場合、同じPJ・直前月の実提出Drive原本を取得し、`reference_source="submitted_drive"`、`reference_source_url`、`reference_project_id`、`reference_ym`、`reference_body_md`を明示する。保存helperもvalidatorと同じ原本を参照し、DBの旧構造で判定し直さない。本文の品質検査・書式比較は省略せず、他PJや別月を拒否する。KUTEは9/6確定の6章構成を継承し、第三領域、その他活動、予定専用章を復活させない。

印刷ページのframe制約はこのrouteだけ`SAMEORIGIN`・`frame-ancestors self`にし、認証済みOSからの埋め込みを許可する。管理者認証は維持し、他サイトからの埋め込みは許可しない。

### 2026-09-26 提出版の実績範囲と生成対象

提出版には当月の実施・確認済みの判断・現在の状態を記載し、予定専用章は設けない。前月原本に「来月以降の予定」「来月の予定」「今後の予定」「次月の予定」がある場合、その章の見出しと所属表だけを比較対象から除外する。残る見出し・表・固定行・末尾定型文の一致は引き続き必須。前月原本自体は改変しない。

ZMP（p19）はSOL・KUTEと同じく `monthly_report_scope=internal_and_external` を対象設定とする。CX（p20）はNIMS契約が2026年9月末で終了したため、2026年10月から `internal_only` とする。設定変更は非LLM helper `update-projects` の許可フィールドで行い、値は既存の3種類のみ許可する。初回の提出版書式は人が承認したseedを使う。DBスキーマとネイティブ画面は変更しない。

### 2026-09-26 前月書式の復元と視覚検収

`src/lib/monthly-report-layouts.json` にPJ別の実提出書式を保存し、印刷ビューと `generate_monthly_report.py` が同じCSSを使う。KUTEは2026-08実提出修正版のCSS、SOLのDriveにある6ページ版との全ページ画像一致は、実送付版との一致を意味しない。2026-08-31に愛媛大学へ送付した3ページの添付PDF（Gmail message 1a05810815d1fd13）を実提出の視覚正本とし、既存OS提出ビューを継承する。8月本文を再描画し、全3ページの文字・改頁・見出し・表の配置を照合する。KUTEは実送付添付PDFとDrive原本の同一性を別途確認する。OS共通スタイルによる書式変更を防ぐため、提出版の見出し・表を独立した文書領域で描画し、印刷プレビューと生成PDFを全ページ比較する。本文構造のvalidatorだけでは視覚書式の合格としない。CXの8月Drive PDFはログイン画面を含む不正な資料であり、視覚正本として採用しない。正常な7月提出PDF・既存印刷ビューを暫定比較元にし、8月書式との一致は未確認として扱う。

### 2026-10-04 対象期間を暦月に統一

月次報告書の対象期間は、社内版・提出版とも対象月の1日〜末日とする。末日は暦から計算し、30日・31日・2月28日／うるう年29日に対応する。生成日・作成日・証跡の確認日とは分け、25日に生成しても対象期間を25日で切らない。本文には生成時点で確認済みの実績だけを記載し、未実施の予定を実績化しない。26日〜末日の実績は当月分の追補対象とし、翌月分へ移さない。既存の確定稿は自動上書きせず、必要な追補は既存の編集・保存経路で行う。

発火日時（毎月25日16:00 JST）は維持する。月末前の生成物は月末までの実績が揃ったことを意味しない。DB schema・理論・モデル・クライアント画面の変更は不要。既存報告書の一括変更や再生成は行わない。

### 2026-10-05 月報の操作集約とPDF自動保存

月次報告書の月・社内版/提出版は共通プルダウンで選択し、編集・本文保存・社内版確定と同一の操作列へ置く。コックピット側の重複した見出し・説明・月ボタン列・種類タブを表示しない。埋込紙面からの月/版変更・再読込は同一origin・対象iframeのみのmessageを親が受ける。未保存変更を伴う移動は破棄確認、保存中は切替を無効化する。編集履歴の入口は報告書末尾に置き、最終更新の実行者・時刻は履歴ダイアログ内にだけ表示する。PDF保存ボタンは置かない。

本文保存（社内版下書き/提出版）と社内版確定の認可済みrouteは、保存済みの同一印刷画面をPDFへ描画し、OSのprivate Storageと既存共有Driveに保存する。社内版下書きはversion=draftで確定本文より下書きを優先する。印刷CSSと@pageを保持し、HTMLのscriptと外部通信は無効化、日本語font・ChromiumはFunctionへ同梱する。PDFはOSドライブの月次報告書/YYYY年M月にamd_internalのfileとして登録（source_kind=monthly_report_pdf、source_ref=PJ:月:版、一意）し、共有Driveの既存PDFがあればID・場所・権限を保持。新規はPJ drive_folder_id配下の当日YYMMDD_月次報告書へ置く。共有権限を追加しない。

本文は既存atomic RPCで保存し、PDF結果をpdf:{ok,message}として別に返す。保存本文と生成直前・生成後・登録前の本文一致を確認し、OS bytesのSHA256・Drive size/md5を読み戻す。PDF失敗でも本文保存を取り消さず、画面は失敗理由を示し、同じ保存ボタンでPOST /api/monthly-report/pdfを再実行する（本文・編集履歴を重複保存しない）。PDF保存recordは既存本文一致条件で更新する。手動提出版編集の書式比較元は現行の承認済み本文、未作成月のみ直前月本文とする。帳票本文やPDFの章構造をUI都合で変更しない。

PDF保存記録の更新は `monthly_report_pdf_record` RPC（正本migration: `ios/supabase/migrations/20261004172000_monthly_report_pdf_record.sql`）へ全文・PJ・月・版・Drive IDをPOST bodyで渡す。SQL内で本文一致を条件にPDF参照だけを更新し、既存本文保存RPCと同じadvisory lockを使う。admin/service_roleに限定し、本文・編集履歴には書き込まない。長い日本語本文をPostgRESTのURL filterへ入れない。

PDF描画はサーバーに存在しないHiragino/Meiryo等の指定を同梱Noto Sans JPへ置換し、400/700のfont faceを実本文の文字列で明示loadしてから出力する。フォントが読めない場合はPDFを保存しない。画面の組版指定は維持する。
ページ上端の「取扱注意 / Confidential」も日本語を含むためNoto Sans JPで描画する。

社内版の表紙は印刷時に画面用18mm paddingを無効化し、@pageの余白だけを使う。表紙本文・確定情報を同じページに収める。

### 2026-10-06 一覧の初期対象月

月次報告書タブを開いたときの対象月は、日本時間1〜24日は前月、25日0:00以降は当月とする。`getDefaultMonthlyReportYm`が端末のタイムゾーンに依存せず計算し、1月は前年12月へ戻る。対象月が未生成でも他月へフォールバックしない。対象月・暦上の当月・既存月を選択肢へ残し、利用者が選んだ月は読み込みや更新で既定値へ戻さない。明示した月を開く印刷URL・月次カードの対象月と、25日16:00の生成予定は変更しない。


### 2026-10-29 クラウド保存認証の不整合とM-1復旧

10/25 16:05のClaude routineはFable 5と25日判定には合格したが、保存helperが起動時に要求するSupabase URL/service keyとCRON_SECRETがクラウド環境になく、M-1本文生成前に停止した。Supabase connectorは利用可能だった。provider上の「成功」は会話終了であり、報告書保存の証明ではない。10/29確認時点でactive対象9PJの202610社内版、対象4PJの2026-10提出版はいずれも0件。

M-1クラウド保存は `scripts/prepare_monthly_report_connector_sql.mjs` → 既存Supabase connector `execute_sql` → readbackを正規経路に追加する。helperはLLMを呼ばず、秘密値・ネットワークを必要としない。共通品質validatorを再利用し、提出版の前月同一PJ書式と禁止語も検査する。検査合格時だけデータを安全に引用したSQLファイルを生成し、LLMはSQLを変更しない。既存REST helperの認証チェックはDBアクセス時へ移し、validator単体は接続情報なしで動作する。

SQLは新規当月行だけをINSERTし、既存行はdraft/final/提出版すべてを保全する。scope/statusを保存直前に確認し、既存保存処理と同じPJ/月advisory lockを取得する。提出版は保存社内finalのMD5一致、DB前月版を使った場合は前月本文のMD5一致を必須とし、実提出Drive原本は同一PJ/前月/出典URLを検査する。既存履歴トリガーを維持し、生成元を `helper:monthly-report-connector` と記録する。force、品質検査迂回、初回書式の自動承認は受け付けない。

保存後に対象ごとの `content_matches`・文字数・MD5・status・generated_atを照合し、改めてDBを読み戻す。既存本文が候補と異なる場合は成功に数えない。M-2/M-3の保存不備はM-1の生成前提にしない。定期スケジュールとFable 5・非従量課金の境界は維持する。明示された月の対話内復旧だけ25日判定を外せる。回帰検査は `node pwa/scripts/test_monthly_report_connector_sql.mjs` と既存月報品質検査。

コックピットの月次タブは、対象月に提出版が保存済みなら提出版、社内版だけ保存済みなら社内版を初期表示する。どちらも未保存なら従来の未生成表示とし、利用者が種類を選んだ後は手動選択を優先する。社内版の保存後に初期表示だけが未生成の提出版を指す誤認を防ぐ。
社内版本文を印刷ビューへ組版する際、`projects.client_name` が未設定なら表紙はPJ名と「社内用」を表示し、契約識別番号を出さない。導入文は社内月次報告書として記述し、同じPJにある別の業務委託契約をこの月報の締結根拠にしない。提出先があるPJでは対象月に有効な業務契約を選び、`studio_service` を優先する。分類前の契約は委託元名が一致する業務契約だけを候補にし、NDA・投資契約・別の関係先の契約を表紙へ流さない。`contract_terms` の番号・期間・金額は選んだ契約IDにひもづく行だけを使う。

M-1は会議要約などのL2入力だけで成果を確定しない。当月の`project_documents`、`workspace_documents`、PJのDriveフォルダ、およびPJ固有の成果物・配布記録を独立に棚卸しし、主要成果物の制作・公開・検証と社内版/提出版の記載を突き合わせてから保存する。L2のcoverageが十分でもこの照合を省略しない。提出版には委託元に共有可能な事実のみ記載し、資料作成と提出・配布を混同しない。

社内版の自動進捗表とGanttは、対象月の`milestone_monthly_progress.progress_pct`が未記録なら「未記録」と出し、前月が未記録なら「—」と出す。両月の値がそろわない差分は「—」。現役MSの当月進捗に欠損があれば加重進捗と日程RAGは未評価にし、欠損を0%として遅延判定しない。エグゼクティブサマリのハイライトには社内版本文の最初の実績文を表示し、章見出しだけを成果として出さない。

### 2026-11-30 作成日

社内版の表紙と提出版の作成日は、対象月の暦上の末日を「YYYY年M月D日」で表示する。提出版は既存書式の「作成日」欄を印刷・PDF生成時と本文の保存時に正規化する。定期生成から保存した提出版も同じ日付を記載する。生成履歴・確定履歴には実行時刻を記録する。保存済みPDFは既存の保存操作に合わせて更新する。
