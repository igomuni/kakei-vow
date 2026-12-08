"use client";

// 横にスクロールできる縦棒グラフ（全期間の月の推移など）。目盛りは左に固定。
// 棒を押すと選べ、選んだ棒が見える位置へ自動で寄せる。
import { useEffect, useRef, useState } from "react";
import type { Bar } from "@/app/_components/BarChart";

type Props = {
  bars: Bar[];
  active?: string;
  range?: { from: string; to: string }; // この範囲の棒を強調（key が "YYYY-MM" のとき）
  height?: number;
  step?: number; // 1本ぶんの幅（px）
  format: (n: number) => string;
  axis: (n: number) => string;
  onSelect?: (key: string) => void;
  ariaLabel: string;
};

const PAD_T = 10;
const PAD_B = 30;
const AXIS_W = 40;

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

export default function ScrollBarChart({ bars, active, range, height = 160, step = 30, format, axis, onSelect, ariaLabel }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const max = niceMax(Math.max(0, ...bars.map((b) => b.value)));
  const plotH = height - PAD_T - PAD_B;
  const y = (v: number) => PAD_T + plotH - (Math.max(0, v) / max) * plotH;
  const W = Math.max(1, bars.length) * step;
  const bw = Math.min(20, step * 0.62);
  const activeIdx = active ? bars.findIndex((b) => b.key === active) : -1;

  // 選んだ棒（無ければ最新）が見えるように寄せる
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const i = activeIdx >= 0 ? activeIdx : bars.length - 1;
    const target = i * step + step / 2 - el.clientWidth / 2;
    el.scrollTo({ left: Math.max(0, Math.min(target, W - el.clientWidth)) });
  }, [activeIdx, bars.length, step, W]);

  return (
    <div className="schart" onMouseLeave={() => setHover(null)}>
      <svg className="schart-axis" width={AXIS_W} height={height} aria-hidden="true">
        {[0, 0.5, 1].map((f) => (
          <text key={f} x={AXIS_W - 6} y={y(max * f) + 3.5} textAnchor="end">{f === 0 ? "0" : axis(max * f)}</text>
        ))}
      </svg>
      <div className="schart-scroll" ref={scroller}>
        <svg width={W} height={height} role="img" aria-label={ariaLabel}>
          {[0.5, 1].map((f) => <line key={f} className="gridline" x1={0} x2={W} y1={y(max * f)} y2={y(max * f)} />)}
          <line className="baseline" x1={0} x2={W} y1={y(0)} y2={y(0)} />
          {bars.map((b, i) => {
            const cx = step * i + step / 2;
            const h = Math.max(b.value > 0 ? 1 : 0, y(0) - y(b.value));
            const on = range ? b.key >= range.from && b.key <= range.to : i === activeIdx;
            const [yy, mm] = b.key.split("-");
            return (
              <g key={b.key}>
                {h > 0 && <rect className={`bar${on ? " on" : ""}${hover === i ? " hover" : ""}`} x={cx - bw / 2} y={y(0) - h} width={bw} height={h} rx={2} />}
                <text x={cx} y={height - PAD_B + 13} textAnchor="middle" className={on ? "on" : undefined}>{Number(mm)}</text>
                {(mm === "01" || i === 0) && <text x={cx} y={height - PAD_B + 26} textAnchor="middle" className="year">{yy}</text>}
                <rect
                  x={cx - step / 2} y={0} width={step} height={height} fill="transparent"
                  role={onSelect ? "button" : undefined} tabIndex={onSelect ? 0 : undefined} aria-label={onSelect ? `${b.label}を開く` : undefined}
                  onMouseEnter={() => setHover(i)}
                  onClick={() => onSelect?.(b.key)}
                  onKeyDown={(e) => {
                    if (onSelect && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      onSelect(b.key);
                    }
                  }}
                  style={{ cursor: onSelect ? "pointer" : "default", outline: "none" }}
                />
              </g>
            );
          })}
        </svg>
      </div>
      {(hover ?? activeIdx) >= 0 && bars[hover ?? activeIdx] && (
        <div className="schart-value num">
          {bars[hover ?? activeIdx].label} <b>{format(bars[hover ?? activeIdx].value)}</b>
        </div>
      )}
    </div>
  );
}
