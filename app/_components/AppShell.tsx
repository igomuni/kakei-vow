"use client";

// アプリの骨組み: 上の見出しとタブ、一覧では横スクロールの月の選択、画面の切り替え、トースト。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { categoryOptions } from "@/app/lib/categories";
import { categorize } from "@/app/lib/parse";
import { categoryOf, categorySlots, currentMonth, monthsWithData, shiftMonth, UNCATEGORIZED } from "@/app/lib/summary";
import { useKakei } from "@/app/_components/useKakei";
import InputView from "@/app/_components/InputView";
import ListView from "@/app/_components/ListView";
import MonthStrip from "@/app/_components/MonthStrip";
import { inPeriod } from "@/app/lib/period";
import { isMonthly, rowMonth } from "@/app/lib/transactions";
import SettingsView from "@/app/_components/SettingsView";
import Welcome from "@/app/_components/Welcome";

const VIEWS = [
  { id: "input", label: "入力" },
  { id: "list", label: "一覧" },
  { id: "settings", label: "設定" },
] as const;
type View = (typeof VIEWS)[number]["id"];

const viewFromHash = (): View => {
  const h = typeof window === "undefined" ? "" : window.location.hash.replace(/^#\/?/, "");
  if (h === "summary") return "list"; // 分析は一覧の右に移った
  return (VIEWS.find((v) => v.id === h)?.id ?? "input") as View;
};

export default function AppShell() {
  const k0 = useKakei();
  // 帳簿: 空＝月次（ふだんの家計）。特殊帳簿（里帰り・引越 など）は選んだときだけ一覧・分析に出す。
  const [book, setBook] = useState("");
  const books = useMemo(
    () => [...new Set(k0.rows.filter((r) => !isMonthly(r)).map((r) => r.book.trim()))].sort(),
    [k0.rows],
  );
  const bookRows = useMemo(
    () => k0.rows.filter((r) => (book === "" ? isMonthly(r) : r.book.trim() === book)),
    [k0.rows, book],
  );
  const k = useMemo(() => ({ ...k0, rows: bookRows }), [k0, bookRows]);
  const [view, setView] = useState<View>("input");
  const [month, setMonth] = useState(currentMonth());
  const [monthPinned, setMonthPinned] = useState(false);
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
    if (!k0.toast) return;
    const t = setTimeout(() => k0.setToast(null), k0.toast.kind === "error" ? 6000 : 2600);
    return () => clearTimeout(t);
  }, [k0.toast, k0]);

  const months = useMemo(() => monthsWithData(k.rows), [k.rows]);
  const now = currentMonth();
  const maxMonth = months[0] && months[0] > now ? months[0] : now;
  const minMonth = months[months.length - 1] ?? now;
  // 選べる月（古い順・データの無い月も間を埋める）
  const monthOptions = useMemo(() => {
    const out: string[] = [];
    for (let m = maxMonth; m >= minMonth && out.length < 600; m = shiftMonth(m, -1)) out.push(m);
    return out.reverse();
  }, [maxMonth, minMonth]);
  const monthCounts = useMemo(() => {
    const c = new Map<string, number>();
    for (const r of k.rows) {
      const m = rowMonth(r);
      c.set(m, (c.get(m) ?? 0) + 1);
    }
    return c;
  }, [k.rows]);

  // 今月にデータが無ければ、データのある最新の月を出す（利用者が月を動かすまで）
  useEffect(() => {
    if (monthPinned || !months.length) return;
    if (!months.some((m) => inPeriod(`${m}-01`, month))) setMonth(months.includes(now) ? now : months[0]);
  }, [months, month, monthPinned, now]);
  const pickMonth = (m: string) => {
    setMonth(m);
    setMonthPinned(true);
  };

  const slots = useMemo(() => categorySlots(k0.rows), [k0.rows]);
  const categories = useMemo(
    () => categoryOptions(
      Object.keys(slots),
      k.dict.shared.rules.map(([, c]) => c),
      Object.values(k.dict.shared.stores),
      k0.rows.map(categoryOf).filter((c) => c !== UNCATEGORIZED),
    ),
    [slots, k0.dict, k0.rows],
  );
  const { dict } = k;
  const resolve = useCallback((store: string) => categorize(dict, store, dict.default_ledger), [dict]);

  const toast = k.toast && <div className={`toast ${k.toast.kind}`} role={k.toast.kind === "error" ? "alert" : "status"} key={k.toast.id}>{k.toast.text}</div>;

  if (k.mode === "welcome") {
    return <>{<Welcome k={k0} />}{toast}</>;
  }

  return (
    <>
      <header className="header" ref={headerRef}>
        <div className="header-top">
          <h1>家計簿</h1>
          {k.mode === "demo" && <span className="badge" title="ダミーデータ・保存されません">デモ</span>}
          <span className="grow" />
          {view === "list" && books.length > 0 && (
            <select className="select book-select" aria-label="帳簿" value={book} onChange={(e) => setBook(e.target.value)}>
              <option value="">月次</option>
              {books.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          )}
          {k.signedIn && k.book && <a className="xs muted" href={k.book.url} target="_blank" rel="noreferrer">シートを開く</a>}
        </div>
        <nav className="tabs" role="tablist" aria-label="画面">
          {VIEWS.map(({ id, label }) => (
            <button key={id} className="tab" role="tab" aria-selected={view === id} onClick={() => go(id)}>{label}</button>
          ))}
        </nav>
        {view === "list" && <MonthStrip months={monthOptions} value={month} counts={monthCounts} onChange={pickMonth} />}
      </header>

      <main className={`main${view === "list" || view === "input" ? " wide" : ""}`}>
        {view === "input" && <InputView k={k0} slots={slots} categories={categories} resolve={resolve} />}
        {view === "list" && (
          <ListView k={k} month={month} months={monthOptions} setMonth={pickMonth} slots={slots} categories={categories} resolve={resolve} book={book} />
        )}
        {view === "settings" && <SettingsView k={k0} />}
      </main>
      {toast}
    </>
  );
}
