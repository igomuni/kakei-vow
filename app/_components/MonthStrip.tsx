"use client";

// ヘッダーの下の、横にスクロールできる月の選択。左が古く右が新しい。先頭に「すべて」。
import { useEffect, useRef } from "react";

type Props = {
  months: string[]; // 古い順
  value: string; // "YYYY-MM" または "all"
  counts: Map<string, number>;
  onChange: (m: string) => void;
};

export default function MonthStrip({ months, value, counts, onChange }: Props) {
  const box = useRef<HTMLDivElement>(null);

  // 選んだ月が見えるように横へ寄せる
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [value, months.length]);

  return (
    <div className="month-strip" ref={box} role="group" aria-label="月">
      <button className="month" aria-pressed={value === "all"} onClick={() => onChange("all")}>
        <span className="y">全期間</span>
        <span className="m">すべて</span>
      </button>
      {months.map((m, i) => {
        const [y, mo] = m.split("-");
        const n = counts.get(m) ?? 0;
        return (
          <button key={m} className={`month${n === 0 ? " none" : ""}`} aria-pressed={value === m} onClick={() => onChange(m)} title={`${y}年${Number(mo)}月・${n} 件`}>
            <span className="y">{mo === "01" || i === 0 ? `${y}年` : " "}</span>
            <span className="m">{Number(mo)}月</span>
          </button>
        );
      })}
    </div>
  );
}
