"use client";

// チェックボックス付きの複数選択コンボボックス（igomuni/nihon-no-yosan の MultiSelectCombo を移植）。
// ボタン → ドロップダウン（body 直下）→ 外側を押すと閉じる。
// 選択の値: 空配列 = すべて（絞り込みなし）、[NONE_SELECTED] = なし（0 件）、それ以外 = 選んだものだけ。
// 個別のチェックで全部そろったら空配列（すべて）に、全部外したら [NONE_SELECTED]（なし）にする。
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { NONE_SELECTED } from "@/app/lib/filter";

type Props = {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  render?: (option: string) => ReactNode; // 選択肢の見た目（既定は文字だけ）
  counts?: Map<string, number>;
};

type Rect = { top: number; left: number; width: number; maxHeight: number };

export default function MultiSelectCombo({ label, options, selected, onChange, render, counts }: Props) {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<Rect | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const none = selected.includes(NONE_SELECTED);
  const effective = none ? [] : selected.length === 0 ? options : options.filter((o) => selected.includes(o));
  const allSelected = !none && (selected.length === 0 || options.every((o) => selected.includes(o)));
  const display = none ? "なし（0 件）" : allSelected ? `すべて（${options.length}）` : effective.length === 1 ? effective[0] : `選択中（${effective.length}/${options.length}）`;

  const measure = () => {
    const b = buttonRef.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    setRect({ top: r.bottom + 2, left: r.left, width: Math.max(r.width, 200), maxHeight: Math.max(160, window.innerHeight - r.bottom - 16) });
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!wrapRef.current?.contains(t) && !popRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open]);

  const emit = (next: string[]) => onChange(next.length === 0 ? [NONE_SELECTED] : options.every((o) => next.includes(o)) ? [] : next);
  const toggle = (o: string) => emit(effective.includes(o) ? effective.filter((x) => x !== o) : [...effective, o]);
  const toggleAll = () => onChange(allSelected ? [NONE_SELECTED] : []);

  return (
    <div ref={wrapRef} className="combo">
      <button
        ref={buttonRef} type="button" className={`combo-button${allSelected ? " all" : none ? " none" : ""}`}
        aria-label={label} aria-expanded={open} aria-haspopup="listbox"
        onClick={() => {
          if (!open) measure();
          setOpen(!open);
        }}
      >
        <span className="combo-text">{display}</span>
        <span aria-hidden="true" className="combo-caret">{open ? "▴" : "▾"}</span>
      </button>
      {open && rect && createPortal(
        <div ref={popRef} className="combo-pop" style={{ top: rect.top, left: rect.left, width: rect.width, maxHeight: rect.maxHeight }} role="listbox" aria-multiselectable="true">
          <label className="combo-item head">
            <input type="checkbox" checked={allSelected} ref={(el) => { if (el) el.indeterminate = !allSelected && !none; }} onChange={toggleAll} />
            <span>すべて選択/解除</span>
          </label>
          {options.map((o) => (
            <label key={o} className="combo-item">
              <input type="checkbox" checked={effective.includes(o)} onChange={() => toggle(o)} />
              <span className="grow">{render ? render(o) : o}</span>
              {counts && <span className="num faint">{counts.get(o) ?? 0}</span>}
            </label>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
