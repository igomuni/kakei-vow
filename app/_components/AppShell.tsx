"use client";

// アプリの骨組み: 上の見出しとタブ、月次・ブックでは横スクロールの月の選択、画面の切り替え、トースト。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { categoryOptions } from "@/app/lib/categories";
import { makeLexicon } from "@/app/lib/lexicon";
import { dlog, dtime } from "@/app/lib/debug-log";
import DebugPanel from "@/app/_components/DebugPanel";
import { categoryOf, categorySlots, currentMonth, monthsWithData, shiftMonth, UNCATEGORIZED } from "@/app/lib/summary";
import { useKakei } from "@/app/_components/useKakei";
import InputView from "@/app/_components/InputView";
import ListView from "@/app/_components/ListView";
import MonthStrip from "@/app/_components/MonthStrip";
import { inPeriod } from "@/app/lib/period";
import { isMonthly, rowMonth, type TxRow } from "@/app/lib/transactions";
import SettingsView from "@/app/_components/SettingsView";
import Welcome from "@/app/_components/Welcome";

const VIEWS = [
  { id: "input", label: "入力" },
  { id: "monthly", label: "月次" },
  { id: "books", label: "ブック" },
  { id: "settings", label: "設定" },
] as const;
type View = (typeof VIEWS)[number]["id"];

