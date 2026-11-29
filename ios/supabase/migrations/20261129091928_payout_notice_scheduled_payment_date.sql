-- 支払月の締切後に未発行通知書を作る場合、実際の予定日を保持する。
-- ym は従来どおり当初の支払月。既存通知書の NULL は当初の月末予定日を意味する。
ALTER TABLE public.payout_notices
  ADD COLUMN scheduled_payment_on date;

COMMENT ON COLUMN public.payout_notices.scheduled_payment_on IS
  '正式PDFに記載した支払予定日。NULL は支払月の最終営業日。';
