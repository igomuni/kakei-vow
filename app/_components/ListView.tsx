"use client";

// 一覧: 表で表示。日付・店名・費目・金額で並べ替え、フィルタで絞り込み、行を押して編集（シート）。
// PC は「フィルタ | 表 | 分析」の 3 ペイン（間のつまみで幅を変えられる）、スマホは「表 / 分析」を切り替える。
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useStickyBar } from "@/app/_components/useStickyBar";
import {
  amountOf, categoryOf, categoryTotals, sum, weekdayOf, yen,
} from "@/app/lib/summary";
import { activeCount, applyCats, applyFilterExceptCats, EMPTY_FILTER, type TxFilter } from "@/app/lib/filter";
import { inPeriod as inP, periodBounds, periodDates, type Period } from "@/app/lib/period";
import { isSheetMismatch, withYearFixed } from "@/app/lib/mismatch";
import FilterPane from "@/app/_components/FilterPane";
import Splitter from "@/app/_components/Splitter";
import { usePersisted } from "@/app/_components/usePersisted";
import { effectiveCategory, type TxRow } from "@/app/lib/transactions";
import type { Kakei } from "@/app/_components/useKakei";
import { useMedia } from "@/app/_components/useMedia";
import CatLabel from "@/app/_components/CatLabel";
import TxEditor from "@/app/_components/TxEditor";
import AnalysisPane from "@/app/_components/AnalysisPane";
import { IconPlus, IconRefresh } from "@/app/_components/Icons";

type Props = {
  k: Kakei;
  month: Period; // "all" | "YYYY-MM" | "YYYY-MM~YYYY-MM"
  months: string[]; // 選べる月（古い順）
  setMonth: (m: string) => void;
  slots: Record<string, number>;
  categories: string[];
  resolve: (store: string) => string;
};

