-- NULL は従来の自動文面、空文字は備考欄を出さない指定。
ALTER TABLE public.payout_notices
  ADD COLUMN note_text_override text;

ALTER TABLE public.payout_notices
  ADD CONSTRAINT payout_notices_note_text_override_length
  CHECK (char_length(note_text_override) <= 500);

COMMENT ON COLUMN public.payout_notices.note_text_override IS
  'PDF備考の明示指定。NULL は自動文面、空文字は備考欄なし。';
