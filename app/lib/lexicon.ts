// 店名の照合と費目の推定（純粋ロジック。HTTP・React は持ち込まない）。
// 仕様: docs/tasks/store-lexicon/20261209_0050_spec.md
//
// - 店名: 聞き取り名（店名辞書の聞き取り名の列・完全一致）→ 既知の店名（完全一致）→ ゆるい一致（かな・長音・小さい字・記号の違いを無視）。
//   既知の店名 = 取引に出てきた店名 + 店名辞書のキー + 聞き取り名の付いた店名。
// - 費目: 店名辞書 → 自分で直した費目（その店の取引の過半数で同じ費目に直していれば）→ 費目ルール。
// - 見つからない店名には、近い既知の店名を候補として出す（もしかして）。
import type { Dict } from "@/app/lib/dict";
import { aliasesFor, categorize, storeTags } from "@/app/lib/parse";
import type { TxRow } from "@/app/lib/transactions";
import { splitList } from "@/app/lib/tags";

const SMALL: Record<string, string> = {
  ぁ: "あ", ぃ: "い", ぅ: "う", ぇ: "え", ぉ: "お", っ: "つ", ゃ: "や", ゅ: "ゆ", ょ: "よ", ゎ: "わ", ゕ: "か", ゖ: "け",
};
const VOWEL_ROWS: [string, string][] = [
  ["a", "あかさたなはまやらわがざだばぱ"],
  ["i", "いきしちにひみりぎじぢびぴ"],
  ["u", "うくすつぬふむゆるぐずづぶぷゔ"],
  ["e", "えけせてねへめれげぜでべぺ"],
  ["o", "おこそとのほもよろをごぞどぼぽ"],
];
const VOWEL = new Map<string, string>();
for (const [v, chars] of VOWEL_ROWS) for (const c of chars) VOWEL.set(c, v);
const PURE: Record<string, string> = { あ: "a", い: "i", う: "u", え: "e", お: "o" };
const SYMBOLS = /[\s・･\-‐−–—ー～〜~、。，．,.'’"“”!！?？()（）「」『』[\]【】/／&＆]/g;

// ゆるい照合のためのキー。
// 全角半角・大文字小文字・カタカナひらがな・小さい字・長音（ー、おう、えい、同じ母音の重なり）・記号の違いを無視する。
export function looseKey(s: string): string {
  const base = s.normalize("NFKC").toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[ぁぃぅぇぉっゃゅょゎゕゖ]/g, (c) => SMALL[c] ?? c)
    .replace(SYMBOLS, "");
  let out = "";
  for (const c of base) {
    const prev = out.at(-1);
    const pv = prev ? VOWEL.get(prev) ?? PURE[prev] : undefined;
    const cv = PURE[c];
    if (cv && pv && (cv === pv || (cv === "u" && pv === "o") || (cv === "i" && pv === "e"))) continue;
    out += c;
  }
  return out;
}