const viewFromHash = (): View => {
  const h = typeof window === "undefined" ? "" : window.location.hash.replace(/^#\/?/, "");
  if (h === "summary" || h === "list") return "monthly"; // 旧「一覧」「分析」
  return (VIEWS.find((v) => v.id === h)?.id ?? "input") as View;
};

export default function AppShell() {
  const k = useKakei();
  // 月次＝ブックが空の行（ふだんの家計）。ブック（里帰り・引越 など）はブックのタブで 1 つずつ選んで見る。
  const books = useMemo(
    () => [...new Set(k.rows.filter((r) => !isMonthly(r)).map((r) => r.book.trim()))].sort((a, b) => a.localeCompare(b, "ja")),
    [k.rows],
  );
  const [pickedBook, setPickedBook] = useState("");
  const book = books.includes(pickedBook) ? pickedBook : books[0] ?? "";
  const [view, setView] = useState<View>("input");
  const headerRef = useRef<HTMLElement>(null);

  // 表の見出しを上の見出しのすぐ下に貼り付けるため、見出しの高さを CSS 変数にする
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty("--header-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, [k.mode]);

  useEffect(() => {
    setView(viewFromHash());
    const onHash = () => setView(viewFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = (v: View) => {
    if (v !== view) history.replaceState(null, "", `#/${v}`);
    setView(v);
    window.scrollTo({ top: 0 });
  };

  // トーストは数秒で消す
  useEffect(() => {
    if (!k.toast) return;
    const t = setTimeout(() => k.setToast(null), k.toast.kind === "error" ? 6000 : 2600);
    return () => clearTimeout(t);
  }, [k.toast, k]);

  const monthlyRows = useMemo(() => k.rows.filter(isMonthly), [k.rows]);
  const bookRows = useMemo(() => (book ? k.rows.filter((r) => r.book.trim() === book) : []), [k.rows, book]);
  const monthly = useMonths(monthlyRows, "latest");
  const bk = useMonths(bookRows, "all");
  const km = useMemo(() => ({ ...k, rows: monthlyRows }), [k, monthlyRows]);
  const kb = useMemo(() => ({ ...k, rows: bookRows }), [k, bookRows]);
  const pickBook = (b: string) => {
    setPickedBook(b);
    bk.reset();
  };

  const slots = useMemo(() => dtime("費目の並びを作る", () => categorySlots(k.rows)), [k.rows]);
  const categories = useMemo(
    () => categoryOptions(
      Object.keys(slots),
      k.dict.shared.rules.map(([, c]) => c),
      Object.values(k.dict.shared.stores),
      k.rows.map(categoryOf).filter((c) => c !== UNCATEGORIZED),
    ),
    [slots, k.dict, k.rows],
  );
  const { dict } = k;
  // 店名の照合・費目の推定（辞書＋これまでの取引）
  const lex = useMemo(() => dtime("店名の照合表を作る", () => makeLexicon(dict, k.rows)), [dict, k.rows]);
  // 取引が入れ替わったあと、画面に描き終えた時刻（操作ログ用）
  useEffect(() => { if (k.rows.length) dlog(`画面を描き終えた（取引 ${k.rows.length} 件）`); }, [k.rows]);

  const toast = k.toast && <div className={`toast ${k.toast.kind}`} role={k.toast.kind === "error" ? "alert" : "status"} key={k.toast.id}>{k.toast.text}</div>;

  if (k.mode === "welcome") {
    return <>{<Welcome k={k} />}{toast}<DebugPanel place="float" /></>;
  }

  return (
    <>
      <header className="header" ref={headerRef}>
        <div className="header-top">
          <h1>家計簿</h1>
          {k.mode === "demo" && <span className="badge" title="ダミーデータ・保存されません">デモ</span>}
          <span className="grow" />
          {k.signedIn && k.book && <a className="xs muted" href={k.book.url} target="_blank" rel="noreferrer">シートを開く</a>}
        </div>
        <div className="tabs-row">
          <nav className="tabs" role="tablist" aria-label="画面">
            {VIEWS.map(({ id, label }) => (
              <button key={id} className="tab" role="tab" aria-selected={view === id} onClick={() => go(id)}>{label}</button>
            ))}
          </nav>
          <DebugPanel place="tabs" />
        </div>
        {view === "monthly" && <MonthStrip months={monthly.options} value={monthly.month} counts={monthly.counts} onChange={monthly.pick} />}
        {view === "books" && books.length > 0 && (
          <div className="book-bar">
            <select className="select book-select" aria-label="ブック" value={book} onChange={(e) => pickBook(e.target.value)}>
              {books.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <MonthStrip months={bk.options} value={bk.month} counts={bk.counts} onChange={bk.pick} />
          </div>
        )}
      </header>

      <main className={`main${view === "settings" ? "" : " wide"}`}>
        {view === "input" && <InputView k={k} slots={slots} categories={categories} lex={lex} />}
        {view === "monthly" && (
          <ListView k={km} month={monthly.month} months={monthly.options} setMonth={monthly.pick} slots={slots} categories={categories} lex={lex} book="" />
        )}
        {view === "books" && (books.length > 0 ? (
          <ListView key={book} k={kb} month={bk.month} months={bk.options} setMonth={bk.pick} slots={slots} categories={categories} lex={lex} book={book} />
        ) : (
          <p className="muted empty-note">ブックはまだありません。取引のシートの book 列に名前（例: 引越）を入れると、ここで別に集計できます。</p>
        ))}
        {view === "settings" && <SettingsView k={k} />}
      </main>
      {toast}
    </>
  );
}

// 月の選択: 選べる月（古い順・データの無い月も埋める）、月ごとの件数、選んだ期間。
// start="latest" は今月（無ければデータのある最新の月）、"all" はすべて。利用者が選ぶまで追従する。
function useMonths(rows: TxRow[], start: "latest" | "all") {
  const now = currentMonth();
  const [month, setMonth] = useState<string>(start === "all" ? "all" : now);
  const [pinned, setPinned] = useState(false);
  const months = useMemo(() => monthsWithData(rows), [rows]);
  const maxMonth = months[0] && months[0] > now ? months[0] : now;
  const minMonth = months[months.length - 1] ?? now;
  const options = useMemo(() => {
    const out: string[] = [];
    for (let m = maxMonth; m >= minMonth && out.length < 600; m = shiftMonth(m, -1)) out.push(m);
    return out.reverse();
  }, [maxMonth, minMonth]);
  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const r of rows) {
      const m = rowMonth(r);
      c.set(m, (c.get(m) ?? 0) + 1);
    }
    return c;
  }, [rows]);
  useEffect(() => {
    if (pinned || start === "all" || !months.length) return;
    if (!months.some((m) => inPeriod(`${m}-01`, month))) setMonth(months.includes(now) ? now : months[0]);
  }, [months, month, pinned, now, start]);
  return {
    month,
    options,
    counts,
    pick: (m: string) => {
      setMonth(m);
      setPinned(true);
    },
    reset: () => {
      setMonth(start === "all" ? "all" : now);
      setPinned(false);
    },
  };
}
