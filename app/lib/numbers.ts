// Numbers の月次シートに貼る形（タブ区切り・見出しなし）。純粋ロジック。
// Numbers の明細の列は「日付・支出・店名・備考」。日付の列を選んで貼ると 4 列に入る。
// 日付はシートの表示に合わせて「2025/06/01 (日)」、金額は数字だけ（表示の ¥ とカンマは Numbers 側の書式）。
import { amountOf, weekdayOf } from "@/app/lib/summary";
import type { TxRow } from "@/app/lib/transactions";

const WD = ["日", "月", "火", "水", "木", "金", "土"];
const day = (date: string) => {
  const wd = weekdayOf(date);
  return wd < 0 ? date : `${date.replace(/-/g, "/")} (${WD[wd]})`;
};
const cell = (s: string) => s.replace(/[\t\r\n]+/g, " ").trim();

export function numbersTSV(rows: TxRow[]): string {
  return [...rows]
    .sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || "").localeCompare(b.created_at || ""))
    .map((r) => [day(r.date), String(amountOf(r)), cell(r.store), cell(r.memo)].join("\t"))
    .join("\n");
}
