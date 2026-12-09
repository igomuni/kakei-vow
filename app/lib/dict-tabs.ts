// 辞書タブ（店名辞書・費目ルール）の定義と行の扱い。純粋ロジック。
// 店名辞書は 1 店 1 行: 店名・費目・既定のタグ・聞き取り名（音声で崩れた名前。「、」区切り）。
// 以前の「表記ゆれ」タブ（alias → canonical）は、店名辞書の聞き取り名の列にまとめた（docs/tasks/store-tags/）。
import { joinList, splitList } from "@/app/lib/tags";

export const DICT_TABS = {
  stores: {
    label: "店名辞書",
    cols: ["store", "category", "tags", "aliases"],
    heads: ["店名", "費目", "タグ", "聞き取り名"],
    help: "店名ごとの費目と、いつも付けるタグ。聞き取り名（音声で崩れた名前）はこの店名に直します。",
  },
  category_rules: {
    label: "費目ルール",
    cols: ["keyword", "category"],
    heads: ["キーワード", "費目"],
    help: "店名辞書に無い店で、店名にこの言葉が入っていれば、この費目にします（いちばん長く当たった言葉が優先）。",
  },
} as const;

export type DictTab = keyof typeof DICT_TABS;
export const DICT_TAB_NAMES = Object.keys(DICT_TABS) as DictTab[];

// 辞書タブの 1 行。key=店名/キーワード、value=費目。tags・aliases は店名辞書だけ（「、」区切りの文字列）。
export type DictRow = { key: string; value: string; tags?: string; aliases?: string };

const FIELDS = ["key", "value", "tags", "aliases"] as const;

const headOf = (values: string[][]) => (values[0] ?? []).map((h) => String(h ?? "").trim());

// 見出し込みの値 → 行（見出しの列名で読む。空行・キーなしは除く）。
export function dictRowsFromValues(tab: DictTab, values: string[][]): DictRow[] {
  if (!values.length) return [];
  const cols = DICT_TABS[tab].cols as readonly string[];
  const head = headOf(values);
  const idx = cols.map((c) => head.indexOf(c));
  if (idx[0] < 0) return [];
  return values.slice(1)
    .map((r) => {
      const row: DictRow = { key: "", value: "" };
      cols.forEach((_, i) => {
        if (idx[i] >= 0) row[FIELDS[i]] = String(r[idx[i]] ?? "").trim();
      });
      return row;
    })
    .filter((r) => r.key);
}

// 行 → 見出し込みの値（新しい見出しの並びで）。
export function valuesFromDictRows(tab: DictTab, rows: DictRow[]): string[][] {
  const cols = DICT_TABS[tab].cols as readonly string[];
  return [[...cols], ...rows.map((r) => cols.map((_, i) => r[FIELDS[i]] ?? ""))];
}

// 行 → シートに書く 1 行（見出しの並びに合わせる。知らない列は空のまま）。
export function dictRowValues(tab: DictTab, header: string[], row: DictRow): string[] {
  const cols = DICT_TABS[tab].cols as readonly string[];
  const width = Math.max(header.length, cols.length);
  const out = new Array<string>(width).fill("");
  cols.forEach((c, i) => {
    const at = header.indexOf(c);
    out[at >= 0 ? at : i] = row[FIELDS[i]] ?? "";
  });
  return out;
}

// キーの行番号（1 始まり・見出しが 1 行目）。無ければ -1。
export function dictRowNumber(tab: DictTab, values: string[][], key: string): number {
  const kc = DICT_TABS[tab].cols[0];
  const ki = headOf(values).indexOf(kc);
  if (ki < 0) return -1;
  for (let i = 1; i < values.length; i++) if (String(values[i]?.[ki] ?? "").trim() === key) return i + 1;
  return -1;
}

// 見出しに足りない列を末尾に足した見出し（足りていればそのまま）。
export function completeHeader(tab: DictTab, header: string[]): string[] {
  const h = header.map((x) => String(x ?? "").trim());
  for (const c of DICT_TABS[tab].cols) if (!h.includes(c)) h.push(c);
  return h;
}