// 編集距離（上限 max を超えたら max+1 を返す）。
export function editDistance(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

export type StoreMatch = {
  store: string;
  via: "alias" | "known" | "loose" | "none";
};

export type Lexicon = {
  // 原文 → 店名（どう決まったか付き）
  match: (raw: string) => StoreMatch;
  // 店名 → 費目（無ければ ""）
  category: (store: string) => string;
  // 店名 → 既定のタグ（店名辞書のタグ列。無ければ []）
  tags: (store: string) => string[];
  // 使われているタグ（取引と店名辞書。多い順）
  allTags: string[];
  // 既知の店名か（完全一致）
  isKnown: (store: string) => boolean;
  // 辞書に載っている店名か（店名辞書の店名、または聞き取り名の行き先）。取引に出てきただけの店名は含まない
  isRegistered: (store: string) => boolean;
  // 辞書に載っている店名（多い順）。紐付け先の候補に使う
  registered: string[];
  // 聞き取り名に当たれば、その店名（完全一致 → ゆるい一致）。辞書に載っている店名や、当たらなければ undefined。
  // 保存済みの取引の店名を辞書で付け直すときに使う
  canonical: (store: string) => string | undefined;
  // 辞書に載っている店名を探す（店名・聞き取り名の部分一致。かな・カタカナ・長音などの違いは無視）。
  // 前方一致を先に、同じなら多い順。聞き取り名で当たったときは via にその聞き取り名
  findRegistered: (query: string) => { store: string; via?: string }[];
  // 近い既知の店名（自分自身は除く）
  suggest: (text: string, limit?: number) => string[];
  // 聞き取り名（原文 → 店名）と店名辞書（店名 → 費目）。学習の判定に使う
  aliases: Record<string, string>;
  stores: Record<string, string>;
};

// 自分で直した費目: その店の取引の過半数を同じ費目に直していれば、その費目。
export function learnedCategories(rows: Pick<TxRow, "store" | "category_override">[]): Map<string, string> {
  const total = new Map<string, number>();
  const by = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const s = r.store.trim();
    if (!s) continue;
    total.set(s, (total.get(s) ?? 0) + 1);
    const ov = r.category_override.trim();
    if (!ov) continue;
    const m = by.get(s) ?? new Map<string, number>();
    m.set(ov, (m.get(ov) ?? 0) + 1);
    by.set(s, m);
  }
  const out = new Map<string, string>();
  for (const [s, m] of by) {
    const [cat, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    if (n * 2 > (total.get(s) ?? 0)) out.set(s, cat);
  }
  return out;
}

export function makeLexicon(
  dict: Dict, rows: (Pick<TxRow, "store" | "category_override"> & { tags?: string })[], ledger = dict.default_ledger,
): Lexicon {
  const aliases = aliasesFor(dict, ledger);
  const stores = { ...dict.shared.stores, ...(dict.byLedger[ledger]?.stores ?? {}) };
  const learned = learnedCategories(rows);

  // 既知の店名と出現回数
  const count = new Map<string, number>();
  for (const r of rows) {
    const s = r.store.trim();
    if (s) count.set(s, (count.get(s) ?? 0) + 1);
  }
  for (const s of [...Object.keys(stores), ...Object.values(aliases)]) if (s && !count.has(s)) count.set(s, 0);

  // ゆるいキー → 店名（同じキーなら回数の多いほう）。聞き取り名のキーも引けるようにする
  const byKey = new Map<string, string>();
  const keyOf = new Map<string, string>();
  const put = (key: string, store: string) => {
    if (!key) return;
    const cur = byKey.get(key);
    if (cur === undefined || (count.get(store) ?? 0) > (count.get(cur) ?? 0)) byKey.set(key, store);
  };
  for (const s of count.keys()) {
    const k = looseKey(s);
    keyOf.set(s, k);
    put(k, s);
  }
  const aliasByKey = new Map<string, string>();
  for (const [a, c] of Object.entries(aliases)) aliasByKey.set(looseKey(a), c);

  const match = (raw: string): StoreMatch => {
    const s = raw.trim();
    if (!s) return { store: "", via: "none" };
    if (aliases[s] !== undefined) return { store: aliases[s], via: "alias" };
    if (count.has(s)) return { store: s, via: "known" };
    const k = looseKey(s);
    const viaAlias = aliasByKey.get(k);
    if (viaAlias) return { store: viaAlias, via: "loose" };
    const hit = byKey.get(k);
    if (hit) return { store: hit, via: "loose" };
    return { store: s, via: "none" };
  };

  const category = (store: string): string =>
    categorize(dict, store, ledger, (s) => learned.get(s));

  const suggest = (text: string, limit = 3): string[] => {
    const s = text.trim();
    const k = looseKey(s);
    if (k.length < 2) return [];
    const max = k.length <= 3 ? 1 : k.length <= 7 ? 2 : 3;
    const scored: [string, number, number][] = [];
    for (const [store, sk] of keyOf) {
      if (store === s || !sk) continue;
      let d = editDistance(k, sk, max);
      // 片方がもう片方を含む（「さくらスーパー」と「さくらスーパー駅前店」など）
      if (d > max && Math.min(k.length, sk.length) >= 3 && (sk.includes(k) || k.includes(sk))) d = max;
      if (d <= max) scored.push([store, d, count.get(store) ?? 0]);
    }
    scored.sort((a, b) => a[1] - b[1] || b[2] - a[2] || a[0].localeCompare(b[0], "ja"));
    return scored.slice(0, limit).map(([store]) => store);
  };

  const tags = (store: string): string[] => storeTags(dict, store, ledger);
  const tagCount = new Map<string, number>();
  for (const r of rows) for (const t of splitList(r.tags)) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
  for (const list of [...Object.values(dict.shared.tags ?? {}), ...Object.values(dict.byLedger[ledger]?.tags ?? {})]) {
    for (const t of list) if (!tagCount.has(t)) tagCount.set(t, 0);
  }
  const allTags = [...tagCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja")).map(([t]) => t);

  const registeredSet = new Set([...Object.keys(stores), ...Object.values(aliases)].map((s) => s.trim()).filter(Boolean));
  const registered = [...registeredSet]
    .sort((a, b) => (count.get(b) ?? 0) - (count.get(a) ?? 0) || a.localeCompare(b, "ja"));
  const canonical = (store: string): string | undefined => {
    const s = store.trim();
    if (!s || registeredSet.has(s)) return undefined;
    const k = looseKey(s);
    const hit = aliases[s] ?? (k ? aliasByKey.get(k) : undefined);
    return hit && hit !== s ? hit : undefined;
  };

  // 店名 → 聞き取り名
  const aliasesOf = new Map<string, string[]>();
  for (const [a, c] of Object.entries(aliases)) aliasesOf.set(c, [...(aliasesOf.get(c) ?? []), a]);
  const findRegistered = (query: string): { store: string; via?: string }[] => {
    const q = query.trim();
    if (!q) return registered.map((store) => ({ store }));
    const qk = looseKey(q);
    const hit = (text: string): 0 | 1 | 2 => {
      const k = looseKey(text);
      if (text.startsWith(q) || (qk && k.startsWith(qk))) return 2;
      if (text.includes(q) || (qk && k.includes(qk))) return 1;
      return 0;
    };
    const out: { store: string; via?: string; rank: number; i: number }[] = [];
    registered.forEach((store, i) => {
      const own = hit(store);
      if (own) {
        out.push({ store, rank: own + 1, i });
        return;
      }
      for (const a of aliasesOf.get(store) ?? []) {
        if (hit(a)) {
          out.push({ store, via: a, rank: 1, i });
          return;
        }
      }
    });
    out.sort((a, b) => b.rank - a.rank || a.i - b.i);
    return out.map(({ store, via }) => (via ? { store, via } : { store }));
  };

  return {
    findRegistered,
    match, category, tags, allTags, isKnown: (s) => count.has(s.trim()), isRegistered: (s) => registeredSet.has(s.trim()),
    registered, canonical, suggest, aliases, stores,
  };
}
