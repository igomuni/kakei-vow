"use client";

// ヘッダーの下の期間の選択。左に「すべて」と、いま見えている年のボタンを固定（横スクロールで年が入れ替わる）。
// 右は横スクロールの月（左が古く右が新しい）で、年の変わり目に年のボタンを挟む。
// 年のボタン = その年の 1〜12 月。月を押す = その月。Shift＋クリック（スマホは長押し）= 範囲を広げる。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { extendPeriod, periodBounds, yearPeriod, type Period } from "@/app/lib/period";

type Props = {
  months: string[]; // 古い順
  value: Period;
  counts: Map<string, number>;
  onChange: (p: Period) => void;
};

const LONG_PRESS_MS = 450;
// 左端にそろえたボタンと枠の間のすき間（px）。ボタンどうしの間隔（CSS の gap）と同じにして、前のボタンが少しも見えないようにする
const EDGE = 4;

export default function MonthStrip({ months, value, counts, onChange }: Props) {
  const box = useRef<HTMLDivElement>(null);
  // 並びの中で押して選んだときは、スクロール位置を動かさない（その場で選択が変わるだけ）
  const pickedHere = useRef(false);
  const press = useRef<{ timer: ReturnType<typeof setTimeout> | null; fired: boolean }>({ timer: null, fired: false });
  const range = periodBounds(value);
  const [year, setYear] = useState(() => (range?.to ?? months.at(-1) ?? "").slice(0, 4));
  const yearCount = useMemo(() => {
    const c = new Map<string, number>();
    for (const m of months) c.set(m.slice(0, 4), (c.get(m.slice(0, 4)) ?? 0) + (counts.get(m) ?? 0));
    return c;
  }, [months, counts]);

  // 左端に見えている月の年を、固定の年ボタンに映す
  const syncYear = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const left = el.getBoundingClientRect().left;
    for (const c of el.querySelectorAll<HTMLElement>("[data-month]")) {
      if (c.getBoundingClientRect().right > left + 12) {
        const y = c.dataset.month!.slice(0, 4);
        setYear((cur) => (cur === y ? cur : y));
        return;
      }
    }
  }, []);

  // 選んだ期間の終わりが見えるように横へ寄せる
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (pickedHere.current) {
      pickedHere.current = false;
      requestAnimationFrame(syncYear);
      return;
    }
    const box0 = el.getBoundingClientRect().left;
    const xOf = (c: Element) => el.scrollLeft + c.getBoundingClientRect().left - box0 - EDGE;
    // 最後の年も左端まで寄せられるよう、末尾に余白を足す
    const spacer = el.lastElementChild as HTMLElement | null;
    const lastYear = [...el.querySelectorAll<HTMLElement>("[data-year]")].at(-1);
    const lastChip = spacer?.previousElementSibling;
    if (spacer && lastYear && lastChip) {
      const span = lastChip.getBoundingClientRect().right - lastYear.getBoundingClientRect().left;
      spacer.style.width = `${Math.max(0, el.clientWidth - span - EDGE * 3)}px`;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    // 「すべて」のときは最新の月を右端に見せる
    let left = lastChip ? el.scrollLeft + lastChip.getBoundingClientRect().right - box0 + EDGE - el.clientWidth : maxScroll;
    if (range) {
      // 年なら年のボタンを左端に。範囲なら始まりを左端に（収まらなければ終わりの月が見えるように）。1 か月なら中央に。
      const isYear = value === yearPeriod(range.from.slice(0, 4));
      const startEl = el.querySelector<HTMLElement>(isYear ? `[data-year="${range.from.slice(0, 4)}"]` : `[data-month="${range.from}"]`);
      const endEl = el.querySelector<HTMLElement>(`[data-month="${range.to}"]`);
      if (startEl && endEl) {
        const start = xOf(startEl);
        const end = el.scrollLeft + endEl.getBoundingClientRect().right - box0 + 4;
        const fits = end - start <= el.clientWidth;
        left = range.from === range.to ? start - (el.clientWidth - (end - start)) / 2 : fits || isYear ? start : end - el.clientWidth;
      }
    }
    // 左端で月が途中で切れないよう、ボタンの頭にそろえる（スクロールの端を越えない範囲で）
    const starts = [...el.children].filter((c) => c !== spacer).map(xOf).filter((x) => x <= maxScroll + 1);
    const snapped = starts.find((x) => x >= left - 1) ?? starts.at(-1) ?? 0;
    el.scrollTo({ left: Math.max(0, snapped) });
    requestAnimationFrame(syncYear);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, months.length, syncYear]);

  const pick = (m: string, extend: boolean) => onChange(extend ? extendPeriod(value, m) : m);
  const startPress = (m: string) => {
    press.current.fired = false;
    press.current.timer = setTimeout(() => {
      press.current.fired = true;
      pick(m, true);
      navigator.vibrate?.(10);
    }, LONG_PRESS_MS);
  };
  const endPress = () => {
    if (press.current.timer) clearTimeout(press.current.timer);
    press.current.timer = null;
  };

  const yearBtn = (y: string, pinned = false) => {
    const on = value === yearPeriod(y);
    return (
      <button
        key={`y${y}`} data-year={pinned ? undefined : y} className={`month year-btn${pinned ? " pinned" : ""}`} aria-pressed={on}
        onClick={() => onChange(yearPeriod(y))} title={`${y}年 1〜12月・${yearCount.get(y) ?? 0} 件`}
      >
        <span className="m">{y}年</span>
      </button>
    );
  };

  return (
    <div className="month-bar" onClickCapture={() => (pickedHere.current = true)} onPointerDownCapture={() => (pickedHere.current = true)}>
      <div className="month-fixed">
        <button className="month" aria-pressed={value === "all"} onClick={() => onChange("all")}>
          <span className="y">全期間</span>
          <span className="m">すべて</span>
        </button>
        {year && yearBtn(year, true)}
      </div>
      <div className="month-strip" ref={box} role="group" aria-label="月（Shift＋クリックまたは長押しで範囲）" onScroll={syncYear}>
        {months.map((m, i) => {
          const [y, mo] = m.split("-");
          const n = counts.get(m) ?? 0;
          const inRange = !!range && m >= range.from && m <= range.to;
          const edge = !!range && (m === range.from || m === range.to);
          return [
            (mo === "01" || i === 0) && yearBtn(y),
            <button
              key={m} data-month={m}
              className={`month${n === 0 ? " none" : ""}${inRange ? " in-range" : ""}`}
              aria-pressed={edge}
              onClick={(e) => {
                if (press.current.fired) return;
                pick(m, e.shiftKey);
              }}
              onPointerDown={(e) => e.pointerType !== "mouse" && startPress(m)}
              onPointerUp={endPress} onPointerLeave={endPress} onPointerCancel={endPress}
              onContextMenu={(e) => e.preventDefault()}
              title={`${y}年${Number(mo)}月・${n} 件（Shift＋クリック・長押しで範囲）`}
            >
              <span className="m">{Number(mo)}月</span>
            </button>,
          ];
        })}
        <div className="strip-spacer" aria-hidden="true" />
      </div>
    </div>
  );
}
