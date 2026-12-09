// CSV 取り込み（純粋ロジック。HTTP・React は持ち込まない）。
// 取引・店名辞書・費目ルール（と以前の表記ゆれ）の CSV を見出しで判定し、ブックの各タブに書く行へ変換する。

import { BOOK_TABS } from "@/app/lib/book";
import { dictRowsFromValues, storeRowsFromAliasValues, type DictRow } from "@/app/lib/dict-tabs";
import { joinList } from "@/app/lib/tags";
import { TRANSACTIONS_COLUMNS, isMonthly, monthOfDate, rowMonth, type TxRow } from "@/app/lib/transactions";

// 最小 CSV パーサ（ダブルクォート・改行入りセル・BOM 対応）
export function parseCSV(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQ = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQ) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export type ImportKind = "transactions" | "stores" | "aliases" | "category_rules";

// 見出しから種類を判定する。判定できなければ null。
// aliases（alias, canonical）は以前の表記ゆれの形。取り込むと店名辞書の聞き取り名になる。
export function detectKind(header: string[]): ImportKind | null {
  const h = new Set(header.map((s) => s.trim()));
  if (h.has("date") && h.has("amount") && h.has("store")) return "transactions";
  if (h.has("alias") && h.has("canonical")) return "aliases";
  if (h.has("keyword") && h.has("category")) return "category_rules";
  if (h.has("store") && (h.has("category") || h.has("tags") || h.has("aliases"))) return "stores";
  return null;
}

// 店名辞書・表記ゆれの CSV → 店名辞書に重ねる行。
export function storeRowsFromCSV(kind: "stores" | "aliases", values: string[][]): DictRow[] {
  return kind === "aliases" ? storeRowsFromAliasValues(values) : dictRowsFromValues("stores", values);
}

// 金額の文字列 → 整数（円）。"JP¥1,234" "-1,234" "¥500" などを許す。数値でなければ NaN。
export function parseAmount(v: string): number {
  const s = v.replace(/JP¥|¥|円|,|\s/g, "");
  if (!/^-?\d+$/.test(s)) return NaN;
  return parseInt(s, 10);
}

// 32bit FNV-1a（uid が無い行に、内容から決まる uid を付けるため）。
function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export type TxImport = {
  rows: TxRow[];
  invalid: number; // 日付か金額が読めず除いた行
};

// 取引 CSV → TxRow[]。uid が無い行は内容（＋同一内容の出現順）から uid を作るので、
// 同じ CSV を2回取り込んでも重複しない。費目が空なら resolve（店名→辞書の費目）で、
// タグが空なら tagsOf（店名→既定のタグ）で付ける。
// 古い形（schema_version 1）の CSV も読む: sheet_name が `YYYY/MM` なら計上月、それ以外の名前なら帳簿。
export function txRowsFromCSV(
  values: string[][], now: Date = new Date(), resolve?: (store: string) => string,
  tagsOf?: (store: string) => string[],
): TxImport {
  const header = values[0].map((s) => s.trim());
  const idx = (c: string) => header.indexOf(c);
  const seen = new Map<string, number>();
  const ts = now.toISOString();
  const rows: TxRow[] = [];
  let invalid = 0;
  for (const r of values.slice(1)) {
    const get = (c: string) => (idx(c) >= 0 ? String(r[idx(c)] ?? "").trim() : "");
    const date = get("date").replace(/\//g, "-");
    const amount = parseAmount(get("amount"));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(amount)) {
      invalid++;
      continue;
    }
    const row = {} as TxRow;
    for (const c of TRANSACTIONS_COLUMNS) row[c] = get(c);
    row.date = date;
    row.amount = String(amount);
    const sheet = get("sheet_name");
    const sm = /^(\d{4})\/(\d{1,2})$/.exec(sheet);
    if (!/^\d{4}-\d{2}$/.test(row.month)) {
      row.month = sm ? `${sm[1]}-${sm[2].padStart(2, "0")}` : /^\d{4}-\d{2}$/.test(get("period")) ? get("period") : monthOfDate(date);
    }
    if (isMonthly(row)) row.book = sheet && !sm ? sheet : "";
    if (!row.category && resolve) row.category = resolve(row.store);
    if (!row.tags && tagsOf) row.tags = joinList(tagsOf(row.store));
    row.source ||= "csv";
    row.created_at ||= ts;
    row.updated_at ||= ts;
    if (!row.uid) {
      const key = [date, row.store, amount, row.memo, row.book].join("|");
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      row.uid = `imp-${fnv1a(`${key}#${n}`)}`;
    }
    rows.push(row);
  }
  return { rows, invalid };
}

// 費目ルールの CSV → タブの列順の値配列（必須列が空の行は除く）。
export function dictRowsFromCSV(kind: "category_rules", values: string[][]): string[][] {
  const header = values[0].map((s) => s.trim());
  const cols = [...BOOK_TABS[kind]] as string[];
  return values
    .slice(1)
    .map((r) => cols.map((c) => String(r[header.indexOf(c)] ?? "").trim()))
    .filter((r) => r.every((v) => v !== ""));
}

// 既存の値と重複しない行だけ残す（keyOf で比較）。
export function withoutExisting<T>(rows: T[], existing: Set<string>, keyOf: (r: T) => string): T[] {
  const seen = new Set(existing);
  return rows.filter((r) => {
    const k = keyOf(r);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// 検算用: 年別の件数と合計（月次の行だけ・計上月の年で数える）。
export function yearlyTotals(rows: Pick<TxRow, "date" | "month" | "book" | "amount">[]): { year: string; count: number; total: number }[] {
  const m = new Map<string, { count: number; total: number }>();
  for (const r of rows) {
    if (!isMonthly(r)) continue;
    const y = rowMonth(r).slice(0, 4);
    const e = m.get(y) ?? { count: 0, total: 0 };
    e.count++;
    e.total += Number(r.amount) || 0;
    m.set(y, e);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([year, e]) => ({ year, ...e }));
}
