// 辞書タブ（店名・表記ゆれ・費目ルール）の定義と行の扱い。純粋ロジック。
// 各タブは 2 列で、1 列目がキー（店名・表記ゆれ・キーワード）。

export const DICT_TABS = {
  stores: { label: "店名辞書", cols: ["store", "category"], heads: ["店名", "費目"], help: "店名がこのとおりなら、この費目にします（いちばん優先）。" },
  aliases: { label: "表記ゆれ", cols: ["alias", "canonical"], heads: ["聞き取った名前", "正しい店名"], help: "音声で崩れた店名を、正しい店名に直します。" },
  category_rules: { label: "費目ルール", cols: ["keyword", "category"], heads: ["キーワード", "費目"], help: "店名にこの言葉が入っていれば、この費目にします（上から順に判定）。" },
} as const;

export type DictTab = keyof typeof DICT_TABS;
export const DICT_TAB_NAMES = Object.keys(DICT_TABS) as DictTab[];

// 辞書タブの 1 行（キーと値）。
export type DictRow = { key: string; value: string };

// 見出し込みの値 → 行（見出しの列名で読む。空行・キーなしは除く）。
export function dictRowsFromValues(tab: DictTab, values: string[][]): DictRow[] {
  if (!values.length) return [];
  const [kc, vc] = DICT_TABS[tab].cols;
  const head = values[0].map((h) => String(h ?? "").trim());
  const ki = head.indexOf(kc);
  const vi = head.indexOf(vc);
  if (ki < 0 || vi < 0) return [];
  return values.slice(1)
    .map((r) => ({ key: String(r[ki] ?? "").trim(), value: String(r[vi] ?? "").trim() }))
    .filter((r) => r.key);
}

// 行 → 見出し込みの値（新しい見出しの並びで）。
export function valuesFromDictRows(tab: DictTab, rows: DictRow[]): string[][] {
  return [[...DICT_TABS[tab].cols], ...rows.map((r) => [r.key, r.value])];
}

// 行 → シートに書く 1 行（見出しの並びに合わせる）。
export function dictRowValues(tab: DictTab, header: string[], row: DictRow): string[] {
  const [kc, vc] = DICT_TABS[tab].cols;
  const width = Math.max(header.length, 2);
  const out = new Array<string>(width).fill("");
  const ki = header.indexOf(kc);
  const vi = header.indexOf(vc);
  out[ki >= 0 ? ki : 0] = row.key;
  out[vi >= 0 ? vi : 1] = row.value;
  return out;
}

// キーの行番号（1 始まり・見出しが 1 行目）。無ければ -1。
export function dictRowNumber(tab: DictTab, values: string[][], key: string): number {
  const kc = DICT_TABS[tab].cols[0];
  const ki = (values[0] ?? []).map((h) => String(h ?? "").trim()).indexOf(kc);
  if (ki < 0) return -1;
  for (let i = 1; i < values.length; i++) if (String(values[i]?.[ki] ?? "").trim() === key) return i + 1;
  return -1;
}
