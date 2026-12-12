// 取引の集計（月・日・費目）。純粋ロジック。表示の整形もここに置く。
import { effectiveCategory, rowMonth, type TxRow } from "@/app/lib/transactions";

export const UNCATEGORIZED = "未分類";

export function amountOf(row: Pick<TxRow, "amount">): number {
  const n = Number(String(row.amount ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function categoryOf(row: Pick<TxRow, "category" | "category_override">): string {
  return effectiveCategory(row) || UNCATEGORIZED;
}

// "YYYY-MM-DD" → "YYYY-MM"（日付が無ければ ""）
export function monthOf(date: string): string {
  return /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : "";
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function currentMonth(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function todayISO(now: Date = new Date()): string {
  return `${currentMonth(now)}-${String(now.getDate()).padStart(2, "0")}`;
}

// 計上月で数える（前月の日付のレシートを今月に入れた行は今月）。
export function rowsInMonth(rows: TxRow[], month: string): TxRow[] {
  return rows.filter((r) => rowMonth(r) === month);
}

export function sum(rows: TxRow[]): number {
  return rows.reduce((s, r) => s + amountOf(r), 0);
}

export type DayGroup = { date: string; total: number; rows: TxRow[] };

// 日付の新しい順に日ごとへ束ねる（日付なしは最後）。
export function groupByDay(rows: TxRow[]): DayGroup[] {
  const map = new Map<string, TxRow[]>();
  for (const r of rows) {
    const k = r.date || "";
    const list = map.get(k);
    if (list) list.push(r);
    else map.set(k, [r]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a < b ? 1 : a > b ? -1 : 0))
    .map(([date, list]) => ({ date, total: sum(list), rows: list }));
}

export type CategoryTotal = { category: string; total: number; count: number };

// 費目ごとの合計（多い順）。
export function categoryTotals(rows: TxRow[]): CategoryTotal[] {
  const map = new Map<string, CategoryTotal>();
  for (const r of rows) {
    const c = categoryOf(r);
    const t = map.get(c) ?? { category: c, total: 0, count: 0 };
    t.total += amountOf(r);
    t.count += 1;
    map.set(c, t);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export type MonthTotal = { month: string; total: number; count: number };

// 直近 n か月（end を含む・古い順）の月合計。取引の無い月は 0。
export function monthTotals(rows: TxRow[], end: string, n: number): MonthTotal[] {
  const map = new Map<string, MonthTotal>();
  for (let i = n - 1; i >= 0; i--) {
    const m = shiftMonth(end, -i);
    map.set(m, { month: m, total: 0, count: 0 });
  }
  for (const r of rows) {
    const t = map.get(rowMonth(r));
    if (t) {
      t.total += amountOf(r);
      t.count += 1;
    }
  }
  return [...map.values()];
}

// 日別合計（1日〜月末）。日の棒なので実際の日付で数える。
export function dailyTotals(rows: TxRow[], month: string): number[] {
  const [y, m] = month.split("-").map(Number);
  const out = new Array<number>(new Date(y, m, 0).getDate()).fill(0);
  for (const r of rows) {
    if (monthOf(r.date) !== month) continue;
    const d = Number(r.date.slice(8, 10));
    if (d >= 1 && d <= out.length) out[d - 1] += amountOf(r);
  }
  return out;
}

export type SpanTotal = { from: string; to: string; total: number; count: number };

// 月の範囲 from〜to（両端を含む）を 1 年ずつずらした同じ期間の合計（取引のある期間だけ・古い順）。
// 1 か月なら各年の同じ月、1 年なら各年、11 月〜翌 2 月なら各年の 11 月〜翌 2 月。
export function sameSpanByYear(rows: TxRow[], from: string, to: string): SpanTotal[] {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const r of rows) {
    const y = Number(rowMonth(r).slice(0, 4));
    if (!y) continue;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minY)) return [];
  const out: SpanTotal[] = [];
  for (let k = minY - Number(to.slice(0, 4)); k <= maxY - Number(from.slice(0, 4)); k++) {
    const f = shiftMonth(from, 12 * k);
    const t = shiftMonth(to, 12 * k);
    let total = 0;
    let count = 0;
    for (const r of rows) {
      const m = rowMonth(r);
      if (m && m >= f && m <= t) {
        total += amountOf(r);
        count += 1;
      }
    }
    if (count) out.push({ from: f, to: t, total, count });
  }
  return out;
}

// 取引のある月（新しい順）。
export function monthsWithData(rows: TxRow[]): string[] {
  return [...new Set(rows.map(rowMonth).filter(Boolean))].sort().reverse();
}

// 全期間の金額順で費目に色枠を割り当てる（色は順位でなく費目に付く: 月を変えても同じ色）。
// 上位 7 費目に 1〜7、それ以外と未分類は 0（灰色）。
export function categorySlots(rows: TxRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  categoryTotals(rows)
    .filter((c) => c.category !== UNCATEGORIZED && c.total > 0)
    .slice(0, 7)
    .forEach((c, i) => (out[c.category] = i + 1));
  return out;
}

// 検索（店名・メモ・費目の部分一致。空白区切りは AND）。
export function matches(row: TxRow, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${row.store} ${row.store_raw} ${row.memo} ${categoryOf(row)} ${row.amount}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

// ---- 表示の整形 ----
const WEEK = ["日", "月", "火", "水", "木", "金", "土"];

export function yen(n: number): string {
  return `${n < 0 ? "-" : ""}¥${Math.abs(n).toLocaleString("ja-JP")}`;
}

export function formatMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${y}年${m}月`;
}

export function formatDay(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "日付なし";
  const [y, m, d] = date.split("-").map(Number);
  return `${m}月${d}日（${WEEK[new Date(y, m - 1, d).getDay()]}）`;
}

export function weekdayOf(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return -1;
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
}

// 前月との比較の基準。今月（途中）なら前月も同じ日までで比べる。
export function previousBasis(rows: TxRow[], month: string, now: Date = new Date()): { total: number; sameDay: boolean; has: boolean } {
  const pm = shiftMonth(month, -1);
  const prevRows = rowsInMonth(rows, pm);
  const sameDay = month === currentMonth(now);
  const day = now.getDate();
  const basis = sameDay ? prevRows.filter((r) => Number(r.date.slice(8, 10)) <= day) : prevRows;
  return { total: sum(basis), sameDay, has: prevRows.length > 0 };
}
