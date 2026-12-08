"use client";

// 一覧: 表で表示。日付・店名・費目・金額で並べ替え、検索・費目で絞り込み、行を押して編集（シート）。
// PC は「絞り込み | 表 | 分析」の 3 ペイン、スマホは「表 / 分析」を切り替える。
import { useMemo, useState } from "react";
import {
  amountOf, categoryOf, categoryTotals, matches, monthOf, sum, weekdayOf, yen,
} from "@/app/lib/summary";
import { effectiveCategory, type TxRow } from "@/app/lib/transactions";
import type { Kakei } from "@/app/_components/useKakei";
import { useMedia } from "@/app/_components/useMedia";
import CatLabel from "@/app/_components/CatLabel";
import TxEditor from "@/app/_components/TxEditor";
import AnalysisPane from "@/app/_components/AnalysisPane";
import { IconPlus, IconRefresh, IconSearch } from "@/app/_components/Icons";

type Props = {
  k: Kakei;
  month: string; // "YYYY-MM" または "all"
  months: string[]; // 選べる月（古い順）
  setMonth: (m: string) => void;
  slots: Record<string, number>;
  categories: string[];
  resolve: (store: string) => string;
};

type SortKey = "date" | "store" | "category" | "amount";
const WD = ["日", "月", "火", "水", "木", "金", "土"];
const LIMIT = 500;

function compare(a: TxRow, b: TxRow, key: SortKey): number {
  switch (key) {
    case "amount": return amountOf(a) - amountOf(b);
    case "store": return a.store.localeCompare(b.store, "ja");
    case "category": return categoryOf(a).localeCompare(categoryOf(b), "ja");
    default: return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
  }
}

