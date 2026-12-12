// 一覧の期間: "all" | "YYYY-MM"（1 か月）| "YYYY-MM~YYYY-MM"（月の範囲・両端を含む）。純粋ロジック。
export type Period = string;

export type MonthRange = { from: string; to: string };

export function periodBounds(p: Period): MonthRange | null {
  if (p === "all") return null;
  const [a, b] = p.split("~");
  return { from: a, to: b ?? a };
}

export function makePeriod(a: string, b: string): Period {
  const [from, to] = a <= b ? [a, b] : [b, a];
  return from === to ? from : `${from}~${to}`;
}

export const yearPeriod = (y: string): Period => `${y}-01~${y}-12`;

export const isSingleMonth = (p: Period): boolean => p !== "all" && !p.includes("~");

export function inPeriod(date: string, p: Period): boolean {
  const r = periodBounds(p);
  if (!r) return true;
  const m = date.slice(0, 7);
  return m >= r.from && m <= r.to;
}

// 範囲を広げる: 1 か月を選んでいればそこから、範囲なら近いほうの端を動かす。
export function extendPeriod(p: Period, m: string): Period {
  const r = periodBounds(p);
  if (!r) return m;
  if (r.from === r.to) return makePeriod(r.from, m);
  return m < r.from ? makePeriod(m, r.to) : makePeriod(r.from, m);
}

function lastDay(month: string): number {
  const [y, mo] = month.split("-").map(Number);
  return new Date(y, mo, 0).getDate();
}

// 期間の初日と末日（"YYYY-MM-DD"）。全期間は null。
export function periodDates(p: Period): { start: string; end: string } | null {
  const r = periodBounds(p);
  if (!r) return null;
  return { start: `${r.from}-01`, end: `${r.to}-${String(lastDay(r.to)).padStart(2, "0")}` };
}

export function periodLabel(p: Period): string {
  const r = periodBounds(p);
  if (!r) return "全期間";
  const [fy, fm] = r.from.split("-");
  const [ty, tm] = r.to.split("-");
  if (r.from === r.to) return `${fy}年${Number(fm)}月`;
  if (fy === ty && fm === "01" && tm === "12") return `${fy}年`;
  if (fy === ty) return `${fy}年${Number(fm)}〜${Number(tm)}月`;
  return `${fy}年${Number(fm)}月〜${ty}年${Number(tm)}月`;
}

// 期間に含まれる月の数
export function periodMonths(p: Period): number {
  const r = periodBounds(p);
  if (!r) return 0;
  const [fy, fm] = r.from.split("-").map(Number);
  const [ty, tm] = r.to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm) + 1;
}

// 新しく追加する行の日付の初期値: 今日が期間に入っていれば今日。期間が過去なら最後の月の 1 日、
// 未来なら最初の月の 1 日（年や複数月を選んでいるときも、今日に近い端の月にする）。全期間は今日。
export function defaultDateIn(p: Period, today: string): string {
  const r = periodBounds(p);
  if (!r) return today;
  const m = today.slice(0, 7);
  if (m >= r.from && m <= r.to) return today;
  return `${m > r.to ? r.to : r.from}-01`;
}
