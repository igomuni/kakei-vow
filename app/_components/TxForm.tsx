"use client";

// 取引の追加・編集フォーム。PC は一覧の右のペイン、スマホはシート（TxEditor）の中で使う。
import { useEffect, useRef, useState } from "react";
import { amountOf, todayISO } from "@/app/lib/summary";
import { applyPatch, effectiveCategory, monthOfDate, newUid, rowMonth, type TxRow } from "@/app/lib/transactions";

export type TxFormProps = {
  row: TxRow | null; // null = 新規
  book: string; // 新規の行の帳簿（空＝月次）
  categories: string[];
  resolve: (store: string) => string; // 店名 → 辞書の費目
  busy?: boolean;
  autoFocus?: boolean;
  onSave: (row: TxRow, isNew: boolean) => Promise<unknown> | void;
  onDelete?: (uid: string) => Promise<unknown> | void;
  onCancel?: () => void;
};

const OTHER = "__other__";

const SOURCE_LABEL: Record<string, string> = {
  numbers: "Numbers から取り込み",
  input: "入力画面",
  form: "手入力",
  csv: "CSV から取り込み",
};

function blankRow(book: string): TxRow {
  const now = new Date();
  const ts = now.toISOString();
  const date = todayISO(now);
  return {
    uid: newUid(now), date, month: monthOfDate(date), book, amount: "", store: "", store_raw: "", memo: "",
    category: "", category_override: "", source: "form", transcribed_at: "", created_at: ts, updated_at: ts,
  };
}

export default function TxForm({ row, book, categories, resolve, busy, autoFocus, onSave, onDelete, onCancel }: TxFormProps) {
  const isNew = row === null;
  const [base] = useState<TxRow>(() => row ?? blankRow(book));
  const [date, setDate] = useState(base.date);
  // 計上月（どの月の家計に数えるか）。日付の年月のままなら日付に追従する。
  const [month, setMonth] = useState(rowMonth(base));
  const [monthTouched, setMonthTouched] = useState(rowMonth(base) !== monthOfDate(base.date));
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
    const next = applyPatch(
      base, { date, month: monthTouched ? month : monthOfDate(date), store: s, amount: String(amountNum), memo: memo.trim() },
      new Date(), resolve,
    );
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
            <input
              className="input" type="date" value={date}
              onChange={(e) => {
                setDate(e.target.value);
                if (!monthTouched) setMonth(monthOfDate(e.target.value));
              }}
            />
          </label>
          <label className="field">
            <span>計上月</span>
            <input
              className="input" type="month" value={month}
              onChange={(e) => { setMonth(e.target.value); setMonthTouched(e.target.value !== monthOfDate(date)); }}
            />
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
            {base.book ? `帳簿: ${base.book}・` : ""}
            {base.source ? `出自: ${SOURCE_LABEL[base.source] ?? base.source}・` : ""}
            {base.transcribed_at ? `Numbers 転記済み・` : ""}uid: {base.uid}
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
