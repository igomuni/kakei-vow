"use client";

// 一覧: 表で表示。日付・店名・費目・金額で並べ替え、フィルタで絞り込み、行を押して編集（シート）。
// 行のチェックで選んで「コピー」→「ペースト」で日付を決めて複製できる（PC は Ctrl/⌘+C・V でも）。
// PC は「フィルタ | 表 | 分析」の 3 ペイン（間のつまみで幅を変えられる）、スマホは「表 / 分析」を切り替える。
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useStickyBar } from "@/app/_components/useStickyBar";
import {
  amountOf, categoryOf, categoryTotals, sum, todayISO, weekdayOf, yen,
} from "@/app/lib/summary";
import { activeCount, applyCats, applyFilterExceptCats, EMPTY_FILTER, type TxFilter } from "@/app/lib/filter";
import { defaultDateIn, inPeriod as inP, periodBounds, periodDates, type Period } from "@/app/lib/period";
import FilterPane from "@/app/_components/FilterPane";
import Splitter from "@/app/_components/Splitter";
import { usePersisted } from "@/app/_components/usePersisted";
import { effectiveCategory, isTranscribed, rowMonth, type TxRow } from "@/app/lib/transactions";
import { splitList, tagTotals } from "@/app/lib/tags";
import type { Kakei } from "@/app/_components/useKakei";
import { useMedia } from "@/app/_components/useMedia";
import CatLabel from "@/app/_components/CatLabel";
import TxEditor from "@/app/_components/TxEditor";
import type { Learn } from "@/app/_components/TxForm";
import type { Lexicon } from "@/app/lib/lexicon";
import AnalysisPane from "@/app/_components/AnalysisPane";
import { IconCopy, IconPaste, IconPlus, IconRefresh, IconTrash } from "@/app/_components/Icons";
import { numbersTSV } from "@/app/lib/numbers";
import StoreLinkSheet, { type UnregisteredStore } from "@/app/_components/StoreLinkSheet";
import PasteSheet from "@/app/_components/PasteSheet";
import { setRowClipboard, useRowClipboard } from "@/app/_components/useRowClipboard";