type SortKey = "date" | "store" | "category" | "amount";
const WD = ["日", "月", "火", "水", "木", "金", "土"];
const LIMIT = 500;
const FILTER_W = { def: 240, min: 180, max: 420 };
const ANALYSIS_W = { def: 380, min: 300, max: 720 };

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
  const [f, setF] = useState<TxFilter>(EMPTY_FILTER);
  const [filterW, setFilterW] = usePersisted("kakei:filterWidth", FILTER_W.def);
  const [analysisW, setAnalysisW] = usePersisted("kakei:analysisWidth", ANALYSIS_W.def);
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<1 | -1>(-1);
  const [selected, setSelected] = useState<string | "new" | null>(null);
  const [pane, setPaneRaw] = useState<"list" | "analysis">("list");
  // スマホで「一覧／分析」を切り替えても、それぞれのスクロール位置を覚えておいて戻す
  const scrollPos = useRef<Record<string, number>>({});
  const setPane = (next: "list" | "analysis") => {
    if (next === pane) return;
    scrollPos.current[pane] = window.scrollY;
    setPaneRaw(next);
  };
  useLayoutEffect(() => {
    const y = scrollPos.current[pane];
    if (y !== undefined) window.scrollTo({ top: y });
  }, [pane]);
  const barRef = useRef<HTMLDivElement>(null);
  useStickyBar(barRef, !wide);

  // シート名（Numbers の月別シート）と日付の年月が違う行。「食い違いだけ」を選ぶと期間に関係なく並べる。
  const mismatches = useMemo(() => k.rows.filter(isSheetMismatch), [k.rows]);
  const fixes = useMemo(() => mismatches.map((r) => withYearFixed(r)).filter((r): r is TxRow => !!r), [mismatches]);
  const [onlyMis, setOnlyMis] = useState(false);
  const [confirmFix, setConfirmFix] = useState(false);
  const showMis = onlyMis && mismatches.length > 0;
  const inPeriod = useMemo(
    () => (showMis ? mismatches : month === "all" ? k.rows : k.rows.filter((r) => inP(r.date, month))),
    [k.rows, month, showMis, mismatches],
  );
  const bounds = periodDates(month);
  const pb = periodBounds(month);
  const oneYear = !showMis && !!pb && pb.from.slice(0, 4) === pb.to.slice(0, 4);
  // 期間を変えたら日付の絞り込みは外す（日付の欄は期間の初日〜末日を示す）
  const [prevMonth, setPrevMonth] = useState(month);
  if (prevMonth !== month) {
    setPrevMonth(month);
    if (f.from || f.to) setF({ ...f, from: "", to: "" });
    setOnlyMis(false);
  }
  const catOptions = useMemo(() => categoryTotals(inPeriod).map((c) => c.category), [inPeriod]);
  const searched = useMemo(() => applyFilterExceptCats(inPeriod, f), [inPeriod, f]);
  const catCounts = useMemo(() => new Map(categoryTotals(searched).map((c) => [c.category, c.count])), [searched]);
  const filtered = useMemo(() => {
    const list = applyCats(searched, f.cats);
    return [...list].sort((a, b) => compare(a, b, sortKey) * sortDir || (b.date < a.date ? -1 : 1));
  }, [searched, f.cats, sortKey, sortDir]);
  const nActive = activeCount(f);
  const oneCat = f.cats.length === 1 && catOptions.includes(f.cats[0]) ? f.cats[0] : null;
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

  const seg = (
    <div className="seg" role="group" aria-label="表示">
      <button aria-pressed={pane === "list"} onClick={() => setPane("list")}>一覧</button>
      <button aria-pressed={pane === "analysis"} onClick={() => setPane("analysis")}>分析</button>
    </div>
  );
  const filters = (
    <FilterPane lead={wide ? undefined : seg} f={f} setF={setF} bounds={bounds} categories={catOptions} catCounts={catCounts} slots={slots} collapsible={!wide} />
  );

  const analysis = (
    <AnalysisPane rows={k.rows} scope={searched} month={month} months={months} cat={oneCat} onCat={(c) => setF({ ...f, cats: c ? [c] : [] })} onMonth={setMonth} slots={slots} />
  );

  let lastDate = "";
  return (
    <section className="view">
      <div className="list-layout" style={{ "--fw": `${filterW}px`, "--aw": `${analysisW}px` } as CSSProperties}>
        {wide ? <aside className="pane side" aria-label="フィルタ">{filters}</aside> : <div className="pane sticky-bar" ref={barRef}>{filters}</div>}
        {wide && <Splitter label="フィルタの幅" width={filterW} limits={FILTER_W} dir={1} onChange={setFilterW} />}

        {(wide || pane === "list") && (
        <div className="pane list-pane">
          <div className="pane-head">
            <h2>
              <span className="num">{filtered.length.toLocaleString()}</span> 件
              <span className="faint" style={{ fontWeight: 400 }}>・</span>
              <span className="num">{yen(total)}</span>
              {nActive > 0 && <button className="badge badge-accent" style={{ marginLeft: 6, cursor: "pointer" }} onClick={() => setF(EMPTY_FILTER)} title="フィルタを外す">フィルタ {nActive} ✕</button>}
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

          {mismatches.length > 0 && !k.loading && (
            <div className="notice warn mismatch">
              <span>
                シート名と日付の年月が違う取引が <b className="num">{mismatches.length}</b> 件あります。
                日付の月で数えるため、別の月の合計に入っています。
              </span>
              <span className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <button className="btn btn-sm" onClick={() => { setOnlyMis(!showMis); setConfirmFix(false); }}>
                  {showMis ? "元の表示に戻す" : "その取引を見る"}
                </button>
                {fixes.length > 0 && !confirmFix && (
                  <button className="btn btn-sm" onClick={() => setConfirmFix(true)} disabled={k.busy}>
                    年をシート名に合わせる（{fixes.length} 件）
                  </button>
                )}
                {confirmFix && (
                  <>
                    <span>月日はそのままで、年だけをシート名の年に直します。</span>
                    <button className="btn btn-primary btn-sm" disabled={k.busy} onClick={async () => {
                      const ok = await k.updateMany(fixes, `${fixes.length} 件の日付の年を直しました`);
                      if (ok) setConfirmFix(false);
                    }}>直す</button>
                    <button className="btn btn-sm" onClick={() => setConfirmFix(false)}>やめる</button>
                  </>
                )}
              </span>
            </div>
          )}

          {k.loading ? (
            <p className="empty">読み込み中…</p>
          ) : filtered.length === 0 ? (
            <p className="empty">{nActive > 0 ? "条件に合う取引がありません。" : "この月の取引はまだありません。「入力」から記録するか「追加」で入れられます。"}</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  {th("date", "日付")}
                  {th("store", "店名")}
                  {th("category", "費目", "only-wide")}
                  {th("amount", "金額", "r")}
                  <th className="only-wide memo-col">メモ</th>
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
                            {!oneYear ? r.date.slice(0, 7).replace("-", "/") + "/" : `${Number(r.date.slice(5, 7))}/`}
                            {Number(r.date.slice(8, 10))}
                            <span className={`wd${wd === 0 ? " sun" : wd === 6 ? " sat" : ""}`}>{WD[wd]}</span>
                            {showMis && <span className="sheet-tag">シート {r.sheet_name}</span>}
                          </>
                        ) : showDay ? "—" : ""}
                      </td>
                      <td className="store">
                        <span className="store-name">{r.store || "（店名なし）"}</span>
                        <span className="sub only-narrow">{categoryOf(r)}{r.memo ? `・${r.memo}` : ""}</span>
                      </td>
                      <td className="cat only-wide"><CatLabel category={effectiveCategory(r)} slot={slots[categoryOf(r)] ?? 0} /></td>
                      <td className={`amt${amt < 0 ? " neg" : ""}`}>{yen(amt)}</td>
                      <td className="memo only-wide" title={r.memo || undefined}>{r.memo}</td>
                    </tr>
                  );
                })}
              </tbody>
              {filtered.length > LIMIT && (
                <tfoot>
                  <tr><td colSpan={5} className="xs muted" style={{ fontWeight: 400 }}>先頭 {LIMIT} 件を表示（全 {filtered.length.toLocaleString()} 件）。フィルタで絞り込んでください。</td></tr>
                </tfoot>
              )}
            </table>
          )}
        </div>

        )}

        {wide && <Splitter label="分析の幅" width={analysisW} limits={ANALYSIS_W} dir={-1} onChange={setAnalysisW} />}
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
