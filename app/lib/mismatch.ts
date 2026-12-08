// シート名（sheet_name = Numbers の月別シート「YYYY/MM」）と日付の年月の食い違い。純粋ロジック。
// Numbers 側はシート単位で集計するので、日付の年を打ち間違えても気づきにくい。
// このアプリは日付で月を数えるため、食い違った行は別の月の合計に入ってしまう。
import { applyPatch, type TxRow } from "@/app/lib/transactions";

const MONTHLY = /^(\d{4})\/(\d{1,2})$/;

// 月次シート名 → "YYYY-MM"。月次でなければ null（「幼稚園関連入出金」などの特別帳簿）。
export function sheetMonth(row: Pick<TxRow, "sheet_name">): string | null {
  const m = MONTHLY.exec((row.sheet_name ?? "").trim());
  if (!m) return null;
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  return `${m[1]}-${String(mo).padStart(2, "0")}`;
}

// 月次シート名があり、日付の年月がそれと違う行か。
export function isSheetMismatch(row: TxRow): boolean {
  const sm = sheetMonth(row);
  return !!sm && /^\d{4}-\d{2}-\d{2}$/.test(row.date) && row.date.slice(0, 7) !== sm;
}

// 月と日はそのままで年だけ違う行は、年をシート名に合わせた日付を返す（直せないなら null）。
// 月まで違う行（月をまたいだ記入など）は、正しいか分からないので自動では直さない。
export function yearFixedDate(row: TxRow): string | null {
  if (!isSheetMismatch(row)) return null;
  const sm = sheetMonth(row)!;
  if (row.date.slice(5, 7) !== sm.slice(5, 7)) return null;
  const next = `${sm.slice(0, 4)}${row.date.slice(4)}`;
  const [y, m, d] = next.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? next : null; // 2/29 など存在しない日は直さない
}

// 年を直した行（period・sheet_name は applyPatch の規則どおり。シート名は変えない）。
export function withYearFixed(row: TxRow, now: Date = new Date()): TxRow | null {
  const date = yearFixedDate(row);
  return date ? applyPatch(row, { date }, now) : null;
}
