"use client";

// 費目の内訳のドーナツ型の円グラフ。押すとその費目で絞り込む。真ん中に合計（指した費目があればその額と割合）。
// 色は費目ごとに固定（slot）。色のない費目はまとめて「その他」の灰色にする。
import { useState } from "react";

export type Slice = { key: string; label: string; value: number; slot: number; selectable: boolean };

type Props = {
  slices: Slice[]; // 正の値だけ。大きい順
  active: string | null;
  onSelect: (key: string) => void;
  format: (n: number) => string;
  size?: number;
  ariaLabel: string;
};

const TAU = Math.PI * 2;

function arc(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  const full = a1 - a0 >= TAU - 1e-6;
  if (full) a1 = a0 + TAU - 1e-4;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const p = (r: number, a: number) => `${(cx + r * Math.sin(a)).toFixed(2)} ${(cy - r * Math.cos(a)).toFixed(2)}`;
  return `M${p(r1, a0)}A${r1} ${r1} 0 ${large} 1 ${p(r1, a1)}L${p(r0, a1)}A${r0} ${r0} 0 ${large} 0 ${p(r0, a0)}Z`;
}

export default function PieChart({ slices, active, onSelect, format, size = 168, ariaLabel }: Props) {
  const [hover, setHover] = useState<string | null>(null);
  const total = slices.reduce((s, x) => s + x.value, 0);
  const c = size / 2;
  const r1 = c - 2;
  const r0 = r1 * 0.6;
  const focus = slices.find((s) => s.key === (hover ?? active)) ?? null;

  let a = 0;
  return (
    <div className="pie" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={ariaLabel}>
        {total > 0 && slices.map((s) => {
          const a0 = a;
          a += (s.value / total) * TAU;
          const on = !active || active === s.key;
          return (
            <path
              key={s.key} d={arc(c, c, s.key === (hover ?? active) ? r0 - 2 : r0, s.key === (hover ?? active) ? r1 + 2 : r1, a0, a)}
              className={`slice${on ? "" : " off"}${s.selectable ? " click" : ""}`} style={{ fill: `var(--c${s.slot})` }}
              onPointerEnter={() => setHover(s.key)} onPointerLeave={() => setHover(null)}
              onClick={() => s.selectable && onSelect(s.key)}
            >
              <title>{`${s.label} ${format(s.value)}（${Math.round((s.value / total) * 100)}%）`}</title>
            </path>
          );
        })}
      </svg>
      <div className="pie-center" aria-hidden="true">
        <span className="pie-label">{focus ? focus.label : "合計"}</span>
        <span className="pie-value">{format(focus ? focus.value : total)}</span>
        {focus && total > 0 && <span className="pie-pct">{Math.round((focus.value / total) * 100)}%</span>}
      </div>
    </div>
  );
}
