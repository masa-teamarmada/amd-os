import assert from "node:assert/strict";
import { buildPayoutSeasonPlan, choosePayoutSeason, type SeasonBilling, type SeasonProject } from "../src/lib/payout-season-plan.ts";

const project: SeasonProject = { project_id: "test-a", project_name: "検証PJ", status: "active", fee_type: "monthly_fixed", fee_amount: 1000, start_ym: "202601", end_ym: "202603", payment_due_rule: "next_month_end", payment_due_day: null };
const plan = { project_id: project.project_id, plan_cycle_id: "test-season", status: "active", period_start_ym: "202601", period_end_ym: "202603" };
const cycles: SeasonBilling[] = ["202601", "202602", "202603"].map((ym, index) => ({
  project_id: project.project_id, ym, invoice_ym: "202606", status: "allocation_confirmed", reward_summary_json: { members: [
    { memberId: "external", basePay: 350, regularBasePay: 300, extraBasePay: 50, totalPay: 600, regularPaidYen: 500, extraPaidYen: 100, stockYen: [100, 80, 50][index] },
    { memberId: "officer", totalPay: 900, stockYen: 900 },
    { memberId: "excluded", totalPay: 900, stockYen: 900 },
  ] },
}));
const base = { paymentYm: "202602", projects: [project], plans: [plan], cycles, members: [{ member_id: "external", code_name: "かる", member_name: "正式名" }, { member_id: "officer", is_officer: true, exclude_from_payout_notice: true }, { member_id: "excluded", exclude_from_payout_notice: true }], extraRevenueRows: [] };
const actual = buildPayoutSeasonPlan(base);
const row = actual.projects[0];
assert.equal(row.cells["202602"].regularAccrued, 500, "本人画面の支払配分額を計算対象月へ置く");
assert.equal(row.cells["202606"]?.regularAccrued, undefined, "請求・支払月へ報酬を動かさない");
assert.equal(row.cells["202601"].income, 1000);
assert.equal(row.cells["202602"].income, 1000);
assert.equal(row.cells["202603"].income, 1000, "本契約売上は稼働月へ置く");
assert.equal(row.totals.regularAccrued, 1500, "役員・通知対象外を対象者の支払配分へ混ぜない");
assert.equal(row.totals.extraAccrued, 300);
assert.equal(row.totals.debt, 50, "未払残高を月間合算しない");
assert.equal(row.totals.net, 1200);
assert.equal(actual.months[0], "202601", "シーズン前半を省略しない");
assert.equal(actual.months.at(-1), "202603", "シーズン最終稼働月まで表示する");
assert.equal(row.memberPayments.length, 1, "役員・通知対象外の個人行を作らない");
assert.equal(row.memberPayments[0].memberName, "かる", "既存の作成一覧と同じコードネームを使う");
assert.deepEqual(row.memberPayments[0].cells["202601"], { regularAccrued: 500, extraAccrued: 100, sourceYms: ["202601"], basis: "calculated" }, "確定前は本人画面と同じ支払配分見込みを使う");
assert.deepEqual(row.memberPayments[0].totals, { regularAccrued: 1500, extraAccrued: 300 });

const missing = buildPayoutSeasonPlan({ ...base, cycles: cycles.filter((cycle) => cycle.ym !== "202602") });
assert.equal(missing.projects[0].cells["202602"].regularAccrued, null, "未計算を予算や0円で埋めない");
assert.equal(missing.projects[0].totals.net, null, "未計算がある収支合計を安全扱いしない");
assert.deepEqual(missing.projects[0].missingMonths, ["202602"]);
assert.deepEqual(missing.projects[0].memberPayments[0].cells["202602"], { regularAccrued: null, extraAccrued: null }, "欠損月は個人の報酬も未計算");
assert.equal(missing.projects[0].memberPayments[0].totals.regularAccrued, null);
const zero = buildPayoutSeasonPlan({ ...base, cycles: cycles.map((cycle) => ({ ...cycle, reward_summary_json: { members: [] } })) });
assert.equal(zero.projects[0].totals.regularAccrued, 0, "0円の計算済みキャッシュは0円");
assert.equal(zero.projects[0].missingMonths.length, 0);
assert.equal(zero.projects[0].memberPayments.length, 0, "計算済みの空リストへ架空のメンバーを足さない");
const unknownMember = buildPayoutSeasonPlan({ ...base, members: [] });
assert.equal(unknownMember.projects[0].totals.regularAccrued, null, "支払対象者を解決できなければ未確認");
assert.match(unknownMember.projects[0].memberPayments[0].memberName, /対象者未確認/);
assert.equal(unknownMember.projects[0].memberPayments[0].totals.regularAccrued, null, "対象者不明の額を確定支払として出さない");

