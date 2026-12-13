// 正本 `transactions` タブの純粋ロジック（HTTP・React は持ち込まない）。
// 列順・編集可否・uid採番・行⇔値変換のみ。確定スキーマ:
//   docs/tasks/multi-user-app/20261208_1100_spec.md（旧版の確定スキーマを踏襲）
// 列順を変えるときはシートの meta.schema_version を上げ、移行処理を用意すること。

//   仕様: docs/tasks/tx-schema-v2/（schema_version 2）・docs/tasks/store-tags/（3: 末尾に tags）
import { joinList, retag, splitList } from "@/app/lib/tags";

export const TRANSACTIONS_COLUMNS = [
  "uid", "date", "month", "book", "amount", "store", "store_raw", "memo",
  "category", "category_override", "source", "transcribed_at", "created_at", "updated_at", "tags",
] as const;

// schema_version 2 の列（tags が無い）。見出しがこれなら末尾に tags を足すだけで新しい形になる。
export const V2_COLUMNS = TRANSACTIONS_COLUMNS.filter((c) => c !== "tags");

// schema_version 1 の見出し（古い形のタブを見分けて退避するため）。
export const LEGACY_V1_MARKERS = ["sheet_name", "period", "ledger"] as const;

// 取引がどこから入ったか（source 列の値）。
export type TxSource = "numbers" | "input" | "form" | "csv";

export type TxColumn = (typeof TRANSACTIONS_COLUMNS)[number];

// 人が編集してよい列。それ以外は読み取り専用。
export const EDITABLE_COLUMNS: ReadonlySet<TxColumn> = new Set<TxColumn>([
  "date", "month", "book", "amount", "store", "memo", "category_override", "transcribed_at", "tags",
]);

export function isEditable(col: TxColumn): boolean {
  return EDITABLE_COLUMNS.has(col);
}

// シート1行を列名→値の辞書で表す（値は文字列。amount も保持時は文字列でよい）。
export type TxRow = Record<TxColumn, string>;

// 新しい行のID。例: web-20260614T1906-a3f9（形式に意味は持たせない。出自は source で見る）
export function newUid(now: Date = new Date()): string {
  const ts = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z").slice(0, 15);
  const rand = Math.random().toString(36).slice(2, 6);
  return `web-${ts}-${rand}`;
}

// Numbers に転記済みか。Numbers から取り込んだ行は元から Numbers にあるので転記済みとみなす。
export function isTranscribed(row: Pick<TxRow, "source" | "transcribed_at">): boolean {
  return row.source === "numbers" || (row.transcribed_at ?? "").trim() !== "";
}

// 実効費目: override が空でなければ override、無ければ category（辞書由来）。
export function effectiveCategory(row: Pick<TxRow, "category" | "category_override">): string {
  const ov = (row.category_override ?? "").trim();
  return ov || (row.category ?? "").trim();
}

// 2次元配列（ヘッダ込み）→ TxRow[]。列順は受け取ったヘッダに従う。
export function rowsFromValues(values: string[][]): TxRow[] {
  if (values.length === 0) return [];
  const header = values[0];
  return values.slice(1)
    .filter((r) => r.some((c) => (c ?? "").trim() !== ""))
    .map((r) => {
      const obj = {} as TxRow;
      for (const col of TRANSACTIONS_COLUMNS) {
        const i = header.indexOf(col);
        obj[col] = i >= 0 ? String(r[i] ?? "") : "";
      }
      return obj;
    });
}

// "YYYY-MM-DD" の年月 "YYYY-MM"（読めなければ ""）。
export function monthOfDate(date: string): string {
  return /^\d{4}-\d{2}/.test(date ?? "") ? date.slice(0, 7) : "";
}

// 行の計上月（どの月の家計に数えるか）。month が無ければ日付の年月。
export function rowMonth(row: Pick<TxRow, "month" | "date">): string {
  const m = (row.month ?? "").trim();
  return /^\d{4}-\d{2}$/.test(m) ? m : monthOfDate(row.date);
}

// 月次の行か（book が空）。特殊帳簿（里帰り・引越 など）は月の合計に入れない。
// schema_version 1 の既定値「月次」も月次として扱う。
export function isMonthly(row: Pick<TxRow, "book">): boolean {
  const b = (row.book ?? "").trim();
  return b === "" || b === "月次";
}

// TxRow → 確定列順の値配列（Sheets values.update 用）。
// amount は数値として書く（RAW でも数値セル＝右寄せ。シードの Python int 出力と一致させる）。
// 数値化できない値（空文字等）は文字列のまま渡す。
export function valuesFromRow(row: TxRow): (string | number)[] {
  return TRANSACTIONS_COLUMNS.map((col) => {
    const v = row[col] ?? "";
    if (col === "amount") {
      const n = Number(String(v).replace(/,/g, "").trim());
      return v !== "" && Number.isFinite(n) ? n : v;
    }
    return v;
  });
}

