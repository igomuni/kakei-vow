// Numbers の月次シートに貼る形（タブ区切り・見出しなし）。純粋ロジック。
// Numbers の明細の列は「日付・金額・店名・備考」。
// 日付の列を選んで貼ると 4 列に入る。日付は YYYY/MM/DD、金額は数字だけ（表示の JP¥ は Numbers 側の書式）。
import { amountOf } from "@/app/lib/summary";
import type { TxRow } from "@/app/lib/transactions";

const cell = (s: string) => s.replace(/[\t\r\n]+/g, " ").trim();

export function numbersTSV(rows: TxRow[]): string {
  return [...rows]
    .sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || "").localeCompare(b.created_at || ""))
    .map((r) => [r.date.replace(/-/g, "/"), String(amountOf(r)), cell(r.store), cell(r.memo)].join("\t"))
    .join("\n");
}
