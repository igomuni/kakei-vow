"use client";

// 取引の追加・編集シート（スマホは下から、PC は中央のダイアログ）。
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { categoryEmoji } from "@/app/lib/categories";
import { amountOf, todayISO } from "@/app/lib/summary";
import { applyPatch, effectiveCategory, newUid, type TxRow } from "@/app/lib/transactions";
import { IconTrash, IconX } from "@/app/_components/Icons";

type Props = {
  row: TxRow | null; // null = 新規
  ledger: string;
  book: string;
  categories: string[];
  slots: Record<string, number>;
  resolve: (store: string) => string; // 店名 → 辞書の費目
  busy?: boolean;
  onSave: (row: TxRow, isNew: boolean) => Promise<unknown> | void;
  onDelete?: (uid: string) => Promise<unknown> | void;
  onClose: () => void;
};

function blankRow(ledger: string, book: string): TxRow {
  const now = new Date();
  const ts = now.toISOString();
  const date = todayISO(now);
  return {
    uid: newUid(now), ledger, date, store: "", store_raw: "", amount: "", category: "", category_override: "",
    book, period: date.slice(0, 7), memo: "", sheet_name: date.slice(0, 7).replace("-", "/"), source: "web",
    created_at: ts, updated_at: ts,
  };
}

export default function TxEditor({ row, ledger, book, categories, slots, resolve, busy, onSave, onDelete, onClose }: Props) {
  const isNew = row === null;
  const [base] = useState<TxRow>(() => row ?? blankRow(ledger, book));
  const [date, setDate] = useState(base.date);
  const [store, setStore] = useState(base.store);
  const [amount, setAmount] = useState(base.amount === "" ? "" : String(amountOf(base)));
  const [cat, setCat] = useState(effectiveCategory(base));
  const [catTouched, setCatTouched] = useState(false);
  const [memo, setMemo] = useState(base.memo);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const storeRef = useRef<HTMLInputElement>(null);

  // 店名を変えたら、費目を手で選んでいない限り辞書の費目を出す。
  useEffect(() => {
    if (!catTouched && store !== base.store) setCat(resolve(store.trim()));
  }, [store, catTouched, base.store, resolve]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (isNew) setTimeout(() => amountRef.current?.focus(), 250);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose, isNew]);

  const amountNum = Number(amount.replace(/[,¥円\s]/g, ""));
  const valid = amount.trim() !== "" && Number.isFinite(amountNum) && store.trim() !== "";

  async function save() {
    if (!valid) {
      (amount.trim() === "" ? amountRef : storeRef).current?.focus();
      return;
    }
    const s = store.trim();
    const next = applyPatch(base, { date, store: s, amount: String(amountNum), memo: memo.trim() }, new Date(), resolve);
    if (isNew) {
      next.store_raw = s;
      next.category = resolve(s);
    }
    // 辞書の費目と同じなら override は空にしておく（辞書を直せば追従する）
    next.category_override = cat && cat !== next.category ? cat : "";
    await onSave(next, isNew);
  }

  const options = [...new Set([...categories, ...(cat ? [cat] : [])])];

  // 画面の切り替えアニメーション（transform）の内側だと fixed がずれるので body 直下に出す
  return createPortal(
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="editor-title">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 id="editor-title">{isNew ? "取引を追加" : "取引を編集"}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="閉じる"><IconX size={20} /></button>
        </div>

        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className="field">
            <span>金額（返金・手当はマイナス）</span>
            <div className="input-wrap">
              <input
                ref={amountRef} className="input amount num" inputMode="numeric" placeholder="0"
                value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="金額"
              />
              <span className="yen-prefix" aria-hidden="true">¥</span>
            </div>
          </label>

          <div className="form-grid">
            <label className="field full">
              <span>店名</span>
              <input ref={storeRef} className="input" value={store} onChange={(e) => setStore(e.target.value)} placeholder="例: さくらスーパー" />
            </label>
            <label className="field">
              <span>日付</span>
              <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="field">
              <span>メモ</span>
              <input className="input" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="任意" />
            </label>
          </div>

          <div className="field">
            <span>費目{cat && !catTouched && resolve(store.trim()) === cat ? "（辞書から自動）" : ""}</span>
            <div className="cat-grid">
              {options.map((c) => (
                <button
                  key={c} type="button" className="chip" aria-pressed={c === cat}
                  onClick={() => {
                    setCat(c === cat ? "" : c);
                    setCatTouched(true);
                  }}
                >
                  {categoryEmoji(c) ? <span aria-hidden="true">{categoryEmoji(c)}</span> : <span className="dot" style={{ background: `var(--c${slots[c] ?? 0})` }} />}
                  {c}
                </button>
              ))}
            </div>
            <input
              className="input" placeholder="ほかの費目を入力"
              value={options.includes(cat) ? "" : cat}
              onChange={(e) => {
                setCat(e.target.value);
                setCatTouched(true);
              }}
              aria-label="費目を入力"
            />
          </div>

          {!isNew && (
            <p className="meta-line">
              {base.store_raw && base.store_raw !== base.store ? `音声の原文: ${base.store_raw}・` : ""}
              {base.source ? `出自: ${base.source}・` : ""}uid: {base.uid}
            </p>
          )}

          <div className="row sheet-actions">
            {!isNew && onDelete && (
              confirmDelete ? (
                <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void onDelete(base.uid)}>
                  <IconTrash size={18} />本当に削除
                </button>
              ) : (
                <button type="button" className="icon-btn" style={{ width: 48, height: 48, borderRadius: 14 }} onClick={() => setConfirmDelete(true)} aria-label="削除">
                  <IconTrash size={20} />
                </button>
              )
            )}
            <button type="submit" className="btn btn-primary btn-lg grow" disabled={busy}>
              {isNew ? "追加する" : "保存する"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
