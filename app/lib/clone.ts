// 取引の複製（コピー＆貼り付け・複製）の純粋ロジック。
// 中身（店名・金額・費目・タグ・メモ）はそのままに、日付・帳簿・uid・出自・時刻を新しくする。
import { monthOfDate, newUid, type TxRow } from "@/app/lib/transactions";

// 日付の決め方
//   same:  すべて同じ日付にする（date を使う）
//   month: 日にちはそのまま、年月だけ date の年月にする（その月に無い日は月末にそろえる）
export type CloneDateMode = "same" | "month";

function lastDay(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

// 複製した行の日付
export function clonedDate(orig: string, date: string, mode: CloneDateMode): string {
  if (mode === "same" || !/^\d{4}-\d{2}-\d{2}$/.test(orig)) return date;
  const ym = date.slice(0, 7);
  const day = Math.min(Number(orig.slice(8, 10)), lastDay(ym));
  return `${ym}-${String(day).padStart(2, "0")}`;
}

// rows を複製した新しい行（日付の古い順）。book は貼り付け先の帳簿（空＝月次）。
export function cloneRows(rows: TxRow[], opts: { date: string; mode: CloneDateMode; book: string }, now: Date = new Date()): TxRow[] {
  const ts = now.toISOString();
  return [...rows]
    .sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || "").localeCompare(b.created_at || ""))
    .map((r) => {
      const date = clonedDate(r.date, opts.date, opts.mode);
      return {
        ...r,
        uid: newUid(now),
        date,
        month: monthOfDate(date),
        book: opts.book,
        source: "form",
        transcribed_at: "",
        created_at: ts,
        updated_at: ts,
      };
    });
}
