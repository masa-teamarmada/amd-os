import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/supabase/api-auth";
import {
  candidateSourceYmsForPaymentYm,
  memberPayoutYmForCycle,
  type PaymentProjectRow,
} from "@/lib/payment-groups";
import {
  buildPayoutAgreementGateSummary,
  enforcePayoutAgreementGate,
  payoutAgreementGateErrorMessage,
  type PayoutAgreementGateSummary,
  type PayoutAgreementGateTargetAction,
} from "@/lib/monthly-work-agreement-payout-gate";
import { syncRewardSummariesForBillingCycles } from "@/lib/reward-summary";
import {
  loadPayableReimbursements,
  reimbursementLabel,
  reimbursementTotalYen,
  sameReimbursementIds,
  type PayableReimbursement,
} from "@/lib/finance/payout-reimbursements";
import type { ExtraRevenueSourceRow } from "@/lib/finance/extra-revenue";
import {
  applyPayoutAmountOverridesToCycles,
  type AppliedPayoutAmountOverride,
  type ConfirmedPayoutAmountEventRow,
  type PayoutAmountOverrideEventRow,
} from "@/lib/payout-amount-overrides";
import {
  regularPoolAmounts,
  resolvePayoutSourceSpan,
  payoutLineDescription,
  payoutTargetText,
  ymPeriodLabel,
  type PayoutSourceSpan,
  type RegularPoolAmounts,
} from "@/lib/payout-source-span";

export const runtime = "nodejs";

const YM_RE = /^[0-9]{6}$/;

// 一括PDF生成時の並列度。GAS payoutCreatePwaNoticePdf のスループットに配慮して 3 で固定。
// 上げすぎると Apps Script 側の同時実行制限 (project あたり 30) や freee 連携待ちで詰まる。
const BULK_NOTICE_CONCURRENCY = 3;
// 2026-10-29: 摘要2行目を、割り戻しの仮定による稼働月表示から確定済みの月次精算対象表示へ変更。未送付PDFを作り直させる
const PAYOUT_NOTICE_PDF_TEMPLATE_UPDATED_AT = "2026-10-29T10:50:00.000Z";

type BillingCycleRow = {
  project_id: string;
  ym: string;
  status: string | null;
  budget_yen: number | null;
  budget_reported_amount?: number | null;
  budget_buffer_amount?: number | null;
  extra_budget_yen?: number | null;
  invoice_ym: string | null;
  invoice_issued_at?: string | null;
  invoice_sent_at?: string | null;
  reward_summary_json: unknown;
  payout_notice_uploaded_at?: string | null;
  payment_confirmed_at?: string | null;
  reward_paid_at?: string | null;
};

type ForecastPlanCycleRow = {
  project_id: string;
  plan_cycle_id?: string | null;
  status: string | null;
  budget_yen: number | string | null;
  total_points?: number | string | null;
  period_start_ym: string;
  period_end_ym: string;
};

type RewardMemberRow = {
  [key: string]: unknown;
  memberId?: unknown;
  member_id?: unknown;
  memberName?: unknown;
  member_name?: unknown;
  earnedPt?: unknown;
  earned_pt?: unknown;
  basePay?: unknown;
  base_pay?: unknown;
  bonusPt?: unknown;
  bonus_pt?: unknown;
  totalPay?: unknown;
  total_pay?: unknown;
  regularBasePay?: unknown;
  regular_base_pay?: unknown;
  extraBasePay?: unknown;
  extra_base_pay?: unknown;
  regularPaidYen?: unknown;
  regular_paid_yen?: unknown;
  extraPaidYen?: unknown;
  extra_paid_yen?: unknown;
  regularGrossDueYen?: unknown;
  regular_gross_due_yen?: unknown;
  extraGrossDueYen?: unknown;
  extra_gross_due_yen?: unknown;
  grossDueYen?: unknown;
  gross_due_yen?: unknown;
  cappedFrom?: unknown;
  capped_from?: unknown;
  stockYen?: unknown;
  stock_yen?: unknown;
  deferredYen?: unknown;
  deferred_yen?: unknown;
  regularStockYen?: unknown;
  regular_stock_yen?: unknown;
  extraStockYen?: unknown;
  extra_stock_yen?: unknown;
  companyReserveYen?: unknown;
  company_reserve_yen?: unknown;
  regularCompanyReserveYen?: unknown;
  regular_company_reserve_yen?: unknown;
  extraCompanyReserveYen?: unknown;
  extra_company_reserve_yen?: unknown;
  officerReserveYen?: unknown;
  officer_reserve_yen?: unknown;
  payoutExcluded?: unknown;
  payout_excluded?: unknown;
  payoutAmountOverride?: AppliedPayoutAmountOverride;
};

type RewardSummary = {
  members?: RewardMemberRow[];
  monthlyBudget65?: unknown;
  totalPaySum?: unknown;
  totalGrossDueYen?: unknown;
  capBudgetYen?: unknown;
  effectiveCapBudgetYen?: unknown;
  carryOverYen?: unknown;
  regularTotalGrossDueYen?: unknown;
  extraTotalGrossDueYen?: unknown;
  regularCarryOverYen?: unknown;
  extraCarryOverYen?: unknown;
  regularCapBudgetYen?: unknown;
  extraCapBudgetYen?: unknown;
  effectiveRegularCapBudgetYen?: unknown;
  effectiveExtraCapBudgetYen?: unknown;
  regularCapCarryInYen?: unknown;
  extraCapCarryInYen?: unknown;
  regularUnusedCapCarryOutYen?: unknown;
  extraUnusedCapCarryOutYen?: unknown;
  regularFinalCapTopUpYen?: unknown;
  extraFinalCapTopUpYen?: unknown;
  finalCapTopUpYen?: unknown;
  externalRegularPayoutCapYen?: unknown;
  externalExtraPayoutCapYen?: unknown;
  regularCompanyReserveYen?: unknown;
  extraCompanyReserveYen?: unknown;
  meta?: unknown;
};

type ForecastCappedRow = {
  projectId: string;
  ym: string;
  cappedTotalYen: number;
  cappedRegularYen: number;
  cappedExtraYen: number;
  cappedRegularExternalYen: number;
  cappedExtraExternalYen: number;
  regularCompanyReserveYen: number;
  extraCompanyReserveYen: number;
  regularGrossDueYen: number;
  extraGrossDueYen: number;
  carryOverYen: number;
  finalCapTopUpYen: number;
  regularFinalCapTopUpYen: number;
  extraFinalCapTopUpYen: number;
};

type PayoutEntry = {
  project_id: string;
  ym: string;
  member_id: string;
  earned_pt: number;
  base_pay: number;
  bonus_pt: number;
  total_pay: number;
  regular_base_pay: number;
  extra_base_pay: number;
  regular_paid_yen: number;
  extra_paid_yen: number;
  regular_stock_yen: number;
  extra_stock_yen: number;
  payout_amount_override?: AppliedPayoutAmountOverride;
};

type MonthlyRewardPayoutRow = PayoutEntry & {
  created_at?: string | null;
};

type MemberRow = {
  member_id: string;
  code_name?: string | null;
  member_name?: string | null;
  contractor_name?: string | null;
  member_address?: string | null;
  invoice_registration_number?: string | null;
  bank_info?: string | null;
  email?: string | null;
  is_officer?: boolean | null;
  exclude_from_payout_notice?: boolean | null;
  updated_at?: string | null;
};

type ProjectMemberRow = {
  project_id: string;
  member_id: string;
  is_active?: boolean | null;
};

type PayoutNoticeRow = {
  member_id: string;
  ym: string;
  sent_at?: string | null;
  paid_on?: string | null;
  notice_no?: string | null;
  pdf_url?: string | null;
  scheduled_payment_on?: string | null;
  note_text_override?: string | null;
  total_yen?: number | string | null;
  reimbursement_yen?: number | string | null;
  reimbursement_ids?: string[] | null;
  last_generated_at?: string | null;
};

export type GenerateNoticeResult = {
  memberId: string;
  status: "generated" | "skipped" | "failed";
  reason?:
    | "no_member"
    | "no_entries"
    | "no_change"
    | "gas_error"
    | "db_error"
    | "preview_always_regen"
    | "force"
    | "no_existing"
    | "no_pdf_url"
    | "preview_notice_no"
    | "total_yen_changed"
    | "member_profile_changed"
    | "template_version_changed"
    | "sent_protected"
    | "paid_protected"
    | "agreement_gate"
    | "snapshot_sync_blocked";
  noticeNo?: string;
  pdfUrl?: string;
  totalYen?: number;
  /** 合算した立替精算の実費 (税込) */
  reimbursementYen?: number;
  lastGeneratedAt?: string;
  error?: string;
};

type LoadTargetDataOptions = {
  refreshRewards?: boolean;
  includeAgreementGate?: boolean;
};

type SavePayoutSnapshotResult =
  | {
      ok: true;
      data: TargetData;
      savedPayoutRows: number;
      savedNoticeRows: number;
      clearedStaleNoticePdfs: number;
      deletedStaleNoticeRows: number;
      /** 月初合意が未完了で、支払データの同期を見送ったメンバー */
      agreementBlockedMemberIds: string[];
      gate?: PayoutAgreementGateSummary;
    }
  | {
      ok: false;
      status: number;
      error: string;
      data?: TargetData;
      gate?: PayoutAgreementGateSummary;
    };