type Props = {
  k: Kakei;
  month: Period; // "all" | "YYYY-MM" | "YYYY-MM~YYYY-MM"
  months: string[]; // 選べる月（古い順）
  setMonth: (m: string) => void;
  slots: Record<string, number>;
  categories: string[];
  lex: Lexicon;
  book: string; // いま見ている帳簿（空＝月次）。新しい行はこの帳簿に入る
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

export default function ListView({ k, month, months, setMonth, slots, categories, lex, book }: Props) {
  const wide = useMedia("(min-width: 1024px)");
  const [f, setF] = useState<TxFilter>(EMPTY_FILTER);
  const [filterW, setFilterW] = usePersisted("kakei:filterWidth", FILTER_W.def);
  const [analysisW, setAnalysisW] = usePersisted("kakei:analysisWidth", ANALYSIS_W.def);
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<1 | -1>(-1);
  const [selected, setSelected] = useState<string | "new" | null>(null);
  // 直前に Numbers 用にコピーした行のうち、まだ転記済みでないもの（貼れたのを確かめてから印を付ける）
  const [copied, setCopied] = useState<string[] | null>(null);
  // 辞書に無い店名の紐付けシート（null=閉じている・""=一覧から選ぶ・店名=その店名から）
  const [linking, setLinking] = useState<string | null>(null);
  // チェックで選んだ行（uid）と、Shift で範囲を選ぶときの起点
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const anchor = useRef<string | null>(null);
  // コピーした行（月次とブックで共有）と、ペーストのシートを開いているか
  const clip = useRowClipboard();
  const [pasting, setPasting] = useState(false);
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
  // 件数・合計・追加の行も見出しの下に貼り付ける。その高さを一覧の中だけの CSS 変数にして、表の見出しをさらにその下に貼る
  const listRef = useRef<HTMLDivElement>(null);
  const listHeadRef = useRef<HTMLDivElement>(null);
  const showList = wide || pane === "list";
  useLayoutEffect(() => {
    const list = listRef.current;
    const head = listHeadRef.current;
    if (!showList || !list || !head) return;
    const ro = new ResizeObserver(() => list.style.setProperty("--list-head-h", `${head.offsetHeight}px`));
    ro.observe(head);
    return () => ro.disconnect();
  }, [showList]);

  const inPeriod = useMemo(() => (month === "all" ? k.rows : k.rows.filter((r) => inP(`${rowMonth(r)}-01`, month))), [k.rows, month]);
  const bounds = periodDates(month);
  const pb = periodBounds(month);
  const oneYear = !!pb && pb.from.slice(0, 4) === pb.to.slice(0, 4);
  // 期間を変えたら日付の絞り込みは外す（日付の欄は期間の初日〜末日を示す）
  const [prevMonth, setPrevMonth] = useState(month);
  if (prevMonth !== month) {
    setPrevMonth(month);
    if (f.from || f.to) setF({ ...f, from: "", to: "" });
    if (picked.size) setPicked(new Set());
  }
  // この期間の、辞書に無い店名（件数の多い順）
  const unregistered = useMemo<UnregisteredStore[]>(() => {
    const m = new Map<string, UnregisteredStore>();
    for (const r of inPeriod) {
      const s = r.store.trim();
      if (!s || lex.isRegistered(s)) continue;
      const cur = m.get(s) ?? { store: s, count: 0, total: 0 };
      cur.count++;
      cur.total += amountOf(r);
      m.set(s, cur);
    }
    return [...m.values()].sort((a, b) => b.count - a.count || a.store.localeCompare(b.store, "ja"));
  }, [inPeriod, lex]);
  const catOptions = useMemo(() => categoryTotals(inPeriod).map((c) => c.category), [inPeriod]);
  const searched = useMemo(() => applyFilterExceptCats(inPeriod, f), [inPeriod, f]);
  const catCounts = useMemo(() => new Map(categoryTotals(searched).map((c) => [c.category, c.count])), [searched]);
  // タグの候補（期間内に出てくるもの・多い順）と、タグ以外で絞ったときの件数
  const tagOptions = useMemo(() => tagTotals(inPeriod).map(([t]) => t), [inPeriod]);
  const untagged = useMemo(() => applyFilterExceptCats(inPeriod, { ...f, tags: [] }), [inPeriod, f]);
  const tagCounts = useMemo(() => new Map(tagTotals(untagged)), [untagged]);
  const filtered = useMemo(() => {
    const list = applyCats(searched, f.cats);
    return [...list].sort((a, b) => compare(a, b, sortKey) * sortDir || (b.date < a.date ? -1 : 1));
  }, [searched, f.cats, sortKey, sortDir]);
  const nActive = activeCount(f);
  const oneCat = f.cats.length === 1 && catOptions.includes(f.cats[0]) ? f.cats[0] : null;
  const shown = filtered.slice(0, LIMIT);
  const total = sum(filtered);
  const selectedRow = selected && selected !== "new" ? k.rows.find((r) => r.uid === selected) ?? null : null;
  // 選んだ行のうち、いま表に出ているもの（表の並び順）
  const pickedRows = shown.filter((r) => picked.has(r.uid));
  const allPicked = shown.length > 0 && pickedRows.length === shown.length;

  // チェックを付け外しする。Shift を押しながらなら、前に押した行からここまでをまとめて同じ状態にする
  const togglePick = (uid: string, range: boolean) => {
    const next = new Set(picked);
    const on = !picked.has(uid);
    const from = range && anchor.current ? shown.findIndex((r) => r.uid === anchor.current) : -1;
    const to = shown.findIndex((r) => r.uid === uid);
    if (from >= 0 && to >= 0) {
      const [a, b] = from < to ? [from, to] : [to, from];
      for (const r of shown.slice(a, b + 1)) {
        if (on) next.add(r.uid);
        else next.delete(r.uid);
      }
    } else if (on) next.add(uid);
    else next.delete(uid);
    anchor.current = uid;
    setPicked(next);
  };
  const pickAll = () => setPicked(allPicked ? new Set() : new Set(shown.map((r) => r.uid)));

  // 選んだ行をコピーする（アプリの中のクリップボードへ。ほかのアプリにも貼れるよう、文字でもコピーしておく）
  const copyRows = (list: TxRow[]) => {
    if (list.length === 0) return;
    setRowClipboard(list);
    navigator.clipboard?.writeText(numbersTSV(list)).catch(() => {});
    k.notify("ok", `${list.length} 件をコピーしました。「ペースト」で貼り付けられます`);
  };
  // 選んだ行を削除する（消す前に件数と合計を見せて確かめる）
  const deletePicked = async () => {
    if (pickedRows.length === 0) return;
    const n = pickedRows.length;
    if (!window.confirm(`選んだ ${n} 件（合計 ${yen(sum(pickedRows))}）を削除します。元に戻せません。よろしいですか？`)) return;
    const ok = await k.removeMany(pickedRows.map((r) => r.uid));
    if (ok) setPicked(new Set());
  };
  const copyPicked = () => {
    copyRows(pickedRows);
    setPicked(new Set());
  };

  // PC の Esc で選択を外す（入力欄の中・シートを開いているときは何もしない）
  const keys = useRef({ pickedN: pickedRows.length, blocked: false });
  useLayoutEffect(() => {
    keys.current = { pickedN: pickedRows.length, blocked: selected !== null || pasting || linking !== null };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = keys.current;
      if (s.blocked || e.key !== "Escape" || s.pickedN === 0) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      setPicked(new Set());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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

  // 表示中の取引（フィルタ後）を Numbers に貼る形でコピーする
  const copyForNumbers = async () => {
    const text = numbersTSV(filtered);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // clipboard API が使えないときは選択してコピー
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      if (!ok) {
        k.notify("error", "コピーできませんでした");
        return;
      }
    }
    k.notify("ok", `${filtered.length} 件をコピーしました`);
    const pending = filtered.filter((r) => !isTranscribed(r)).map((r) => r.uid);
    setCopied(pending.length ? pending : null);
  };

  // コピーした行に転記済みの印を付ける（読み直しなどで消えた行は除く）
  const copiedRows = copied ? k.rows.filter((r) => copied.includes(r.uid) && !isTranscribed(r)) : [];
  const markCopied = async () => {
    const ok = await k.markTranscribed(copiedRows);
    if (ok) setCopied(null);
  };

  const formProps = {
    book,
    period: month,
    categories,
    lex,
    busy: k.busy,
    onSave: async (row: TxRow, isNew: boolean) => {
      const ok = isNew ? await k.add([row]) : await k.update(row);
      if (ok) setSelected(null);
      return !!ok;
    },
    onLearn: (items: Learn[]) => k.learn(items),
    onDelete: async (uid: string) => {
      const ok = await k.remove(uid);
      if (ok) setSelected(null);
    },
    onCopy: (row: TxRow) => {
      copyRows([row]);
      setSelected(null);
    },
  };

  const seg = (
    <div className="seg" role="group" aria-label="表示">
      <button aria-pressed={pane === "list"} onClick={() => setPane("list")}>一覧</button>
      <button aria-pressed={pane === "analysis"} onClick={() => setPane("analysis")}>分析</button>
    </div>
  );
  const filters = (
    <FilterPane lead={wide ? undefined : seg} f={f} setF={setF} bounds={bounds} categories={catOptions} catCounts={catCounts} tags={tagOptions} tagCounts={tagCounts} slots={slots} collapsible={!wide} />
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

        {showList && (
        <div className="pane list-pane" ref={listRef}>
          <div className="pane-head" ref={listHeadRef}>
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
              <button
                className="icon-btn" onClick={() => void copyForNumbers()} disabled={filtered.length === 0}
                aria-label="Numbers 用にコピー" title="Numbers 用にコピー（日付・金額・店名・備考のタブ区切り）"
              >
                <IconCopy size={16} />
              </button>
              <button
                className="btn btn-sm" onClick={copyPicked} disabled={pickedRows.length === 0}
                title={pickedRows.length ? `選んだ ${pickedRows.length} 件をコピー` : "行の左のチェックで選ぶとコピーできます"}
              >
                <IconCopy size={14} />コピー{pickedRows.length > 0 && <span className="num">{pickedRows.length}</span>}
              </button>
              {clip.length > 0 && (
                <button
                  className="btn btn-sm" onClick={() => setPasting(true)} disabled={k.busy}
                  title={`コピーした ${clip.length} 件を貼り付ける`}
                >
                  <IconPaste size={14} />ペースト<span className="num">{clip.length}</span>
                </button>
              )}
              <button
                className="btn btn-sm btn-danger" onClick={() => void deletePicked()} disabled={pickedRows.length === 0 || k.busy}
                title={pickedRows.length ? `選んだ ${pickedRows.length} 件を削除` : "行の左のチェックで選ぶと削除できます"}
              >
                <IconTrash size={14} />削除{pickedRows.length > 0 && <span className="num">{pickedRows.length}</span>}
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => setSelected("new")}>
                <IconPlus size={14} />追加
              </button>
            </div>
          </div>


          {copiedRows.length > 0 && (
            <div className="notice copied-bar" role="status">
              <span className="grow">Numbers に貼れたら、コピーした {copiedRows.length.toLocaleString()} 件を転記済みにできます。</span>
              <button className="btn btn-primary btn-sm" onClick={() => void markCopied()} disabled={k.busy}>転記済みにする</button>
              <button className="btn btn-sm" onClick={() => setCopied(null)}>閉じる</button>
            </div>
          )}

          {!k.loading && unregistered.length > 0 && (
            <div className="notice warn copied-bar" role="status">
              <span className="grow">辞書に無い店名が {unregistered.length.toLocaleString()} つあります（{unregistered.slice(0, 3).map((n) => n.store).join("、")}{unregistered.length > 3 ? " など" : ""}）。</span>
              <button className="btn btn-sm" onClick={() => setLinking("")} disabled={k.busy}>辞書に紐付ける</button>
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
                  <th className="pick">
                    <input
                      type="checkbox" aria-label="表示中の行をすべて選ぶ" checked={allPicked}
                      ref={(el) => { if (el) el.indeterminate = pickedRows.length > 0 && !allPicked; }}
                      onChange={pickAll}
                    />
                  </th>
                  {th("date", "日付")}
                  {th("store", "店名")}
                  {th("category", "費目", "only-wide")}
                  {th("amount", "金額", "r")}
                  <th className="only-wide memo-col">タグ・メモ</th>
                  <th className="row-copy" aria-label="コピー" />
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
                      onClick={() => {
                        // 文字をなぞって選んだだけのとき（マウスを離したとき）は編集を開かない
                        if (!(window.getSelection()?.isCollapsed ?? true)) return;
                        setSelected(r.uid);
                      }}
                    >
                      <td className="pick" onClick={(e) => { e.stopPropagation(); togglePick(r.uid, e.shiftKey); }}>
                        <input
                          type="checkbox" aria-label={`${r.date} ${r.store || "店名なし"} を選ぶ`} checked={picked.has(r.uid)}
                          onClick={(e) => { e.stopPropagation(); togglePick(r.uid, e.shiftKey); }}
                          onChange={() => {}}
                        />
                      </td>
                      <td className="day">
                        {showDay && r.date ? (
                          <>
                            {!oneYear ? r.date.slice(0, 7).replace("-", "/") + "/" : `${Number(r.date.slice(5, 7))}/`}
                            {Number(r.date.slice(8, 10))}
                            <span className={`wd${wd === 0 ? " sun" : wd === 6 ? " sat" : ""}`}>{WD[wd]}</span>
                          </>
                        ) : showDay ? "—" : ""}
                      </td>
                      <td className="store">
                        <span className="store-name">
                          {isTranscribed(r) && <span className="badge done-mark" title="Numbers に転記済み" aria-label="Numbers に転記済み">済</span>}
                          {r.store || "（店名なし）"}
                          {r.store.trim() && !lex.isRegistered(r.store) && (
                            <button
                              className="badge badge-warn unreg-mark" title="辞書に無い店名（押すと紐付け）" aria-label={`「${r.store}」を辞書に紐付ける`}
                              onClick={(e) => { e.stopPropagation(); setLinking(r.store.trim()); }}
                            >辞書なし</button>
                          )}
                        </span>
                        <span className="sub only-narrow">{categoryOf(r)}{r.memo ? `・${r.memo}` : ""}{r.tags ? `・#${splitList(r.tags).join(" #")}` : ""}</span>
                      </td>
                      <td className="cat only-wide"><CatLabel category={effectiveCategory(r)} slot={slots[categoryOf(r)] ?? 0} /></td>
                      <td className={`amt${amt < 0 ? " neg" : ""}`}>{yen(amt)}</td>
                      <td className="memo only-wide" title={[r.memo, r.tags].filter(Boolean).join(" / ") || undefined}>
                        {splitList(r.tags).map((t) => <span key={t} className="tag">{t}</span>)}{r.memo}
                      </td>
                      <td className="row-copy">
                        <button
                          className="icon-btn plain" onClick={(e) => { e.stopPropagation(); copyRows([r]); }}
                          aria-label={`${r.store || "店名なし"} の行をコピー`} title="この行をコピー"
                        >
                          <IconCopy size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {filtered.length > LIMIT && (
                <tfoot>
                  <tr><td colSpan={7} className="xs muted" style={{ fontWeight: 400 }}>先頭 {LIMIT} 件を表示（全 {filtered.length.toLocaleString()} 件）。フィルタで絞り込んでください。</td></tr>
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

      {linking !== null && (
        <StoreLinkSheet
          names={unregistered} initial={linking || null} rows={k.rows} inPeriod={(r) => month === "all" || inP(`${rowMonth(r)}-01`, month)}
          lex={lex} categories={categories} busy={k.busy} onLink={k.linkStore} onClose={() => setLinking(null)}
        />
      )}

      {pasting && clip.length > 0 && (
        <PasteSheet
          rows={clip} title="ペースト" initialDate={defaultDateIn(month, todayISO(new Date()))} book={book} busy={k.busy}
          onAdd={async (list) => !!(await k.add(list))} onClose={() => setPasting(false)}
        />
      )}

      {(selected === "new" || selectedRow) && (
        <TxEditor key={selected ?? ""} row={selectedRow} {...formProps} onClose={() => setSelected(null)} />
      )}
    </section>
  );
}
