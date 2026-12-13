"use client";

// コピーした取引の貼り付け・選んだ取引の複製のシート。日付を決めて、まとめて新しい行として追加する。
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { IconX } from "@/app/_components/Icons";
import { amountOf, sum, yen } from "@/app/lib/summary";
import { clonedDate, cloneRows, type CloneDateMode } from "@/app/lib/clone";
import type { TxRow } from "@/app/lib/transactions";

type Props = {
  rows: TxRow[]; // 複製するもとの行
  title: string; // 「貼り付け」「複製」
  initialDate: string; // 日付の初期値（いま見ている期間の中）
  book: string; // 追加先の帳簿（空＝月次）
  busy?: boolean;
  onAdd: (rows: TxRow[]) => Promise<boolean>; // 追加できたら true
  onClose: () => void;
};

const PREVIEW = 8;

export default function PasteSheet({ rows, title, initialDate, book, busy, onAdd, onClose }: Props) {
  const [date, setDate] = useState(initialDate);
  // 日付がばらばらの行なら「日にちはそのまま、月だけ移す」を最初に選んでおく
  const spread = new Set(rows.map((r) => r.date)).size > 1;
  const [mode, setMode] = useState<CloneDateMode>(spread ? "month" : "same");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));

  async function submit() {
    if (!valid) return;
    const ok = await onAdd(cloneRows(rows, { date, mode, book }));
    if (ok) onClose();
  }

  return createPortal(
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="paste-title">
        <div className="pane-head">
          <h2 id="paste-title">{rows.length.toLocaleString()} 件を{title}</h2>
          <button className="icon-btn plain" onClick={onClose} aria-label="閉じる"><IconX size={18} /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <div className="form">
            <label className="field">
              <span>日付</span>
              <input className="input" type="date" value={date} max="9999-12-31" autoFocus onChange={(e) => setDate(e.target.value)} />
            </label>
            {spread && (
              <div className="paste-modes" role="radiogroup" aria-label="日付の決め方">
                <label className="check">
                  <input type="radio" name="paste-mode" checked={mode === "month"} onChange={() => setMode("month")} />
                  <span>日にちはそのまま、この日付の月に移す</span>
                </label>
                <label className="check">
                  <input type="radio" name="paste-mode" checked={mode === "same"} onChange={() => setMode("same")} />
                  <span>すべてこの日付にする</span>
                </label>
              </div>
            )}
            <ul className="paste-preview">
              {sorted.slice(0, PREVIEW).map((r) => (
                <li key={r.uid}>
                  <span className="faint num">{valid ? clonedDate(r.date, date, mode).slice(5).replace("-", "/") : "—"}</span>
                  <span className="grow">{r.store || "（店名なし）"}</span>
                  <span className="num">{yen(amountOf(r))}</span>
                </li>
              ))}
              {rows.length > PREVIEW && <li className="faint">ほか {rows.length - PREVIEW} 件</li>}
            </ul>
            <p className="xs faint">合計 {yen(sum(rows))}。店名・金額・費目・タグ・メモはそのまま、新しい取引として追加します。</p>
          </div>
          <div className="form-actions">
            <span className="grow" />
            <button type="button" className="btn" onClick={onClose}>キャンセル</button>
            <button type="submit" className="btn btn-primary" disabled={busy || !valid}>追加</button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
