// 正本 `transactions` タブの純粋ロジック（HTTP・React は持ち込まない）。
// 列順・編集可否・uid採番・行⇔値変換のみ。確定スキーマ:
//   docs/tasks/multi-user-app/20261208_1100_spec.md（旧版の確定スキーマを踏襲）
// 列順を変えるときはシートの meta.schema_version を上げ、移行処理を用意すること。

export const TRANSACTIONS_COLUMNS = [
  "uid", "ledger", "date", "store", "store_raw", "amount",
  "category", "category_override", "book", "period", "memo",
  "sheet_name", "source", "created_at", "updated_at",
] as const;

export type TxColumn = (typeof TRANSACTIONS_COLUMNS)[number];

// 人が編集してよい列（schema-final §4 ＋ sheet_name=出自シート名・後から整理可）。
// それ以外は読み取り専用。
export const EDITABLE_COLUMNS: ReadonlySet<TxColumn> = new Set<TxColumn>([
  "date", "store", "amount", "category_override", "book", "period", "memo", "sheet_name",
]);

export function isEditable(col: TxColumn): boolean {
  return EDITABLE_COLUMNS.has(col);
}

// シート1行を列名→値の辞書で表す（値は文字列。amount も保持時は文字列でよい）。
export type TxRow = Record<TxColumn, string>;

// Web 追加行の安定ID。例: web-20260614T1906-a3f9
export function newUid(now: Date = new Date()): string {
  const ts = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z").slice(0, 15);
  const rand = Math.random().toString(36).slice(2, 6);
  return `web-${ts}-${rand}`;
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

// 空 sheet_name の表示ラベル（/sheet のコンボボックス・束ね用）。
export const UNSET_SHEET_LABEL = "（シート未設定）";

// sheet_name の表示ラベル。空なら未設定ラベル。
export function sheetUnitLabel(row: Pick<TxRow, "sheet_name">): string {
  return (row.sheet_name ?? "").trim() || UNSET_SHEET_LABEL;
}

// sheet_name の並び替え（自然順）。
// 月次 `YYYY/MM` は年→月の数値比較（`2020/01` < `2020/10`）。
// 月次以外（特殊帳簿名・取り込みTS 等）は文字列比較で後ろへ、空（未設定）は最後。
const MONTHLY_RE = /^(\d{4})\/(\d{1,2})$/;

export function compareSheetName(a: string, b: string): number {
  const sa = (a ?? "").trim();
  const sb = (b ?? "").trim();
  if (sa === sb) return 0;
  if (sa === "") return 1; // 空（未設定）は末尾
  if (sb === "") return -1;
  const ma = MONTHLY_RE.exec(sa);
  const mb = MONTHLY_RE.exec(sb);
  if (ma && mb) {
    const ya = Number(ma[1]), yb = Number(mb[1]);
    if (ya !== yb) return ya - yb;
    return Number(ma[2]) - Number(mb[2]);
  }
  if (ma) return -1; // 月次を特殊帳簿より前に
  if (mb) return 1;
  return sa.localeCompare(sb);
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
export type TxPatch = Partial<Pick<TxRow, "date" | "store" | "amount" | "category_override" | "memo">>;

// 行に編集を当てる。
// - 日付を変えたら、period / sheet_name が旧日付から作られた値だったときだけ追従させる。
// - 店名を変えたら、辞書の費目（category）を引き直す（resolve が渡されたとき）。
// - updated_at を更新する。
export function applyPatch(
  row: TxRow, patch: TxPatch, now: Date = new Date(), resolve?: (store: string) => string,
): TxRow {
  const next: TxRow = { ...row, ...patch, updated_at: now.toISOString() };
  if (patch.date !== undefined && patch.date !== row.date) {
    const [oy, om] = row.date.split("-");
    const [ny, nm] = patch.date.split("-");
    const derived = !!(ny && nm);
    if (!row.period || row.period === `${oy}-${om}`) next.period = derived ? `${ny}-${nm}` : "";
    if (!row.sheet_name || row.sheet_name === `${oy}/${om}`) next.sheet_name = derived ? `${ny}/${nm}` : "";
  }
  if (patch.store !== undefined && patch.store !== row.store && resolve) next.category = resolve(patch.store);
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
