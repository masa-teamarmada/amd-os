作業場所は /Users/masa/projects/AMD/amd-os。
最初に /Users/masa/projects/AGENTS.common.md、次に /Users/masa/.claude/projects/-Users-masa-projects-AMD/memory/MEMORY.md とリポジトリの AGENTS.md を読む。その後、HANDOFF_monthly_report_period.md、pwa/spec/3-2-monthly-reports-current-spec.md、pwa/manual/4-8-ms-progress-monthly-report-revision-spec.md、pwa/BUGS.md の順に読む。

月次報告書の作成日は対象月の暦上の末日。本番は d1193ddad（v3.165.42）。工学院大学の社内版と提出版、愛媛大学の提出版で11月30日表示を確認済み。既存PDFは通常の保存または新規出力で更新する。
工学院大学の2026年11月提出版 https://amd-os-pwa.vercel.app/project/p25/report/202611/print?template=submission では、大学側の自治体予算申請と実務担当者の費用充当の可能性を書いた一文を削除済み。委託業務の実績に当たらず、チームアルマダが資金を期待しているように読めるため。提出本文と両ドライブのPDFは保存済み。追加修正の指示が来たら、まず現行本文を開き、指定箇所だけ編集して保存結果を確認する。

開始時に git fetch origin main、git status -sb で再点検する。月報の変更は main に取り込み済み。立替精算の作業差分24件は「立替精算フローを全体最適化」の担当へ帰属。次にその作業を扱う際は、DB適用状況と検証結果を確認し、差分と版番号（作業中は v3.165.43）を照合してから対象だけ記録する。未登録の富士山原稿は元の場所で保持し、元の制作作業で保存先を確定する。
AMD OS は main 一本。既存差分と重なった場合は両方を保全して対象箇所を調整し、取り込み後に差分と同期状態を検証する。PWAの機能変更は正規の反映スクリプトを使い、本番の配信版とPC Chromeで確認する。
