# Admin Payouts / 支払通知書 仕様

`/admin/payouts` 画面の仕様。 AMD から SU 側メンバーへの **月次業務委託費 (= AMD 業務委託フィー) 支払通知書** 発行フロー。 メンバー視点は [2-2 章](2-2-member-workflows-quick-start.md)、 admin 入口は [2-6 章](2-6-admin-ops.md)、 **報酬計算式・進捗ソース・キャップ制御の正本**は [7-1 章 報酬計算ロジック 詳細仕様](7-1-reward-calc-spec.md) を見る。

## 画面 URL

`/admin/payouts?ym=YYYYMM`

きよページの「04 報酬見通し」では、対象月に参画中のメンバーを一覧し、各PJの「このシーズンの報酬の見通し」を同じ棒グラフで確認する。対象月を変えると、その月に参画中のメンバーとPJへ切り替わる。金額の意味と振込予定月は本人の月初合意画面と同じ。

`ym` 省略時は日本時間の当月を表示する。URLの指定月を優先し、きよ画面に埋め込まれた同じ支払通知書画面でも指定月を引き継ぐ。翌月以降は支払月の選択欄から確認する。

任意の支払月は「別の月」から選ぶ。過去の支払月で未発行の通知書を作るときは、実際の支払予定日（明日以降）を指定する。発行済みPDFには選んだ日付と実際に支払う月を表示し、当初の支払月が異なる場合は備考へ残す。`payout_notices.ym` は当初の支払月として保持し、`scheduled_payment_on` はPDFの支払予定日を保持する。送付済み・支払済み通知書の再発行、過去月の一括発行は行わない。過去月の個別発行では、保存済み報酬額と計算額の一致を確認し、その人以外の過去月データを更新しない。発行操作だけではメール送付・振込をしない。

作成済み・未送付・未支払の通知書は、03のメンバー行で現在のPDF予定日を確認し、「支払予定日を変更」から明日以降の日付を選ぶ。「変更してPDF再作成」で同じ通知書番号のPDFを作り直し、保存先と予定日を更新する。金額が保存済み計算と一致する場合だけ操作できる。作り直しが失敗した場合は保存済みPDFと予定日を維持する。送付済み・支払済みの行にはこの操作を出さない。

作成済み・未送付・未支払の通知書は、03の「備考を編集」から備考を変更・削除できる。「備考を消す」は入力を空にし、「変更してPDF再作成」で確定する。空の備考はPDFに備考欄ごと表示しない。明示した備考は通知書に保存され、予定日の変更や通常の再作成でも維持する。金額・立替・メンバー情報を照合し、同じ通知書番号・支払予定日でPDFを作り直す。送付済み・支払済みの通知書は編集できない。

## 現行画面の読み順（2026-10-28）

01の上段「シーズン全体の支払予算と振込対象者」で、支払用原資・振込対象額・期末未払・支払計・残額を確認する。PJ名を選ぶと、実際の振込対象者だけのシーズン合計を表示する。支払対象者がいないKUTE・CXは0円・「支払なし」。まさ・きよ等への非現金ポイント換算額は、折りたたみの「報酬原資の計算根拠」で確認する。

支払用原資は、登録済みの報酬予算から、支払対象外メンバーの既存割当と未充当を確保した残り（最低0円）。残額は支払用原資から振込対象額と期末外部未払を引く。ZMPの2026-10-28確認値は支払用原資1,930,165円、振込対象1,858,030円、期末未払0円、残額72,135円。会社の損益は実際の原価・販管費を含む財務で確認する。

実績はPJ別の保存済み支払記録を優先し、今後の予定を加える。期末未払は最終月の残高を1回計上する。未承認の要望は承認・報酬登録後に反映する。月別表の収支差引と支払用原資の残額は意味が異なる。直接表示は ZMPなら /admin/payouts?seasonProject=p19#payout-season-plan、KUTEなら ?seasonProject=p25#payout-season-plan。

月別表の支払配分を押すと、対応する計算対象月の報酬根拠を開く。上段の年間表と03の通知書も支払配分額を扱う。こうの旧2026/11支払100円は、9月の繰越80円＋切上げ20円だった。2026-10-28に10月支払12,500円へまとめ、11月0円とした。計算根拠から切上げ20円を確認できる。表示操作は読取りだけで、金額・支払予定日・通知書・送付状態は変えない。

2026-10-27に、1月稼働分の合算振込中の他PJ分14万円を訂正済み。こうはZMP55,000円＋UST86,000円、うめはZMP5,000円＋JC54,000円。振込総額は維持。訂正時点のZMP年計は予算3,640,000円、配分3,567,865円、残額72,135円。しんの追加19,500円案は含まない。日付付きの検算値であり、画面は登録変更後の値を読む。

「全PJのシーズン収支予定 → 発行前の確認 → メンバー別支払・作成・送付」の順に進める。上段は支払予算と振込対象者、下段は「月別収支（計算対象月）」を確認する。下段の本契約売上・支払配分は計算対象月、別契約売上は対象期間の月割り、承認済み立替経費は利用月へ表示する。報酬費用には本人画面の「支払配分額」と同額を使い、未払分の分割配分と端数加算を含める。入金日・振込日・未入金見込で計上月を動かさない。ZMPの本契約売上は各稼働月300,000円で、2026/11も300,000円。登録済み追加支出は発生月が無いため予定月で暫定計上する。PJ・費目・期間計・最終残高と月見出しを固定する。期間計は売上・支払配分・経費・差引の表示期間合計、最終残高は累計収支なら表の最終月末、未払報酬ならPJのシーズン最終月末を表す。残高を月ごとに足さない。選択支払月の列は青くしない。

各PJ内にメンバーごとの支払配分行を表示し、本契約と別財布を合わせた計算対象月額と期間合計を示す。金額にマウスを乗せると両者の内訳を確認できる。「報酬中心にする」でも全メンバーの行と差引・未払残を残す。「収支明細も表示」で売上・立替等の行を再表示する。計算欠損は「未計算」、対象シーズンがないPJは「シーズン未設定」。設定済みPJ計と未設定PJを区別する。上段の支払予算・今回の通知額・実際の振込記録は別のまま維持する。03の明細では稼働月の発生額と今回支払額を別々に確認する。SOLちこの8月支払配分87,727円は、11月の通知額87,727円と一致する。Slackで合意した4〜9月稼働分の支払配分総額555,990円にも一致する。発生額74,287円は本人画面内の別項目として確認する。

再計算・確認用PDF・強制再発行は作業表のメニューへ置く。報酬債務台帳・上限検算・先12か月のメンバー予定・対象稼働月は補足欄から開く。旧4つの先12か月PJ表は、新しい全シーズン月別表へ置き換えた。入金催促は請求・入金管理で行う。

PDFの状態は「未作成」「作成済み・未送付」「再作成が必要」「送付済み」。通常の同額の保存値は重複表示せず、未同期・宛先変更・未合意などの確認事項を表示する。報酬0円で立替だけの場合も発行対象に含む。

画面上部の「今回の追加支払予定」は税込報酬と立替から、照合済みの振込額を差し引く。送付済みの通知書と振込は履歴表示に残すが、これから支払う人数・合計へ重複計上しない。確定0円の行は「0円・発行なし」と金額0円を明示する。

現行の表示・集計・読取APIの正本は [spec 3-27](../spec/3-27-payout-notice-current-spec.md)。以下の既存報酬計算・PDF・送付契約は維持する。

## 支払対象

支払通知書発行は **AMD メンバー → SU 法人** ではなく、 **AMD → AMD メンバー** が原則。 SU 法人がまだ無い PJ (= pre-founding) でも、 業務委託契約に基づき AMD から各メンバーへの月次支払が発生する。

### 対象判定 (= `admin_listPayoutYmCandidates`)

GAS 066 `A066_PayoutPaidRepo.js` の `admin_listPayoutYmCandidates` が、 admin に表示する候補月を返す。 ロジック:

```text
1. members where status='active' AND exclude_from_payout_notice=false
2. 各メンバーの participate PJ (= project_members.is_active=true) × ym で billing_cycles を結合
3. 該当 ym の billing_cycles.reward_summary_json から member_allocations_json[memberId] を抽出
4. 合計額 > 0 のメンバーを表示
```

`exclude_from_payout_notice=true` かつ `is_admin=false` のメンバー (= 例: りり / ID006 NIMS 無償出向、あき / ID029 無報酬稼働) は通知書発行を skip。月初合意も `not_required` とし、admin の合意一覧・合意保存・修正要望保存の対象から外す。`is_admin=true` のメンバーは、テスト確認のため支払通知対象外でも月初合意対象に含め、本人が `/monthly-agreement` で合意保存できるようにする。

## 月次サイクル

```mermaid
flowchart TD
  A[1. 報酬サマリ表示] --> B[2. メンバー別支払額確認]
  B --> C[3. 通知書発行]
  C --> D[番号発行 PN-YYYYMM-NNN]
  C --> E[PDF URL 保存]
  C --> F[送付済化 sent_at]
```

### 1. 報酬サマリ表示

`billing_cycles.reward_summary_json` を **キャッシュ表示**。 通常 GET は重い再計算を走らせない (= 過去ハマり)。支払月の明細だけでなく、先12か月の capped 支払予定 (`forecastCapped`) も `forecastCycles.reward_summary_json` から集計し、画面を開いただけでは `computeForwardCappedMemberCosts` 相当の重い再計算を全PJ分回さない。

報酬対象メンバーがいない月も、`reward_summary_json.members=[]` の **0円キャッシュ**として保存する。`null` のままだと `/admin/payouts` の先12か月表が「未計算」と解釈し、budget fallback で本来 0 円のPJに支払予定を出す事故になるため。

