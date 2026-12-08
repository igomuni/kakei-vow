"use client";

// アプリの骨組み: ナビ（スマホは下のタブ・PC は左）と画面の切り替え、トースト。
import { useCallback, useEffect, useMemo, useState } from "react";
import { categoryOptions } from "@/app/lib/categories";
import { categorize } from "@/app/lib/parse";
import { categoryOf, categorySlots, currentMonth, monthsWithData, UNCATEGORIZED } from "@/app/lib/summary";
import { useKakei } from "@/app/_components/useKakei";
import InputView from "@/app/_components/InputView";
import ListView from "@/app/_components/ListView";
import SummaryView from "@/app/_components/SummaryView";
import SettingsView from "@/app/_components/SettingsView";
import Welcome from "@/app/_components/Welcome";
import { IconAlert, IconChart, IconCheck, IconGear, IconList, IconMic } from "@/app/_components/Icons";

const VIEWS = [
  { id: "input", label: "入力", Icon: IconMic },
  { id: "list", label: "一覧", Icon: IconList },
  { id: "summary", label: "分析", Icon: IconChart },
  { id: "settings", label: "設定", Icon: IconGear },
] as const;
type View = (typeof VIEWS)[number]["id"];

const viewFromHash = (): View => {
  const h = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  return (VIEWS.find((v) => v.id === h)?.id ?? "input") as View;
};

export default function AppShell() {
  const k = useKakei();
  const [view, setView] = useState<View>("input");
  const [month, setMonth] = useState(currentMonth());
  const [monthPinned, setMonthPinned] = useState(false);

  useEffect(() => {
    setView(viewFromHash());
    const onHash = () => setView(viewFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = (v: View) => {
    if (v !== view) history.replaceState(null, "", `#${v}`);
    setView(v);
    window.scrollTo({ top: 0 });
  };

  // トーストは数秒で消す
  useEffect(() => {
    if (!k.toast) return;
    const t = setTimeout(() => k.setToast(null), k.toast.kind === "error" ? 6000 : 2600);
    return () => clearTimeout(t);
  }, [k.toast, k]);

  const months = useMemo(() => monthsWithData(k.rows), [k.rows]);
  const now = currentMonth();
  const monthRange: [string, string] = [months[months.length - 1] ?? now, months[0] && months[0] > now ? months[0] : now];

  // 今月にデータが無ければ、データのある最新の月を出す（利用者が月を動かすまで）
  useEffect(() => {
    if (monthPinned || !months.length) return;
    if (!months.includes(month)) setMonth(months.includes(now) ? now : months[0]);
  }, [months, month, monthPinned, now]);
  const pickMonth = (m: string) => {
    setMonth(m);
    setMonthPinned(true);
  };

  const slots = useMemo(() => categorySlots(k.rows), [k.rows]);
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
  const resolve = useCallback((store: string) => categorize(dict, store, dict.default_ledger), [dict]);

  if (k.mode === "welcome") {
    return (
      <>
        <Welcome k={k} />
        {k.toast && <Toast kind={k.toast.kind} text={k.toast.text} key={k.toast.id} />}
      </>
    );
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><IconMic size={18} /></div>
          <div>kakei-vow<small>音声家計簿</small></div>
        </div>
        <nav className="side-nav" aria-label="メニュー">
          {VIEWS.map(({ id, label, Icon }) => (
            <button key={id} className="side-link" aria-current={view === id ? "page" : undefined} onClick={() => go(id)}>
              <Icon size={20} />{label}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          {k.mode === "demo" ? (
            <div className="notice"><span aria-hidden="true">🧪</span><span>デモモード・変更は保存されません{k.loginReady && <><br /><button className="btn btn-sm btn-primary" style={{ marginTop: 8 }} onClick={() => void k.login()}>Google でログイン</button></>}</span></div>
          ) : k.book ? (
            <a className="small" href={k.book.url} target="_blank" rel="noreferrer">📗 {k.book.name}</a>
          ) : null}
        </div>
      </aside>

      <main className="main">
        {k.mode === "demo" && view !== "settings" && (
          <div className="demo-banner">
            <span aria-hidden="true">🧪</span>
            <span className="grow">デモ表示中・ダミーデータで、保存はされません</span>
            {k.loginReady && <button className="btn btn-sm btn-soft" onClick={k.exitDemo}>終了</button>}
          </div>
        )}
        {view === "input" && <InputView k={k} slots={slots} categories={categories} resolve={resolve} />}
        {view === "list" && (
          <ListView k={k} month={month} setMonth={pickMonth} monthRange={monthRange} slots={slots} categories={categories} resolve={resolve} />
        )}
        {view === "summary" && <SummaryView k={k} month={month} setMonth={pickMonth} monthRange={monthRange} slots={slots} />}
        {view === "settings" && <SettingsView k={k} />}
      </main>

      <nav className="tabbar" aria-label="メニュー">
        {VIEWS.map(({ id, label, Icon }) => (
          <button key={id} className="tab" aria-current={view === id ? "page" : undefined} onClick={() => go(id)}>
            <span className="tab-pill"><Icon size={22} /></span>
            {label}
          </button>
        ))}
      </nav>

      {k.toast && <Toast kind={k.toast.kind} text={k.toast.text} key={k.toast.id} />}
    </div>
  );
}

function Toast({ kind, text }: { kind: "ok" | "error"; text: string }) {
  return (
    <div className={`toast ${kind}`} role={kind === "error" ? "alert" : "status"}>
      <span className="ic">{kind === "error" ? <IconAlert size={14} /> : <IconCheck size={14} strokeWidth={2.6} />}</span>
      {text}
    </div>
  );
}
