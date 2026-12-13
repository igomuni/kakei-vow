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

  // 金額は貼り付ける前に 1 行ずつ直せる（空のままならもとの金額）
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const amountFor = (r: TxRow): number | null => {
    const t = (amounts[r.uid] ?? "").replace(/[,¥円\s]/g, "");
    if (t === "") return amountOf(r);
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  };
  const edited = rows.map((r) => ({ ...r, amount: String(amountFor(r) ?? amountOf(r)) }));
  const amountsOk = rows.every((r) => amountFor(r) !== null);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && amountsOk;
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));

  async function submit() {
    if (!valid) return;
    const ok = await onAdd(cloneRows(edited, { date, mode, book }));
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
              {sorted.map((r) => (
                <li key={r.uid}>
                  <span className="faint num">{/^\d{4}-\d{2}-\d{2}$/.test(date) ? clonedDate(r.date, date, mode).slice(5).replace("-", "/") : "—"}</span>
                  <span className="grow">{r.store || "（店名なし）"}</span>
                  <input
                    className={`input num paste-amount${amountFor(r) === null ? " invalid" : ""}`} inputMode="numeric"
                    value={amounts[r.uid] ?? String(amountOf(r))} onChange={(e) => setAmounts({ ...amounts, [r.uid]: e.target.value })}
                    aria-label={`${r.store || "店名なし"} の金額`}
                  />
                </li>
              ))}
            </ul>
            <p className="xs faint">合計 {yen(sum(edited))}。金額はここで直せます。店名・費目・タグ・メモはそのまま、新しい取引として追加します。</p>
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