`/management-score` の live 月次試算表も、この `reward_summary_json` の capped 外部支払額を売上原価として読む。0円キャッシュは 0 円の正本であり、`fee_amount × 65%` や `budget_yen` へフォールバックしてはいけない。

`reward_summary_json` の構造 (= GAS rv2 計算):

```json
{
  "totalPaidYen": 350000,
  "members": {
    "ID001": { "earnedPt": 100, "basePay": 150000, "bonusPt": 50, "totalPay": 200000 },
    "ID002": { ... }
  },
  "ptUnit": 1500,
  "ptUnitNote": "...",
  ...
}
```

### 報酬キャッシュ再計算

- 自動: `/api/cron/payout-reward-cache-refresh` (= 日次 03:05 JST)。通常実行は前月 + 当月から先12か月のメンバー支払 ym と、同じ窓内の稼働 ym を対象にし、支払 ym に紐づく cycle は `projects.payment_due_rule` / `payment_due_day` で判定する。`billing_cycles.invoice_ym` はクライアント請求月なので、この cron の対象抽出にも使わない。`/admin/payouts` の先12か月表で読む `forecastCycles.reward_summary_json` を事前生成する。`ym=YYYYMM` を指定した手動実行は既定でその月のみ、`lookahead=11` などを付けると指定月から先12か月まで更新する。
- 手動: `/admin/payouts` の「報酬キャッシュ再計算」ボタン (= UI から `refreshRewards=1` で route 叩く)
- 入力: `billing_cycles` + `value_milestones` + `milestone_monthly_progress` + `milestone_responsibility`
- 出力: `billing_cycles.reward_summary_json` (= 上書き。0円月も `members=[]` のキャッシュを保存) + `budget_yen` fallback