const multiple = buildPayoutSeasonPlan({
  ...base,
  members: [...base.members, { member_id: "second", code_name: "", member_name: "2人目" }],
  cycles: cycles.map((cycle) => ({
    ...cycle,
    reward_summary_json: { members: [...(cycle.reward_summary_json as { members: unknown[] }).members, { member_id: "second", base_pay: 250, regular_base_pay: 200, extra_base_pay: 50, total_pay: 250, extra_paid_yen: 50 }] },
  })),
});
const multipleProject = multiple.projects[0];
assert.deepEqual(multipleProject.memberPayments.map((member) => member.memberName), ["かる", "2人目"]);
assert.deepEqual(multipleProject.memberPayments[1].cells["202601"], { regularAccrued: 200, extraAccrued: 50, sourceYms: ["202601"], basis: "calculated" }, "別財布は個人の配分へ一度だけ加える");
for (const month of multiple.months) {
  for (const metric of ["regularAccrued", "extraAccrued"] as const) {
    assert.equal(multipleProject.memberPayments.reduce((total, member) => total + member.cells[month][metric]!, 0), multipleProject.cells[month][metric], "各月の個人額合計が既存PJ報酬と一致する");
  }
}
const noWorkMonth = buildPayoutSeasonPlan({ ...base, cycles: cycles.map((cycle) => cycle.ym === "202602" ? { ...cycle, reward_summary_json: { members: [] } } : cycle) });
assert.deepEqual(noWorkMonth.projects[0].memberPayments[0].cells["202602"], { regularAccrued: 0, extraAccrued: 0 }, "計算済みで参加のない月は個人額も0円");

const expenses = buildPayoutSeasonPlan({ ...base, expenses: [{ projectId: project.project_id, ym: "202602", amountYen: 101, kind: "reimbursement" }, { projectId: project.project_id, ym: "202603", amountYen: 99, kind: "other" }] });
assert.equal(expenses.projects[0].totals.net, 1000, "立替実費と追加支出を一度だけ控除する");
assert.equal(expenses.projects[0].totals.reimbursement, 101, "立替に消費税を再加算しない");

