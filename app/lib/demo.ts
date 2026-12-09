// デモ用のダミー取引（ログインせずに画面を試すため・開発確認用）。純粋ロジック。
// 店名・金額はすべて架空。scripts/gen_dummy.py と同じ考え方で、乱数の種から毎回同じ並びを作る。
import type { TxRow } from "@/app/lib/transactions";

// 架空の店名 → [費目, 金額の下限, 上限, 月あたりの出現の重み]
const STORES: [string, string, number, number, number][] = [
  ["さくらスーパー", "食料品", 800, 6000, 6],
  ["みどり青果", "食料品", 300, 2500, 3],
  ["ひまわりベーカリー", "食料品", 300, 1500, 2],
  ["コンビニあおば", "コンビニ", 150, 1200, 4],
  ["カフェこもれび", "外食", 400, 1500, 3],
  ["らーめん一番星", "外食", 800, 2500, 2],
  ["つばめドラッグ", "日用品", 300, 4000, 2],
  ["はなまる歯科", "医療", 1000, 5000, 0.4],
  ["ゆめみ遊園地", "レジャー", 2000, 9000, 0.4],
  ["そよかぜ書店", "", 500, 3000, 0.8], // 未分類の例
  ["まるまる通販", "ネット通販", 800, 6000, 1.2], // 中身がいろいろな店の例（取引ごとにタグ）
];

// 店の既定のタグ（店名辞書のタグ列と同じ）
const STORE_TAGS: Record<string, string> = {
  ひまわりベーカリー: "パン",
  カフェこもれび: "カフェ",
  ゆめみ遊園地: "おでかけ、子ども",
  まるまる通販: "通販",
};
// 通販の中身の例（メモ, 足すタグ）
const MAIL_ORDER: [string, string][] = [
  ["おむつ", "子ども"], ["絵本", "子ども、本"], ["フライパン", "台所"], ["洗剤", ""], ["文庫本", "本"],
];
// 毎月1回の固定費
const MONTHLY: [string, string, number, number, number][] = [
  ["ほしぞら電力", "水道光熱", 4000, 12000, 8],
  ["こだま通信", "通信", 3000, 6000, 25],
];

// 32bit の小さな擬似乱数（mulberry32）
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

// end（既定: 今日）までの months か月分。今月は end の日付までに限る。
export function demoTransactions(opts: { months?: number; perMonth?: number; seed?: number; end?: Date } = {}): TxRow[] {
  const { months = 30, perMonth = 34, seed = 7, end = new Date() } = opts;
  const r = rng(seed);
  const between = (lo: number, hi: number) => Math.round((lo + r() * (hi - lo)) / 10) * 10;
  const weightSum = STORES.reduce((s, x) => s + x[4], 0);
  const pick = () => {
    let x = r() * weightSum;
    for (const s of STORES) if ((x -= s[4]) < 0) return s;
    return STORES[0];
  };
  const stamp = end.toISOString();
  const rows: TxRow[] = [];
  let n = 0;
  const push = (y: number, m: number, d: number, store: string, category: string, amount: number, memo = "", book = "", extra = "") => {
    n += 1;
    const tags = [STORE_TAGS[store], extra].filter(Boolean).join("、");
    rows.push({
      uid: `demo-${String(n).padStart(5, "0")}`, date: `${y}-${pad(m)}-${pad(d)}`, month: `${y}-${pad(m)}`, book,
      amount: String(amount), store, store_raw: store, memo, category, category_override: "", source: "input",
      transcribed_at: "", created_at: stamp, updated_at: stamp, tags,
    });
  };

  for (let k = months - 1; k >= 0; k--) {
    const first = new Date(end.getFullYear(), end.getMonth() - k, 1);
    const y = first.getFullYear();
    const m = first.getMonth() + 1;
    const days = new Date(y, m, 0).getDate();
    const lastDay = k === 0 ? end.getDate() : days;
    for (const [store, cat, lo, hi, day] of MONTHLY) if (day <= lastDay) push(y, m, day, store, cat, between(lo, hi));
    const count = Math.round((perMonth * lastDay) / days);
    for (let i = 0; i < count; i++) {
      const [store, cat, lo, hi] = pick();
      if (store === "まるまる通販") {
        const [memo, extra] = MAIL_ORDER[Math.floor(r() * MAIL_ORDER.length)];
        push(y, m, 1 + Math.floor(r() * lastDay), store, cat, between(lo, hi), memo, "", extra);
      } else push(y, m, 1 + Math.floor(r() * lastDay), store, cat, between(lo, hi));
    }
    if (r() < 0.5) push(y, m, 1 + Math.floor(r() * lastDay), "つばめドラッグ", "日用品", -between(200, 800), "返品");
  }
  // 特殊帳簿の例（月の合計には入らない）
  const mv = new Date(end.getFullYear(), end.getMonth() - 2, 1);
  const [my, mm] = [mv.getFullYear(), mv.getMonth() + 1];
  push(my, mm, 3, "あおぞら引越センター", "引越", 52000, "", "引越");
  push(my, mm, 5, "かもめ家具", "家具", 34800, "収納棚", "引越");
  push(my, mm, 9, "そよかぜ電器", "家電", 41800, "電子レンジ", "引越");
  return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

// デモ用の各自の辞書（架空）。見出し込みの値で返す。
export function demoDictTabs(): Record<"stores" | "category_rules", string[][]> {
  return {
    stores: [
      ["store", "category", "tags", "aliases"],
      ["さくらスーパー", "食料品", "", "さくらスーパ、サクラスーパー"],
      ["らーめん一番星", "外食", "", "一番星"],
      ["ひまわりベーカリー", "食料品", "パン", ""],
      ["カフェこもれび", "外食", "カフェ", ""],
      ["ゆめみ遊園地", "レジャー", "おでかけ、子ども", ""],
      ["まるまる通販", "ネット通販", "通販", "まるまる"],
      ["そよかぜ書店", "書籍", "本", ""],
      ["ほしぞら電力", "水道光熱", "", ""],
      ["こだま通信", "通信", "", ""],
    ],
    category_rules: [["keyword", "category"], ["遊園地", "レジャー"], ["歯科", "医療"]],
  };
}
