/** @param {string} ym 対象月 (YYYYMM または YYYY-MM) */
export function formatMonthlyReportCreationDate(ym) {
  const year = Number(ym.slice(0, 4));
  const month = Number(ym.slice(-2));
  const end = new Date(0);
  end.setUTCFullYear(year, month, 0);
  return `${year}年${month}月${end.getUTCDate()}日`;
}

/**
 * Update the date in the submitted report's existing metadata row.
 * @param {string} content
 * @param {string} ym
 */
export function normalizeMonthlyReportCreationDate(content, ym) {
  return content.replace(
    /^([ \t]*\|[ \t]*(?:作成日|\*\*作成日\*\*)[ \t]*\|[ \t]*)[^|\r\n]*?([ \t]*\|)/m,
    (_, before, after) => before + formatMonthlyReportCreationDate(ym) + after,
  );
}
