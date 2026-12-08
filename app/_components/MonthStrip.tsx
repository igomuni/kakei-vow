"use client";

// ヘッダーの下の月の選択。左に「すべて」と年の選択を固定し、その右に横スクロールの月（左が古く右が新しい）。
// 年の選択は、スクロールして左端に見えている月の年に切り替わる。年を選ぶとその年の 1 月（なければ最初の月）へスクロールする。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Props = {
  months: string[]; // 古い順
  value: string; // "YYYY-MM" または "all"
  counts: Map<string, number>;
  onChange: (m: string) => void;
};

export default function MonthStrip({ months, value, counts, onChange }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const years = useMemo(() => [...new Set(months.map((m) => m.slice(0, 4)))], [months]);
  const [year, setYear] = useState(() => (value === "all" ? months.at(-1) ?? "" : value).slice(0, 4));

  // 左端に見えている月の年を、年の選択に映す
  const syncYear = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const left = el.getBoundingClientRect().left;
    const chips = el.querySelectorAll<HTMLElement>("[data-month]");
    for (const c of chips) {
      if (c.getBoundingClientRect().right > left + 12) {
        const y = c.dataset.month!.slice(0, 4);
        setYear((cur) => (cur === y ? cur : y));
        return;
      }
    }
  }, []);

  // 選んだ月が見えるように横へ寄せる
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    el?.scrollIntoView({ block: "nearest", inline: "center" });
    if (!el && box.current) box.current.scrollLeft = box.current.scrollWidth; // 「すべて」のときは最新の月を見せる
    requestAnimationFrame(syncYear);
  }, [value, months.length, syncYear]);

  const jumpYear = (y: string) => {
    setYear(y);
    const el = box.current;
    const chip = el?.querySelector<HTMLElement>(`[data-month^="${y}-"]`);
    if (el && chip) el.scrollTo({ left: chip.offsetLeft - el.offsetLeft - 4, behavior: "smooth" });
  };

  return (
    <div className="month-bar">
      <div className="month-fixed">
        <button className="month" aria-pressed={value === "all"} onClick={() => onChange("all")}>
          <span className="y">全期間</span>
          <span className="m">すべて</span>
        </button>
        <select className="select compact year-select" value={year} onChange={(e) => jumpYear(e.target.value)} aria-label="年へ移動">
          {years.map((y) => <option key={y} value={y}>{y}年</option>)}
        </select>
      </div>
      <div className="month-strip" ref={box} role="group" aria-label="月" onScroll={syncYear}>
        {months.map((m, i) => {
          const [y, mo] = m.split("-");
          const n = counts.get(m) ?? 0;
          return (
            <button key={m} data-month={m} className={`month${n === 0 ? " none" : ""}`} aria-pressed={value === m} onClick={() => onChange(m)} title={`${y}年${Number(mo)}月・${n} 件`}>
              <span className="y">{mo === "01" || i === 0 ? `${y}年` : " "}</span>
              <span className="m">{Number(mo)}月</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
