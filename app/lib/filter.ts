// 一覧の絞り込み条件と適用。純粋ロジック。
import { amountOf, categoryOf, weekdayOf } from "@/app/lib/summary";
import { isTranscribed, type TxRow } from "@/app/lib/transactions";
import { splitList } from "@/app/lib/tags";

// 複数選択の値の約束（MultiSelectCombo と同じ）: 空配列 = すべて、[NONE_SELECTED] = なし、それ以外 = 選んだものだけ。
export const NONE_SELECTED = "__none__";

export type TxFilter = {
  from: string; // "YYYY-MM-DD"（空 = 下限なし）
  to: string;
  weekdays: number[]; // 0=日〜6=土。空 = すべて
  text: string; // 店名・メモ（空白区切りは AND）
  cats: string[];
  tags: string[]; // どれかのタグが付いた行（空 = 絞り込みなし）
  min: string; // 金額の下限（空 = なし）
  max: string;
  transcribed: "" | "no" | "yes"; // Numbers への転記（空 = すべて・no = 未転記・yes = 転記済み）
};

export const EMPTY_FILTER: TxFilter = { from: "", to: "", weekdays: [], text: "", cats: [], tags: [], min: "", max: "", transcribed: "" };

const num = (s: string): number | null => {
  const t = s.replace(/[,¥円\s]/g, "");
  if (t === "" || t === "-") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

// 指定中の条件の数。
export function activeCount(f: TxFilter): number {
  return [f.from || f.to, f.weekdays.length > 0, f.text.trim(), num(f.min) !== null || num(f.max) !== null, f.cats.length > 0, f.tags.length > 0, f.transcribed !== ""]
    .filter(Boolean).length;
}

export function textMatches(row: TxRow, text: string): boolean {
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${row.store} ${row.store_raw} ${row.memo} ${row.tags}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

// 費目以外の条件で絞る（費目の内訳は、費目で絞る前の行で数えたいので分ける）。
export function applyFilterExceptCats(rows: TxRow[], f: TxFilter): TxRow[] {
  const lo = num(f.min);
  const hi = num(f.max);
  const wd = new Set(f.weekdays);
  const none = f.tags.includes(NONE_SELECTED);
  const tagSet = new Set(f.tags);
  return rows.filter((r) => {
    if (none) return false;
    if (tagSet.size && !splitList(r.tags).some((t) => tagSet.has(t))) return false;
    if (f.transcribed && isTranscribed(r) !== (f.transcribed === "yes")) return false;
    if (f.from && (!r.date || r.date < f.from)) return false;
    if (f.to && (!r.date || r.date > f.to)) return false;
    if (wd.size && !wd.has(weekdayOf(r.date))) return false;
    const a = amountOf(r);
    if (lo !== null && a < lo) return false;
    if (hi !== null && a > hi) return false;
    return textMatches(r, f.text);
  });
}

export function applyCats(rows: TxRow[], cats: string[]): TxRow[] {
  if (cats.length === 0) return rows;
  if (cats.includes(NONE_SELECTED)) return [];
  const set = new Set(cats);
  return rows.filter((r) => set.has(categoryOf(r)));
}
