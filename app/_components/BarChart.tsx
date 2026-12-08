"use client";

// 単系列の縦棒グラフ（SVG）。ホバー/タップで値を出す。凡例は持たない（1系列）。
import { useEffect, useRef, useState } from "react";

export type Bar = { key: string; label: string; tick?: string; value: number };

type Props = {
  bars: Bar[];
  active?: string; // 強調する棒（他は薄く）
  color?: string;
  height?: number;
  format: (n: number) => string;
  onSelect?: (key: string) => void;
  ariaLabel: string;
};

const PAD_T = 14;
const PAD_B = 22;
const PAD_L = 4;

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

export default function BarChart({ bars, active, color = "var(--accent)", height = 180, format, onSelect, ariaLabel }: Props) {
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
  const bw = Math.max(3, Math.min(40, step * 0.62));
  const y = (v: number) => PAD_T + plotH - (Math.max(0, v) / max) * plotH;
  const shown = hover ?? (active ? bars.findIndex((b) => b.key === active) : -1);

  return (
    <div className="chart" ref={box} onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={ariaLabel}>
        {[0.5, 1].map((f) => (
          <line key={f} className="gridline" x1={0} x2={W} y1={y(max * f)} y2={y(max * f)} strokeDasharray="3 4" />
        ))}
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="var(--line-strong)" />
        {bars.map((b, i) => {
          const cx = PAD_L + step * i + step / 2;
          const h = Math.max(b.value > 0 ? 2 : 0, y(0) - y(b.value));
          const r = Math.min(4, bw / 2, h);
          const top = y(0) - h;
          // 上だけ角を丸めた棒（基線側は四角）
          const d = h > 0
            ? `M${cx - bw / 2},${y(0)} V${top + r} Q${cx - bw / 2},${top} ${cx - bw / 2 + r},${top} H${cx + bw / 2 - r} Q${cx + bw / 2},${top} ${cx + bw / 2},${top + r} V${y(0)} Z`
            : "";
          const dim = active !== undefined && b.key !== active && hover !== i;
          return (
            <g key={b.key}>
              {d && <path className={`bar${dim ? " dim" : ""}`} d={d} fill={color} />}
              {b.tick && <text x={cx} y={height - 6} textAnchor="middle">{b.tick}</text>}
              <rect
                x={cx - step / 2} y={0} width={step} height={height} fill="transparent"
                onMouseEnter={() => setHover(i)}
                onClick={() => (onSelect ? onSelect(b.key) : setHover(i))}
                style={{ cursor: onSelect ? "pointer" : "default" }}
              >
                <title>{`${b.label}: ${format(b.value)}`}</title>
              </rect>
            </g>
          );
        })}
      </svg>
      {shown >= 0 && bars[shown] && (
        <div
          className="tip num"
          style={{
            left: `${Math.min(84, Math.max(16, ((PAD_L + step * shown + step / 2) / W) * 100))}%`,
            top: `${(Math.min(y(bars[shown].value), y(0) - 2) / height) * 100}%`,
            marginTop: -8,
          }}
        >
          {bars[shown].label} {format(bars[shown].value)}
        </div>
      )}
    </div>
  );
}
