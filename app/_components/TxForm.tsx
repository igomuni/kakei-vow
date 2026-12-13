"use client";

// 取引の追加・編集フォーム。PC は一覧の右のペイン、スマホはシート（TxEditor）の中で使う。
import { useEffect, useRef, useState } from "react";
import { amountOf, todayISO } from "@/app/lib/summary";
import { applyPatch, effectiveCategory, isTranscribed, monthOfDate, newUid, rowMonth, type TxRow } from "@/app/lib/transactions";
import { joinList, retag, splitList } from "@/app/lib/tags";
import type { Lexicon } from "@/app/lib/lexicon";
import { defaultDateIn, type Period } from "@/app/lib/period";

// 直した内容から辞書に覚えるもの
export type Learn = { tab: "aliases" | "stores"; key: string; value: string };

export type TxFormProps = {
  row: TxRow | null; // null = 新規
  book: string; // 新規の行の帳簿（空＝月次）
  period?: Period; // 新規の行の日付は、一覧で選んでいる期間に合わせる
  categories: string[];
  lex: Lexicon; // 店名の照合・費目の推定
  busy?: boolean;
  autoFocus?: boolean;
  onSave: (row: TxRow, isNew: boolean) => Promise<boolean> | boolean; // 保存できたら true
  onLearn?: (items: Learn[], row: TxRow) => Promise<unknown> | void; // 保存のあとに辞書へ覚える
  onDelete?: (uid: string) => Promise<unknown> | void;
  onCopy?: (row: TxRow) => void; // この行を（いま入っている内容で）コピーする
  onCancel?: () => void;
};

const OTHER = "__other__";

const SOURCE_LABEL: Record<string, string> = {
  numbers: "Numbers から取り込み",
  input: "入力画面",
  form: "手入力",
  csv: "CSV から取り込み",
};

function blankRow(book: string, period: Period): TxRow {
  const now = new Date();
  const ts = now.toISOString();
  const date = defaultDateIn(period, todayISO(now));
  return {
    uid: newUid(now), date, month: monthOfDate(date), book, amount: "", store: "", store_raw: "", memo: "",
    category: "", category_override: "", source: "form", transcribed_at: "", created_at: ts, updated_at: ts, tags: "",
  };
}