function addMonths(ym: string, delta: number): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(4, 6));
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function cleanYm(value: string | null): string | null {
  const ym = (value ?? "").trim();
  return YM_RE.test(ym) ? ym : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asRewardSummary(value: unknown): RewardSummary | null {
  if (!value) return null;
  if (typeof value === "string") {
    try {
      return asRewardSummary(JSON.parse(value));
    } catch {
      return null;
    }
  }
  const record = asRecord(value);
  if (!record) return null;
  const members = Array.isArray(record.members)
    ? (record.members as RewardMemberRow[])
    : [];
  return {
    members,
    monthlyBudget65: record.monthlyBudget65,
    totalPaySum: record.totalPaySum,
    totalGrossDueYen: record.totalGrossDueYen,
    capBudgetYen: record.capBudgetYen,
    effectiveCapBudgetYen: record.effectiveCapBudgetYen,
    carryOverYen: record.carryOverYen,
    regularTotalGrossDueYen: record.regularTotalGrossDueYen,
    extraTotalGrossDueYen: record.extraTotalGrossDueYen,
    regularCarryOverYen: record.regularCarryOverYen,
    extraCarryOverYen: record.extraCarryOverYen,
    regularCapBudgetYen: record.regularCapBudgetYen,
    extraCapBudgetYen: record.extraCapBudgetYen,
    effectiveRegularCapBudgetYen: record.effectiveRegularCapBudgetYen,
    effectiveExtraCapBudgetYen: record.effectiveExtraCapBudgetYen,
    regularCapCarryInYen: record.regularCapCarryInYen,
    extraCapCarryInYen: record.extraCapCarryInYen,
    regularUnusedCapCarryOutYen: record.regularUnusedCapCarryOutYen,
    extraUnusedCapCarryOutYen: record.extraUnusedCapCarryOutYen,
    regularFinalCapTopUpYen: record.regularFinalCapTopUpYen,
    extraFinalCapTopUpYen: record.extraFinalCapTopUpYen,
    finalCapTopUpYen: record.finalCapTopUpYen,
    externalRegularPayoutCapYen: record.externalRegularPayoutCapYen,
    externalExtraPayoutCapYen: record.externalExtraPayoutCapYen,
    regularCompanyReserveYen: record.regularCompanyReserveYen,
    extraCompanyReserveYen: record.extraCompanyReserveYen,
    meta: record.meta,
  };
}

function textValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeInvoiceRegistrationNumber(value: unknown): string {
  const text = textValue(value);
  if (!text) return "";
  return text
    .normalize("NFKC")
    .replace(/[\s-]/g, "")
    .replace(/^[Tt\u0422\u0442]/, "T")
    .toUpperCase();
}

function numberValue(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function hasExplicitNumber(value: unknown): boolean {
  if (value == null || value === "") return false;
  return Number.isFinite(typeof value === "number" ? value : Number(value));
}

function yenValue(value: unknown): number {
  return Math.round(numberValue(value));
}

function boolValue(value: unknown): boolean {
  return value === true || value === "true" || value === 1 || value === "1";
}

function nullTextValue(value: unknown): string | null {
  const text = textValue(value);
  return text ? text : null;
}

function normalizePdfUrl(value: unknown): string | null {
  const url = nullTextValue(value);
  if (!url) return null;
  if (!/^https?:\/\//i.test(url)) {
    throw new Error("pdfUrl must start with http:// or https://");
  }
  return url;
}

function defaultNoticeNo(ym: string, memberId: string): string {
  return `AMD-PAY-${ym}-${memberId}`;
}

function generatedNoticeNo(ym: string, sequence: number): string {
  return `PN${ym}-${String(Math.max(1, sequence)).padStart(3, "0")}`;
}

function cycleKey(row: BillingCycleRow) {
  return `${row.project_id}:${row.ym}`;
}

function cycleSort(a: BillingCycleRow, b: BillingCycleRow) {
  if (a.ym !== b.ym) return a.ym.localeCompare(b.ym);
  return a.project_id.localeCompare(b.project_id);
}

function cachedForecastCappedRows(
  cycles: BillingCycleRow[],
  members: MemberRow[]
): ForecastCappedRow[] {
  const officerMemberIds = new Set(
    members
      .filter((member) => member.is_officer)
      .map((member) => member.member_id)
  );
  const payoutExcludedMemberIds = new Set(
    members
      .filter((member) => member.exclude_from_payout_notice)
      .map((member) => member.member_id)
  );

  return cycles.flatMap((cycle) => {
    const summary = asRewardSummary(cycle.reward_summary_json);
    if (!summary) return [];

    let fallbackRegularExternalYen = 0;
    let fallbackExtraExternalYen = 0;
    let fallbackRegularCompanyReserveYen = 0;
    let fallbackExtraCompanyReserveYen = 0;
    let fallbackRegularGrossDueYen = 0;
    let fallbackExtraGrossDueYen = 0;
    let fallbackExternalCarryOverYen = 0;

    for (const member of summary.members ?? []) {
      const memberId = textValue(member.memberId) || textValue(member.member_id);
      if (!memberId) continue;

      const isOfficer = officerMemberIds.has(memberId);
      const isPayoutExcluded =
        payoutExcludedMemberIds.has(memberId) ||
        boolValue(member.payoutExcluded ?? member.payout_excluded);
      if (isPayoutExcluded && !isOfficer) continue;

      const extraPaidYen = yenValue(member.extraPaidYen ?? member.extra_paid_yen);
      const totalPay = yenValue(member.totalPay ?? member.total_pay);
      const regularPaidYen = hasExplicitNumber(member.regularPaidYen ?? member.regular_paid_yen)
        ? yenValue(member.regularPaidYen ?? member.regular_paid_yen)
        : Math.max(0, totalPay - extraPaidYen);

      const companyReserveYen = yenValue(
        member.companyReserveYen ?? member.company_reserve_yen ?? member.officerReserveYen ?? member.officer_reserve_yen
      );
      const extraCompanyReserveYen = yenValue(member.extraCompanyReserveYen ?? member.extra_company_reserve_yen);
      const regularCompanyReserveYen = hasExplicitNumber(member.regularCompanyReserveYen ?? member.regular_company_reserve_yen)
        ? yenValue(member.regularCompanyReserveYen ?? member.regular_company_reserve_yen)
        : Math.max(0, (companyReserveYen || totalPay) - extraCompanyReserveYen);

      const stockYen = yenValue(member.stockYen ?? member.stock_yen ?? member.deferredYen ?? member.deferred_yen);
      const extraStockYen = yenValue(member.extraStockYen ?? member.extra_stock_yen);
      const grossDueYen = yenValue(member.grossDueYen ?? member.gross_due_yen ?? member.cappedFrom ?? member.capped_from ?? totalPay);
      const extraGrossDueYen = hasExplicitNumber(member.extraGrossDueYen ?? member.extra_gross_due_yen)
        ? yenValue(member.extraGrossDueYen ?? member.extra_gross_due_yen)
        : Math.max(0, extraPaidYen + extraStockYen + extraCompanyReserveYen);
      const regularGrossDueYen = hasExplicitNumber(member.regularGrossDueYen ?? member.regular_gross_due_yen)
        ? yenValue(member.regularGrossDueYen ?? member.regular_gross_due_yen)
        : Math.max(0, grossDueYen - extraGrossDueYen);

      if (isOfficer) {
        fallbackRegularCompanyReserveYen += regularCompanyReserveYen;
        fallbackExtraCompanyReserveYen += extraCompanyReserveYen;
      } else {
        fallbackRegularExternalYen += regularPaidYen;
        fallbackExtraExternalYen += extraPaidYen;
        fallbackExternalCarryOverYen += stockYen;
      }
      fallbackRegularGrossDueYen += regularGrossDueYen;
      fallbackExtraGrossDueYen += extraGrossDueYen;
    }

    const regularCompanyReserveYen = hasExplicitNumber(summary.regularCompanyReserveYen)
      ? yenValue(summary.regularCompanyReserveYen)
      : fallbackRegularCompanyReserveYen;
    const extraCompanyReserveYen = hasExplicitNumber(summary.extraCompanyReserveYen)
      ? yenValue(summary.extraCompanyReserveYen)
      : fallbackExtraCompanyReserveYen;
    const cappedRegularExternalYen = hasExplicitNumber(summary.externalRegularPayoutCapYen)
      ? yenValue(summary.externalRegularPayoutCapYen)
      : fallbackRegularExternalYen;
    const cappedExtraExternalYen = hasExplicitNumber(summary.externalExtraPayoutCapYen)
      ? yenValue(summary.externalExtraPayoutCapYen)
      : fallbackExtraExternalYen;
    const cappedRegularYen = cappedRegularExternalYen + regularCompanyReserveYen;
    const cappedExtraYen = cappedExtraExternalYen + extraCompanyReserveYen;

    return [{
      projectId: cycle.project_id,
      ym: cycle.ym,
      cappedTotalYen: cappedRegularYen + cappedExtraYen,
      cappedRegularYen,
      cappedExtraYen,
      cappedRegularExternalYen,
      cappedExtraExternalYen,
      regularCompanyReserveYen,
      extraCompanyReserveYen,
      regularGrossDueYen: hasExplicitNumber(summary.regularTotalGrossDueYen)
        ? yenValue(summary.regularTotalGrossDueYen)
        : fallbackRegularGrossDueYen,
      extraGrossDueYen: hasExplicitNumber(summary.extraTotalGrossDueYen)
        ? yenValue(summary.extraTotalGrossDueYen)
        : fallbackExtraGrossDueYen,
      carryOverYen: fallbackExternalCarryOverYen,
      finalCapTopUpYen: hasExplicitNumber(summary.finalCapTopUpYen)
        ? yenValue(summary.finalCapTopUpYen)
        : 0,
      regularFinalCapTopUpYen: hasExplicitNumber(summary.regularFinalCapTopUpYen)
        ? yenValue(summary.regularFinalCapTopUpYen)
        : 0,
      extraFinalCapTopUpYen: hasExplicitNumber(summary.extraFinalCapTopUpYen)
        ? yenValue(summary.extraFinalCapTopUpYen)
        : 0,
    }];
  });
}

// === 支払通知書メール送信 (まさ要件 2026-05-28): keiri@ from + PDF添付 + BCC ===

const PAYOUT_NOTICE_MAIL_FROM = "keiri@team-armada.jp";
const PAYOUT_NOTICE_MAIL_SUBJECT = "支払通知書のご案内";
const PAYOUT_NOTICE_MAIL_BCC = ["masa@team-armada.jp", "kyoko@team-armada.jp"];

function extractDriveFileId(url: string | null | undefined): string {
  if (!url) return "";
  const s = String(url);
  let m = s.match(/\/file\/d\/([^/?#]+)/);
  if (m) return m[1];
  m = s.match(/[?&]id=([^&]+)/);
  if (m) return m[1];
  m = s.match(/\/d\/([^/?#]+)/);
  if (m) return m[1];
  return "";
}

function ymPayoutDate(ym: string): Date {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(4, 6));
  // 翌月 0 日 = 当月末日
  return new Date(Date.UTC(y, m, 0));
}

export function defaultScheduledPaymentOn(ym: string): string {
  const date = ymPayoutDate(ym);
  if (date.getUTCDay() === 6) date.setUTCDate(date.getUTCDate() - 1);
  if (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() - 2);
  return date.toISOString().slice(0, 10);
}

export function validScheduledPaymentOn(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function todayJst(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function formatDueDateTextJp(d: Date): string {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
  const weekday = weekdays[d.getUTCDay()] ?? "";
  return `${y}年${m}月${day}日（${weekday}）15:00まで`;
}

function nowJstIsoString(): string {
  const jst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return jst.toISOString().replace("Z", "+09:00");
}

function composePayoutNoticeMailBody(memberName: string, dueDateText: string): string {
  return [
    `${memberName}様`,
    ``,
    `いつもお世話になっております。`,
    `株式会社チームアルマダです。`,
    ``,
    `支払通知書を本メールにてお送りいたします。`,
    `内容をご確認のうえ、修正やご不明点がございましたら下記期日までにご連絡ください。`,
    ``,
    `ご確認期間が短くなっており恐縮ですが、ご対応のほどよろしくお願いいたします。`,
    ``,
    `――――――――――――`,
    `【内容確認・修正の締切】`,
    `${dueDateText}`,
    `――――――――――――`,
    ``,
    `期日までにご連絡がない場合は、内容をご承認いただいたものとしてお手続きを進めさせていただきます。`,
    ``,
    `ご連絡はkeiri@team-armada.jpまでお願いいたします。`,
    ``,
    `引き続きどうぞよろしくお願いいたします。`,
  ].join("\n");
}

async function callGasSendNoticeMail(payload: {
  to: string;
  memberName: string;
  ym: string;
  dueDateText: string;
  body: string;
  pdfDriveFileId: string;
  from: string;
  subject: string;
  bcc: string[];
}) {
  const baseUrl = process.env.NEXT_PUBLIC_GAS_WEBAPP_URL || "";
  const apiKey = process.env.NEXT_PUBLIC_GAS_API_KEY || process.env.CRON_SECRET || "";
  if (!baseUrl) throw new Error("NEXT_PUBLIC_GAS_WEBAPP_URL missing");
  if (!apiKey) throw new Error("NEXT_PUBLIC_GAS_API_KEY or CRON_SECRET missing");

  const url = new URL(baseUrl);
  url.searchParams.set("mode", "pwaApi");
  url.searchParams.set("key", apiKey);
  url.searchParams.set("action", "runFunc");

  const res = await fetch(url.toString(), {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fn: "payout_sendNoticeMailV2_",
      args: [payload],
    }),
  });
  if (!res.ok) throw new Error(`GAS send notice mail failed: ${res.status}`);

  const json = (await res.json()) as Record<string, unknown>;
  if (json.ok === false) throw new Error(textValue(json.error) || "GAS send notice mail failed");

  const data = asRecord(json.data) ?? {};
  const result = asRecord(data.result) ?? {};
  if (result.ok === false) throw new Error(textValue(result.error) || textValue(result.message) || "GAS send notice mail failed");
  return result;
}

function validatePreparedNoticeForMail(
  notice: PayoutNoticeRow | null | undefined,
  member: MemberRow,
  expectedTotalYen: number | null,
  expectedReimbursements: PayableReimbursement[]
): {
  ok: boolean;
  status: number;
  error?: string;
  pdfUrl?: string;
  pdfDriveFileId?: string;
  totalYen?: number;
} {
  if (!notice || textValue(notice.sent_at)) {
    return { ok: false, status: notice?.sent_at ? 409 : 404, error: notice?.sent_at ? "already sent" : "送信用PDFが未発行です。先に支払通知書発行を実行してください。" };
  }

  const pdfUrl = textValue(notice.pdf_url);
  const pdfDriveFileId = extractDriveFileId(pdfUrl);
  if (!pdfUrl || !pdfDriveFileId) {
    return { ok: false, status: 409, error: "送信用PDFが未発行です。先に支払通知書発行を実行してください。" };
  }
  if (noticeNoIsPreview(notice.notice_no)) {
    return { ok: false, status: 409, error: "確認用PDFは送付できません。先に正式な支払通知書発行を実行してください。" };
  }
  if (expectedTotalYen != null && yenValue(notice.total_yen) !== Math.round(expectedTotalYen)) {
    return { ok: false, status: 409, error: "支払額がPDF生成後に変わっています。先に支払通知書発行で正式PDFを作り直してください。" };
  }
  if (
    yenValue(notice.reimbursement_yen) !== reimbursementTotalYen(expectedReimbursements) ||
    !sameReimbursementIds(notice.reimbursement_ids, expectedReimbursements.map((row) => row.reimbursementId))
  ) {
    return { ok: false, status: 409, error: "立替精算がPDF生成後に変わっています。先に支払通知書発行で正式PDFを作り直してください。" };
  }
  if (noticeSourceProfileIsStale(notice, member.updated_at)) {
    return { ok: false, status: 409, error: "メンバー台帳がPDF生成後に更新されています。先に支払通知書発行で正式PDFを作り直してください。" };
  }
  if (noticeTemplateIsStale(notice)) {
    return { ok: false, status: 409, error: "支払通知書テンプレートがPDF生成後に更新されています。先に支払通知書発行で正式PDFを作り直してください。" };
  }

  return {
    ok: true,
    status: 200,
    pdfUrl,
    pdfDriveFileId,
    totalYen: yenValue(notice.total_yen),
  };
}

function buildPayoutEntries(cycles: BillingCycleRow[], excludedMemberIds: Set<string> = new Set()): PayoutEntry[] {
  const entries: PayoutEntry[] = [];

  for (const cycle of cycles) {
    const cycleEntries: PayoutEntry[] = [];
    const summary = asRewardSummary(cycle.reward_summary_json);
    for (const member of summary?.members ?? []) {
      const memberId = textValue(member.memberId) || textValue(member.member_id);
      if (!memberId) continue;
      if (excludedMemberIds.has(memberId)) continue;
      const totalPay = yenValue(member.totalPay ?? member.total_pay);
      const payoutAmountOverride = member.payoutAmountOverride;
      if (totalPay <= 0 && !payoutAmountOverride) continue;
      const basePay = yenValue(member.basePay ?? member.base_pay);
      const bonusPt = yenValue(member.bonusPt ?? member.bonus_pt);
      const extraBasePay = yenValue(member.extraBasePay ?? member.extra_base_pay);
      const regularBasePay = hasExplicitNumber(member.regularBasePay ?? member.regular_base_pay)
        ? yenValue(member.regularBasePay ?? member.regular_base_pay)
        : Math.max(0, basePay - extraBasePay);
      const extraPaidYen = yenValue(member.extraPaidYen ?? member.extra_paid_yen);
      const regularPaidYen = hasExplicitNumber(member.regularPaidYen ?? member.regular_paid_yen)
        ? yenValue(member.regularPaidYen ?? member.regular_paid_yen)
        : Math.max(0, totalPay - extraPaidYen);

      cycleEntries.push({
        project_id: cycle.project_id,
        ym: cycle.ym,
        member_id: memberId,
        earned_pt: numberValue(member.earnedPt ?? member.earned_pt),
        base_pay: basePay,
        bonus_pt: bonusPt,
        total_pay: totalPay,
        regular_base_pay: regularBasePay,
        extra_base_pay: extraBasePay,
        regular_paid_yen: regularPaidYen,
        extra_paid_yen: extraPaidYen,
        regular_stock_yen: yenValue(member.regularStockYen ?? member.regular_stock_yen),
        extra_stock_yen: yenValue(member.extraStockYen ?? member.extra_stock_yen),
        payout_amount_override: payoutAmountOverride,
      });
    }
    entries.push(...cycleEntries);
  }

  return entries;
}

function payoutEntryDbPayload(entry: PayoutEntry) {
  return {
    project_id: entry.project_id,
    ym: entry.ym,
    member_id: entry.member_id,
    earned_pt: entry.earned_pt,
    base_pay: entry.base_pay,
    bonus_pt: entry.bonus_pt,
    total_pay: entry.total_pay,
  };
}

function findMissingBudgetCycles(cycles: BillingCycleRow[], entries: PayoutEntry[]) {
  const payoutByCycle = new Map<string, number>();
  for (const entry of entries) {
    const key = `${entry.project_id}:${entry.ym}`;
    payoutByCycle.set(key, (payoutByCycle.get(key) ?? 0) + entry.total_pay);
  }
  return cycles.filter((cycle) => (payoutByCycle.get(cycleKey(cycle)) ?? 0) > 0 && yenValue(cycle.budget_yen) <= 0);
}

function aggregateNotices(ym: string, entries: PayoutEntry[], members: MemberRow[]) {
  const excludedMembers = new Set(
    members
      .filter((member) => member.exclude_from_payout_notice || member.is_officer)
      .map((member) => member.member_id)
  );
  const byMember = new Map<string, number>();
  for (const entry of entries) {
    if (excludedMembers.has(entry.member_id)) continue;
    byMember.set(entry.member_id, (byMember.get(entry.member_id) ?? 0) + entry.total_pay);
  }
  return [...byMember.entries()]
    .map(([member_id, total_yen]) => ({
      member_id,
      ym,
      total_yen: Math.round(total_yen),
    }))
    .filter((notice) => notice.total_yen > 0);
}

/**
 * 繰越の鎖を遡って、この支払に含まれる稼働月の範囲を求める。
 *
 * 本契約 (regular) の繰越が 0 の月まで戻ったところが範囲の先頭。plan cycle をまたぐと繰越の鎖は
 * 切れるので、遡る範囲は同じ plan cycle 内に限る (manual/6-5 の割り戻しと同じ扱い)。
 */
async function loadPayoutSourceSpans(
  db: SupabaseClient,
  targets: Array<{ projectId: string; sourceYm: string; memberId: string }>
): Promise<Map<string, PayoutSourceSpan>> {
  const spans = new Map<string, PayoutSourceSpan>();
  if (targets.length === 0) return spans;

  const projectIds = [...new Set(targets.map((target) => target.projectId))];
  const [planCyclesRes, cyclesRes] = await Promise.all([
    db
      .from("value_plan_cycles")
      .select("project_id, period_start_ym, period_end_ym")
      .in("project_id", projectIds),
    db
      .from("billing_cycles")
      .select("project_id, ym, reward_summary_json")
      .in("project_id", projectIds)
      .order("ym", { ascending: true }),
  ]);
  if (planCyclesRes.error) throw planCyclesRes.error;
  if (cyclesRes.error) throw cyclesRes.error;

  const planRows = (planCyclesRes.data ?? []) as Array<{
    project_id: string;
    period_start_ym: string | null;
    period_end_ym: string | null;
  }>;
  const cycleRows = (cyclesRes.data ?? []) as BillingCycleRow[];

  for (const target of targets) {
    const key = `${target.projectId}:${target.sourceYm}:${target.memberId}`;
    // その稼働月を含む plan cycle。無ければ遡りの下限を置かない
    const plan = planRows.find(
      (row) =>
        row.project_id === target.projectId &&
        (!row.period_start_ym || row.period_start_ym <= target.sourceYm) &&
        (!row.period_end_ym || row.period_end_ym >= target.sourceYm)
    );
    const floorYm = plan?.period_start_ym ?? null;

    const byYm = new Map<string, RegularPoolAmounts>();
    for (const cycle of cycleRows) {
      if (cycle.project_id !== target.projectId) continue;
      const summary = asRewardSummary(cycle.reward_summary_json);
      const member = (summary?.members ?? []).find(
        (row) => textValue(row.memberId) === target.memberId || textValue(row.member_id) === target.memberId
      );
      if (!member) continue;
      byYm.set(cycle.ym, regularPoolAmounts(member));
    }

    spans.set(key, resolvePayoutSourceSpan(byYm, target.sourceYm, floorYm));
  }

  return spans;
}

function projectLabel(project: PaymentProjectRow | undefined, projectId: string): string {
  const name = textValue(project?.project_name) || textValue(project?.client_name);
  return name || projectId;
}

function expectedNoticeEntriesForMember(
  memberId: string,
  data: Awaited<ReturnType<typeof loadTargetData>>
): Array<PayoutEntry & { project_name: string; description: string }> {
  const projectMap = new Map<string, PaymentProjectRow>();
  for (const project of data.projects as PaymentProjectRow[]) {
    projectMap.set(project.project_id, project);
  }
  return data.expectedEntries
    .filter((entry) => entry.member_id === memberId && entry.total_pay > 0)
    .map((entry) => {
      const name = projectLabel(projectMap.get(entry.project_id), entry.project_id);
      return {
        ...entry,
        project_name: name,
        description: payoutLineDescription(name, data.ym),
      };
    });
}

function findMember(memberId: string, members: unknown[]): MemberRow | null {
  return ((members ?? []) as MemberRow[]).find((member) => member.member_id === memberId) ?? null;
}

function noticeNoIsPreview(noticeNo: string | null | undefined): boolean {
  const text = textValue(noticeNo);
  return text.startsWith("PREVIEW-");
}

function noticeTemplateIsStale(existing: PayoutNoticeRow): boolean {
  if (textValue(existing.sent_at)) return false;
  const generatedAt = textValue(existing.last_generated_at);
  if (!generatedAt) return true;
  const generatedMs = Date.parse(generatedAt);
  const templateMs = Date.parse(PAYOUT_NOTICE_PDF_TEMPLATE_UPDATED_AT);
  return Number.isFinite(generatedMs) && Number.isFinite(templateMs) && generatedMs < templateMs;
}

function noticeSourceProfileIsStale(existing: PayoutNoticeRow, sourceUpdatedAt: string | null | undefined): boolean {
  if (textValue(existing.sent_at)) return false;
  const generatedAt = textValue(existing.last_generated_at);
  const sourceUpdated = textValue(sourceUpdatedAt);
  if (!generatedAt || !sourceUpdated) return false;
  const generatedMs = Date.parse(generatedAt);
  const sourceMs = Date.parse(sourceUpdated);
  return Number.isFinite(generatedMs) && Number.isFinite(sourceMs) && sourceMs > generatedMs;
}

/**
 * 既存の payout_notices と「今回計算した total_yen」を比較して、
 * GAS を再度叩いて PDF を作り直す必要があるかを判定する。
 *
 * - previewOnly: 確認用 PDF は毎回新規生成 (= notice_no も PREVIEW-... 固定で DB保存もしない)
 * - force: 強制再生成
 * - 既存 pdf_url が無い / notice_no が PREVIEW-... / total_yen が変わっている
 *   / member 台帳が PDF 生成後に更新された / 未送付PDFのテンプレートが古い → 再生成
 * - それ以外 → スキップ
 */
export function shouldRegenerateNotice(
  existing: PayoutNoticeRow | null,
  expectedTotalYen: number,
  options: {
    previewOnly?: boolean;
    force?: boolean;
    sourceUpdatedAt?: string | null;
    expectedReimbursementYen?: number;
    expectedReimbursementIds?: string[];
  } = {}
): { regenerate: boolean; reason: GenerateNoticeResult["reason"] } {
  if (existing && !options.previewOnly && textValue(existing.sent_at)) {
    return { regenerate: false, reason: "sent_protected" };
  }
  if (existing && !options.previewOnly && textValue(existing.paid_on)) {
    return { regenerate: false, reason: "paid_protected" };
  }
  if (options.force) return { regenerate: true, reason: "force" };
  if (options.previewOnly) return { regenerate: true, reason: "preview_always_regen" };
  if (!existing) return { regenerate: true, reason: "no_existing" };
  if (!textValue(existing.pdf_url)) return { regenerate: true, reason: "no_pdf_url" };
  if (noticeNoIsPreview(existing.notice_no)) return { regenerate: true, reason: "preview_notice_no" };
  if (yenValue(existing.total_yen) !== Math.round(expectedTotalYen)) {
    return { regenerate: true, reason: "total_yen_changed" };
  }
  if (
    options.expectedReimbursementYen !== undefined &&
    yenValue(existing.reimbursement_yen) !== Math.round(options.expectedReimbursementYen)
  ) {
    return { regenerate: true, reason: "total_yen_changed" };
  }
  if (
    options.expectedReimbursementIds !== undefined &&
    !sameReimbursementIds(existing.reimbursement_ids, options.expectedReimbursementIds)
  ) {
    return { regenerate: true, reason: "total_yen_changed" };
  }
  if (noticeSourceProfileIsStale(existing, options.sourceUpdatedAt)) {
    return { regenerate: true, reason: "member_profile_changed" };
  }
  if (noticeTemplateIsStale(existing)) return { regenerate: true, reason: "template_version_changed" };
  return { regenerate: false, reason: "no_change" };
}

/**
 * 1 メンバー分の支払通知書 PDF を生成して payout_notices に upsert する。
 * issue_notice_pdf / update_notice_payment_date / preview_notice_pdf /
 * bulk_*_notice_pdf / cron payout-notice-prebuild
 * の共通実装。
 *
 * - data は呼び出し側で loadTargetData() した最新 DB 正本を渡す
 *   (= 明示再生成では金額差分がなくても住所・宛名・登録番号を最新化する)
 * - previewOnly=true なら DB upsert を行わず、確認用 PDF URL だけ返す
 * - force=false (デフォルト) の場合は差分検出でスキップ可
 */
export async function generateNoticePdfForMember(
  db: SupabaseClient,
  data: Awaited<ReturnType<typeof loadTargetData>>,
  options: {
    memberId: string;
    previewOnly?: boolean;
    force?: boolean;
    scheduledPaymentOn?: string;
    dateEditOnly?: boolean;
    noteTextOverride?: string;
    /** 一括生成で事前に予約した通知書番号。並列採番の重複を避けるために使う */
    noticeNoOverride?: string;
  }
): Promise<GenerateNoticeResult> {
  const { memberId } = options;
  const previewOnly = Boolean(options.previewOnly);
  const force = Boolean(options.force);
  const ym = data.ym;
  const savedNotice = ((data.notices ?? []) as PayoutNoticeRow[])
    .find((row) => row.member_id === memberId && row.ym === ym);
  const scheduledPaymentOn = options.scheduledPaymentOn ||
    textValue(savedNotice?.scheduled_payment_on) || defaultScheduledPaymentOn(ym);
  const displayedPaymentYm = scheduledPaymentOn.slice(0, 4) + scheduledPaymentOn.slice(5, 7);
  const automaticNoteText = displayedPaymentYm === ym ? "" :
    `当初の支払予定月：${ym.slice(0, 4)}年${Number(ym.slice(4))}月`;
  const noteText = options.noteTextOverride ?? savedNotice?.note_text_override ?? automaticNoteText;

  const member = findMember(memberId, data.members);
  if (!member) {
    return {
      memberId,
      status: "failed",
      reason: "no_member",
      error: `member not found: ${memberId}`,
    };
  }

  const baseEntries = expectedNoticeEntriesForMember(memberId, data);
  // 本契約の繰越情報を読み、精算月と繰越の有無をPDFの摘要へ渡す。
  const sourceSpans = await loadPayoutSourceSpans(
    db,
    baseEntries.map((entry) => ({ projectId: entry.project_id, sourceYm: entry.ym, memberId })),
  );
  // 摘要1行目は支払月、2行目は sourceYm の月次精算。繰越があればその旨を添える。
  const entries = baseEntries.map((entry) => {
    const span = sourceSpans.get(`${entry.project_id}:${entry.ym}:${memberId}`);
    const description = payoutLineDescription(entry.project_name, displayedPaymentYm);
    if (!span) {
      return {
        ...entry,
        description,
        target_text: `対象：${ymPeriodLabel(entry.ym, entry.ym)}の月次精算`,
        source_span: null as PayoutSourceSpan | null,
      };
    }
    return {
      ...entry,
      description,
      target_text: payoutTargetText(span),
      source_span: span,
    };
  });
  const totalYen = entries.reduce((sum, entry) => sum + entry.total_pay, 0);
  // 立替精算は実費 (税込)。報酬が 0 円でも立替だけで通知書を出す月がある
  const reimbursements: PayableReimbursement[] = (data.reimbursements ?? {})[memberId] ?? [];
  const reimbursementYen = reimbursementTotalYen(reimbursements);
  if ((entries.length === 0 || totalYen <= 0) && reimbursementYen <= 0) {
    return { memberId, status: "skipped", reason: "no_entries" };
  }

  const { data: existingRaw, error: existingError } = await db
    .from("payout_notices")
    .select("member_id, ym, sent_at, paid_on, notice_no, pdf_url, total_yen, scheduled_payment_on, note_text_override, last_generated_at, reimbursement_yen, reimbursement_ids")
    .eq("member_id", memberId)
    .eq("ym", ym)
    .maybeSingle();
  if (existingError) {
    return {
      memberId,
      status: "failed",
      reason: "db_error",
      error: existingError.message,
    };
  }
  const existing = (existingRaw ?? null) as PayoutNoticeRow | null;

  const decision = shouldRegenerateNotice(existing, totalYen, {
    previewOnly,
    force,
    sourceUpdatedAt: member.updated_at,
    expectedReimbursementYen: reimbursementYen,
    expectedReimbursementIds: reimbursements.map((row) => row.reimbursementId),
  });
  if (!decision.regenerate && existing) {
    return {
      memberId,
      status: "skipped",
      reason: decision.reason,
      noticeNo: textValue(existing.notice_no) || undefined,
      pdfUrl: textValue(existing.pdf_url) || undefined,
      totalYen: yenValue(existing.total_yen),
      lastGeneratedAt: textValue(existing.last_generated_at) || undefined,
    };
  }

  let noticeNo: string;
  if (previewOnly) {
    noticeNo = `PREVIEW-${ym}-${memberId}`;
  } else if (existing?.notice_no && !noticeNoIsPreview(existing.notice_no)) {
    noticeNo = textValue(existing.notice_no);
  } else if (options.noticeNoOverride) {
    // 一括生成が事前に予約した番号。下の件数カウントは並列だと全員が同じ値を読むため、
    // 同じ月に同じ通知書番号が複数ぶら下がる (2026-08 以前の 202604/202605/202607 で実際に発生)
    noticeNo = options.noticeNoOverride;
  } else {
    const { count, error: countError } = await db
      .from("payout_notices")
      .select("member_id", { count: "exact", head: true })
      .eq("ym", ym)
      .not("notice_no", "is", null)
      .not("notice_no", "like", "PREVIEW-%");
    if (countError) {
      return {
        memberId,
        status: "failed",
        reason: "db_error",
        error: countError.message,
      };
    }
    noticeNo = generatedNoticeNo(ym, (count ?? 0) + 1);
  }

  const payeeName = textValue(member.contractor_name) || textValue(member.member_name) || textValue(member.code_name) || memberId;
  const issuedAt = nowJstIsoString();

  let gasResult: Record<string, unknown>;
  try {
    gasResult = await callGasPayoutNoticePdf({
      ym,
      scheduledPaymentOn,
      memberId,
      noticeNo,
      payeeName,
      payeeAddress: textValue(member.member_address),
      invoiceRegistrationNumber: normalizeInvoiceRegistrationNumber(member.invoice_registration_number),
      payeeEmail: textValue(member.email),
      bankInfo: textValue(member.bank_info),
      totalYen,
      reimbursementYen,
      reimbursements: reimbursements.map((row) => ({
        reimbursementId: row.reimbursementId,
        description: reimbursementLabel(row),
        amountYen: row.amountYen,
      })),
      issuedAt,
      noteText,
      breakdown: entries.map((entry) => ({
        projectId: entry.project_id,
        projectName: entry.project_name,
        sourceYm: entry.ym,
        // 繰越を含む稼働月の範囲。PDFの明細と備考はこれで書く
        sourceStartYm: entry.source_span?.startYm ?? entry.ym,
        sourceEndYm: entry.source_span?.endYm ?? entry.ym,
        /** その範囲で発生した支払対象額 (当月発生 + 繰越)。今回の支払はこの一部のことがある */
        grossDueYen: entry.source_span?.grossDueYen ?? entry.total_pay,
        /** 今回のお支払いのあとに残る未払い */
        carryOverYen: entry.source_span?.stockYen ?? 0,
        description: entry.description,
        /** 摘要の2行目。GAS 064 が摘要セル内で改行して描く */
        targetText: entry.target_text,
        /** 摘要の3行目 (未払い残高)。残りが無い月は空 */
        earnedPt: entry.earned_pt,
        basePay: entry.base_pay,
        bonusPt: entry.bonus_pt,
        totalYen: entry.total_pay,
      })),
    });
  } catch (err) {
    return {
      memberId,
      status: "failed",
      reason: "gas_error",
      error: err instanceof Error ? err.message : String(err),
    };
  }

  if (textValue(gasResult.scheduledPaymentOn) !== scheduledPaymentOn) {
    return {
      memberId,
      status: "failed",
      reason: "gas_error",
      error: "PDFの支払予定日を確認できませんでした。通知書は保存していません。",
    };
  }

  // 立替を送ったのに GAS 側が返さない = 支払通知書テンプレートが旧版。
  // そのまま進むと画面には立替が出ているのに PDF の合計だけ立替抜けになるので、ここで止める。
  if (reimbursementYen > 0 && yenValue(gasResult.reimbursementYen) !== Math.round(reimbursementYen)) {
    return {
      memberId,
      status: "failed",
      reason: "gas_error",
      error:
        "支払通知書テンプレート (GAS 064_PayoutFreeeNotice) が立替精算に未対応。clasp push で更新してから再発行する",
    };
  }

  const pdfUrl = textValue(gasResult.pdfUrl) || textValue(gasResult.pdf_url);
  if (!pdfUrl) {
    return {
      memberId,
      status: "failed",
      reason: "gas_error",
      error: "GAS did not return pdfUrl",
    };
  }
  const actualNoticeNo = textValue(gasResult.noticeNo) || textValue(gasResult.freeeNoticeNo) || noticeNo;
  if (!previewOnly && existing?.notice_no && !noticeNoIsPreview(existing.notice_no) && actualNoticeNo !== textValue(existing.notice_no)) {
    return { memberId, status: "failed", reason: "gas_error", error: "PDFの通知書番号が変わりました。保存済み通知書は更新していません。" };
  }
  const generatedAt = new Date().toISOString();

  if (!previewOnly) {
    if (options.dateEditOnly) {
      if (!existing?.notice_no || !textValue(existing.pdf_url) || noticeNoIsPreview(existing.notice_no)) {
        return { memberId, status: "failed", reason: "db_error", error: "作成済みの正式通知書がありません。" };
      }
      let update = db.from("payout_notices")
        .update({
          pdf_url: pdfUrl,
          scheduled_payment_on: scheduledPaymentOn,
          note_text_override: options.noteTextOverride ?? existing.note_text_override ?? null,
          last_generated_at: generatedAt,
        })
        .eq("member_id", memberId)
        .eq("ym", ym)
        .eq("notice_no", textValue(existing.notice_no))
        .is("sent_at", null)
        .is("paid_on", null);
      update = existing.last_generated_at
        ? update.eq("last_generated_at", existing.last_generated_at)
        : update.is("last_generated_at", null);
      const { data: updated, error: updateError } = await update.select("member_id").maybeSingle();
      if (updateError || !updated) {
        return { memberId, status: "failed", reason: "db_error", error: updateError?.message || "通知書の状態が変わりました。最新の内容を確認してからやり直してください。" };
      }
      return {
        memberId,
        status: "generated",
        noticeNo: actualNoticeNo,
        pdfUrl,
        totalYen,
        lastGeneratedAt: generatedAt,
      };
    }
    const { error: upsertError } = await db
      .from("payout_notices")
      .upsert(
        {
          member_id: memberId,
          ym,
          sent_at: existing?.sent_at ?? null,
          notice_no: actualNoticeNo,
          pdf_url: pdfUrl,
          total_yen: Math.round(totalYen),
          scheduled_payment_on: scheduledPaymentOn,
          note_text_override: options.noteTextOverride ?? existing?.note_text_override ?? null,
          reimbursement_yen: Math.round(reimbursementYen),
          reimbursement_ids: reimbursements.map((row) => row.reimbursementId),
          last_generated_at: generatedAt,
        },
        { onConflict: "member_id,ym" }
      );
    if (upsertError) {
      return {
        memberId,
        status: "failed",
        reason: "db_error",
        error: upsertError.message,
      };
    }
  }

  return {
    memberId,
    status: "generated",
    noticeNo: actualNoticeNo,
    pdfUrl,
    totalYen: Math.round(totalYen),
    reimbursementYen: Math.round(reimbursementYen),
    lastGeneratedAt: generatedAt,
  };
}

/**
 * 与えられたメンバーリストに対して、concurrency 制限付きで並列に PDF 生成を実行する。
 * cron の payout-notice-prebuild と、admin/payouts の bulk_*_notice_pdf action の共通実装。
 */
/**
 * 一括生成の前に、まだ通知書番号を持たないメンバーへ連番を予約する。
 *
 * 番号は「その月に既に振られた件数 + 1」で決めるが、一括生成は並列で走るので
 * 各ワーカーが同じ件数を読み、同じ番号を持った通知書が複数できていた
 * (202604-001 が3人、202605-001 が3人、202607-001 が2人、202608-001 が2人)。
 * 採番はDB書き込みまで時間が空くほど衝突するので、生成に入る前にまとめて決める。
 * 既に番号を持っている行は動かさない (送付済みの書類番号を変えない)。
 */
async function reserveNoticeNos(
  db: SupabaseClient,
  ym: string,
  memberIds: string[],
  previewOnly: boolean
): Promise<Map<string, string>> {
  const reserved = new Map<string, string>();
  if (previewOnly || memberIds.length === 0) return reserved;

  const { data, error } = await db.from("payout_notices").select("member_id, notice_no").eq("ym", ym);
  if (error) throw error;

  const alreadyNumbered = new Set<string>();
  let maxSequence = 0;
  for (const row of (data ?? []) as Array<{ member_id: string; notice_no: string | null }>) {
    const noticeNo = textValue(row.notice_no);
    if (!noticeNo || noticeNoIsPreview(noticeNo)) continue;
    alreadyNumbered.add(row.member_id);
    const matched = noticeNo.match(/-(\d+)$/);
    if (matched) maxSequence = Math.max(maxSequence, Number(matched[1]));
  }

  let nextSequence = maxSequence;
  for (const memberId of [...memberIds].sort((a, b) => a.localeCompare(b))) {
    if (alreadyNumbered.has(memberId)) continue;
    nextSequence += 1;
    reserved.set(memberId, generatedNoticeNo(ym, nextSequence));
  }
  return reserved;
}

export async function generateNoticePdfBulk(
  db: SupabaseClient,
  data: Awaited<ReturnType<typeof loadTargetData>>,
  options: {
    memberIds: string[];
    previewOnly?: boolean;
    force?: boolean;
    concurrency?: number;
    scheduledPaymentOn?: string;
  }
): Promise<GenerateNoticeResult[]> {
  const concurrency = Math.max(1, Math.min(8, options.concurrency ?? BULK_NOTICE_CONCURRENCY));
  const queue = [...options.memberIds];
  const results: GenerateNoticeResult[] = [];
  const reservedNoticeNos = await reserveNoticeNos(db, data.ym, options.memberIds, Boolean(options.previewOnly));

  async function worker() {
    while (queue.length > 0) {
      const memberId = queue.shift();
      if (!memberId) return;
      const result = await generateNoticePdfForMember(db, data, {
        memberId,
        previewOnly: options.previewOnly,
        force: options.force,
        scheduledPaymentOn: options.scheduledPaymentOn,
        noticeNoOverride: reservedNoticeNos.get(memberId),
      });
      results.push(result);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, options.memberIds.length) }, () => worker()));
  return results.sort((a, b) => a.memberId.localeCompare(b.memberId));
}

/**
 * payout_notices.pdf_url を NULL クリアする。saveAll で「total_yen が変わったメンバー」だけ
 * クリアして、cron / bulk の差分検出を発火させる用途。
 */
export async function clearStalePayoutNoticePdfs(
  db: SupabaseClient,
  ym: string,
  staleMemberIds: string[]
): Promise<{ cleared: number }> {
  if (staleMemberIds.length === 0) return { cleared: 0 };
  const { data, error } = await db
    .from("payout_notices")
    .update({ pdf_url: null, last_generated_at: null })
    .eq("ym", ym)
    .in("member_id", staleMemberIds)
    .is("sent_at", null)
    .is("paid_on", null)
    .select("member_id");
  if (error) throw error;
  return { cleared: data?.length ?? 0 };
}

async function callGasPayoutNoticePdf(payload: Record<string, unknown>) {
  const baseUrl = process.env.NEXT_PUBLIC_GAS_WEBAPP_URL || "";
  const apiKey = process.env.NEXT_PUBLIC_GAS_API_KEY || process.env.CRON_SECRET || "";
  if (!baseUrl) throw new Error("NEXT_PUBLIC_GAS_WEBAPP_URL missing");
  if (!apiKey) throw new Error("NEXT_PUBLIC_GAS_API_KEY or CRON_SECRET missing");

  const url = new URL(baseUrl);
  url.searchParams.set("mode", "pwaApi");
  url.searchParams.set("key", apiKey);
  url.searchParams.set("action", "runFunc");
  url.searchParams.set("fn", "payoutCreatePwaNoticePdf");
  url.searchParams.set("args", JSON.stringify([payload]));

  const res = await fetch(url.toString(), { cache: "no-store" });
  if (!res.ok) throw new Error(`GAS payout notice PDF failed: ${res.status}`);

  const json = (await res.json()) as Record<string, unknown>;
  if (json.ok === false) throw new Error(textValue(json.error) || "GAS payout notice PDF failed");

  const data = asRecord(json.data) ?? {};
  const result = asRecord(data.result) ?? {};
  if (result.ok === false) throw new Error(textValue(result.message) || textValue(result.error) || "GAS payout notice PDF failed");
  return result;
}

export async function loadTargetData(ym: string, options: LoadTargetDataOptions = {}) {
  const db = createAdminClient();
  const cycleSelect =
    "project_id, ym, status, budget_yen, budget_reported_amount, budget_buffer_amount, extra_budget_yen, invoice_ym, invoice_issued_at, invoice_sent_at, reward_summary_json, payout_notice_uploaded_at, payment_confirmed_at, reward_paid_at";

  const candidateYms = candidateSourceYmsForPaymentYm(ym);
  const forecastMonths = Array.from({ length: 12 }, (_, index) => addMonths(ym, index));
  const forecastPaymentSourceYms = [...new Set(forecastMonths.flatMap((month) => candidateSourceYmsForPaymentYm(month)))];
  const forecastEndYm = addMonths(ym, 11);
  const [
    membersRes,
    projectsRes,
    projectMembersRes,
    paymentCandidateCyclesRes,
    forecastCyclesRes,
    forecastPaymentCandidateCyclesRes,
    forecastPlanCyclesRes,
  ] = await Promise.all([
    db
      .from("members")
      .select("member_id, code_name, member_name, contractor_name, member_address, invoice_registration_number, bank_info, email, status, is_officer, exclude_from_payout_notice, updated_at")
      .eq("status", "active")
      .order("code_name"),
    db
      .from("projects")
      .select("project_id, project_name, client_name, status, fee_type, fee_amount, start_ym, end_ym, freeze_from_ym, restart_expected_ym, freee_partner_id, payment_due_rule, payment_due_day, invoice_send_deadline_rule")
      .order("project_name"),
    db
      .from("project_members")
      .select("project_id, member_id, is_active")
      .eq("is_active", true),
    db
      .from("billing_cycles")
      .select(cycleSelect)
      .in("ym", candidateYms)
      .order("ym", { ascending: true }),
    db
      .from("billing_cycles")
      .select(cycleSelect)
      .gte("ym", ym)
      .lte("ym", forecastEndYm)
      .order("ym", { ascending: true }),
    db
      .from("billing_cycles")
      .select(cycleSelect)
      .in("ym", forecastPaymentSourceYms)
      .order("ym", { ascending: true }),
    db
      .from("value_plan_cycles")
      .select("project_id, plan_cycle_id, status, budget_yen, total_points, period_start_ym, period_end_ym")
      .lte("period_start_ym", forecastEndYm)
      .gte("period_end_ym", ym)
      .order("period_start_ym", { ascending: true }),
  ]);

  if (membersRes.error) throw membersRes.error;
  if (projectsRes.error) throw projectsRes.error;
  if (projectMembersRes.error) throw projectMembersRes.error;
  if (paymentCandidateCyclesRes.error) throw paymentCandidateCyclesRes.error;
  if (forecastCyclesRes.error) throw forecastCyclesRes.error;
  if (forecastPaymentCandidateCyclesRes.error) throw forecastPaymentCandidateCyclesRes.error;
  if (forecastPlanCyclesRes.error) throw forecastPlanCyclesRes.error;

  const projectMap = new Map<string, PaymentProjectRow>();
  for (const project of (projectsRes.data ?? []) as PaymentProjectRow[]) {
    projectMap.set(project.project_id, project);
  }
  const cycleMap = new Map<string, BillingCycleRow>();
  for (const row of (paymentCandidateCyclesRes.data ?? []) as BillingCycleRow[]) {
    const project = projectMap.get(row.project_id);
    const effectiveYm = memberPayoutYmForCycle(row, project);
    if (effectiveYm === ym) {
      cycleMap.set(cycleKey(row), { ...row, invoice_ym: effectiveYm });
    }
  }
  let cycles = [...cycleMap.values()].sort(cycleSort);
  let forecastCycles = ((forecastCyclesRes.data ?? []) as BillingCycleRow[]).sort(cycleSort);
  const forecastPaymentCycleMap = new Map<string, BillingCycleRow>();
  for (const row of (forecastPaymentCandidateCyclesRes.data ?? []) as BillingCycleRow[]) {
    const project = projectMap.get(row.project_id);
    const effectiveYm = memberPayoutYmForCycle(row, project);
    if (forecastMonths.includes(effectiveYm)) {
      forecastPaymentCycleMap.set(cycleKey(row), { ...row, invoice_ym: effectiveYm });
    }
  }
  let forecastPaymentCycles = [...forecastPaymentCycleMap.values()].sort(cycleSort);

  if (options.refreshRewards) {
    const cycleByKey = new Map<string, BillingCycleRow>();
    for (const cycle of [...cycles, ...forecastCycles, ...forecastPaymentCycles]) cycleByKey.set(cycleKey(cycle), cycle);
    const syncedRewards = await syncRewardSummariesForBillingCycles(db, [...cycleByKey.values()]);
    for (const cycle of [...cycles, ...forecastCycles, ...forecastPaymentCycles]) {
      const synced = syncedRewards.get(cycleKey(cycle));
      if (synced) {
        cycle.reward_summary_json = synced;
        if (Number(cycle.budget_yen ?? 0) <= 0 && Number(synced.monthlyBudget65 ?? 0) > 0) {
          cycle.budget_yen = Math.round(Number(synced.monthlyBudget65));
        }
      }
    }
  } else {
    for (const cycle of [...cycles, ...forecastCycles, ...forecastPaymentCycles]) {
      const cached = asRewardSummary(cycle.reward_summary_json);
      const cachedBudget = numberValue(cached?.monthlyBudget65);
      if (Number(cycle.budget_yen ?? 0) <= 0 && cachedBudget > 0) {
        cycle.budget_yen = Math.round(cachedBudget);
      }
    }
  }
  const payoutExcludedMemberIds = new Set(
    ((membersRes.data ?? []) as MemberRow[])
      .filter((member) => member.is_officer || member.exclude_from_payout_notice)
      .map((member) => member.member_id)
  );

  const sourceYms = [...new Set(cycles.map((cycle) => cycle.ym))];
  const projectIds = [...new Set(cycles.map((cycle) => cycle.project_id))];

  const [payoutsRes, noticesRes, extraRevenueRes, payoutAmountOverridesRes, confirmedAmountsRes] = await Promise.all([
    sourceYms.length > 0 && projectIds.length > 0
      ? db
          .from("monthly_reward_payout")
          .select("*")
          .in("ym", sourceYms)
          .in("project_id", projectIds)
      : Promise.resolve({ data: [], error: null }),
    db.from("payout_notices").select("*").eq("ym", ym),
    // 別財布（別契約）売上の元行。PL按分元と現金入金月は別月になりうるので、
    // forecast 期間で絞らず extra_revenue_json IS NOT NULL の全行を取る。
    // 表示期間での絞り込みはクライアントの expandExtraRevenueCash(minYm/maxYm) で行う。
    db
      .from("billing_cycles")
      .select("project_id, ym, invoice_ym, extra_revenue_json")
      .not("extra_revenue_json", "is", null)
      .limit(2000),
    sourceYms.length > 0 && projectIds.length > 0
      ? db
          .from("legacy_reward_payout_amount_override_events")
          .select("id, event_key, project_id, source_ym, member_id, action, amount_yen, reason, authorized_by, created_at")
          .in("source_ym", sourceYms)
          .in("project_id", projectIds)
          .order("id", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    db
      .from("member_payout_amount_confirmation_events")
      .select("id, event_key, project_id, source_ym, payment_ym, member_id, action, amount_yen, reason, authorized_by, metadata_json, created_at")
      .in("source_ym", [...new Set([...sourceYms, ...forecastPaymentSourceYms])])
      .order("id", { ascending: true }),
  ]);

  if (payoutsRes.error) throw payoutsRes.error;
  if (noticesRes.error) throw noticesRes.error;
  if (extraRevenueRes.error) throw extraRevenueRes.error;
  if (payoutAmountOverridesRes.error) throw payoutAmountOverridesRes.error;
  if (confirmedAmountsRes.error) throw confirmedAmountsRes.error;

  const payoutAmountOverrides = (payoutAmountOverridesRes.data ?? []) as PayoutAmountOverrideEventRow[];
  const confirmedAmounts = (confirmedAmountsRes.data ?? []) as ConfirmedPayoutAmountEventRow[];
  cycles = applyPayoutAmountOverridesToCycles(cycles, payoutAmountOverrides, confirmedAmounts);
  forecastCycles = applyPayoutAmountOverridesToCycles(forecastCycles, payoutAmountOverrides, confirmedAmounts);
  forecastPaymentCycles = applyPayoutAmountOverridesToCycles(forecastPaymentCycles, payoutAmountOverrides, confirmedAmounts);

  // 将来月の capped 使用額は通常GETでも再計算せず、日次/手動 refresh で作られた
  // billing_cycles.reward_summary_json から集計する。画面を開いただけで重い
  // reward-summary エンジンを全PJ分回さないための高速初期表示ルール。
  // cappedRegularYen = 本契約capの使用額 (外部支払 + 役員会社留保)。
  // cappedExtraYen = 別財布(cap_extra)の使用額 (外部支払 + 役員会社留保)。
  // 外部支払 / 役員会社留保 / gross due も返し、先12か月表を目的別に分解できるようにする。
  // ※ v0.25.3 では誤って uncapped (キャップ・繰越を通さない生報酬) を支払予定に入れていたため、
  //   pt 消化が厚い月に budget_yen を超えて跳ね、マイナス月 / KUTE 巨額 / OkuDoor 超過が発生した
  //   (2026-06-17 まさ指摘 → v0.25.4 で capped へ修正)。
  const forecastCapped = cachedForecastCappedRows(
    forecastCycles,
    (membersRes.data ?? []) as MemberRow[]
  );

  const expectedEntries = buildPayoutEntries(cycles, payoutExcludedMemberIds);
  // 承認済みの立替精算は報酬とは別原資の実費。cap では削らず、その月の通知書へ合算する
  const reimbursementsByMember = await loadPayableReimbursements(db, ym);
  const payoutAgreementGate = options.includeAgreementGate === false
    ? null
    : await buildPayoutAgreementGateSummary(db, {
        paymentYm: ym,
        targetAction: "view",
        entries: expectedEntries,
        members: (membersRes.data ?? []) as MemberRow[],
        projects: (projectsRes.data ?? []) as PaymentProjectRow[],
      });

  return {
    ym,
    members: membersRes.data ?? [],
    projects: projectsRes.data ?? [],
    projectMembers: (projectMembersRes.data ?? []) as ProjectMemberRow[],
    cycles,
    forecastMonths,
    forecastCycles,
    forecastPaymentCycles,
    extraRevenueRows: (extraRevenueRes.data ?? []) as ExtraRevenueSourceRow[],
    forecastPlanCycles: (forecastPlanCyclesRes.data ?? []) as ForecastPlanCycleRow[],
    forecastCapped,
    payouts: payoutsRes.data ?? [],
    notices: noticesRes.data ?? [],
    expectedEntries,
    reimbursements: Object.fromEntries(reimbursementsByMember),
    payoutAmountOverrides,
    payoutAgreementGate,
    refreshedRewards: Boolean(options.refreshRewards),
  };
}

type TargetData = Awaited<ReturnType<typeof loadTargetData>>;

export function payoutNoticeTargetMemberIds(data: TargetData, onlyMemberIds: string[] | null = null): string[] {
  const excludedMemberIds = new Set(
    (data.members as MemberRow[])
      .filter((member) => member.exclude_from_payout_notice || member.is_officer)
      .map((member) => member.member_id)
  );
  const targetMemberIds = new Set<string>();

  for (const entry of data.expectedEntries) {
    if (excludedMemberIds.has(entry.member_id)) continue;
    if (entry.total_pay > 0) targetMemberIds.add(entry.member_id);
  }
  for (const [memberId, rows] of Object.entries(data.reimbursements ?? {})) {
    if (!excludedMemberIds.has(memberId) && reimbursementTotalYen(rows) > 0) targetMemberIds.add(memberId);
  }
  for (const notice of (data.notices ?? []) as PayoutNoticeRow[]) {
    const memberId = textValue(notice.member_id);
    if (!memberId || excludedMemberIds.has(memberId)) continue;
    if (textValue(notice.sent_at) || textValue(notice.paid_on)) continue;
    if (yenValue(notice.total_yen) > 0 || textValue(notice.pdf_url)) targetMemberIds.add(memberId);
  }

  const allowed = onlyMemberIds && onlyMemberIds.length > 0 ? new Set(onlyMemberIds) : null;
  return [...targetMemberIds]
    .filter((memberId) => !allowed || allowed.has(memberId))
    .sort((a, b) => a.localeCompare(b));
}

function entriesForMembers(data: TargetData, memberIds: string[] | null): PayoutEntry[] {
  if (!memberIds) return data.expectedEntries;
  const allow = new Set(memberIds);
  return data.expectedEntries.filter((entry) => allow.has(entry.member_id));
}

async function enforceAgreementGateForAction(
  db: SupabaseClient,
  data: TargetData,
  options: {
    targetAction: PayoutAgreementGateTargetAction;
    memberIds?: string[] | null;
    overrideReason?: string | null;
    actorEmail?: string | null;
  }
): Promise<PayoutAgreementGateSummary> {
  return enforcePayoutAgreementGate(db, {
    paymentYm: data.ym,
    targetAction: options.targetAction,
    entries: entriesForMembers(data, options.memberIds ?? null),
    members: data.members as MemberRow[],
    projects: data.projects as PaymentProjectRow[],
    overrideReason: options.overrideReason,
    actorEmail: options.actorEmail,
  });
}

function agreementGateBlockedResponse(data: TargetData, gate: PayoutAgreementGateSummary) {
  return NextResponse.json(
    {
      ok: false,
      error: payoutAgreementGateErrorMessage(gate),
      ...data,
      payoutAgreementGate: gate,
    },
    { status: 409 }
  );
}

export async function savePayoutDataSnapshot(
  db: SupabaseClient,
  ym: string,
  options: { overrideReason?: string | null; actorEmail?: string | null; memberId?: string } = {}
): Promise<SavePayoutSnapshotResult> {
  const isHistorical = ym < todayJst().replaceAll("-", "").slice(0, 6);
  const before = await loadTargetData(ym, { refreshRewards: !isHistorical });
  const allEntries = before.expectedEntries.filter((entry) => !options.memberId || entry.member_id === options.memberId);
  const savedPayouts = (before.payouts ?? []) as MonthlyRewardPayoutRow[];
  const savedPayoutByKey = new Map(savedPayouts.map((row) => [`${row.project_id}:${row.ym}:${row.member_id}`, row]));
  if (isHistorical) {
    for (const entry of allEntries) {
      const saved = savedPayoutByKey.get(`${entry.project_id}:${entry.ym}:${entry.member_id}`);
      if (saved && yenValue(saved.total_pay) !== entry.total_pay) {
        return {
          ok: false,
          status: 409,
          error: `${entry.member_id}の過去月の保存額と計算額が一致しないため発行を止めました。`,
          data: before,
        };
      }
    }
  }
  const payoutExcludedMemberIds = ((before.members ?? []) as MemberRow[])
    .filter((member) => member.is_officer || member.exclude_from_payout_notice)
    .map((member) => member.member_id);
  const missingBudgetCycles = findMissingBudgetCycles(before.cycles as BillingCycleRow[], allEntries);
  if (missingBudgetCycles.length > 0) {
    return {
      ok: false,
      status: 409,
      error: `PJ予算未設定のcycleがあるため保存できない: ${missingBudgetCycles
        .map((cycle) => `${cycle.project_id}:${cycle.ym}`)
        .join(", ")}`,
      data: before,
    };
  }

  const gate = await enforceAgreementGateForAction(db, before, {
    targetAction: "save_payout_data",
    memberIds: options.memberId ? [options.memberId] : null,
    overrideReason: options.overrideReason,
    actorEmail: options.actorEmail,
  });
  // 月初合意が未完了なメンバーの支払行だけ同期対象から外す。既存の行も消さない。
  // 支払 gate は「支払が発生する member × 稼働月 × PJ」を守る仕組みなので、
  // 1人の未合意で月全体の保存を 409 で止めると、無関係なPJのメンバーの支払通知書まで
  // 発行できなくなる (2026-08-28: SXのメンバーが ZMP の未合意で道連れになっていた)。
  // 仕様正本: pwa/manual/6-5-admin-payouts-reward-notice-spec.md「合意した額を払う」。
  const agreementBlockedMemberIds = [...new Set(gate.blockers.map((row) => row.memberId))];
  const agreementBlockedMemberIdSet = new Set(agreementBlockedMemberIds);
  const entries = allEntries.filter((entry) => !agreementBlockedMemberIdSet.has(entry.member_id));

  const notices = aggregateNotices(ym, entries, before.members as MemberRow[]);
  const targetProjectIds = [...new Set((before.cycles as BillingCycleRow[]).map((cycle) => cycle.project_id))];
  const targetSourceYms = [...new Set((before.cycles as BillingCycleRow[]).map((cycle) => cycle.ym))];

  if (!options.memberId && payoutExcludedMemberIds.length > 0 && targetProjectIds.length > 0 && targetSourceYms.length > 0) {
    const { error } = await db
      .from("monthly_reward_payout")
      .delete()
      .in("project_id", targetProjectIds)
      .in("ym", targetSourceYms)
      .in("member_id", payoutExcludedMemberIds);
    if (error) throw error;

    const { error: noticeDeleteError } = await db
      .from("payout_notices")
      .delete()
      .eq("ym", ym)
      .in("member_id", payoutExcludedMemberIds)
      .is("sent_at", null)
      .is("paid_on", null);
    if (noticeDeleteError) throw noticeDeleteError;
  }

  // 確定済みの過去月は、保存行の金額が一致していても再 upsert しない。
  // 未保存の対象行だけ作り、既存の確定値と更新時刻を守る。
  const entriesToSave = isHistorical
    ? entries.filter((entry) => !savedPayoutByKey.has(`${entry.project_id}:${entry.ym}:${entry.member_id}`))
    : entries;
  if (entriesToSave.length > 0) {
    const { error } = await db
      .from("monthly_reward_payout")
      .upsert(entriesToSave.map(payoutEntryDbPayload), { onConflict: "project_id,ym,member_id" });
    if (error) throw error;
  }

  // 金額が変わったメンバーの古い pdf_url / last_generated_at を NULL クリアして、
  // 次回 cron payout-notice-prebuild または UI 一括発行で差分検出が再生成を発火するようにする。
  // ただし送付済み・支払済みの行は触らない (= 履歴保護)。
  const beforeNoticeByMember = new Map<string, number>();
  const protectedNoticeMemberIds = new Set<string>();
  for (const row of (before.notices ?? []) as PayoutNoticeRow[]) {
    beforeNoticeByMember.set(row.member_id, yenValue(row.total_yen));
    if (textValue(row.sent_at) || textValue(row.paid_on)) protectedNoticeMemberIds.add(row.member_id);
  }
  const staleMemberIds = notices
    .filter((notice) => {
      if (protectedNoticeMemberIds.has(notice.member_id)) return false;
      const previous = beforeNoticeByMember.get(notice.member_id);
      return typeof previous === "number" && previous !== notice.total_yen;
    })
    .map((notice) => notice.member_id);
  let clearedStaleNoticePdfs = 0;
  if (staleMemberIds.length > 0) {
    const cleared = await clearStalePayoutNoticePdfs(db, ym, staleMemberIds);
    clearedStaleNoticePdfs = cleared.cleared;
  }

  const activeNoticeMemberIds = new Set(notices.map((notice) => notice.member_id));
  for (const [memberId, rows] of Object.entries(before.reimbursements ?? {})) {
    if (!payoutExcludedMemberIds.includes(memberId) && reimbursementTotalYen(rows) > 0) {
      activeNoticeMemberIds.add(memberId);
    }
  }
  const staleNoticeRowsToDelete = ((before.notices ?? []) as PayoutNoticeRow[])
    .filter((notice) => {
      if (options.memberId && notice.member_id !== options.memberId) return false;
      if (textValue(notice.sent_at) || textValue(notice.paid_on)) return false;
      // 合意待ちで同期対象から外したメンバーは「支払対象から消えた」わけではないので、
      // 既存の通知書行を消さない
      if (agreementBlockedMemberIdSet.has(notice.member_id)) return false;
      return !activeNoticeMemberIds.has(notice.member_id);
    })
    .map((notice) => notice.member_id);
  let deletedStaleNoticeRows = 0;
  if (staleNoticeRowsToDelete.length > 0) {
    const { data, error } = await db
      .from("payout_notices")
      .delete()
      .eq("ym", ym)
      .in("member_id", staleNoticeRowsToDelete)
      .is("sent_at", null)
      .is("paid_on", null)
      .select("member_id");
    if (error) throw error;
    deletedStaleNoticeRows = data?.length ?? 0;
  }

  const noticesToUpsert = notices.filter((notice) => !protectedNoticeMemberIds.has(notice.member_id));
  if (noticesToUpsert.length > 0) {
    const { error } = await db
      .from("payout_notices")
      .upsert(noticesToUpsert.map((notice) => ({
        ...notice,
        scheduled_payment_on: ((before.notices ?? []) as PayoutNoticeRow[])
          .find((row) => row.member_id === notice.member_id)?.scheduled_payment_on ?? null,
      })), { onConflict: "member_id,ym" });
    if (error) throw error;
  }

  const after = await loadTargetData(ym);
  return {
    ok: true,
    data: after,
    savedPayoutRows: entriesToSave.length,
    savedNoticeRows: noticesToUpsert.length,
    clearedStaleNoticePdfs,
    deletedStaleNoticeRows,
    agreementBlockedMemberIds,
    gate,
  };
}

function payoutSaveBlockedResponse(result: Extract<SavePayoutSnapshotResult, { ok: false }>) {
  if (result.data && result.gate) return agreementGateBlockedResponse(result.data, result.gate);
  return NextResponse.json(
    {
      ok: false,
      error: result.error,
      ...(result.data ?? {}),
    },
    { status: result.status }
  );
}

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.errorResponse;

  const ym = cleanYm(req.nextUrl.searchParams.get("ym"));
  if (!ym) {
    return NextResponse.json({ ok: false, error: "valid ym is required" }, { status: 400 });
  }

  try {
    const refreshRewards = req.nextUrl.searchParams.get("refreshRewards") === "1";
    const gateOnly = req.nextUrl.searchParams.get("gateOnly") === "1";
    const includeAgreementGate = gateOnly || req.nextUrl.searchParams.get("includeAgreementGate") === "1";
    const data = await loadTargetData(ym, { refreshRewards, includeAgreementGate });
    if (gateOnly) {
      return NextResponse.json({
        ok: true,
        ym: data.ym,
        payoutAgreementGate: data.payoutAgreementGate,
      });
    }
    return NextResponse.json({ ok: true, ...data });
  } catch (err) {
    console.error("[admin payouts GET]", err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.errorResponse;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 });
  }

  const ym = cleanYm(typeof body.ym === "string" ? body.ym : null);

  if (body.action === "preview_notice_email" || body.action === "send_notice_email") {
    const memberId = textValue(body.memberId);
    if (!ym || !memberId) {
      return NextResponse.json({ ok: false, error: "ym and memberId are required" }, { status: 400 });
    }

    try {
      const db = createAdminClient();
      const [memberRes, noticeRes] = await Promise.all([
        db
          .from("members")
          .select("member_id, member_name, contractor_name, code_name, email, exclude_from_payout_notice, is_officer, updated_at")
          .eq("member_id", memberId)
          .maybeSingle(),
        db
          .from("payout_notices")
          .select("member_id, ym, sent_at, notice_no, pdf_url, total_yen, scheduled_payment_on, last_generated_at, reimbursement_yen, reimbursement_ids")
          .eq("member_id", memberId)
          .eq("ym", ym)
          .maybeSingle(),
      ]);
      if (memberRes.error) throw memberRes.error;
      if (noticeRes.error) throw noticeRes.error;

      const member = memberRes.data;
      const notice = noticeRes.data;
      if (!member) {
        return NextResponse.json({ ok: false, error: "member not found" }, { status: 404 });
      }
      const targetData = await loadTargetData(ym, { includeAgreementGate: false });
      const latestMember = findMember(memberId, targetData.members) ?? member;
      const latestNotice = ((targetData.notices ?? []) as PayoutNoticeRow[])
        .find((row) => row.member_id === memberId && row.ym === ym) ?? notice;
      const expectedTotalYen = Math.round(
        targetData.expectedEntries
          .filter((entry) => entry.member_id === memberId)
          .reduce((sum, entry) => sum + yenValue(entry.total_pay), 0)
      );

      if (latestMember.exclude_from_payout_notice || latestMember.is_officer) {
        return NextResponse.json({ ok: false, error: "this member is excluded from payout notice" }, { status: 409 });
      }
      const memberName = textValue(latestMember.contractor_name) || textValue(latestMember.member_name) || textValue(latestMember.code_name) || memberId;
      const toEmail = textValue(latestMember.email);
      if (!toEmail) {
        return NextResponse.json(
          { ok: false, error: `members.email が未設定: ${memberName} (${memberId})` },
          { status: 409 }
        );
      }
      const paymentOn = textValue(latestNotice?.scheduled_payment_on) || defaultScheduledPaymentOn(ym);
      const reviewDue = new Date(`${paymentOn}T00:00:00Z`);
      reviewDue.setUTCDate(reviewDue.getUTCDate() - 3);
      const earliestReviewDue = new Date(`${todayJst()}T00:00:00Z`);
      earliestReviewDue.setUTCDate(earliestReviewDue.getUTCDate() + 1);
      const dueDateText = formatDueDateTextJp(reviewDue < earliestReviewDue ? earliestReviewDue : reviewDue);
      const defaultBody = composePayoutNoticeMailBody(memberName, dueDateText);
      const clientTotalYen = Number.isFinite(Number(body.totalYen))
        ? Math.round(Number(body.totalYen))
        : null;
      if (clientTotalYen != null && clientTotalYen !== expectedTotalYen) {
        return NextResponse.json(
          { ok: false, error: "画面の支払額が最新DBとずれています。再読み込み後、先に支払通知書発行を実行してください。" },
          { status: 409 }
        );
      }
      const preparedNotice = validatePreparedNoticeForMail(
        latestNotice,
        latestMember,
        expectedTotalYen,
        (targetData.reimbursements ?? {})[memberId] ?? []
      );

      if (body.action === "preview_notice_email") {
        if (!preparedNotice.ok) {
          return NextResponse.json(
            { ok: false, error: preparedNotice.error || "送信用PDFを準備できなかった" },
            { status: preparedNotice.status }
          );
        }

        return NextResponse.json({
          ok: true,
          preview: {
            memberId,
            memberName,
            to: toEmail,
            from: PAYOUT_NOTICE_MAIL_FROM,
            subject: PAYOUT_NOTICE_MAIL_SUBJECT,
            bcc: PAYOUT_NOTICE_MAIL_BCC,
            body: defaultBody,
            dueDateText,
            pdfUrl: preparedNotice.pdfUrl,
            pdfDriveFileId: preparedNotice.pdfDriveFileId,
            totalYen: Math.round(preparedNotice.totalYen ?? yenValue(latestNotice?.total_yen)),
            alreadySentAt: latestNotice?.sent_at ?? null,
            pdfPreparedBeforeSend: true,
          },
        });
      }

      // send_notice_email
      if (!preparedNotice.ok) {
        return NextResponse.json(
          { ok: false, error: preparedNotice.error || "送信用PDFを準備できなかった" },
          { status: preparedNotice.status }
        );
      }
      const gate = await enforceAgreementGateForAction(db, targetData, {
        targetAction: "send_notice_email",
        memberIds: [memberId],
        overrideReason: textValue(body.agreementOverrideReason),
        actorEmail: auth.user.email,
      });
      if (!gate.allowed) return agreementGateBlockedResponse(targetData, gate);

      const mailPdfUrl = preparedNotice.pdfUrl || "";
      const mailPdfDriveFileId = preparedNotice.pdfDriveFileId || "";
      const mailNoticeNo = latestNotice?.notice_no || defaultNoticeNo(ym, memberId);
      const mailTotalYen = Math.round(preparedNotice.totalYen ?? yenValue(latestNotice?.total_yen));

      const customBody = textValue(body.body) || defaultBody;
      const gasResult = await callGasSendNoticeMail({
        to: toEmail,
        memberName,
        ym,
        dueDateText,
        body: customBody,
        pdfDriveFileId: mailPdfDriveFileId,
        from: PAYOUT_NOTICE_MAIL_FROM,
        subject: PAYOUT_NOTICE_MAIL_SUBJECT,
        bcc: PAYOUT_NOTICE_MAIL_BCC,
      });

      const sentAt = new Date().toISOString();
      const { error: upsertError } = await db
        .from("payout_notices")
        .upsert(
          {
            member_id: memberId,
            ym,
            sent_at: sentAt,
            notice_no: mailNoticeNo,
            pdf_url: mailPdfUrl,
            total_yen: mailTotalYen,
            scheduled_payment_on: latestNotice?.scheduled_payment_on ?? null,
          },
          { onConflict: "member_id,ym" }
        );
      if (upsertError) throw upsertError;

      const after = await loadTargetData(ym);
      return NextResponse.json({
        ok: true,
        sentNoticeMail: {
          memberId,
          memberName,
          to: toEmail,
          bcc: PAYOUT_NOTICE_MAIL_BCC,
          subject: PAYOUT_NOTICE_MAIL_SUBJECT,
          sentAt,
          pdfUrl: mailPdfUrl,
          pdfPreparedAt: latestNotice?.last_generated_at ?? null,
          gas: gasResult,
        },
        ...after,
      });
    } catch (err) {
      console.error("[admin payouts PATCH notice_email]", err);
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : "Unknown error" },
        { status: 500 }
      );
    }
  }

  if (body.action === "update_notice") {
    const memberId = textValue(body.memberId);
    if (!ym || !memberId) {
      return NextResponse.json({ ok: false, error: "ym and memberId are required" }, { status: 400 });
    }

    try {
      const db = createAdminClient();
      const { data: existing, error: existingError } = await db
        .from("payout_notices")
        .select("member_id, ym, sent_at, notice_no, pdf_url, total_yen, scheduled_payment_on, note_text_override")
        .eq("member_id", memberId)
        .eq("ym", ym)
        .maybeSingle();
      if (existingError) throw existingError;

      const issueNumber = boolValue(body.issueNumber);
      const markSent = boolValue(body.markSent);
      const clearSent = boolValue(body.clearSent);
      const noticeNoInput = nullTextValue(body.noticeNo);
      const pdfUrl =
        Object.prototype.hasOwnProperty.call(body, "pdfUrl")
          ? normalizePdfUrl(body.pdfUrl)
          : (existing?.pdf_url ?? null);
      const totalYen = yenValue(body.totalYen) || yenValue(existing?.total_yen);
      const sentAt = markSent ? new Date().toISOString() : clearSent ? null : (existing?.sent_at ?? null);
      const noticeNo = issueNumber
        ? existing?.notice_no ?? noticeNoInput ?? defaultNoticeNo(ym, memberId)
        : noticeNoInput ?? existing?.notice_no ?? null;

      if (markSent) {
        const targetData = await loadTargetData(ym);
        const gate = await enforceAgreementGateForAction(db, targetData, {
          targetAction: "mark_notice_sent",
          memberIds: [memberId],
          overrideReason: textValue(body.agreementOverrideReason),
          actorEmail: auth.user.email,
        });
        if (!gate.allowed) return agreementGateBlockedResponse(targetData, gate);
      }

      const { error: upsertError } = await db
        .from("payout_notices")
        .upsert(
          {
            member_id: memberId,
            ym,
            sent_at: sentAt,
            notice_no: noticeNo,
            pdf_url: pdfUrl,
            total_yen: totalYen,
            scheduled_payment_on: (existing as PayoutNoticeRow | null)?.scheduled_payment_on ?? null,
            note_text_override: (existing as PayoutNoticeRow | null)?.note_text_override ?? null,
          },
          { onConflict: "member_id,ym" }
        );
      if (upsertError) throw upsertError;

      const after = await loadTargetData(ym);
      return NextResponse.json({ ok: true, updatedNoticeMemberId: memberId, ...after });
    } catch (err) {
      console.error("[admin payouts PATCH notice]", err);
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : "Unknown error" },
        { status: 500 }
      );
    }
  }

  if (body.action === "issue_notice_pdf" || body.action === "preview_notice_pdf" || body.action === "update_notice_payment_date" || body.action === "update_notice_note") {
    const previewOnly = body.action === "preview_notice_pdf";
    const dateEditOnly = body.action === "update_notice_payment_date";
    const noteEditOnly = body.action === "update_notice_note";
    const existingEditOnly = dateEditOnly || noteEditOnly;
    const noteTextOverride = noteEditOnly && typeof body.noteText === "string" ? body.noteText.trim() : undefined;
    if (noteEditOnly && (noteTextOverride === undefined || noteTextOverride.length > 500)) {
      return NextResponse.json({ ok: false, error: "備考は500文字以内で指定してください。" }, { status: 400 });
    }
    const memberId = textValue(body.memberId);
    if (!ym || !memberId) {
      return NextResponse.json({ ok: false, error: "ym and memberId are required" }, { status: 400 });
    }
    const scheduledPaymentOn = textValue(body.scheduledPaymentOn);
    const currentYm = todayJst().replaceAll("-", "").slice(0, 6);
    if (!noteEditOnly && (ym < currentYm || dateEditOnly) && !scheduledPaymentOn) {
      return NextResponse.json({ ok: false, error: dateEditOnly ? "新しい支払予定日を指定してください。" : "過去の支払月は実際の支払予定日を指定してください。" }, { status: 400 });
    }
    if (!noteEditOnly && scheduledPaymentOn && (!validScheduledPaymentOn(scheduledPaymentOn) || scheduledPaymentOn <= todayJst())) {
      return NextResponse.json({ ok: false, error: "支払予定日は明日以降の実在する日付を指定してください。" }, { status: 400 });
    }

    try {
      const db = createAdminClient();
      let existingNotice: PayoutNoticeRow | null = null;
      if (!previewOnly) {
        const { data: existingRaw, error: existingError } = await db
          .from("payout_notices")
          .select("member_id, ym, sent_at, paid_on, notice_no, pdf_url, total_yen, scheduled_payment_on, note_text_override, reimbursement_yen, reimbursement_ids, last_generated_at")
          .eq("member_id", memberId)
          .eq("ym", ym)
          .maybeSingle();
        if (existingError) throw existingError;
        existingNotice = (existingRaw ?? null) as PayoutNoticeRow | null;
        if (existingNotice?.sent_at || existingNotice?.paid_on) {
          return NextResponse.json(
            { ok: false, error: "送付済み・支払済みの通知書は発行し直せません。" },
            { status: 409 }
          );
        }
        if (existingEditOnly && (!textValue(existingNotice?.pdf_url) || noticeNoIsPreview(existingNotice?.notice_no))) {
          return NextResponse.json({ ok: false, error: "作成済みの正式PDFがありません。先に通知書を発行してください。" }, { status: 409 });
        }
      }
      const snapshot = previewOnly || existingEditOnly
        ? null
        : await savePayoutDataSnapshot(db, ym, {
            overrideReason: textValue(body.agreementOverrideReason),
            actorEmail: auth.user.email,
            memberId,
          });
      if (snapshot && !snapshot.ok) return payoutSaveBlockedResponse(snapshot);
      const data = await loadTargetData(ym);
      if (existingEditOnly && existingNotice) {
        const expectedEntries = expectedNoticeEntriesForMember(memberId, data);
        const savedRows = (data.payouts ?? []) as MonthlyRewardPayoutRow[];
        const amountsMatch = expectedEntries.every((entry) => {
          const saved = savedRows.find((row) => row.project_id === entry.project_id && row.ym === entry.ym && row.member_id === memberId);
          return saved && yenValue(saved.total_pay) === entry.total_pay;
        });
        const expectedTotalYen = expectedEntries.reduce((sum, entry) => sum + entry.total_pay, 0);
        const reimbursements = (data.reimbursements ?? {})[memberId] ?? [];
        if (!amountsMatch || yenValue(existingNotice.total_yen) !== expectedTotalYen ||
            yenValue(existingNotice.reimbursement_yen) !== reimbursementTotalYen(reimbursements) ||
            !sameReimbursementIds(existingNotice.reimbursement_ids, reimbursements.map((row) => row.reimbursementId))) {
          return NextResponse.json({ ok: false, error: "保存済みの支払額と現在の計算額が異なります。金額を確認してからPDFを再作成してください。" }, { status: 409 });
        }
        const member = findMember(memberId, data.members);
        if (!member || noticeSourceProfileIsStale(existingNotice, member.updated_at)) {
          return NextResponse.json({ ok: false, error: "メンバー台帳が更新されています。通常の再作成で内容を確認してください。" }, { status: 409 });
        }
        if (dateEditOnly && textValue(existingNotice.scheduled_payment_on) === scheduledPaymentOn) {
          return NextResponse.json({ ok: false, error: "支払予定日は現在のPDFと同じです。" }, { status: 400 });
        }
        if (noteEditOnly) {
          const currentPaymentOn = textValue(existingNotice.scheduled_payment_on) || defaultScheduledPaymentOn(ym);
          const currentPaymentYm = currentPaymentOn.slice(0, 4) + currentPaymentOn.slice(5, 7);
          const automaticNote = currentPaymentYm === ym ? "" :
            `当初の支払予定月：${ym.slice(0, 4)}年${Number(ym.slice(4))}月`;
          if (noteTextOverride === (existingNotice.note_text_override ?? automaticNote)) {
            return NextResponse.json({ ok: false, error: "備考は現在のPDFと同じです。" }, { status: 400 });
          }
        }
      }
      const gate = await enforceAgreementGateForAction(db, data, {
        targetAction: previewOnly ? "preview_notice_pdf" : "issue_notice_pdf",
        memberIds: [memberId],
        overrideReason: textValue(body.agreementOverrideReason),
        actorEmail: auth.user.email,
      });
      if (!gate.allowed) return agreementGateBlockedResponse(data, gate);

      // 個別ボタン経由は常に force=true。
      // 金額差分が無くても、直前にDBから読み直した住所・宛名・登録番号でPDFを作り直す。
      const result = await generateNoticePdfForMember(db, data, {
        memberId,
        previewOnly,
        force: true,
        scheduledPaymentOn: noteEditOnly
          ? textValue(existingNotice?.scheduled_payment_on) || defaultScheduledPaymentOn(ym)
          : scheduledPaymentOn || undefined,
        dateEditOnly: existingEditOnly,
        noteTextOverride,
      });

      if (result.status === "failed") {
        const code = result.reason === "no_member" ? 404 : 500;
        return NextResponse.json({ ok: false, error: result.error || "notice pdf failed" }, { status: code });
      }
      if (result.status === "skipped") {
        const error = result.reason === "sent_protected"
          ? "送付済みの支払通知書は再発行できません。先に送付取消で未送付に戻してください。"
          : result.reason === "paid_protected"
            ? "支払済みの支払通知書は再発行できません。"
          : result.reason === "no_entries"
            ? "no payout entries for notice"
            : `支払通知書PDFが再生成されませんでした (${result.reason ?? "skipped"})`;
        return NextResponse.json(
          {
            ok: false,
            error,
            issuedNotice: {
              memberId,
              noticeNo: result.noticeNo,
              pdfUrl: result.pdfUrl,
              totalYen: result.totalYen,
              lastGeneratedAt: result.lastGeneratedAt,
            },
          },
          { status: 409 }
        );
      }

      const after = await loadTargetData(ym);
      return NextResponse.json({
        ok: true,
        previewOnly,
        issuedNotice: {
          memberId,
          noticeNo: result.noticeNo,
          pdfUrl: result.pdfUrl,
          totalYen: result.totalYen,
          lastGeneratedAt: result.lastGeneratedAt,
        },
        ...after,
      });
    } catch (err) {
      console.error("[admin payouts PATCH issue_notice_pdf]", err);
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : "Unknown error" },
        { status: 500 }
      );
    }
  }

  if (body.action === "bulk_issue_notice_pdf" || body.action === "bulk_preview_notice_pdf") {
    const previewOnly = body.action === "bulk_preview_notice_pdf";
    const force = boolValue(body.force);
    const onlyMemberIds = Array.isArray(body.memberIds)
      ? (body.memberIds as unknown[]).map((value) => textValue(value)).filter((id) => !!id)
      : null;

    if (!ym) {
      return NextResponse.json({ ok: false, error: "ym is required" }, { status: 400 });
    }
    const scheduledPaymentOn = textValue(body.scheduledPaymentOn);
    const currentYm = todayJst().replaceAll("-", "").slice(0, 6);
    if (ym < currentYm && !scheduledPaymentOn) {
      return NextResponse.json({ ok: false, error: "過去の支払月は実際の支払予定日を指定してください。" }, { status: 400 });
    }
    if (scheduledPaymentOn && (!validScheduledPaymentOn(scheduledPaymentOn) || scheduledPaymentOn <= todayJst())) {
      return NextResponse.json({ ok: false, error: "支払予定日は明日以降の実在する日付を指定してください。" }, { status: 400 });
    }
    if (ym < currentYm) {
      return NextResponse.json(
        { ok: false, error: "過去月の通知書は、保存済み額を確認しながらメンバーごとに発行してください。" },
        { status: 409 }
      );
    }

    try {
      const db = createAdminClient();
      const snapshot = previewOnly
        ? null
        : await savePayoutDataSnapshot(db, ym, {
            overrideReason: textValue(body.agreementOverrideReason),
            actorEmail: auth.user.email,
          });
      if (snapshot && !snapshot.ok) return payoutSaveBlockedResponse(snapshot);
      const data = await loadTargetData(ym);

      // 最新計算上の支払対象に加えて、既存の未送付通知書も対象に含める。
      // PDFテンプレート更新時に、金額差分がない未送付PDFだけ古いまま残る事故を防ぐ。
      const targetMemberIds = payoutNoticeTargetMemberIds(data, onlyMemberIds);

      if (targetMemberIds.length === 0) {
        const after = await loadTargetData(ym);
        return NextResponse.json({
          ok: true,
          previewOnly,
          bulkResult: {
            targetCount: 0,
            generated: 0,
            skipped: 0,
            failed: 0,
            results: [],
          },
          ...after,
        });
      }

      const gate = await enforceAgreementGateForAction(db, data, {
        targetAction: previewOnly ? "bulk_preview_notice_pdf" : "bulk_issue_notice_pdf",
        memberIds: targetMemberIds,
        overrideReason: textValue(body.agreementOverrideReason),
        actorEmail: auth.user.email,
      });
      // 合意待ちのメンバーだけ発行対象から外し、残りは発行する。
      // 全員止めると、無関係なPJのメンバーの支払通知書まで出せなくなる (2026-08-28)。
      // cron prebuild と同じ扱い: 仕様 pwa/spec/3-14-monthly-work-agreement-current-spec.md。
      const agreementBlockedMemberIds = new Set(gate.blockers.map((row) => row.memberId));
      const allowedMemberIds = targetMemberIds.filter((memberId) => !agreementBlockedMemberIds.has(memberId));
      if (allowedMemberIds.length === 0) return agreementGateBlockedResponse(data, gate);

      const generatedResults = await generateNoticePdfBulk(db, data, {
        memberIds: allowedMemberIds,
        previewOnly,
        force,
        scheduledPaymentOn: scheduledPaymentOn || undefined,
        concurrency: BULK_NOTICE_CONCURRENCY,
      });
      const agreementBlockedResults: GenerateNoticeResult[] = [...agreementBlockedMemberIds]
        .filter((memberId) => targetMemberIds.includes(memberId))
        .map((memberId) => ({
          memberId,
          status: "skipped",
          reason: "agreement_gate",
          error: payoutAgreementGateErrorMessage({
            ...gate,
            blockers: gate.blockers.filter((row) => row.memberId === memberId),
            blockedCount: gate.blockers.filter((row) => row.memberId === memberId).length,
          }),
        }));
      const results = [...generatedResults, ...agreementBlockedResults].sort((a, b) =>
        a.memberId.localeCompare(b.memberId)
      );

      const summary = {
        targetCount: targetMemberIds.length,
        generated: results.filter((r) => r.status === "generated").length,
        skipped: results.filter((r) => r.status === "skipped").length,
        failed: results.filter((r) => r.status === "failed").length,
        agreementBlocked: agreementBlockedResults.length,
        results,
      };

      const after = await loadTargetData(ym);
      const unexpectedSkips = force && !previewOnly
        ? results.filter(
            (r) => r.status === "skipped" && r.reason !== "sent_protected" && r.reason !== "agreement_gate"
          )
        : [];
      if (summary.failed > 0 || unexpectedSkips.length > 0) {
        console.error("[admin payouts PATCH bulk_notice_pdf] partial failure", {
          ym,
          previewOnly,
          force,
          summary,
          failedResults: results.filter((r) => r.status === "failed"),
          unexpectedSkips,
        });
        const failedNames = [
          ...results.filter((r) => r.status === "failed").map((r) => `${r.memberId}:${r.reason ?? "failed"}`),
          ...unexpectedSkips.map((r) => `${r.memberId}:${r.reason ?? "skipped"}`),
        ].join(", ");
        return NextResponse.json(
          {
            ok: false,
            error: `一括PDF生成で失敗または未再生成がありました: ${failedNames}`,
            previewOnly,
            bulkResult: summary,
            ...after,
          },
          { status: 500 }
        );
      }
      console.info("[admin payouts PATCH bulk_notice_pdf] complete", { ym, previewOnly, force, summary });
      return NextResponse.json({
        ok: true,
        previewOnly,
        bulkResult: summary,
        ...after,
      });
    } catch (err) {
      console.error("[admin payouts PATCH bulk_notice_pdf]", err);
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : "Unknown error" },
        { status: 500 }
      );
    }
  }

  return NextResponse.json(
    { ok: false, error: "manual budget confirmation is disabled; rewards are calculated from MS, plan cycles, responsibility, and contract-backed caps" },
    { status: 400 }
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.errorResponse;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 });
  }

  const ym = cleanYm(typeof body.ym === "string" ? body.ym : null);
  if (!ym) {
    return NextResponse.json({ ok: false, error: "valid ym is required" }, { status: 400 });
  }

  try {
    const db = createAdminClient();
    const snapshot = await savePayoutDataSnapshot(db, ym, {
      overrideReason: textValue(body.agreementOverrideReason),
      actorEmail: auth.user.email,
    });
    if (!snapshot.ok) return payoutSaveBlockedResponse(snapshot);
    return NextResponse.json({
      ok: true,
      savedPayoutRows: snapshot.savedPayoutRows,
      savedNoticeRows: snapshot.savedNoticeRows,
      clearedStaleNoticePdfs: snapshot.clearedStaleNoticePdfs,
      deletedStaleNoticeRows: snapshot.deletedStaleNoticeRows,
      ...snapshot.data,
    });
  } catch (err) {
    console.error("[admin payouts POST]", err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
