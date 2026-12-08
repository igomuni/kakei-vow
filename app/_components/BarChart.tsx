"use client";

// 単系列の縦棒グラフ（SVG）。ホバー/タップで値を出し、onSelect があれば棒を押して選べる。
import { useEffect, useRef, useState } from "react";

export type Bar = { key: string; label: string; tick?: string; value: number };

type Props = {
  bars: Bar[];
  active?: string; // 強調する棒
  height?: number;
  format: (n: number) => string;
  axis: (n: number) => string; // 目盛りの表記
  onSelect?: (key: string) => void;
  ariaLabel: string;
};

const PAD_T = 10;
const PAD_B = 18;
const PAD_L = 40;

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

export default function BarChart({ bars, active, height = 160, format, axis, onSelect, ariaLabel }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  // 実際の幅を座標系にする（文字が縮まないように）
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const max = niceMax(Math.max(0, ...bars.map((b) => b.value)));
  const plotH = height - PAD_T - PAD_B;
  const step = (W - PAD_L) / Math.max(1, bars.length);
  const bw = Math.max(2, Math.min(28, step * 0.6));
  const y = (v: number) => PAD_T + plotH - (Math.max(0, v) / max) * plotH;

  return (
    <div className="chart" onMouseLeave={() => setHover(null)}>
      <div ref={box}>
        <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={ariaLabel}>
          {[0.5, 1].map((f) => (
            <g key={f}>
              <line className="gridline" x1={PAD_L} x2={W} y1={y(max * f)} y2={y(max * f)} />
              <text x={PAD_L - 6} y={y(max * f) + 3.5} textAnchor="end">{axis(max * f)}</text>
            </g>
          ))}
          <line className="baseline" x1={PAD_L} x2={W} y1={y(0)} y2={y(0)} />
          <text x={PAD_L - 6} y={y(0) + 3.5} textAnchor="end">0</text>
          {bars.map((b, i) => {
            const cx = PAD_L + step * i + step / 2;
            const h = Math.max(b.value > 0 ? 1 : 0, y(0) - y(b.value));
            const on = active === undefined || b.key === active;
            return (
              <g key={b.key}>
                {h > 0 && <rect className={`bar${on ? " on" : ""}${hover === i ? " hover" : ""}`} x={cx - bw / 2} y={y(0) - h} width={bw} height={h} rx={2} />}
                {b.tick && <text x={cx} y={height - 4} textAnchor="middle" className={active !== undefined && on ? "on" : undefined}>{b.tick}</text>}
                <rect
                  x={cx - step / 2} y={0} width={step} height={height} fill="transparent"
                  role={onSelect ? "button" : undefined} tabIndex={onSelect ? 0 : undefined} aria-label={onSelect ? `${b.label}を開く` : undefined}
                  onMouseEnter={() => setHover(i)}
                  onClick={() => (onSelect ? onSelect(b.key) : setHover(i))}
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
      {hover !== null && bars[hover] && (
        <div
          className="tip num"
          style={{
            left: 12 + Math.min(W - 50, Math.max(50, PAD_L + step * hover + step / 2)),
            top: 8 + Math.min(y(bars[hover].value), y(0) - 2),
          }}
        >
          {bars[hover].label} {format(bars[hover].value)}
        </div>
      )}
    </div>
  );
}