export default function TxForm({ row, book, period = "all", categories, lex, busy, autoFocus, onSave, onLearn, onDelete, onCopy, onCancel }: TxFormProps) {
  const isNew = row === null;
  const resolve = lex.category;
  const [base] = useState<TxRow>(() => row ?? blankRow(book, period));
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
  // タグ（「、」区切り）。店名を変えたら、元の店の既定のタグを外して新しい店の既定のタグを足す
  const [tags, setTags] = useState(base.tags);
  const [tagsStore, setTagsStore] = useState(base.store);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Numbers に転記済みか（Numbers から取り込んだ行は元から転記済みで、外せない）
  const [transcribed, setTranscribed] = useState(isTranscribed(base));
  // 覚えるかどうか（聞き取り名は音声の原文があるときだけ最初からオン）
  const [learnAlias, setLearnAlias] = useState(base.store_raw !== "");
  const [learnStore, setLearnStore] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const storeRef = useRef<HTMLInputElement>(null);

  // 店名を変えたら、費目を手で選んでいない限り辞書の費目を出す。
  useEffect(() => {
    if (!catTouched && store !== base.store) setCat(resolve(store.trim()));
  }, [store, catTouched, base.store, resolve]);

  useEffect(() => {
    const s = store.trim();
    if (s === tagsStore) return;
    setTags((cur) => retag(cur, lex.tags(tagsStore), lex.tags(s)));
    setTagsStore(s);
  }, [store, tagsStore, lex]);

  useEffect(() => {
    if (autoFocus && isNew) setTimeout(() => amountRef.current?.focus(), 50);
  }, [autoFocus, isNew]);

  const amountNum = Number(amount.replace(/[,¥円\s]/g, ""));
  const valid = amount.trim() !== "" && Number.isFinite(amountNum) && store.trim() !== "";
  const auto = resolve(store.trim());
  const options = [...new Set([...categories, ...(cat ? [cat] : [])])];
  const s0 = store.trim();
  const tagChoices = lex.allTags.filter((x) => !splitList(tags).includes(x)).slice(0, 12);
  const suggestions = s0 && !lex.isKnown(s0) ? lex.suggest(s0) : [];
  // 店名を直した: 元の名前（音声の原文、無ければ元の店名）→ 新しい店名を店名辞書の聞き取り名に
  const raw = isNew ? "" : base.store_raw || base.store;
  const aliasOffer = !!onLearn && !!raw && !!s0 && s0 !== base.store && raw !== s0 && lex.aliases[raw] !== s0;
  // 費目を辞書と違うものにした: 店名 → 費目を店名辞書に
  const storeOffer = !!onLearn && !!s0 && !!cat && cat !== auto && lex.stores[s0] !== cat;

  async function save() {
    if (!valid) {
      (amount.trim() === "" || !Number.isFinite(amountNum) ? amountRef : storeRef).current?.focus();
      return;
    }
    const s = store.trim();
    const next = applyPatch(
      base, {
        date, month: monthTouched ? month : monthOfDate(date), store: s, amount: String(amountNum), memo: memo.trim(),
        tags: s === tagsStore ? tags : retag(tags, lex.tags(tagsStore), lex.tags(s)),
      },
      new Date(), resolve,
    );
    if (base.source !== "numbers") {
      next.transcribed_at = transcribed ? base.transcribed_at || new Date().toISOString() : "";
    }
    // 原文の無い行（取り込み・手入力）で店名を直したら、元の店名を原文として残す
    if (!isNew && !base.store_raw && s !== base.store) next.store_raw = base.store;
    if (isNew) {
      next.store_raw = s;
      next.category = resolve(s);
    }
    const learns: Learn[] = [];
    if (aliasOffer && learnAlias) learns.push({ tab: "aliases", key: raw, value: s });
    if (storeOffer && learnStore) {
      learns.push({ tab: "stores", key: s, value: cat });
      next.category = cat; // 店名辞書の費目になるので、直した扱いにしない
    }
    // 辞書の費目と同じなら override は空にしておく（辞書を直せば追従する）
    next.category_override = cat && cat !== next.category ? cat : "";
    const ok = await onSave(next, isNew);
    if (ok && learns.length && onLearn) await onLearn(learns, next);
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
              // max を 4 桁の年にすると、ブラウザの年の欄が 4 桁で月へ進む（「20260930」と続けて打っても 2026/09/30 になる）
              className="input" type="date" value={date} max="9999-12-31"
              onChange={(e) => {
                setDate(e.target.value);
                if (!monthTouched) setMonth(monthOfDate(e.target.value));
              }}
            />
          </label>
          <label className="field">
            <span>計上月</span>
            <input
              className="input" type="month" value={month} max="9999-12"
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
          {suggestions.length > 0 && (
            <div className="full suggest" aria-label="近い店名">
              <span className="xs faint">もしかして</span>
              {suggestions.map((x) => (
                <button key={x} type="button" className="chip" onClick={() => setStore(x)}>{x}</button>
              ))}
            </div>
          )}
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
          <div className="field full">
            <label htmlFor="tx-tags">タグ<span className="faint">（「、」区切り・いくつでも）</span></label>
            <input id="tx-tags" className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="例: 子ども、通販" />
            {tagChoices.length > 0 && (
              <div className="suggest" aria-label="タグの候補">
                {tagChoices.map((x) => (
                  <button key={x} type="button" className="chip" onClick={() => setTags(joinList([...splitList(tags), x]))}>＋{x}</button>
                ))}
              </div>
            )}
          </div>
          <label className="field full">
            <span>メモ</span>
            <input className="input" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="任意" />
          </label>
        </div>
        {(aliasOffer || storeOffer) && (
          <div className="learn">
            {aliasOffer && (
              <label className="check">
                <input type="checkbox" checked={learnAlias} onChange={(e) => setLearnAlias(e.target.checked)} />
                <span>次から「{raw}」は「{s0}」にする<span className="faint">（店名辞書の聞き取り名に登録）</span></span>
              </label>
            )}
            {storeOffer && (
              <label className="check">
                <input type="checkbox" checked={learnStore} onChange={(e) => setLearnStore(e.target.checked)} />
                <span>「{s0}」はいつも「{cat}」にする<span className="faint">（店名辞書に登録）</span></span>
              </label>
            )}
          </div>
        )}
        {!isNew && base.source !== "numbers" && (
          <label className="check">
            <input type="checkbox" checked={transcribed} onChange={(e) => setTranscribed(e.target.checked)} />
            <span>Numbers に転記済み</span>
          </label>
        )}
        <p className="xs faint">返金・手当はマイナスの金額で入れます。</p>
        {!isNew && (
          <p className="meta-line">
            {base.store_raw && base.store_raw !== base.store ? `音声の原文: ${base.store_raw}・` : ""}
            {base.book ? `ブック: ${base.book}・` : ""}
            {base.source ? `出自: ${SOURCE_LABEL[base.source] ?? base.source}・` : ""}
            uid: {base.uid}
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
        {!isNew && onCopy && (
          <button
            type="button" className="btn" disabled={!valid} title="この取引をコピー（一覧の「ペースト」で貼り付け）"
            onClick={() => {
              const s = store.trim();
              onCopy({
                ...base, date, month: monthTouched ? month : monthOfDate(date), store: s, amount: String(amountNum), memo: memo.trim(),
                tags: s === tagsStore ? tags : retag(tags, lex.tags(tagsStore), lex.tags(s)),
                category_override: cat && cat !== base.category ? cat : "",
              });
            }}
          >
            コピー
          </button>
        )}
        <span className="grow" />
        {onCancel && <button type="button" className="btn" onClick={onCancel}>キャンセル</button>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{isNew ? "追加" : "保存"}</button>
      </div>
    </form>
  );
}