// 編集できる値（画面のフォーム）。
export type TxPatch = Partial<Pick<TxRow, "date" | "month" | "store" | "amount" | "category_override" | "memo" | "tags">>;

// 行に編集を当てる。
// - 日付を変えたら、計上月が旧日付の年月のままだったときだけ新しい日付の年月に追従させる
//   （人が計上月を変えていれば動かさない）。計上月を同時に指定したらそちらを使う。
// - 店名を変えたら、辞書の費目（category）を引き直す（resolve が渡されたとき）。
//   タグも、元の店の既定タグを外して新しい店の既定タグを足す（tagsOf が渡され、tags を同時に指定していないとき）。
// - updated_at を更新する。
export function applyPatch(
  row: TxRow, patch: TxPatch, now: Date = new Date(), resolve?: (store: string) => string,
  tagsOf?: (store: string) => string[],
): TxRow {
  const next: TxRow = { ...row, ...patch, updated_at: now.toISOString() };
  if (patch.date !== undefined && patch.date !== row.date && patch.month === undefined) {
    if (!row.month || row.month === monthOfDate(row.date)) next.month = monthOfDate(patch.date);
  }
  if (patch.store !== undefined && patch.store !== row.store && resolve) next.category = resolve(patch.store);
  if (patch.store !== undefined && patch.store !== row.store && tagsOf && patch.tags === undefined) {
    next.tags = retag(row.tags, tagsOf(row.store), tagsOf(patch.store));
  }
  if (patch.tags !== undefined) next.tags = joinList(splitList(patch.tags));
  if (patch.amount !== undefined) next.amount = String(patch.amount).replace(/[,¥円\s]/g, "");
  return next;
}

// 値の配列（ヘッダ込み）から、uid → シート上の行番号（1始まり）を引く。
export function rowNumberOf(values: string[][], uid: string): number {
  const col = (values[0] ?? []).indexOf("uid");
  if (col < 0) return -1;
  for (let i = 1; i < values.length; i++) if (String(values[i]?.[col] ?? "") === uid) return i + 1;
  return -1;
}

// 辞書で付け直す（保存済みの取引に、いまの辞書を当て直す）。変わる行だけを返す。
// - 店名: canonical が渡されていれば、聞き取り名に当たる店名を辞書の店名に直す（元の店名は store_raw が空なら残す）。
// - 費目: 辞書の値（category 列）を引き直す。辞書で決まらない店（""）はそのまま。手で直した費目（category_override）は触らない。
// - タグ: 店名を直した行は元の店の既定のタグを外して新しい店の既定のタグを足す。それ以外は空の行にだけ、店の既定のタグを入れる（人が付けたタグは触らない）。
export function reapplyDictionary(
  rows: TxRow[], resolve: (store: string) => string, tagsOf: (store: string) => string[], now: Date = new Date(),
  canonical?: (store: string) => string | undefined,
): { rows: TxRow[]; renamed: number; categories: number; tagged: number } {
  const out: TxRow[] = [];
  let renamed = 0;
  let categories = 0;
  let tagged = 0;
  const ts = now.toISOString();
  for (const r of rows) {
    const old = r.store.trim();
    if (!old) continue;
    const to = canonical?.(old);
    const store = to ?? old;
    const cat = resolve(store);
    const tags = to
      ? retag(r.tags, tagsOf(old), tagsOf(store))
      : r.tags.trim() ? r.tags : joinList(tagsOf(store));
    const catChanged = cat !== "" && cat !== r.category;
    const tagChanged = tags !== r.tags;
    if (!to && !catChanged && !tagChanged) continue;
    if (to) renamed++;
    if (catChanged) categories++;
    if (tagChanged) tagged++;
    out.push({
      ...r,
      ...(to ? { store, store_raw: r.store_raw.trim() || old } : {}),
      ...(catChanged ? { category: cat } : {}),
      ...(tagChanged ? { tags } : {}),
      updated_at: ts,
    });
  }
  return { rows: out, renamed, categories, tagged };
}

// 辞書に無い店名 from を、店名 to に直した行（from と同じ店名の行だけ）。元の店名は store_raw が空なら残す。
// 費目は辞書から引き直し、タグは元の店の既定のタグを新しい店の既定のタグに入れ替える。
export function renameStore(
  rows: TxRow[], from: string, to: string, resolve: (store: string) => string, tagsOf: (store: string) => string[],
  now: Date = new Date(),
): TxRow[] {
  const f = from.trim();
  const t = to.trim();
  if (!f || !t) return [];
  const ts = now.toISOString();
  return rows
    .filter((r) => r.store.trim() === f)
    .map((r) => ({
      ...r,
      store: t,
      store_raw: r.store_raw.trim() || f,
      category: f === t ? (resolve(t) || r.category) : resolve(t),
      tags: f === t ? r.tags : retag(r.tags, tagsOf(f), tagsOf(t)),
      updated_at: ts,
    }));
}
