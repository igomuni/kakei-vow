// 利用者の家計簿シート（ブック）の構成と、行⇔辞書の変換（純粋ロジック。HTTP・React は持ち込まない）。
// 実際の Drive / Sheets 呼び出しは app/_client/ が担う。

import type { Dict, DictSet, LedgerInfo } from "@/app/lib/dict";
import type { ParsedRow } from "@/app/lib/parse";
import { splitList } from "@/app/lib/tags";
import { TRANSACTIONS_COLUMNS, monthOfDate, newUid, type TxRow } from "@/app/lib/transactions";

// ブックの識別（Drive の appProperties）。名前を変えても見つけられるようにする。
export const BOOK_APP_PROPERTY = { key: "kakeivo", value: "book" } as const;
export const BOOK_DEFAULT_NAME = "kakei-vow 家計簿";

// シート構成のバージョン。列やタブを変えたら上げ、移行処理を用意する。
export const SCHEMA_VERSION = 3;

// タブ名と見出し行。先頭が transactions（新規作成時の最初のシート）。
export const BOOK_TABS = {
  transactions: [...TRANSACTIONS_COLUMNS],
  stores: ["store", "category", "tags", "aliases"],
  category_rules: ["keyword", "category"],
  ledgers: ["id", "name", "voice_book", "inherit_shared"],
  meta: ["key", "value"],
} as const;

export type BookTab = keyof typeof BOOK_TABS;
export const BOOK_TAB_NAMES = Object.keys(BOOK_TABS) as BookTab[];

// 新規ブックに書き込む初期値（見出し＋初期行）。
export function initialTabValues(base: Dict, now: Date = new Date()): Record<BookTab, string[][]> {
  const header = (t: BookTab) => [...BOOK_TABS[t]] as string[];
  return {
    transactions: [header("transactions")],
    stores: [header("stores")],
    category_rules: [header("category_rules")],
    ledgers: [
      header("ledgers"),
      ...base.ledgers.map((l) => [l.id, l.name, l.voice_book, String(l.inherit_shared)]),
    ],
    meta: [
      header("meta"),
      ["schema_version", String(SCHEMA_VERSION)],
      ["default_ledger", base.default_ledger],
      ["created_at", now.toISOString()],
    ],
  };
}

// 見出し付きの2次元配列 → 列名をキーにした行の配列（空行は除く）。
export function recordsFromValues(values: string[][]): Record<string, string>[] {
  if (values.length === 0) return [];
  const header = values[0].map((h) => String(h ?? "").trim());
  return values
    .slice(1)
    .filter((r) => r.some((c) => String(c ?? "").trim() !== ""))
    .map((r) => {
      const o: Record<string, string> = {};
      header.forEach((h, i) => (o[h] = String(r[i] ?? "").trim()));
      return o;
    });
}

// ブックの辞書タブ → 各自の辞書（既定辞書に重ねる分）。
export function userDictFromTabs(tabs: Partial<Record<BookTab, string[][]>>): Partial<Dict> {
  const shared: DictSet = { stores: {}, tags: {}, aliases: {}, rules: [] };
  for (const r of recordsFromValues(tabs.stores ?? [])) {
    if (!r.store) continue;
    if (r.category) shared.stores[r.store] = r.category;
    const tags = splitList(r.tags);
    if (tags.length) shared.tags[r.store] = tags;
    for (const a of splitList(r.aliases)) if (a !== r.store) shared.aliases[a] = r.store;
  }
  for (const r of recordsFromValues(tabs.category_rules ?? [])) if (r.keyword && r.category) shared.rules.push([r.keyword, r.category]);

  const ledgers: LedgerInfo[] = recordsFromValues(tabs.ledgers ?? [])
    .filter((r) => r.id)
    .map((r) => ({
      id: r.id,
      name: r.name || r.id,
      voice_book: r.voice_book || "月次",
      inherit_shared: r.inherit_shared.toLowerCase() !== "false",
    }));

  const meta: Record<string, string> = {};
  for (const r of recordsFromValues(tabs.meta ?? [])) if (r.key) meta[r.key] = r.value;

  return {
    shared,
    ...(ledgers.length ? { ledgers } : {}),
    ...(meta.default_ledger ? { default_ledger: meta.default_ledger } : {}),
  };
}

// 解析結果 → transactions の1行。tags は店の既定のタグ（「、」区切り）。
export function txRowFromParsed(p: ParsedRow, now: Date = new Date(), tags = ""): TxRow {
  const ts = now.toISOString();
  return {
    uid: newUid(now),
    date: p.date,
    month: monthOfDate(p.date),
    book: p.book === "月次" ? "" : p.book,
    amount: String(p.amount),
    store: p.store,
    store_raw: p.store_raw,
    memo: "",
    category: p.category,
    category_override: "",
    source: "input",
    transcribed_at: "",
    created_at: ts,
    updated_at: ts,
    tags,
  };
}

// 日付が言われなかった行は、同じ入力の直前の行の日付を使う（先頭なら fallback＝今日など）。
// 音声で「今日 A 100円 B 200円」と言ったとき、B にも今日を付けるため。
export function fillMissingDates(rows: TxRow[], fallback: string): TxRow[] {
  let last = fallback;
  return rows.map((r) => {
    if (r.date) {
      last = r.date;
      return r;
    }
    return { ...r, date: last, month: monthOfDate(last) };
  });
}
