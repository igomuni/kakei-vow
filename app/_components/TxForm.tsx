"use client";

// 取引の追加・編集フォーム。PC は一覧の右のペイン、スマホはシート（TxEditor）の中で使う。
import { useEffect, useRef, useState } from "react";
import { amountOf, todayISO } from "@/app/lib/summary";
import { applyPatch, effectiveCategory, newUid, type TxRow } from "@/app/lib/transactions";

export type TxFormProps = {
  row: TxRow | null; // null = 新規
  ledger: string;
  book: string;
  categories: string[];
  resolve: (store: string) => string; // 店名 → 辞書の費目
  busy?: boolean;
  autoFocus?: boolean;
  onSave: (row: TxRow, isNew: boolean) => Promise<unknown> | void;
  onDelete?: (uid: string) => Promise<unknown> | void;
  onCancel?: () => void;
};

const OTHER = "__other__";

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

export default function TxForm({ row, ledger, book, categories, resolve, busy, autoFocus, onSave, onDelete, onCancel }: TxFormProps) {
  const isNew = row === null;
  const [base] = useState<TxRow>(() => row ?? blankRow(ledger, book));
  const [date, setDate] = useState(base.date);
  const [store, setStore] = useState(base.store);
  const [amount, setAmount] = useState(base.amount === "" ? "" : String(amountOf(base)));
  const [cat, setCat] = useState(effectiveCategory(base));
  const [catTouched, setCatTouched] = useState(false);
  const [otherMode, setOtherMode] = useState(false);
  const [memo, setMemo] = useState(base.memo);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const storeRef = useRef<HTMLInputElement>(null);

  // 店名を変えたら、費目を手で選んでいない限り辞書の費目を出す。
  useEffect(() => {
    if (!catTouched && store !== base.store) setCat(resolve(store.trim()));
  }, [store, catTouched, base.store, resolve]);

  useEffect(() => {
    if (autoFocus && isNew) setTimeout(() => amountRef.current?.focus(), 50);
  }, [autoFocus, isNew]);

  const amountNum = Number(amount.replace(/[,¥円\s]/g, ""));
  const valid = amount.trim() !== "" && Number.isFinite(amountNum) && store.trim() !== "";
  const auto = resolve(store.trim());
  const options = [...new Set([...categories, ...(cat ? [cat] : [])])];

  async function save() {
    if (!valid) {
      (amount.trim() === "" || !Number.isFinite(amountNum) ? amountRef : storeRef).current?.focus();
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

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="form">
        <div className="form-grid">
          <label className="field">
            <span>日付</span>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span>金額（円）</span>
            <input
              ref={amountRef} className="input num" inputMode="numeric" placeholder="0" style={{ textAlign: "right" }}
              value={amount} onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label className="field full">
            <span>店名</span>
            <input ref={storeRef} className="input" value={store} onChange={(e) => setStore(e.target.value)} placeholder="例: さくらスーパー" />
          </label>
          <label className="field full">
            <span>費目{cat && cat === auto && !catTouched ? "（辞書から自動）" : ""}</span>
            {otherMode ? (
              <div className="row">
                <input
                  className="input" autoFocus value={cat} placeholder="費目の名前"
                  onChange={(e) => { setCat(e.target.value); setCatTouched(true); }}
                />
                <button type="button" className="btn" onClick={() => setOtherMode(false)}>一覧から</button>
              </div>
            ) : (
              <select
                className="select" value={cat}
                onChange={(e) => {
                  if (e.target.value === OTHER) {
                    setOtherMode(true);
                    setCat("");
                  } else setCat(e.target.value);
                  setCatTouched(true);
                }}
              >
                <option value="">（未分類）</option>
                {options.map((c) => <option key={c} value={c}>{c}</option>)}
                <option value={OTHER}>ほかの費目を入力…</option>
              </select>
            )}
          </label>
          <label className="field full">
            <span>メモ</span>
            <input className="input" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="任意" />
          </label>
        </div>
        <p className="xs faint">返金・手当はマイナスの金額で入れます。</p>
        {!isNew && (
          <p className="meta-line">
            {base.store_raw && base.store_raw !== base.store ? `音声の原文: ${base.store_raw}・` : ""}
            {base.source ? `出自: ${base.source}・` : ""}uid: {base.uid}
          </p>
        )}
      </div>
      <div className="form-actions">
        {!isNew && onDelete && (
          confirmDelete ? (
            <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void onDelete(base.uid)}>本当に削除</button>
          ) : (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>削除</button>
          )
        )}
        <span className="grow" />
        {onCancel && <button type="button" className="btn" onClick={onCancel}>キャンセル</button>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{isNew ? "追加" : "保存"}</button>
      </div>
    </form>
  );
}