通常 GET は **読むだけ**。 admin の保存系処理または手動ボタンだけが再計算を走らせる (= まさ #過去 教訓)。`refreshRewards=1` の場合は再計算後の `reward_summary_json` を使って同じ集計を返す。

### 送付済み/支払済み通知書と相殺

支払通知書を送付済み、または実際に支払い済みの月は、金額をあとから現行ロジックへ書き換えない。再発行しても、送付済み・支払済みの事実は保護する。

2026年7月のポイント制移行より前に合意・支払済みだった月は、現行ロジックとの差を支払控除に使わない。ポイント制移行後の未確定月で差額控除が必要な場合だけ、`reward_member_liability_offsets` に本人別の控除額を記録し、以後の報酬キャッシュ再計算で同一メンバー本人の未払残からだけ差し引く。他メンバーの未払残・会社留保・PJ全体バッファからは差し引かない。

`/admin/payouts` の初回表示は、page 側が `loadTargetData(currentYm, { includeAgreementGate: false })` を SSR で実行し、`AdminPayoutsClient initialData` として渡す。クライアントは初回 client GET をスキップし、月変更・手動再計算・保存/発行後の再取得だけ `/api/admin/payouts` を使う。これにより、キャッシュ済みデータを表示するだけなのに hydration 後の API 待ちで空表示が続く事故を避ける。

初期表示の `GET /api/admin/payouts` は、支払データ本体を先に返すため月初合意gateの重い snapshot 照合を含めない。画面は `gateOnly=1` の別GETを裏で走らせ、後から「月初合意支払ゲート」パネルだけ更新する。保存・発行・送付などの write action は従来どおりサーバー側で `buildPayoutAgreementGateSummary()` を必ず実行し、gate blocker があれば止める。

### 報酬額の手入力禁止

`/admin/payouts` には、PJ・稼働月・メンバー・支払額を手で指定して報酬明細へ入れるルートを置かない。報酬額は `value_plan_cycles` / `value_milestones` / `milestone_monthly_progress` / `milestone_responsibility` から再計算できるものだけを正とする。

MS / PlanCycle が未設定の PJ は報酬計算対象外。支払が必要な場合は、先にMS / PlanCycle / responsibility を作る。

ポイント制移行前の旧制度月 (`source_ym <= 202606`) で当時の事前合意額を復元する場合は、`legacy_reward_payout_amount_override_events` に記録する。旧制度の台帳は通常月へ使えないよう DB とコードの両方で `202606` 上限を持つ。

2026年7月以降の稼働月で、まさが個別の支払通知額を明示確定した場合は、`member_payout_amount_confirmation_events` に支払月・PJ・稼働月・メンバー・税抜額・理由・承認者を追記する。対象ごとの最新の `set` / `clear` を発行前の金額、支払スナップショット、シーズン収支予定、月次試算表へ適用する。画面の明細には `今回の確定額：計算値 X円 → Y円` と理由・承認者を表示する。2026年11月支払分のZMPは、あび40,200円、うめ0円をまさが確定した。あび・うめの未納品の追加開発分は今回の通知額から外し、確認待ちの金額を台帳の監査情報に残す。こう19,500円、しんの送付済み55,200円、SOLのかる134,838円・ちこ87,727円は維持する。

いずれの確定額も `billing_cycles.reward_summary_json`、MS、pt、share、`stockYen`、`carryInYen`、`reward_member_liability_offsets` へ書き戻さず、翌月以降の報酬計算・繰越・控除を動かさない。固定額が0円なら `monthly_reward_payout.total_pay=0` を監査スナップショットとして残す一方、未送付の旧PDFは削除し、新しい0円通知書は発行しない。送付済みPDFは従来どおり上書きしない。旧制度額の明細は `事前合意額：計算値 X円 → Y円` と表示する。

保存済み明細と今回の確定額が一致する場合、シーズン収支予定と月次試算表でも確定した本契約額として表示する。計算時に別財布報酬が含まれていたことだけで「未計算」にはしない。保存額が欠損・不一致の場合は確認が必要なまま残す。

### 2. メンバー別支払額確認

メンバー行 × PJ 列のマトリクス。 各セルに per-PJ の per-member 支払額。 行末に各メンバーの月次合計、 PJ 列末に各 PJ の月次合計。

この表が `/admin/payouts` の主作業面なので、サマリ直下・報酬債務台帳より上に置く。

#### 支払額の内訳を開く

メンバー行の明細 (`PJ名 / 稼働月 / base / 繰越 / 支払 / 未払い残` の1行) をクリックすると、そのメンバー × PJ × 稼働月の **支払額の内訳** が開く。内訳は3つの区画を持つ。

1. **この月のお金の流れ** — `当月発生 + 前月までの未払い残 = 支払対象 → 当月支払 → 月末未払い残`。支払対象外メンバーの場合は、当月支払が現金支払ではなく会社側の配賦であることを併記する。
2. **当月発生の中身** — MS別に `当月の進み (pt) × 担当割合 × 1ptあたりの単価 = 金額`。合計は `basePay` に一致する。1pt単価は本契約 (`regular`) と別財布 (`cap_extra`) を分けて表示する。
3. **繰越はいつの分か** — 当月が属する plan cycle の先頭から当月までの月次表 (`当月発生 / 繰越入 / 支払対象 / 支払 / 月末未払い残`) と、当月の繰越額を発生月へ割り戻した列。

繰越の発生月への割り戻しは **「古い稼働月の発生分から順に支払われた」という表示上の仮定**で計算する。報酬計算は `当月発生 + 繰越` の合計に対して cap を按分するだけで、どの月の発生分を先に消したかは持っていないため。合計額と月末残高は計算どおりの値で、順序の仮定はこの列にしか効かない。plan cycle が変わると繰越の鎖は切れるので、遡る範囲は当月が属する plan cycle 内に限る。

金額は `GET /api/admin/payouts/member-breakdown?projectId=&ym=&memberId=` (admin) が `billing_cycles.reward_summary_json` を読んで返す。**このモーダルでは報酬を再計算しない**。再計算すると一覧の行とモーダルの金額がずれるため、一覧と同じキャッシュだけを読む。過去月のキャッシュが欠けていて繰越の発生月を辿りきれない場合は、辿れなかった額を注記として出す (報酬キャッシュ再計算で解消する)。

MSそのものの進捗を見たい場合は、モーダル右上の `MSの進捗を見る` から従来の月次モーダル (PJ × 稼働月のMS進捗) を開く。

支払通知書の正式発行に使う税抜支払額は、最新の報酬キャッシュへ旧制度月の事前合意額eventを支払レイヤーで適用してから、`monthly_reward_payout` と `payout_notices.total_yen` に同期する。画面を開いただけでは保存せず、夜間の `payout-notice-prebuild` cron、正式PDF発行、一括発行のタイミングで同期する。同期時点ではメール送信しない。金額が変わった未送付 PDF は `pdf_url` / `last_generated_at` をクリアし、次の一括発行・cron prebuild で再生成対象へ戻す。金額が変わっていなくても、未送付PDFの `last_generated_at` より `members.updated_at` が新しい場合は、メンバー台帳の住所・宛名・登録番号が変わった可能性があるため再生成対象にする。送付操作はPDF生成を行わず、保存済み正式PDFが最新DBと一致しているかだけを照合してから確認モーダルを開く。

UI では通常の同期差分をバッジ表示しない。差分があっても画面表示中に自動POSTはしない。開きっぱなしのタブでは 60 秒ごとに read-only 再取得し、夜間 cron や別操作で同期済みになった状態へ追随する。正式な個別発行・全員分PDF一括発行・強制再発行は、サーバー側で最新計算額を同期し、その後に DB から `members` / `monthly_reward_payout` / `payout_notices` を読み直してから実行する。金額が変わっていなくても、`/admin/members` で更新した `contractor_name` / `member_address` / `invoice_registration_number` は再発行PDFへ反映する。送付確認は再生成せず、保存済みPDFの `total_yen` / `last_generated_at` / `notice_no` / `pdf_url` と最新DBを照合する。古いPDF・未発行PDF・確認用PDF・金額不一致PDFは送付できず、先に `支払通知書発行` または `強制再発行` で正式PDFを作り直す。運用者が先に保存ボタンを押す必要はない。本契約cap blocker がある場合だけ `同期できない` を表示して同期を止め、blocker 解消を待つ。月初合意 blocker は発行・送付ボタンを止めず、押したときの確認モーダルで admin override として通す。

### 月初合意ステータスとの境界

`/admin/monthly-work-agreements?ym=YYYYMM` で、支払対象になりうる active member / active project member が当月の遂行内容・予定報酬に合意済みかを確認できる。ここで保存される `member_monthly_work_agreements` は月初計画 snapshot と hash の監査レイヤーで、`/admin/payouts` の報酬計算や支払通知書発行額を直接変更しない。

`frozen` PJ は報酬が発生しないため、月初合意の対象PJから除外する。月初合意の予定報酬は、当月の月次予算を当月の予定MS消化ptと active member 正規化 share で配分した **月初合意用の予定額** として算出する。これは支払通知書の `reward_summary_json.members[].totalPay` とは別の確認レイヤーで、本人から届いた修正要望は `member_monthly_work_agreement_requests` に保存され、admin一覧の「修正要望」件数と各行の最新要望時刻で確認する。

admin一覧では合意用の予定報酬とは別に、`reward_summary_json.members[].totalPay` 由来の `今月支払` と `stockYen` 由来の `未払い残` を列で分けて表示する。`stockYen` は前月繰越も含む今月末の未払い残で、今月支払対象ではない。支払額・未払い残の計算正本は `/admin/payouts` / 報酬キャッシュ側にあり、月初合意一覧は監査・確認のための read-only 表示に留める。

`/admin/payouts` は支払対象の `member × 稼働月 × PJ` ごとに `member_monthly_work_agreements` / `member_monthly_work_agreement_requests` を read し、未合意・条件更新あり・修正要望中のまま支払へ進ませない。これは支払 gate であり、`reward_summary_json` の計算式には混ぜない。

2026年8月以前の稼働月 (`source_ym <= 202608`) は、月初合意機能の導入前/移行月として支払 gate 上 `合意済` 扱いにする。実際の合意 row を作るのではなく、gate の表示理由を「導入前/移行月のため合意済み扱い」とし、2026年9月以降の稼働月から通常どおり未合意・条件更新・修正要望を blocker にする。どこまで移行月にするかと、延ばした経緯は [`spec/3-14`](../spec/3-14-monthly-work-agreement-current-spec.md) の Payout Gate 節を正本にする。

移行月扱いの行だけで blocker が無い場合、admin UI は個別メンバー一覧を出さず、対象支払行数と「移行月スキップ」の summary だけを表示する。支払 gate は支払発生行を守る仕組みなので、支払行が無い他メンバーを個別の `合意済` 行として見せない。

| state | UI表示 | server behavior |
|---|---|---|
| 未合意 | `pending` | そのメンバーの支払データ同期 / PDF生成 / 送付 / 送付済み確定を止める。発行と送付は確認モーダルの admin override で通せる |
| 移行月合意済扱い | `agreed` | `source_ym <= 202606` は導入前/移行月として allow |
| 条件更新あり | `stale` | latest agreed snapshot hash と current hash が違うため stop |
| 修正要望中 | `revision_requested` | open request が member全体または当該PJにあるため stop |
| 対象外 | `not_required` | frozen/lost/active期間外PJ、支払額0、非adminの通知対象外は gate 外 |
| admin override | `admin_override` | 理由つきで例外実行し、監査ログを保存 |

**gate は blocker のいるメンバーだけを止める。1人の未合意でその支払月を全部止めない。**
支払 gate が守るのは「支払が発生する `member × 稼働月 × PJ`」なので、合意が済んでいる他メンバーの支払通知書は通常どおり発行できる。
個別発行は対象メンバー自身が blocker のときだけ 409 で止まり、一括発行と `payout-notice-prebuild` cron は blocker のメンバーを対象から外して残りを生成する。
支払データ同期 (`savePayoutDataSnapshot`) も blocker のメンバーの `monthly_reward_payout` / `payout_notices` を書き換えず、既存行も消さずに残す。

2026-08-28 以前は同期側が支払月の全対象をまとめて判定し、1件でも blocker があると 409 を返していた。
そのため ZMP の4人が2026年7月分を未合意/再合意待ちにしていた間、無関係な SX のメンバーの支払通知書も発行できず、夜間 cron も毎晩空振りしていた。
1人の合意漏れでその月の支払業務全体が止まる作りにしない。

admin override は 8 文字以上の理由が必要。server は `member_monthly_work_agreement_payout_overrides` に、action、理由、actor email、支払月、稼働月、member、PJ、blocker status、snapshot hash/current hash、request id を append-only で残す。

**発行も送付も、blocker があっても押せる (2026-08-28)。**
行の `支払通知書発行` と `送付`、上部の `全員分PDF一括発行` / `強制再発行 (全員)` / `確認用PDF生成` は、未合意でも `disabled` にしない。
押すと確認モーダルが開き、未合意の member / PJ / 稼働月 / status / 理由 / 支払額を一覧で見せる。
文言はアクションで変え、発行系は `月初合意してないけど、ほんとに発行する？` / `はい、発行する`、送付は `月初合意してないけど、ほんとに送る？` / `はい、送信画面へ進む` を出す。
押した時だけ admin override として実行し、監査ログを残す。
理由メモはモーダル内の任意入力で、空のままなら `月初合意が未完了のまま、admin確認ダイアログで実行を承認した` を理由として記録する。
gate パネルの `admin override reason` は必須入力ではなくなり、確認モーダルの理由メモの初期値として使う。
gate パネルで `修正要望中` の行は、その直下にメンバーが書いた要望の種類（担当内容 / 予定額 / その他）・受付日時・本文をそのまま出す。
要望を閉じる操作（`対応済みにする` / `対応しない`）は、行内の `月初合意の管理画面で対応する` から `/admin/monthly-work-agreements?ym=<稼働月>&q=<member_id>` を開き、そのメンバーに絞った一覧で行う。
件数とステータスだけを出し、本文を別画面へ探しに行かせる表示へ戻さない（2026-10-02 まさ「ここで見れないのはUX悪すぎる」）。
どうしても発行・送付しなければならない月があるので、押せないボタンで運用者を止めるのではなく、確認して記録に残す形にする。

送付は確認モーダルで `はい、送信画面へ進む` を押すと、これまでどおり保存済み正式PDFとメール本文の確認モーダルが開く。実メール送信はそこで `送信` を押した時だけ走る。
override 理由は本文確認モーダルへ持ち回り、`preview_notice_email` と `send_notice_email` の両方へ同じ理由を載せる。

契約上は OS 月次合意を毎月の個別発注 / SOW / 条件確認として扱う設計。ただし hard guard の本番運用は、業務委託契約の改定・メンバー同意・法務レビューを前提にする。この manual は運用仕様であり、法的助言として断定しない。

### 3. 通知書発行

```mermaid
sequenceDiagram
  participant Admin as admin
  participant PWA as /admin/payouts
  participant Gate as monthly agreement gate
  participant GAS as GAS 064
  participant PDF as PDF gen
  participant DB as payout_notices
  Admin->>PWA: 「通知書発行」クリック
  PWA->>Gate: member × source_ym × project を検査
  Gate-->>PWA: blocker があれば 409 stop
  PWA->>DB: notice_no = PN-{ym}-{seq} 採番
  PWA->>GAS: runFunc payout_generatePdf
  GAS->>PDF: HTML → PDF (= 2026-04 改善版)
  PDF-->>GAS: PDF URL
  GAS-->>PWA: pdf_url 返却
  PWA->>DB: payout_notices.pdf_url / total_yen / last_generated_at set
  Admin->>PWA: 「送付」クリック (= まさ要件 2026-05-28 で実メール送信化)
  PWA->>PWA: PATCH /api/admin/payouts action=preview_notice_email
  PWA->>DB: 保存済み正式PDFと最新DBを照合
  PWA-->>Admin: PDFが最新なら確認モーダル (件名固定 / 本文テンプレ / 添付PDF / Bcc) を表示
  Admin->>PWA: 「はい・送信」(本文編集後でも可)
  PWA->>Gate: member × source_ym × project を検査
  Gate-->>PWA: blocker があれば 409 stop
  PWA->>GAS: runFunc payout_sendNoticeMailV2_ (from=keiri@, BCC=masa+kyoko, PDF添付)
  GAS->>Gmail: GmailApp.sendEmail (実送信)
  PWA->>DB: payout_notices.sent_at = now()
```

### 支払月は月初合意で確定する。入金が早く着いても前倒ししない (まさ確定 2026-08-28)

メンバーへの支払月は PJ の支払条件から決まる。`invoice_received_60_days` (請求書受理後60日) のように請求書の受領日を起点にする条件では、**請求書を実際にいつ送ったかが台帳に無いと「翌月◯日に送る」という保守的な推定**になり、実際にはもう入金があるのに支払月が1か月後ろへずれる。

**支払月は稼働月の月初合意の時点で本人へ示し、合意している。あとから入金が早く着いたことを理由に前倒ししない。** まさ「月初合意では8月の報酬は元々0円になってた。それが急に振り込まれたからって、月初合意をやぶって早めに支払うってのはルールに反する」。

合意 snapshot の `payoutSchedule[].paymentYm` と `memberPayoutYmForCycle` の推定は一致する。実測 (2026-08-28):

| メンバー | PJ | 稼働月 | 合意記録の支払月 | 推定 |
|---|---|---|---|---|
| うめ / しん | ZMP | 202606 | 202607 | 202607 |
| うめ / しん | ZMP | 202607 | 202608 | 202608 |
| まさ / きよ | SX | 202606 | 202609 | 202609 |
| まさ / きよ | SX | 202607 | 202610 | 202610 |

2026-08-26 から 2026-08-28 まで、`payment_confirmed_at` があれば推定より早い月へ前倒ししていた。当時は「入金があるのに9月払いは推定が保守的すぎる」と読んだが、合意記録では最初から9月だった。推定は合っていて、前倒しの方が合意を破っていた。この結果 SX の2026年6月稼働分 (かる 145,575円 / ちこ 87,185円) が9月から8月へ1か月早く出ていた。**この前倒しを戻さない。**

**請求書の送付日は台帳へ入れない (まさ確定 2026-08-28)**。SX のように「当月末に請求書を送り、翌々月5日に入金される」実運用でも、`billing_cycles.invoice_sent_at` / `invoice_issued_at` は空のままにする。メンバーへは契約の支払条件どおり「請求書受領後60日まで」で伝えているため、送付日を入れて支払月を前倒しすると、伝えている条件より早い支払を先に約束することになる。**この空欄はデータ欠落ではない。送付日を自動で埋める仕組みを足さない。手で埋めない。**

実測 (2026-08-28 にきよの送信履歴を確認): SX は 6月分を 6/30、7月分を 7/31 に送付し、6月分の入金は 8/5。台帳の登録 (`invoice_received_60_days` + 翌月10日送付) からの推定は 6月分が9月払い・7月分が10月払いで、実運用より1か月遅い。この差は把握したうえで登録を変えない。

入金が確認できても支払月は動かない (上の「前倒ししない」)。したがって送付日を空にしておけば、支払月は契約の支払条件どおりの推定 = 月初合意で示した月のままになる。

入金側も、推定した支払月より早く着いた入金を拾えるようにしてある。`/api/cron/freee-payment-sync` は、当月の入金明細を **当月ぶんだけでなく先2か月ぶんの請求グループ**とも照合し、一致したら `payment_confirmed_at` に **実際の入金日** (freee の取引日) を入れる。

> 実例 (SX / 愛媛大学): 6月分の請求書は6月30日に送付済みで、入金は8月5日。台帳に送付日が無いため OS は「7月10日受領 → 9月払い」と推定する。**この9月払いが月初合意の記録と一致する正しい値**であり、入金月の8月へ動かさない。

### 合意した額を払う。金額の計算は月初合意が正本

**次に払う金額は、月初合意の時点で確定している** (まさ確定 2026-08-27「次回払う金額が月初合意の段階で計算されてないといけない」)。支払通知書の側で別の計算をして金額を作り直さない。

合意額に含めるのは、その稼働月として支払うべき **すべての金額**。

```
合意額 = 当月のMS消化から発生する分 + 過去の未払いの返済分  (月次の支払枠を通した後の額)
```

かつて月初合意は「当月の予算 × 当月の予定MS消化 × share」だけを予定額として出しており、過去の未払いの返済分が入っていなかった。そのため合意額と支払通知書の額が食い違った (かる 2026年6月: 合意 187,598円 / 支払通知書 145,575円)。**過去の未払いの返済分も含めて合意額を計算しなければ、その計算が間違っている。**

実装は `billing_cycles.reward_summary_json` の `members[].totalPay` (支払通知書とまったく同じ値) を合意額に使う。当月発生分は `currentMonthAccrualYen` として内訳に残し、画面では「当月発生」として補助表示する。

### 支払の条件と期日 (まさ確定 2026-08-27)

合意額を払うのは、次の2つがそろった状態になってから。

1. そのPJのクライアントからの入金があること
2. 当人の月初合意が済んでいること

支払は毎月7日 (土日祝なら直前の営業日)。その回に乗せるには **支払日の前月末まで**に両方そろっていること。締切を置くのは、7日に振り込むために金額を確定して振込データを作る時間が要るため (まさ指摘 2026-08-29「6日の深夜に月初合意送られても振込する方は大変」)。締切後にそろった分は次の回へ回る。

請求書をいつ出したか、支払条件が何日かは、メンバーへの支払時期の計算には使わない。

### 「入金月」と「支払月」を混ぜない

`billing_cycles` の1行から導ける「月」は2つある。名前が似ているので、正本ではこう呼ぶ。

| 関数 | 意味 | 使う場所 |
|---|---|---|
| `clientReceiptYmForCycle` | クライアントからAMDへ**入金される月** | 売上・入金予定・資金繰り |
| `memberPayoutYmForCycle` | AMDから**メンバーへ払う月** | 報酬・配賦・支払通知書・月初合意 |

2つとも必要な概念だが、どちらも `string` を返すので取り違えてもコンパイルは通る。実際 2026-08-26 に、月初合意・役員配賦・経営スコアの3か所がクライアント入金月でメンバーへの支払を数えており、同じ月を開いているのに画面ごとに金額が違っていた。

機械の防波堤は `npm run test:payment-month-usage` (`scripts/check_payment_month_usage.mts`)。メンバーへの支払を扱うファイルが入金月の関数を呼んだら落とす。例外を足すときは理由を書いて登録する。旧名 (`effectivePaymentYmForCycle` / `effectiveMemberPayoutYmForCycle`) が復活した場合も落とす。

メンバーへの支払月を決めるのは `memberPayoutYmForCycle` **だけ**。`/admin/payouts` (支払通知書) と `/admin/monthly-work-agreements` (月初合意) は同じ関数を使う。かつて月初合意側がクライアント入金月の関数を呼んでいたため、同じ月を開いているのに片方が 0 円、もう片方が実額という食い違いが起きた (まさ指摘 2026-08-26)。判定を分けると必ずずれる。

月初合意の一覧に出る3つの金額は意味が違うので、画面にもその説明を出す。

| 表示 | 意味 |
|---|---|
| 月初計画 | その稼働月の月初に合意した予定報酬 (計画レイヤー) |
| 今月支払 | その月の支払通知書に載る額。支払通知書ページと同じ計算 |
| 立替精算 | その月の支払通知書へ合算する実費 |
| 未払い残 | 月末時点の未払い残高 |

### 同じ入金を二度使わない

`/api/cron/freee-payment-sync` は、入金1件 (freee の口座明細 / 取引) を複数の請求月へ当ててはいけない。当てると、実際には1か月ぶんしか入っていないのに複数月が入金済みになる。過去の入金確認ログ (`billing_log.detail.freee.wallet_txn_id` / `deal_id`) から使用済みの id を集め、それらは新しい照合から除外する。

> 実例 (2026-08-26): 照合対象を先2か月へ広げた初日に、8月5日の愛媛大からの入金 1,152,800円 が SX の6月分と7月分の両方へ当たり、7月分まで入金済みになった。7月分の入金確認は取り消し済み (`billing_log` の `payment_confirm_reverted`)。

### 立替精算の合算 (まさ依頼 2026-08-26)

**承認済みの立替精算は、報酬と合算して同じ支払通知書で払う。** マニュアル 2-2 章は以前からそう書いていたが、GAS から PWA へ移したときに支払側の実装が落ちていて、承認済みの立替がどの支払月にも乗らないまま溜まっていた。

- 対象: `reimbursements.status='approved'` (admin 承認済み) かつ**現存する別月の支払通知書に採用されていないもの**で、承認が支払月の前月末までに済んでいるもの。PM 承認どまり・却下・0円は乗せない
- 締切は報酬と同じ (支払は毎月7日、前月末が締切)。締切を過ぎた承認は次の回へ回る。実装は `reimbursementApprovalCutoffIso()`。適用開始は 2026年9月支払分から (それ以前は従来どおり支払月の月末まで。遡って当てると画面に出ている金額が黙って動くため)
- 申請者とメンバーの対応は `reimbursements.created_by` (メールアドレス) と `members.email` で取る
- 立替は **実費** として扱う。消費税を上乗せせず、報酬の月次支払上限 (65% cap) でも削らない (原資が違うため)
- 支払通知書PDF (`gas/064_PayoutFreeeNotice.js`) は、明細に立替の行を出し、右下の内訳を `小計（税抜）` / `消費税（10%）` / `立替精算（実費）` / `合計（税込）` の4段にする。「お支払金額」は報酬の税込額 + 立替の実費
- 立替の摘要が長い場合、PDFには品目を識別できる短い表記を渡す。末尾の長い括弧書きは申請台帳に残し、PDFの摘要欄から金額列へのはみ出しを防ぐ
- `payout_notices.reimbursement_yen` / `reimbursement_ids` に合算した内容を残す。現存する通知書の `reimbursement_ids` が採用済みの正本で、別月への二重計上を防ぐ。通知書が削除されたら立替は再び候補に戻る。`total_yen` は従来どおり報酬の税抜額
- 金額が同じでも採用する立替の明細IDが変わればPDFを再生成する。送付確認時にも最新の立替額と明細IDを照合し、古いPDFの送付を止める
- `reimbursements.billed_ym` は取引先への**請求月**の帰属であり、メンバーへの支払月判定や支払済み印に使わない。旧支払処理が書いた値も既存データにあるため、PDF生成時はこの列を読まず、書き換えない
- 立替の額が変われば通知書は再生成対象になる (`shouldRegenerateNotice` が `reimbursement_yen` の差分も見る)
- PDF テンプレート (GAS) が旧版のままだと、画面には立替が出ているのに PDF の合計だけ立替抜けになる。これを避けるため、立替を送ったのに GAS が `reimbursementYen` を返さない場合は発行を失敗させる

報酬が 0 円で立替だけの月も、その立替のために支払通知書を出す。先回り生成の対象者と孤立通知書の判定にも立替額を含める。

回帰検査は `npm run test:payout-reimbursements` (`scripts/check_payout_reimbursements.mts`)。deploy 前の rollback guard に入れてある。

### 4. 実際に振り込んだかの確認 (自動)

**支払済みかどうかを人に聞かない。** 会計 (freee) の出金を毎日読み、支払通知書と突き合わせて OS 側で確定する (まさ指摘 2026-08-26「自動的にその情報がOSに入ってないなら、その時点でOSの設計が間違ってる」)。それまでの OS は、通知書を送った記録 (`payout_notices.sent_at`) と手で押す報酬支払済み印 (`billing_cycles.reward_paid_at`) しか持たず、実際の振込はどこにも入っていなかった。

- 経路: `GET /api/cron/freee-member-payout-sync` (毎日 09:12 JST / `vercel.json`)。クライアント入金側の `freee-payment-sync` と対になる出金側
- 実装: `pwa/src/lib/finance/member-payout-matching.ts` (照合規則・純粋関数) + `pwa/src/lib/finance/member-payout-settlements.ts` (freee取得と保存)
- 台帳: `member_payout_settlements` (出金1件=1行) / `member_bank_transfer_aliases` (振込名義とメンバーの対応) / `payout_notices.paid_on` `paid_amount_yen`

#### 何を支払いとして数えるか

freee には経費の立替やカード決済も、メンバー本人の名前で載る。報酬の支払いとして数えるのは次の2つだけ。

1. 口座からの **振込** (口座明細の摘要が `振込 …`。`振込手数料` は除く)
2. 支払通知書の **報酬税込額 + 立替実費と1円単位で一致する支出**

摘要に本人の名前が出るだけのカード決済は数えない (これを数えると喫茶店の3,440円まで「支払った」ことになる)。

#### 誰宛かの決め方 (上から順に強い)

| 手がかり | 内容 |
|---|---|
| `partner_name` | freee の取引に付いた取引先名 (漢字)。旧字体を吸収して氏名・契約者名と照合する (輕部/軽部、宮﨑/宮崎) |
| `transfer_alias` | 口座明細の振込名義 (カタカナ)。過去に確定した振込から学習済みのもの |
| `notice_amount` | 支払通知書の報酬税込額 + 立替実費と一致する振込。ここで確定したら振込名義を学習し、次からは金額が違っても拾える |

同じ日に同じ金額の振込が複数あっても、口座明細は id 単位で必ず1行ずつ残す。同じ支出が取引と口座明細の両方にある場合は、口座明細を実体として1件にまとめ、取引側からは取引先名だけを補う。通知書の期待振込額は `round(total_yen × 1.1) + reimbursement_yen`。同一メンバーに同額の通知書が複数あるときは、振込日から最も近い支払月を選び、距離も同じなら確定しない。金額が対応しない振込は時期だけで通知書へ紐付けない。

#### 画面での見え方

- メンバー行の通知欄: 送付済みの通知書に `振込済 5/29 ¥804,914` または `振込未確認` を出す
- 支払額の内訳モーダル: 「実際の振込」欄に、支払月ごとの `通知書の額 / 送付 / 振込 / 振込額` と、そのメンバーへの振込明細を出す

#### 境界

ここは検知と台帳化だけを行う。報酬計算 (`reward_summary_json`) の未払い残や、報酬債務の控除 (`reward_member_liability_offsets`) を自動では書き換えない。計算上の未払い残と実際の振込がずれている場合は画面で分かるようにし、報酬側への反映はまさの承認を経る。

回帰検査は `npm run test:member-payout-matching` (`scripts/check_member_payout_matching.mts`)。deploy 前の rollback guard に入れてある。

### 「送付」ボタンのメール送信仕様 (まさ要件 2026-05-28 確定)

- 送信元: `keiri@team-armada.jp` (Gmail send-as エイリアス必須)
- 件名: `支払通知書のご案内` (固定・編集不可)
- Bcc: `masa@team-armada.jp` , `kyoko@team-armada.jp` (固定)
- 添付: 保存済み正式PDFの `payout_notices.pdf_url` の Drive fileId から `DriveApp.getFileById().getBlob()` で実 PDF 添付。ファイル名は `支払通知書_{ym}_{memberName}.pdf`
- 作成日: 「送付」クリック時にはPDFを生成・再生成しない。PDF右上の `作成日` は、最後に `支払通知書発行` / `強制再発行` / cron prebuild で正式PDFを生成した日付。最新の住所・宛名・登録番号・金額を送付したい場合は、先に正式PDFを再発行してから送付する。
- 本文テンプレ (確認モーダル既定値):
  ```
  {memberName}様

  いつもお世話になっております。
  株式会社チームアルマダです。

  支払通知書を本メールにてお送りいたします。
  内容をご確認のうえ、修正やご不明点がございましたら下記期日までにご連絡ください。

  ご確認期間が短くなっており恐縮ですが、ご対応のほどよろしくお願いいたします。

  ――――――――――――
  【内容確認・修正の締切】
  YYYY年M月D日（曜）15:00まで
  ――――――――――――

  期日までにご連絡がない場合は、内容をご承認いただいたものとしてお手続きを進めさせていただきます。

  ご連絡はkeiri@team-armada.jpまでお願いいたします。

  引き続きどうぞよろしくお願いいたします。
  ```
  - `{memberName}` = `members.member_name` (本名、code_name ではない)
  - 修正期日 = 支払日(= ym 末日) - 3日。土日祝もそのまま (= まさ確認済 2026-05-28)
- 「本文修正」ボタンで textarea 編集可。送信前に「編集を確定」で表示モードに戻すと「はい・送信」が押せる
- 送信成功で `payout_notices.sent_at = now()` を即時 set
- 「送付取消」(再表示時) は sent_at = null に戻す**だけ**で、既に送信したメールを取り消すわけではない (= 履歴フラグ用)
- 既に sent_at が立っている通知書は、誤再送を避けるため「送付」モーダル準備も `already sent` で止める。再送が必要な場合は明示的に「送付取消」で未送付に戻してから送る。
- 実装: `pwa/src/app/api/admin/payouts/route.ts` の `action=preview_notice_email` / `action=send_notice_email` + `gas/065_PayoutMailer.js` `payout_sendNoticeMailV2_`

### `payout_notices` 列

| column | 用途 |
|---|---|
| `member_id` / `ym` | composite PK |
| `sent_at` | 送付済化時刻 (= NULL なら未送付) |
| `notice_no` | `PN{YYYYMM}-{NNN}` (= 月内 seq)。preview PDF は `PREVIEW-{YYYYMM}-{memberId}`。**採番は一括生成に入る前にまとめて予約する** (`reserveNoticeNos`)。既存件数+1を各生成が個別に読むと、並列実行で同じ番号が複数のメンバーに付く (2026-08-28 まで 202604 / 202605 / 202607 / 202608 で実際に重複していた)。既に番号を持つ行の番号は変えない |
| `pdf_url` | Drive / Storage PDF URL |
| `total_yen` | 当月支払総額 (= 内訳ではなく集計値、税抜)。支払通知書PDFではこの金額に消費税10%を上乗せして `合計（税込）` を表示する |
| `last_generated_at` | 最終 PDF 生成時刻。cron prebuild / 一括発行 / 個別発行で更新 (= 差分検出 + UI 表示用) |

### `payout_agreement` 列

| column | 用途 |
|---|---|
| `project_id` / `member_id` | composite UNIQUE |
| `agreed_at` | 同意時刻 |
| `token` | 同意リンク用 token |

PJ × メンバー単位の業務委託契約同意ステータス。 初回支払前に SU 側メンバーが同意したかを記録する。

### `monthly_reward_payout` 列 (= 実支払ログ)

| column | 用途 |
|---|---|
| `project_id` / `ym` / `member_id` | composite UNIQUE |
| `earned_pt` | 獲得ポイント |
| `base_pay` | base 給 |
| `bonus_pt` | bonus pt |
| `total_pay` | 合計支払額 (= 税抜)。支払通知書PDFではこの金額を小計として扱い、消費税10%を上乗せする |

GAS rv2 の最終計算結果を per-PJ × per-ym × per-member で保存する snapshot。 `billing_cycles.reward_summary_json.members[memberId]` の正規化版。

## 支払通知書 PDF (= 2026-04 改善版が正本)

管理画面の「PDF確認」、通知欄の「PDF」、送付前の添付PDF確認は、AMD OSへのログインと管理者権限で保存済みPDFを直接開く。Google Driveへの追加ログインは不要。支払月とメンバーで最新の保存先を読み、再作成後も同じ閲覧リンクを使える。PDFの閲覧では再計算・再作成・送付を行わない。

`gas-main/064_PayoutFreeeNotice.js` が PDF 生成正本。`/admin/payouts` の支払額は税抜なので、PDF生成時に消費税10%を上乗せし、サマリの「お支払金額」と右下の「合計（税込）」は税込額を出す。 フォーマット:

| 要素 | 内容 |
|---|---|
| ヘッダー | 公式ロゴ画像 (= `PAYOUT_LOGO_FILE_ID`) + `PAYOUT_LOGOTYPE_FILE_ID` |
| 背景 | 白地、 青アクセント |
| 宛先 | `members.contractor_name` (= 未設定時は `member_name` / `code_name`) + `members.member_address` + `members.invoice_registration_number`。PDF上の表示ラベルは `登録番号` |
| 発行者 | AMDの会社名 / 住所 / インボイス登録番号 (`T7021001064067`、Script Properties で上書き可)。ロゴ画像・会社名・住所・`登録番号` は右端に揃える |
| 明細表 | 青ヘッダで、 PJ 別の base_pay / bonus / total |
| 明細の摘要 | **1行目は支払月で「SOL 業務委託料（10月お支払分）」、2行目は「対象：2026年7月の月次精算」と、今回の支払が対象とする月次精算 (`sourceYm` = `billing_cycles.ym`) を年つきで書く。本契約に同じplan cycle内の繰越があれば「（繰越分を含む）」を添える。摘要はこの2行まで**。`src/lib/payout-source-span.ts` の `payoutLineDescription` / `payoutTargetText` が組み立て、GAS 064 が摘要セル内で改行して描く。繰越は `startYm < endYm` で判定する。内部の `paidMonths` は古い発生月から支払うと仮定した内訳表示用の情報であり、実際の発生月別の充当記録ではない。変更履歴は manual 9-3、検査は `npm run test:payout-source-span` |
| 別財布 (cap_extra) は範囲に入れない | 支払条件が本契約と別だから (ZMP の OkuDoor 開発は完了月に一括。まさ確定 2026-08-28「別勘定の方はまだ支払わない。10月にシステム納品し終わってから一気に支払う。本契約の方だけで範囲を出して」)。混在値の `carryInYen` / `grossDueYen` / `stockYen` を使うと、本契約を毎月満額払っている ZMP のメンバーでも別財布の積立だけで「5〜7月稼働分」と書いてしまう。`regularPoolAmounts()` で本契約プールだけを取る。検査は `npm run test:payout-source-span` |
| 備考 | `noteText` が空なら備考欄ごと描画しない (まさ確定 2026-08-28) |
| 税内訳 | `小計（税抜）` = admin/payouts の支払額、`消費税（10%）` = 税抜額 × 10%、`合計（税込）` = 小計 + 消費税 |
| 支払予定 / 方法 | 支払予定日と支払方法を表示。振込先欄はPDFから削除する |
| 右上情報 | 作成日 / 通知書番号を右寄せで表示 (= 最後に正式PDFを生成した日付と通知書番号) |

税計算の検算例:

```text
admin/payouts 支払額 (= 税抜) 731,740円
消費税 10%                   73,174円
お支払金額 / 合計(税込)      804,914円
```

`731,740円(税込)` / `小計 665,218円` のように出る場合は、GAS本番 Web App deployment が古く、税込総額から税抜へ割り戻す旧ロジックが動いている可能性が高い。`clasp push` だけで止めず、`gas/CLAUDE.md` の本番 deployment ID を `clasp deploy --deploymentId ...` で更新してから `force: true` で再生成する。

### 旧フォーマット禁止 anchor

以下の旧 anchor は復活禁止 (= `npm run test:critical-ui` で検知):

- `setValue("team ARMADA")`
- `brandCell`
- 旧 `支払通知書番号` レイアウト

### 確認用 PDF

`/admin/payouts` の行の「PDF確認」ボタンは、保存済み正式PDFを開くだけで PDF 生成しない。PDF 未生成・メンバー台帳更新後・金額不一致・テンプレート更新後で古い場合は押せず、先に「支払通知書発行」または「強制再発行」で正式PDFを作り直す。確認用 PDF を作る場合は別操作の「確認用PDF生成」を使う。確認用 PDF は **`payout_notices` に保存しない** (= 番号採番もしない)。

### 先回り生成 (= 2026-05-27 追加, まさ #バルクPDF 確定)

メンバー 1 人ずつ「PDF 確認」「支払通知書発行」を押して GAS の PDF 生成完了を待つのが遅いので、 **裏で先回り生成** する仕組みが入っている。

#### 自動: cron `payout-notice-prebuild`

- vercel cron で **毎日 02:00 JST (= `0 17 * * *` UTC)** に起動
- 対象: 当月 + 翌月の 2 支払 ym
- PDF生成前に `savePayoutDataSnapshot` で `monthly_reward_payout` と `payout_notices.total_yen` を最新計算額へ同期し、明示操作では同期後に DB を再読込して `members.contractor_name` / `member_address` / `invoice_registration_number` の最新値を使う
- 各 ym で、 `exclude_from_payout_notice=false` かつ `is_officer=false` で報酬または承認済み立替の支払額 > 0 のメンバー、または既存の未送付 `payout_notices` があるメンバーを対象に並列生成 (= concurrency 3)
- `sent_at` が立っている通知書は履歴として保護し、cron / 一括発行 / `force=true` でも `pdf_url` / `total_yen` / `last_generated_at` を上書きしない
- 最新支払計算に対応する明細が無い未送付 `payout_notices` は孤立レコードとして削除し、古いPDFリンクを active な通知書として残さない
- 月初合意支払 gate に blocker があるメンバーは PDF 生成せず、`agreement_gate` failure として結果に出す
- **差分検出**: 既に `payout_notices.pdf_url` があり、 `total_yen` が一致し、未送付PDFの `last_generated_at` が現行テンプレート更新時刻以降で、かつ `members.updated_at` 以降なら **スキップ** (= GAS を叩かない)
- 差分があるメンバーのみ GAS に投げて、 `pdf_url` / `notice_no` / `total_yen` / `last_generated_at` を更新
- 朝、 まさが `/admin/payouts` を開いた時点でほとんどのメンバーの PDF が既に存在する状態にする

手動で叩く時:

```bash
curl -X POST "https://amd-os-pwa.vercel.app/api/cron/payout-notice-prebuild" \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{ "ym": "202605", "force": false }'
```

`force: true` で差分検出を無視して未送付の対象者を強制再生成。送付済み通知書は保護する。`lookahead: N` で当月+N ヶ月先まで対象を広げる (デフォルト 1)。

#### 手動: `/admin/payouts` の「全員分PDF一括発行」「確認用PDF生成」

上部操作列と `メンバー別支払` 見出しのボタンから即時で全員分を並列生成。

- 「全員分PDF一括発行」: `bulk_issue_notice_pdf` action。サーバー側で最新計算額を同期し、同期後に DB を再読込してから、差分検出あり、本番 notice_no で `payout_notices` に保存する
- 「確認用PDF生成」: `bulk_preview_notice_pdf` action。 確認用 (= `notice_no` は `PREVIEW-...` 固定で DB 保存しない)。正式PDFの「PDF確認」とは別物
- 「強制再発行 (全員)」 (= 黄色ボタン、2026-05-28 追加): `bulk_issue_notice_pdf` action を **`force: true`** で叩く。サーバー側で最新計算額を同期し、同期後に DB を再読込してから、送付済みを除く対象者分を強制再生成する。 PDF フォーマット変更 (= 表記ラベル / レイアウト) や `/admin/members` の住所・宛名・登録番号修正を反映したい時に使う (= 金額が変わってないと差分検出でスキップされて変更が反映されない問題への対処)。 確認ダイアログあり
- 行の「PDF確認」は生成済みの正式PDFを開くだけで、PDF生成は行わない。PDFが未生成、またはメンバー台帳更新後で古くなっている場合は、先に「支払通知書発行」または「強制再発行」で正式PDFを作り直す。

レスポンスには `{ targetCount, generated, skipped, failed, results[] }` が入る。 失敗があったメンバーは UI 上部の赤い帯に最大 8 件表示される。

#### 差分検出のロジック (= `shouldRegenerateNotice`)

| 状況 | 再生成する？ |
|---|---|
| `previewOnly=true` | はい (= preview は毎回新規生成、 DB保存なし) |
| `force=true` | はい。ただし送付済み通知書は保護して再生成しない |
| 既存行なし | はい |
| `pdf_url` が NULL / 空 | はい |
| `notice_no` が `PREVIEW-...` | はい (= 仮 PDF を本番化) |
| `total_yen` が一致しない | はい (= 金額が変わった) |
| 未送付PDFの `last_generated_at` が現行テンプレート更新時刻より古い / 空 | はい (= 表記ラベル・レイアウト変更を反映) |
| 未送付PDFの `last_generated_at` より `members.updated_at` が新しい | はい (= 住所・宛名・登録番号などメンバー台帳更新を反映) |
| `sent_at` が立っている | **いいえ** (= 送付済み履歴を保護) |
| 上記すべて該当なし | **いいえ** (= スキップして既存 `pdf_url` を再利用) |

#### 支払データ同期との連携

`payout-notice-prebuild`、正式PDF発行、全員分PDF一括発行、強制再発行の直前で、既存 `payout_notices.total_yen` と新計算値を比較し、 **金額が変わったメンバーは `pdf_url` / `last_generated_at` を NULL クリア**する (`sent_at` が立っている行は触らない)。 これで次回 cron / 一括発行で差分検出が再生成を発火させる仕組み。

正式PDF発行・強制再発行のような admin の明示操作では、金額差分の有無に関係なく同期後に DB を再読込し、`members` の最新宛先情報を GAS へ渡す。送付確認はPDF生成せず、保存済み正式PDFが最新DBと一致するかだけを照合する。cron の先回り生成だけは、未送付PDFの `last_generated_at` / `total_yen` / テンプレート更新時刻 / `members.updated_at` による差分検出で GAS 呼び出しを抑制できる。

支払データ同期の DB write 前にも月初合意支払 gate を通す。blocker がある場合、`monthly_reward_payout` / `payout_notices` へ保存しない。admin override reason がある場合だけ、監査ログ保存後に例外実行する。

#### UI

`NoticeBadge` 内に最終生成時刻を相対表示 (= 「生成 3分前」「生成 15時間前」)。 まさが朝開いた時に「最新の PDF か古いキャッシュか」を即判別できる。

`メンバー別支払` の `支払額` は、DB保存・支払通知書PDF生成の正本である **税抜** と、消費税10%を上乗せした **税込** を併記する。`monthly_reward_payout.total_pay` / `payout_notices.total_yen` には税抜を保存し、GAS PDF 生成時に税込合計を出す。月初合意 gate と先12か月メンバー別支払予定の詳細でも、`支払額` と書く列は税抜 / 税込を同時に表示する。

### golden test

`pwa/scripts/__fixtures__/payout_notice_golden.png` + SHA256 が回帰防止用 golden。 PDF レイアウト変更時は同 commit で golden を更新する。

## ScriptProperties

GAS 064 が読む:

| key | 用途 |
|---|---|
| `PAYOUT_LOGO_FILE_ID` | ロゴ画像 (= Drive file id) |
| `PAYOUT_LOGOTYPE_FILE_ID` | ロゴタイプ画像 (= Drive file id) |
| `PAYOUT_NOTICE_FOLDER_ID` | PDF 保存先 Drive folder |
| `PAYOUT_NOTICE_TEMPLATE_ID` | Doc テンプレ id |

詳細は `gas/CLAUDE.md` の ScriptProperties section。

## 支払月判定 (= 「いつの ym を払うか」)

`/admin/payouts?ym=YYYYMM` の `ym` は **メンバー支払 ym**。 「YYYYMM にメンバーへ支払う予定」を意味する。対象になる稼働月は PJ 台帳の `projects.payment_due_rule` / `payment_due_day` から自動判定する。

- `billing_cycles.ym` は **稼働 ym**。メンバー支払 ym とは別。
- `billing_cycles.invoice_ym` はクライアント向けの請求書発行月であり、メンバー支払月判定には使わない。
- 例: 6月稼働分を翌月末に払う PJ は、`billing_cycles.ym='202606'` を `/admin/payouts?ym=202607` に集約し、`payout_notices.ym='202607'` で支払通知書を発行する。
- 実際の振込日は `members.bank_info` の支払サイクルや経理実行で別管理する。

## 会社留保 / 契約バッファの扱い

`/admin/payouts` の支払通知書対象は、非役員かつ `exclude_from_payout_notice=false` のメンバーだけ。`members.is_officer=true` のメンバーは支払通知書から外すが、月次 cap 按分で役員に割り当たった分は `reward_summary_json.members[].companyReserveYen` / `officerReserveYen` として、役員向け報酬相当額を会社留保に計上する。役員の未充当繰越 (`companyReserveUnfundedYen` / `stockYen`) は外部への未払い残ではなく、会社留保側の内部検算として扱う。

先12か月では、会社留保を支出として表示しない。`キャッシュ支払` 表は非役員・支払通知対象メンバーへの外部支払だけを見る。`会社留保` 表は `cap/売上枠 - 外部支払` を留保増加額として表示し、役員の `regularCompanyReserveYen` / `extraCompanyReserveYen` はその内訳として読む。`cap超過チェック` 表だけは、役員会社留保も含めた報酬需要が cap/売上枠を超えていないかを見る。

`先12か月 メンバー別支払予定` 表は、行を非役員・支払対象メンバー、列を支払月にした外部支払マトリクス。セルの主値は `reward_summary_json.members[].totalPay` のメンバー・支払月合計 (= 税抜) で、役員会社留保・支払対象外メンバー・未払い残 `stockYen` は支払額に混ぜない。12か月合計・月合計・メンバー行・月セルには、本契約 `regularPaidYen` と別財布 `extraPaidYen` の内訳を併記し、別財布が支払予定に入っているかを一覧上で確認できるようにする。セルを選ぶと、その支払月の PJ 別内訳として `project_id` / `totalPay` / `regularPaidYen` / `extraPaidYen` / `basePay` / `earnedPt` / `stockYen` を表示し、支払額は税抜 / 税込を併記する。

## 報酬債務台帳

`/admin/payouts` では、未払い残を単独の `stock` 金額として表示しない。支払月の上部に「報酬債務台帳」を置き、支払対象の `member × PJ × 稼働月` ごとに次の式で読む。

```text
前月残(carryInYen) + 今月発生(grossDueYen - carryInYen) - 今月支払(totalPay) = 月末未払い残(stockYen)
```

`stockYen` は「今月支払われる額」ではなく、まだ払っていない月末残高。ただし報酬債務台帳・先12か月の `未払い残` として表示するのは、支払通知対象の外部メンバー分だけ。役員分の `stockYen` は会社留保の未充当分であり、外部への未払い残には混ぜない。SX のように契約開始前の 202604/202605 に実働があり、202606 から契約・支払が始まる PJ では、契約前発生分が `carryInYen` として後月に流れ、当月支払と月末未払い残が同時に出る。

台帳の原因ラベルは以下を使う。

| label | 条件 | 読み方 |
|---|---|---|
| 契約前発生 | `projects.start_ym` より前の稼働月 | 契約開始前に発生した報酬。cap 0 円のため後月支払へ繰越 |
| 繰越+今月発生 | `carryInYen > 0` かつ当月発生もある | 過去未払い残と今月発生分が同じ cap の中で返済・支払されている |
| 繰越のみ | `carryInYen > 0` かつ当月発生 0 | 過去未払い分だけを返済対象にしている |
| cap不足 | 当月発生が cap で払い切れない | 当月cap不足により月末未払い残が発生 |

先12か月表は `キャッシュ支払` / `会社留保` / `報酬債務` / `cap超過チェック` の4表に分ける。加えて、支払通知書を誰にいくら出すかを横断確認するため、非役員・支払対象メンバーだけを行にした `メンバー別支払予定` 表を置く。`stockYen` は月末残高なので、12か月分を合計しない。報酬債務表では外部メンバーへの各月残、ピーク、最終月残を見る。plan cycle の最終月が表に含まれる場合、外部メンバー分の最終月残が 0 円なら「ゼロ着地」、1 円でも残るなら `残 ¥...` と表示する。役員の繰越は会社留保表・内部検算へ寄せ、報酬債務表の未払い残には混ぜない。報酬計算側で最終月に自動の精算枠を足してゼロに見せることは禁止で、期末未払残は `/admin/ms-overview` の保存前検算で解消すべき不足額として扱う。PL/cash の収支表、支払通知書の capped 支払予定、会社留保、未払い残を1つの表に混ぜない。

月初合意 gate の PJ 対象判定は、`projects.status='frozen'` だけでなく `projects.freeze_from_ym <= source_ym` も not_required にする。CTB p06 のように `status='active'` のまま freeze overlay で止まっている PJ を支払 gate に戻さないため。

## シーズン予実表 (`/admin/season-pl`)

`/admin/payouts` が「支払月」単位なのに対し、`/admin/season-pl` は **「シーズン (= plan cycle) 単位」** で「請求額がいくらで、内訳がどうで、差し引きどうなるか」を全 PJ で見る予実表。シーズン頭に確定する「予算」と、毎月の入金・支払で埋まる「実績」を 1 画面で突き合わせ、**pt 単価過大・未割当 pt・cap/原資不整合・役員 stock 非収束** を一目で検知するための監査ビュー。報酬計算式の正本は引き続き [7-1 章](7-1-reward-calc-spec.md)。

### 画面構成
- **一覧**: 全 active plan cycle を 1 行ずつ (PJ / 請求額 / バッファ / 原資 / pt単価 / 各検算 ✓✗)。警告のある行が上に来る。行クリックで詳細へ。
- **詳細 (①②③)**:
  - ① **収入**: 契約期間内の請求額 (税抜・シーズン合計) を予算、入金確認済み合計を実績。
  - ② **配分**: バッファ内訳 (営業費用・旅費など) + メンバー原資 ((請求−バッファ)×65%) + AMD マージン (35%)。`バッファ + 原資 + マージン == 請求額` の閉じ検算。
  - ③ **メンバー別**: 獲得pt × pt単価 = 予算取り分 / 実支払累計 (非役員=現金, 役員=会社留保) / 最終 stock / 差 (収束)。差は最終月で 0 が正。

### バッファ内訳の入れ方
バッファ内訳は `value_plan_cycles.buffer_breakdown_json` に `{ "items": [{ "label": "営業費用", "amount": 800000 }, ...], "total": 1800000 }` 形式で持つ (表示・検算専用。pt 単価原資は引き続き `budget_yen` を使う)。未設定なら原資から逆算したバッファ合計を表示する。

### 検算フラグの読み方
| フラグ | OK 条件 | NG が示すもの |
|---|---|---|
| 閉じ検算 | バッファ + 原資 + マージン == 請求額 | バッファ / 原資設定ミス |
| 未割当pt | `total_points == Σ(MS points)` かつ宙吊り MS 無し | pt 単価分母を裏打ちする MS が足りない (SX 1pt 穴のような歪み) |
| 原資=Σ月cap | `budget_yen == Σ billing_cycles.budget_yen` | cap と原資の不整合 (ZMP 型) |
| pt単価 | pt単価 == (請求−バッファ)×65%÷total_points | バッファ未反映 / budget_yen 設定異常 |
| 役員stock収束 | 最終月で役員 stock == 0 | 役員繰越が効いていない / 期中 |

> **注意**: 未割当 pt は「途中までの消化 pt が total に届いていない」ことではない (期中は当然届かない)。`total_points` (pt 単価の分母) を裏打ちする MS の points 合計が足りているかを見る。これが穴だと、消化されないまま原資が配り切れない構造になる。

## ZMP 追加開発の別財布 (cap_extra プール, 2026-06-20 更新)

ZMP の通常固定費は 300,000 円 × 65% = 195,000 円が通常cap。OkuDoor 追加開発などで追加受託分を支払うときは、通常枠に混ぜず**別財布 (cap_extra プール)** として扱う。**計算ルール (65%/pt単価/cap/繰越) は本契約と同じ**。詳細は [7-1 章「別財布 (cap_extra) プール」](7-1-reward-calc-spec.md) と [`../design/season_budget_actual.md`](../design/season_budget_actual.md) §5.2 プレイブック。

1. OkuDoor 側のMSは `tag='cap_extra'` として、`reward_summary_json.members[].extraBasePay` / `extraPaidYen` / `extraStockYen` / `extraCompanyReserveYen` に分離する。
2. 通常MSの本契約使用額 (= 非役員支払 + 役員会社留保) は本契約capだけで判定し、ZMPなら `195,000 円` を超えないことを見る。
3. `cap_extra` の使用額は `別財布使用` として表示し、通常capの超過判定には混ぜない。
4. **別プールの月次cap は `billing_cycles.extra_budget_yen`** (NULL=未設定/従来即払い・0=全額繰越・N=上限)。完了時一括なら開発期間中=0・完了月=満額。**extra pt単価は `Σextra_budget_yen ÷ Σcap_extra pt` で独立**に決まる (regular 単価を借用しない)。
5. 報酬キャッシュ再計算 → `reward_summary_json` 更新。**既に旧ロジック (即払い) で払った月が PAID保護されている場合**は、保護フラグ (reward_paid_at / payout_notice_uploaded_at) を一時 NULL → `syncRewardSummariesForProject` → 復元、で全期間を新ロジックに揃える (現金未払い = `monthly_reward_payout` に実支払行が無いことを確認してから)。
6. `/admin/payouts` で `本契約発生` / `本契約cap` / `本契約使用` / `別財布発生` / `別財布使用` を別々に確認して当月分を発行。`/admin/season-pl` でシーズン全体の閉じ (うめ/あび等の extra 累計が目標額・OkuDoor総消化が原資に収束・最終月 extraStock=0) を検算する。

## 「通常 GET は読むだけ」原則 (= 過去ハマり防止)

- GET `/admin/payouts?ym=YYYYMM` は `syncRewardSummariesForBillingCycles` (= 重い再計算) を暗黙実行しない
- 「報酬キャッシュ再計算」ボタンまたは保存系処理 (= 通知書発行 / 送付済化) だけが `refreshRewards=1` で再計算を走らせる
- 過去事故: GET でも自動再計算してたら、 admin が画面開いただけで全月 reward が再計算され、 値が変わった (= 既に承認済の月の数字がズレる UX 問題)

## トラブル時

| 症状 | 確認場所 |
|---|---|
| 支払額が出ない | `billing_cycles.reward_summary_json` の該当 ym 行、 cron `payout-reward-cache-refresh` 実行履歴 |
| メンバーが行に出ない | `members.status='active'`、 `exclude_from_payout_notice=false`、 `project_members.is_active=true` |
| PDF 確認で宛名 / 住所 / インボイス番号が空 | `members.contractor_name` / `member_address` / `invoice_registration_number` 入力 |
| 通知書発行で notice_no 重複 | `payout_notices` 既存行 (= UNIQUE PK は `(member_id, ym)`)、 再発行は既存行を update |
| GAS Payout 権限エラー | `gas-main/A066_PayoutPaidRepo.js` の OAuth 再認可、 [`pwa/design/invoice_url_payout_auth.md`](../design/invoice_url_payout_auth.md) |
| 旧フォーマット復活 | `npm run test:critical-ui` で `brandCell` / `setValue("team ARMADA")` を検出、 golden png 比較 |
| PDFだけ税計算が古い | PWA側の金額ではなく GAS Web App deployment が古い可能性。`npx --yes @google/clasp@latest deployments` で本番 ID の version を確認し、`clasp deploy --deploymentId AKfycbwzA_sBg4iXhQH1dQjMKvgpeBShFcJ9_XmNdW0O0lptbCcTlApkJy7xArdAh4R7zl3G --description ...` 後に `payout-notice-prebuild` を `force:true` で再実行 |

## PJ別 利益構造 (`/admin/project-profitability`)

まさが「どのPJが儲かっていて、どのPJがまさの稼働で回っているか」を判定する画面。
左メニューの「契約・お金」＞「PJ別利益構造」から開く。admin のみ。

主指標は **まさ込み利益 = 会社に残る現金 −（まさの投下時間 × 時間単価）**。
現金が出ていかないだけの状態を利益と呼ばない。それはまさの労働の対価を会社へ付け替えているだけで、
まさの時間は有限だから（2026-08-30 まさ確定）。

行は性質ごとに4つへ分かれる。

| 区分 | 中身 |
|---|---|
| 会社の売上があるPJ | 報酬計算が全月そろっているシーズンだけ。**金額の判断に使えるのはここだけ** |
| まさ個人へ報酬が支払われるPJ | `projects.fee_payee='masa_personal'`。会社の売上ではなく、まさ個人への直接支払 |
| 収入の記録がOSに無いPJ | まさの時間だけが出ている状態 |
| 報酬計算のデータがそろっていないシーズン | **金額を一切出さない。** 計算ができていないだけで、支払が済んでいないという意味ではない |

読むときの前提 (詳細は [7-1 章](7-1-reward-calc-spec.md)):

- シーズン原資の正本は `value_plan_cycles.budget_yen`。**月次 `billing_cycles.budget_yen` の合計ではない**
- `billing_cycles.budget_yen` は請求額ではなく**請求額 × 65%** の配分原資
- 請求額はシーズン原資からの逆算（本契約原資 + 別財布原資 ÷ 0.65 + 契約バッファ）。月額固定のPJでは
  契約書の月額×月数と一致することを確認済み
- クローザーは全PJまさなので、35%枠（AMD運営費30% + クローザー報酬5%）も社外へは出ない
- まさ・きよなど `exclude_from_payout_notice=true` のメンバーへ按分された分は現金支払されず会社に残る。
  **まさへの現金支払が0円なのは設計どおり**
- ポイント（MS pt）・稼働需要・未払残はこの画面では扱わない。どうMSを設計しても原資を超える支出には
  ならないので、会社の収支に効かないため
- **まさ以外のメンバーの労働は引いていない。** その人たちの投下時間はOSに記録が無い（まさ了承済み）
- まさの投下時間は tally（まさ専用の週次記録）から読む。記録は 2025-08 以降にしか無い

> **⚠️ 2026-08-30 以降、本番の画面はまさが否定した前提のまま動いている。**
> 同じ日にまさから「まだ中身を精査している段階なのでUIへ反映しなくていい」と止められたため、
> 次の2件が未反映。**画面に出ている金額と順位を判断に使わない。**
>
> | 項目 | 本番のコード | まさ確定 |
> |---|---|---|
> | 時間単価 | 25,000円/時、スライダーで可変 | 役員報酬から自動的に決まる。スライダー不要。約5,000円/時 |
> | LST の支払開始月 | PJ開始の 202304 | **202504** |
>
> 再開手順は [`HANDOFF_PROJECT_PROFITABILITY_20260830.md`](../../HANDOFF_PROJECT_PROFITABILITY_20260830.md)、
> 仕様は [`pwa/spec/5-14`](../spec/5-14-project-profitability-current-spec.md)。

`/admin/season-pl` が plan_cycle 単位で pt単価・cap・stock収束まで厳密に検算するのに対し、こちらは
`billing_cycles.reward_summary_json` をシーズン期間で合算する軽量集計。期末の未払残の検算は季節予実表を使う。

## 関連

- 2-6 章 [admin オペ](2-6-admin-ops.md) (= 月次カード / admin請求早見表)
- 6-3 章 [請求書発行 / 月次サイクル](6-3-invoice-and-billing-routine-spec.md) (= 反対側、 SU から AMD への請求書)
- 6-6 章 [Member Ops / 請求書発行 / Prompt](6-6-member-billing-prompts-spec.md) (= 報酬計算正本)
- 6-2 章 [Admin Projects / Members 台帳](6-2-admin-projects-members-ledger-spec.md) (= PJ / メンバー台帳)
- 設計: [`pwa/design/FEATURE_REGISTRY.md`](../design/FEATURE_REGISTRY.md) (= 消してはいけない業務導線)
- 設計: [`pwa/design/invoice_url_payout_auth.md`](../design/invoice_url_payout_auth.md) (= signed URL + Payout OAuth)
- [7-1 章 報酬計算ロジック 詳細仕様](7-1-reward-calc-spec.md) (= 計算式・進捗ソース優先度・キャップ・繰越正本)
- 報酬計算実装: `gas-main/059_RewardV2_Ops.js`
- PDF 生成正本: `gas-main/064_PayoutFreeeNotice.js`

2026-10-24の表示点検：今月の報酬支払があるPJを先に並べ、初めから今回の支払月が見える位置へ横送りする。合意確認を読み込んでいる間は「確認中」。住所未登録はメンバー台帳で確認する。

メンバー別の作成・送付一覧には、今回の報酬または立替の支払がある通知対象者を表示する。今月支払が0円の未払報酬は補足の報酬債務台帳で確認する。

## 月別表の実績月（2026-11-26の旧仕様）

12月を選ぶと11月列から見える位置で月別表を開く。1月は前年12月から表示する。「支払月へ」でも同じ位置へ戻る。青い列は選択中の支払月。

入金確認済みの本契約は実際の入金月、金額照合済みの報酬・立替は実際の支払月へ表示する。未確認分は予定月へ残す。入金額にマウスを乗せると、稼働月・入金確認日・予定の内訳を確認できる。支払済み報酬の補足には支払日が出る。支払条件、通知書、年間総額、稼働月末の未払残は維持する。

2026-11-28に上記の現金移動月ベースの表示は廃止した。現在の操作と金額の意味は冒頭の「現行画面の読み順」を参照する。横移動は「選択月へ」で行い、稼働月の前月が左端に見える。

2026-11-29：本人があてにする金額との照合を優先し、01下段を発生報酬から月初合意画面の支払配分額へ訂正。月列は計算対象月で、振込月ではない。SOLかる・ちこの11月通知は8月計算分の配分134,838円・87,727円と一致する。かる9〜12月は2026-10-02の報酬計算ログ、ちこ6〜12月は10月8日の本人宛画像と現行画面で一致。将来月の自動再計算では変更可能なため、発行時は必ず再照合する。ZMPあびは2026年11月以降の固定月額を40,200円へ確定。
