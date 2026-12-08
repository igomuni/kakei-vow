// 音声テキストの解析（旧版 kakei-vo の parse.ts を移植。辞書は引数で受け取る純粋関数）。
// 『円』をレコード区切り兼・金額アンカーに使い、店名の表記ゆれを正規化、費目を付与する。
import type { Dict, LedgerInfo } from "@/app/lib/dict";

export type ParsedRow = {
  ledger: string;
  date: string;
  store: string;
  store_raw: string;
  amount: number;
  category: string;
  book: string;
  needs_review: boolean;
};

const Z2H: Record<string, string> = {
  "０": "0", "１": "1", "２": "2", "３": "3", "４": "4",
  "５": "5", "６": "6", "７": "7", "８": "8", "９": "9", "　": " ",
};
function toHalf(s: string): string {
  return s.replace(/[０-９　]/g, (c) => Z2H[c] ?? c);
}

// 日付パターン（上から優先）
const DATE_PATTERNS: RegExp[] = [
  /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/,
  /(\d{1,2})\s*月\s*(\d{1,2})\s*日/,
  /(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})/,
  /(\d{1,2})[/\-.](\d{1,2})/,
  /(\d{1,2})\s*日/,
];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function todayStr(): string {
  const t = new Date();
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

function parseDate(data: Dict, text: string): { date: string; rest: string } {
  const y0 = data.voice.default_year ?? new Date().getFullYear();
  const m0 = data.voice.default_month ?? new Date().getMonth() + 1;
  for (const pat of DATE_PATTERNS) {
    const m = text.match(pat);
    if (!m) continue;
    const g = m.slice(1).map(Number);
    let y: number, mo: number, d: number;
    if (g.length === 3) [y, mo, d] = g;
    else if (g.length === 2) {
      [y, mo, d] = [y0, g[0], g[1]];
      // 年を言わなかったときは、未来の日付にしない（1月に「12月28日」と言ったら去年の12月）。
      if (data.voice.default_year == null && `${y}-${pad(mo)}-${pad(d)}` > todayStr()) y -= 1;
    }
    else [y, mo, d] = [y0, m0, g[0]];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return { date: "", rest: text };
    const start = m.index ?? 0;
    const rest = (text.slice(0, start) + " " + text.slice(start + m[0].length)).trim();
    return { date: `${y}-${pad(mo)}-${pad(d)}`, rest };
  }
  return { date: "", rest: text };
}

// 辞書解決（共有＋家計簿上書き、inherit_shared対応）
function ledgerOf(data: Dict, id: string): LedgerInfo | undefined {
  return data.ledgers.find((l) => l.id === id);
}

function aliasMap(data: Dict, ledger: string): Record<string, string> {
  const info = ledgerOf(data, ledger);
  const inherit = info ? info.inherit_shared : true;
  const own = data.byLedger[ledger]?.aliases ?? {};
  return inherit ? { ...data.shared.aliases, ...own } : { ...own };
}

// 店名正規化（解析パスと再正規化APIで共有する単一規則）:
//   空白除去 → 先頭末尾の句読点/区切り([　 空白 、 , 。 ． .])除去。alias はまだ当てない。
const STORE_TRIM = /^[　 、,。．.]+|[　 、,。．.]+$/g;
export function normalizeStoreRaw(rest: string): string {
  return rest.replace(/\s+/g, "").replace(STORE_TRIM, "");
}

// 店名を正規化し、表記ゆれ alias を解決して正規名へ寄せる（exact一致）。
// 音声/Web入力の解析、および既存 store の再正規化（source=web の一括更新）で共通利用する。
export function normalizeStore(data: Dict, value: string, ledger: string): string {
  const s = normalizeStoreRaw(value);
  return aliasMap(data, ledger)[s] ?? s;
}

function makeResolver(data: Dict, ledger: string): (store: string) => string {
  const info = ledgerOf(data, ledger);
  const inherit = info ? info.inherit_shared : true;
  const own = data.byLedger[ledger] ?? {};
  const ledgerStores = own.stores ?? {};
  const sharedStores: Record<string, string> = inherit ? data.shared.stores : {};
  const rules: [string, string][] = [
    ...(own.rules ?? []),
    ...(inherit ? data.shared.rules : []),
  ];
  return (store: string): string => {
    if (store in ledgerStores) return ledgerStores[store];
    if (store in sharedStores) return sharedStores[store];
    for (const [kw, cat] of rules) if (store.includes(kw)) return cat;
    return "";
  };
}

// 『円』でレコード分割。末尾数字=金額。
function splitRecords(text: string, delim: string): { head: string; amount: number }[] {
  const norm = toHalf(text);
  const out: { head: string; amount: number }[] = [];
  for (const part of norm.split(delim)) {
    const p = part.trim();
    if (!p) continue;
    const m = p.match(/([0-9][0-9,]*)\s*$/);
    if (!m) continue;
    const amount = parseInt(m[1].replace(/,/g, ""), 10);
    const head = p.slice(0, m.index).trim();
    out.push({ head, amount });
  }
  return out;
}

// 店名（正規化済み）→ 費目。辞書に無ければ ""。編集画面で店名を直したときにも使う。
export function categorize(data: Dict, store: string, ledger: string): string {
  return makeResolver(data, ledger)(store);
}

export function parseText(data: Dict, text: string, ledger: string): ParsedRow[] {
  const info = ledgerOf(data, ledger);
  const book = info?.voice_book ?? "月次";
  const delim = data.voice.record_delimiter || "円";
  const aliases = aliasMap(data, ledger);
  const resolve = makeResolver(data, ledger);

  const rows: ParsedRow[] = [];
  let lastStoreRaw = ""; // 店名が省略されたレコードは直前の店名を引き継ぐ（日付は引き継がない）
  for (const { head, amount } of splitRecords(text, delim)) {
    const { date, rest } = parseDate(data, head);
    let store_raw = normalizeStoreRaw(rest); // 空白・末尾句点等を除去（alias前の原形）
    if (store_raw) {
      lastStoreRaw = store_raw; // 新しい店名を記憶
    } else {
      store_raw = lastStoreRaw; // 空なら直前を引き継ぐ（先頭で空なら空のまま）
    }
    const store = aliases[store_raw] ?? store_raw;
    const category = resolve(store);
    rows.push({
      ledger, date, store, store_raw, amount, category, book,
      needs_review: !(store && date && category),
    });
  }
  return rows;
}

// 「今日」「昨日」「おととい」を日付に置き換える（解析の前処理）。
export function expandRelativeDays(text: string, now: Date = new Date()): string {
  const fmt = (d: Date) => `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  const ago = (n: number) => fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
  return text.replace(/一昨日|おととい/g, ago(2)).replace(/昨日|きのう/g, ago(1)).replace(/今日|きょう/g, ago(0));
}