const old = { ...plan, plan_cycle_id: "old", period_start_ym: "202301", period_end_ym: "202312" };
assert.equal(choosePayoutSeason([old], project, "202610"), null, "対象月と無関係な過去シーズンを引き延ばさない");
assert.equal(choosePayoutSeason([plan, { ...plan, plan_cycle_id: "draft", status: "draft" }], project, "202602")?.plan_cycle_id, "test-season", "同期間のdraftより確定側を優先する");
const unconfigured = buildPayoutSeasonPlan({ ...base, projects: [...base.projects, { ...project, project_id: "no-season", project_name: "未設定PJ" }] });
assert.equal(unconfigured.projects.length, 2, "今月支払がなくても全PJを残す");
assert.equal(unconfigured.projects.find((item) => item.projectId === "no-season")?.planId, null);
const zeroProject = { ...project, project_id: "zero", project_name: "AAA 支払なしPJ" };
const ordered = buildPayoutSeasonPlan({ ...base, projects: [zeroProject, project], plans: [{ ...plan, project_id: "zero", plan_cycle_id: "zero-plan" }, plan], cycles: [...cycles, ...cycles.map((cycle) => ({ ...cycle, project_id: "zero", reward_summary_json: { members: [] } }))] });
assert.equal(ordered.projects[0].projectId, project.project_id, "今回支払のあるPJを0円のPJより先に表示する");
const cashDates = buildPayoutSeasonPlan({ ...base, cycles: cycles.map((cycle, index) => ({ ...cycle, payment_confirmed_at: index === 0 ? "2026-03-02T00:00:00+00:00" : null })) });
assert.deepEqual(cashDates.projects[0].cells, row.cells, "入金確認日が変わっても稼働月の収支は変えない");
const extraRevenue = buildPayoutSeasonPlan({ ...base, extraRevenueRows: [{ project_id: project.project_id, ym: "202601", extra_revenue_json: [{ amount_tax_excl: 300, period_start_ym: "202601", period_end_ym: "202603", payment_received_ym: "202606" }] }] });
assert.deepEqual(["202601", "202602", "202603"].map((ym) => extraRevenue.projects[0].cells[ym].extraIncome), [100, 100, 100], "別契約売上は入金月ではなく稼働期間へ按分する");
const deferredPayment = buildPayoutSeasonPlan({
  paymentYm: "202611",
  projects: [{ ...project, project_id: "sol", payment_due_rule: "invoice_received_60_days" }],
  plans: [{ ...plan, project_id: "sol", period_start_ym: "202608", period_end_ym: "202610" }],
  cycles: [
    { project_id: "sol", ym: "202608", invoice_ym: null, status: "allocation_confirmed", reward_summary_json: { members: [{ memberId: "chiko", basePay: 74287, regularBasePay: 74287, extraBasePay: 0, totalPay: 87727, stockYen: 245493 }] } },
    { project_id: "sol", ym: "202609", invoice_ym: null, status: "allocation_confirmed", reward_summary_json: { members: [{ memberId: "chiko", basePay: 47958, regularBasePay: 47958, extraBasePay: 0, totalPay: 92300, stockYen: 201221 }] } },
    { project_id: "sol", ym: "202610", invoice_ym: null, status: "allocation_confirmed", reward_summary_json: { members: [{ memberId: "chiko", basePay: 0, regularBasePay: 0, extraBasePay: 0, totalPay: 80000, stockYen: 121293 }] } },
  ],
  members: [{ member_id: "chiko", code_name: "ちこ" }], extraRevenueRows: [],
});
assert.deepEqual(["202608", "202609", "202610"].map((ym) => deferredPayment.projects[0].memberPayments[0].cells[ym].regularAccrued), [87727, 92300, 80000], "本人画面の支払配分は稼働停止後の分割分も同じ計算対象月へ置く");
assert.equal(deferredPayment.projects[0].cells["202610"].debt, 121293, "支払の繰越残高は別行で保つ");
const confirmed = buildPayoutSeasonPlan({
  ...base,
  cycles: cycles.map((cycle) => cycle.ym === "202602" ? {
    ...cycle, reward_summary_json: { members: [
      { memberId: "external", basePay: 97360, regularBasePay: 63960, extraBasePay: 33400, totalPay: 40200, regularPaidYen: 40200, extraPaidYen: 0, payoutSnapshotAmountUnknown: false, payoutAmountOverride: { kind: "confirmed_payment_amount" }, stockYen: 0 },
    ] },
  } : cycle),
});
assert.deepEqual(confirmed.projects[0].memberPayments[0].cells["202602"], { regularAccrued: 40200, extraAccrued: 0, sourceYms: ["202602"], basis: "confirmed" }, "未納品の開発分や古い計算額より稼働月の確定額を優先する");
assert.equal(confirmed.projects[0].cells["202602"].net, -39200, "確定額を同じ稼働月の収支へ反映する");
console.log("支払通知書のシーズン収支: 稼働月の売上・報酬・別契約按分・未計算・期末残高の検証に合格");
