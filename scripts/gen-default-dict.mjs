// 共有の既定辞書（dict/default/）を Web に同梱する JSON にまとめる。
// 出力: app/_generated/default-dict.json（生成物・追跡外）
// 実行: node scripts/gen-default-dict.mjs（prebuild/predev で自動実行）
// ここに置くのは誰に見られてもよい一般的なルールだけ。個人の店名辞書は各自のシートに置く。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DICT = path.join(ROOT, "dict", "default");
const OUT = path.join(ROOT, "app", "_generated", "default-dict.json");

// 最小CSVパーサ（ダブルクォート対応）
function parseCSV(text) {
  const rows = [];
  let row = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c === "\r") { /* skip */ }
    else field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function readCSV(file) {
  if (!fs.existsSync(file)) return [];
  const rows = parseCSV(fs.readFileSync(file, "utf-8"));
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim());
  return rows.slice(1).filter((r) => r.some((c) => c !== "")).map((r) => {
    const o = {};
    header.forEach((h, i) => (o[h] = (r[i] ?? "").trim()));
    return o;
  });
}

// 店名辞書（任意）: store, category, tags, aliases（tags・aliases は「、」区切り）
const split = (s) => [...new Set(String(s ?? "").split(/[、,，;；\n]+/).map((x) => x.trim()).filter(Boolean))];
const stores = {};
const tags = {};
const aliases = {};
for (const r of readCSV(path.join(DICT, "stores.csv"))) {
  if (!r.store) continue;
  if (r.category) stores[r.store] = r.category;
  if (split(r.tags).length) tags[r.store] = split(r.tags);
  for (const a of split(r.aliases)) aliases[a] = r.store;
}
for (const r of readCSV(path.join(DICT, "aliases.csv"))) if (r.alias && r.canonical) aliases[r.alias] = r.canonical;
const rules = readCSV(path.join(DICT, "category_rules.csv"))
  .filter((r) => r.keyword && r.category)
  .map((r) => [r.keyword, r.category]);

const cfg = JSON.parse(fs.readFileSync(path.join(DICT, "ledgers.json"), "utf-8"));

const out = {
  ledgers: cfg.ledgers,
  default_ledger: cfg.default_ledger,
  voice: cfg.voice,
  shared: { stores, tags, aliases, rules },
  byLedger: {},
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
console.log(`default-dict: rules=${rules.length} stores=${Object.keys(stores).length} aliases=${Object.keys(aliases).length}`);
