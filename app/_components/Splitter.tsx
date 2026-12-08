"use client";

// ペインの間のつまみ。ドラッグ（またはキーボードの ←→）で隣のペインの幅を変える。PC のみ表示。
// dir: 1 = 右へ動かすと広がる（左のペイン）、-1 = 左へ動かすと広がる（右のペイン）。ダブルクリックで既定の幅に戻す。
import type { KeyboardEvent, PointerEvent } from "react";

export type WidthLimits = { def: number; min: number; max: number };

type Props = { label: string; width: number; limits: WidthLimits; dir: 1 | -1; onChange: (w: number) => void };

export default function Splitter({ label, width, limits, dir, onChange }: Props) {
  const clamp = (w: number) => Math.round(Math.min(limits.max, Math.max(limits.min, w)));
  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = width;
    const move = (ev: globalThis.PointerEvent) => onChange(clamp(w0 + dir * (ev.clientX - x0)));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.classList.remove("resizing");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    document.body.classList.add("resizing");
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 40 : 10;
    if (e.key === "ArrowLeft") onChange(clamp(width - dir * step));
    else if (e.key === "ArrowRight") onChange(clamp(width + dir * step));
    else return;
    e.preventDefault();
  };
  return (
    <div
      className="splitter" role="separator" aria-orientation="vertical" aria-label={label} tabIndex={0}
      aria-valuenow={width} aria-valuemin={limits.min} aria-valuemax={limits.max} title={`${label}（ドラッグで変更・ダブルクリックで戻す）`}
      onPointerDown={start} onKeyDown={onKey} onDoubleClick={() => onChange(limits.def)}
    />
  );
}