// 聞き取り名 alias を店名 canonical の行に付ける。ほかの店の行に同じ聞き取り名があれば外す。
// canonical の行が無ければ（費目なしで）作る。変わった行だけを返す。
export function attachAlias(rows: DictRow[], alias: string, canonical: string): DictRow[] {
  const a = alias.trim();
  const c = canonical.trim();
  if (!a || !c || a === c) return [];
  const changed: DictRow[] = [];
  for (const r of rows) {
    if (r.key === c) continue;
    const list = splitList(r.aliases);
    if (list.includes(a)) changed.push({ ...r, aliases: joinList(list.filter((x) => x !== a)) });
  }
  const target = rows.find((r) => r.key === c) ?? { key: c, value: "", tags: "", aliases: "" };
  const list = splitList(target.aliases);
  if (!list.includes(a)) changed.push({ ...target, aliases: joinList([...list, a]) });
  return changed;
}

export type StoreMerge = { rows: DictRow[]; added: number; filled: number; kept: number };

// 店名辞書に取り込む行を重ねる。
// - 無い店は足す。
// - ある店は、費目が空なら入れる（費目が違えば今の費目を残して kept に数える）。タグと聞き取り名は足し合わせる。
// - 聞き取り名は 1 つの店にだけ付くよう、ほかの店からは外す。
export function mergeStoreRows(current: DictRow[], incoming: DictRow[]): StoreMerge {
  const rows = current.map((r) => ({ ...r }));
  const byKey = new Map(rows.map((r) => [r.key, r]));
  let added = 0;
  let filled = 0;
  let kept = 0;
  for (const inc of incoming) {
    const key = inc.key.trim();
    if (!key) continue;
    let cur = byKey.get(key);
    if (!cur) {
      cur = { key, value: inc.value.trim(), tags: joinList(splitList(inc.tags)), aliases: "" };
      rows.push(cur);
      byKey.set(key, cur);
      added++;
    } else {
      const before = JSON.stringify(cur);
      const v = inc.value.trim();
      if (v && !cur.value) cur.value = v;
      else if (v && cur.value !== v) kept++;
      cur.tags = joinList([...splitList(cur.tags), ...splitList(inc.tags)]);
      if (JSON.stringify(cur) !== before) filled++;
    }
    for (const a of splitList(inc.aliases)) {
      for (const ch of attachAlias(rows, a, key)) {
        const r = byKey.get(ch.key);
        if (r) Object.assign(r, ch);
      }
    }
  }
  return { rows, added, filled, kept };
}

// 以前の「表記ゆれ」タブ（alias, canonical）の値 → 店名辞書に重ねる行。
export function storeRowsFromAliasValues(values: string[][]): DictRow[] {
  const head = headOf(values);
  const ai = head.indexOf("alias");
  const ci = head.indexOf("canonical");
  if (ai < 0 || ci < 0) return [];
  return values.slice(1)
    .map((r) => ({ key: String(r[ci] ?? "").trim(), value: "", aliases: String(r[ai] ?? "").trim() }))
    .filter((r) => r.key && r.aliases);
}

// 店名辞書の値（見出し込み）に行を重ねた、書き戻す値。見出しに無い列は足し、知らない列はそのまま残す。
export function mergedStoreValues(values: string[][], incoming: DictRow[]): { values: string[][] } & Omit<StoreMerge, "rows"> {
  const header = completeHeader("stores", values.length ? headOf(values) : []);
  const current = dictRowsFromValues("stores", [header, ...values.slice(1)]);
  const m = mergeStoreRows(current, incoming);
  // 元の行（知らない列も）を残しつつ、店名辞書の列だけ書き換える
  const origByKey = new Map<string, string[]>();
  const ki = header.indexOf("store");
  for (const r of values.slice(1)) {
    const k = String(r[ki] ?? "").trim();
    if (k && !origByKey.has(k)) origByKey.set(k, r.map((c) => String(c ?? "")));
  }
  const out = [header, ...m.rows.map((r) => {
    const base = dictRowValues("stores", header, r);
    const orig = origByKey.get(r.key);
    if (orig) orig.forEach((c, i) => {
      if (!(DICT_TABS.stores.cols as readonly string[]).includes(header[i] ?? "")) base[i] = c;
    });
    return base;
  })];
  return { values: out, added: m.added, filled: m.filled, kept: m.kept };
}
