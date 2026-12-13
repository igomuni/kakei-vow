"use client";

// 辞書に無い店名を、辞書の店名に紐付ける（または新しい店として辞書に足す）シート。月次の一覧から開く。
// 紐付けると、その表記を聞き取り名として辞書に覚え、同じ表記の取引の店名をまとめて直す。
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { IconX } from "@/app/_components/Icons";
import type { Lexicon } from "@/app/lib/lexicon";
import { effectiveCategory, renameStore, type TxRow } from "@/app/lib/transactions";
import { amountOf, yen } from "@/app/lib/summary";

const PICK_LIMIT = 8;

export type UnregisteredStore = { store: string; count: number; total: number };

type Props = {
  names: UnregisteredStore[]; // この期間の、辞書に無い店名（多い順）
  initial: string | null; // 最初に開く店名（無ければ一覧から選ぶ）
  rows: TxRow[]; // 直す対象を探す取引（月次の全期間）
  inPeriod: (r: TxRow) => boolean; // いま見ている期間の取引か
  lex: Lexicon;
  categories: string[];
  busy: boolean;
  onLink: (alias: string, to: string, category: string | null, changed: TxRow[]) => Promise<boolean | undefined>;
  onClose: () => void;
};

export default function StoreLinkSheet({ names, initial, rows, inPeriod, lex, categories, busy, onLink, onClose }: Props) {
  const [name, setName] = useState<string | null>(initial);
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

  // 直したあとは一覧に戻る。一覧が空になったら閉じる
  const current = name && names.some((n) => n.store === name) ? name : null;

  return createPortal(
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="link-title">
        <div className="pane-head">
          <h2 id="link-title">{current ? `「${current}」を辞書に` : "辞書に無い店名"}</h2>
          <button className="icon-btn plain" onClick={onClose} aria-label="閉じる"><IconX size={18} /></button>
        </div>
        {current ? (
          <LinkForm
            key={current} name={current} rows={rows} inPeriod={inPeriod} lex={lex} categories={categories} busy={busy}
            onBack={names.length > 1 || !initial ? () => setName(null) : undefined}
            onLink={async (to, category, changed) => {
              const ok = await onLink(current, to, category, changed);
              if (ok) {
                if (names.length <= 1) onClose();
                else setName(null);
              }
            }}
          />
        ) : names.length === 0 ? (
          <p className="empty">この期間の店名は、すべて辞書に載っています。</p>
        ) : (
          <div className="form">
            <p className="small muted">
              辞書に載っていない店名です。押すと、辞書のどの店名にするか選べます。聞き違いなら正しい店名に、新しい店なら辞書に足してください。
            </p>
            <ul className="link-list">
              {names.map((n) => (
                <li key={n.store}>
                  <button className="link-item" onClick={() => setName(n.store)}>
                    <span className="grow">{n.store}</span>
                    <span className="xs muted num">{n.count} 件・{yen(n.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function LinkForm({ name, rows, inPeriod, lex, categories, busy, onBack, onLink }: {
  name: string;
  rows: TxRow[];
  inPeriod: (r: TxRow) => boolean;
  lex: Lexicon;
  categories: string[];
  busy: boolean;
  onBack?: () => void;
  onLink: (to: string, category: string | null, changed: TxRow[]) => Promise<void>;
}) {
  // 同じ表記の取引（いま見ている期間と、ほかの月）
  const same = useMemo(() => rows.filter((r) => r.store.trim() === name), [rows, name]);
  const here = same.filter(inPeriod);
  const elsewhere = same.length - here.length;
  const [all, setAll] = useState(true);
  const targets = all ? same : here;

  // 紐付け先の候補: 近い店名のうち辞書に載っているもの
  const near = useMemo(() => lex.suggest(name, 8).filter((s) => lex.isRegistered(s)).slice(0, 5), [lex, name]);
  // 聞き取り名にもう当たる表記なら、その店名を最初から選んでおく
  const [to, setTo] = useState(lex.canonical(name) ?? near[0] ?? "");
  // 辞書の店名を探す（店名・聞き取り名。空なら多い順）
  const [q, setQ] = useState("");
  const found = useMemo(() => lex.findRegistered(q), [lex, q]);
  const toOk = to.trim() !== "" && to.trim() !== name && lex.isRegistered(to.trim());

  // 新しい店として足す
  const firstCat = same.map(effectiveCategory).find(Boolean) ?? "";
  const [newName, setNewName] = useState(name);
  const [cat, setCat] = useState(lex.category(name) || firstCat);
  const newTrim = newName.trim();
  const newIsRegistered = lex.isRegistered(newTrim);

  const link = () => {
    const t = to.trim();
    void onLink(t, null, renameStore(targets, name, t, lex.category, lex.tags));
  };
  const addNew = () => {
    const c = cat.trim();
    void onLink(newTrim, c, renameStore(targets, name, newTrim, () => c, lex.tags));
  };

  const sample = here.slice(0, 3).map((r) => `${Number(r.date.slice(5, 7))}/${Number(r.date.slice(8, 10))} ${yen(amountOf(r))}`);

  return (
    <div className="form">
      <p className="small">
        <b>{name}</b>
        <span className="muted">　{here.length} 件{sample.length > 0 && `（${sample.join("、")}${here.length > sample.length ? " ほか" : ""}）`}</span>
      </p>
      {elsewhere > 0 && (
        <label className="check">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          <span>ほかの月にある同じ店名の {elsewhere} 件もまとめて直す</span>
        </label>
      )}

      <div className="learn">
        <div className="small"><b>辞書の店名に紐付ける</b>（聞き違いのとき）</div>
        {near.length > 0 && (
          <div className="suggest" aria-label="近い店名">
            <span className="xs muted">もしかして</span>
            {near.map((x) => (
              <button key={x} type="button" className="chip" aria-pressed={to === x} onClick={() => setTo(x)}>{x}</button>
            ))}
          </div>
        )}
        <input
          className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="店名や聞き取り名で探す（ひらがなでも）" aria-label="辞書の店名を探す" enterKeyHint="search"
        />
        <ul className="link-list pick-list" aria-label="辞書の店名">
          {found.slice(0, PICK_LIMIT).map((f) => (
            <li key={f.store}>
              <button type="button" className="link-item" aria-pressed={to === f.store} onClick={() => setTo(f.store)}>
                <span className="grow">{f.store}</span>
                {f.via && <span className="xs muted">聞き取り名「{f.via}」</span>}
                {to === f.store && <span className="xs" style={{ color: "var(--accent-text)" }}>選択中</span>}
              </button>
            </li>
          ))}
          {found.length === 0 && <li className="xs muted">当たる店名がありません。新しい店なら下から足してください。</li>}
        </ul>
        {found.length > PICK_LIMIT && (
          <p className="xs muted">ほか {(found.length - PICK_LIMIT).toLocaleString()} 店。文字を足すと絞り込めます。</p>
        )}
        <button className="btn btn-primary btn-sm" disabled={busy || !toOk || targets.length === 0} onClick={link}>
          {toOk ? `「${to.trim()}」に紐付けて ${targets.length} 件を直す` : "紐付ける店名を選んでください"}
        </button>
      </div>

      <div className="learn">
        <div className="small"><b>新しい店として辞書に足す</b></div>
        <div className="form-grid">
          <label className="field">
            <span>店名</span>
            <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="辞書に足す店名" />
          </label>
          <label className="field">
            <span>費目</span>
            <select className="select" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="費目">
              <option value="">選んでください</option>
              {[...new Set([cat, ...categories].filter(Boolean))].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>
        {newTrim !== name && newTrim !== "" && (
          <p className="xs muted">「{name}」は「{newTrim}」の聞き取り名として覚え、{targets.length} 件の店名を「{newTrim}」に直します。</p>
        )}
        {newIsRegistered && <p className="xs" style={{ color: "var(--warn)" }}>「{newTrim}」はもう辞書にあります。上から紐付けてください。</p>}
        <button className="btn btn-sm" disabled={busy || !newTrim || !cat || newIsRegistered} onClick={addNew}>辞書に足す</button>
      </div>

      {onBack && <button className="btn btn-sm" onClick={onBack}>ほかの店名を見る</button>}
    </div>
  );
}