export default function ListView({ k, month, months, setMonth, slots, categories, resolve }: Props) {
  const wide = useMedia("(min-width: 1024px)");
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<1 | -1>(-1);
  const [selected, setSelected] = useState<string | "new" | null>(null);
  const [pane, setPane] = useState<"list" | "analysis">("list");

  const inPeriod = useMemo(() => (month === "all" ? k.rows : k.rows.filter((r) => monthOf(r.date) === month)), [k.rows, month]);
  const cats = useMemo(() => categoryTotals(inPeriod), [inPeriod]);
  const searched = useMemo(() => inPeriod.filter((r) => matches(r, query)), [inPeriod, query]);
  const filtered = useMemo(() => {
    const list = searched.filter((r) => !cat || categoryOf(r) === cat);
    return [...list].sort((a, b) => compare(a, b, sortKey) * sortDir || (b.date < a.date ? -1 : 1));
  }, [searched, cat, sortKey, sortDir]);
  const shown = filtered.slice(0, LIMIT);
  const total = sum(filtered);
  const ledger = k.dict.ledgers.find((l) => l.id === k.dict.default_ledger);
  const selectedRow = selected && selected !== "new" ? k.rows.find((r) => r.uid === selected) ?? null : null;

  const onSort = (key: SortKey) => {
    if (key === sortKey) setSortDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortKey(key);
      setSortDir(key === "store" || key === "category" ? 1 : -1);
    }
  };
  const th = (key: SortKey, label: string, cls = "") => (
    <th className={`sortable ${cls}`} onClick={() => onSort(key)} aria-sort={sortKey === key ? (sortDir > 0 ? "ascending" : "descending") : "none"}>
      {label}{sortKey === key && <span className="arrow">{sortDir > 0 ? "▲" : "▼"}</span>}
    </th>
  );

  const formProps = {
    ledger: k.dict.default_ledger,
    book: ledger?.voice_book ?? "月次",
    categories,
    resolve,
    busy: k.busy,
    onSave: async (row: TxRow, isNew: boolean) => {
      const ok = isNew ? await k.add([row]) : await k.update(row);
      if (ok) setSelected(null);
    },
    onDelete: async (uid: string) => {
      const ok = await k.remove(uid);
      if (ok) setSelected(null);
    },
  };

  const filters = (
    <div className="stack">
      <div className="input-wrap">
        <IconSearch size={16} />
        <input className="input" type="search" placeholder="店名・メモ・金額" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="検索" />
      </div>
      {wide ? (
        <div className="stack" style={{ gap: 2 }}>
          <p className="xs muted" style={{ padding: "4px 2px" }}>費目</p>
          {[{ category: null as string | null, count: inPeriod.length, total: sum(inPeriod) }, ...cats].map((c) => (
            <button
              key={c.category ?? "__all"} className="chip" aria-pressed={cat === c.category}
              style={{ borderRadius: 6, justifyContent: "space-between", border: 0, minHeight: 30 }}
              onClick={() => setCat(cat === c.category ? null : c.category)}
            >
              {c.category === null ? "すべて" : <CatLabel category={c.category} slot={slots[c.category] ?? 0} />}
              <span className="num faint">{c.count}</span>
            </button>
          ))}
        </div>
      ) : (
        <select className="select" value={cat ?? ""} onChange={(e) => setCat(e.target.value || null)} aria-label="費目で絞り込む">
          <option value="">すべての費目（{inPeriod.length} 件）</option>
          {cats.map((c) => <option key={c.category} value={c.category}>{c.category}（{c.count} 件）</option>)}
        </select>
      )}
    </div>
  );

  const analysis = (
    <AnalysisPane rows={k.rows} scope={searched} month={month} months={months} cat={cat} onCat={setCat} onMonth={setMonth} slots={slots} />
  );

  let lastDate = "";
  return (
    <section className="view">
      <div className="list-layout">
        {wide ? <aside className="pane pane-pad side" aria-label="絞り込み">{filters}</aside> : filters}
        {!wide && (
          <div className="seg" role="group" aria-label="表示" style={{ alignSelf: "flex-start" }}>
            <button aria-pressed={pane === "list"} onClick={() => setPane("list")}>一覧</button>
            <button aria-pressed={pane === "analysis"} onClick={() => setPane("analysis")}>分析</button>
          </div>
        )}

        {(wide || pane === "list") && (
        <div className="pane list-pane">
          <div className="pane-head">
            <h2>
              <span className="num">{filtered.length.toLocaleString()}</span> 件
              <span className="faint" style={{ fontWeight: 400 }}>・</span>
              <span className="num">{yen(total)}</span>
              {cat && <button className="badge badge-accent" style={{ marginLeft: 6, cursor: "pointer" }} onClick={() => setCat(null)} title="費目の絞り込みを外す">{cat} ✕</button>}
            </h2>
            <div className="row" style={{ gap: 6 }}>
              <button className="icon-btn" onClick={() => void k.reload()} disabled={k.busy || k.loading} aria-label="読み直す" title="読み直す">
                <IconRefresh size={16} />
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => setSelected("new")}>
                <IconPlus size={14} />追加
              </button>
            </div>
          </div>

          {k.loading ? (
            <p className="empty">読み込み中…</p>
          ) : filtered.length === 0 ? (
            <p className="empty">{query || cat ? "条件に合う取引がありません。" : "この月の取引はまだありません。「入力」から記録するか「追加」で入れられます。"}</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  {th("date", "日付")}
                  {th("store", "店名")}
                  {th("category", "費目", "only-wide")}
                  {th("amount", "金額", "r")}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const newDay = sortKey === "date" && r.date !== lastDate;
                  const showDay = sortKey !== "date" || newDay;
                  lastDate = r.date;
                  const wd = weekdayOf(r.date);
                  const amt = amountOf(r);
                  const review = !(r.store && r.date && effectiveCategory(r));
                  return (
                    <tr
                      key={r.uid}
                      className={`click${newDay ? " new-day" : ""}${review ? " review" : ""}`}
                      aria-selected={selected === r.uid}
                      onClick={() => setSelected(r.uid)}
                    >
                      <td className="day">
                        {showDay && r.date ? (
                          <>
                            {month === "all" ? r.date.slice(0, 7).replace("-", "/") + "/" : `${Number(r.date.slice(5, 7))}/`}
                            {Number(r.date.slice(8, 10))}
                            <span className={`wd${wd === 0 ? " sun" : wd === 6 ? " sat" : ""}`}>{WD[wd]}</span>
                          </>
                        ) : showDay ? "—" : ""}
                      </td>
                      <td className="store">
                        <span className="store-name">{r.store || "（店名なし）"}</span>
                        <span className="sub">
                          <span className="only-narrow">{categoryOf(r)}{r.memo ? "・" : ""}</span>
                          {r.memo}
                        </span>
                      </td>
                      <td className="cat only-wide"><CatLabel category={effectiveCategory(r)} slot={slots[categoryOf(r)] ?? 0} /></td>
                      <td className={`amt${amt < 0 ? " neg" : ""}`}>{yen(amt)}</td>
                    </tr>
                  );
                })}
              </tbody>
              {filtered.length > LIMIT && (
                <tfoot>
                  <tr><td colSpan={4} className="xs muted" style={{ fontWeight: 400 }}>先頭 {LIMIT} 件を表示（全 {filtered.length.toLocaleString()} 件）。検索や費目で絞り込んでください。</td></tr>
                </tfoot>
              )}
            </table>
          )}
        </div>

        )}

        {(wide || pane === "analysis") && (
          <aside className="pane side analysis-pane" aria-label="分析">{analysis}</aside>
        )}
      </div>

      {(selected === "new" || selectedRow) && (
        <TxEditor key={selected ?? ""} row={selectedRow} {...formProps} onClose={() => setSelected(null)} />
      )}
    </section>
  );
}
