"use client";

// 辞書の一覧・追加・編集・削除（店名辞書・表記ゆれ・費目ルール）。各自のシートの辞書タブを直す。
import { useMemo, useState } from "react";
import { DICT_TABS, type DictRow, type DictTab } from "@/app/lib/dict-tabs";
import type { Kakei } from "@/app/_components/useKakei";
import { IconSearch } from "@/app/_components/Icons";

type Props = { k: Kakei; tab: DictTab; categories: string[] };

export default function DictView({ k, tab, categories }: Props) {
  const spec = DICT_TABS[tab];
  const rows = k.dictRows(tab);
  const [query, setQuery] = useState("");
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<DictRow>({ key: "", value: "" });
  const [confirm, setConfirm] = useState<string | null>(null);
  const valueIsCategory = tab !== "aliases";

  // その行が当たる取引の件数（店名辞書=店名が一致・表記ゆれ=原文が一致・ルール=店名に含む）
  const counts = useMemo(() => {
    const out = new Map<string, number>();
    for (const r of rows) {
      let n = 0;
      for (const t of k.rows) {
        if (tab === "stores" ? t.store === r.key : tab === "aliases" ? t.store_raw === r.key : t.store.includes(r.key)) n++;
      }
      out.set(r.key, n);
    }
    return out;
  }, [rows, k.rows, tab]);

  const q = query.trim().toLowerCase();
  const shown = q ? rows.filter((r) => `${r.key} ${r.value}`.toLowerCase().includes(q)) : rows;
  const defaults = tab === "category_rules" ? k.dict.shared.rules.filter(([kw]) => !rows.some((r) => r.key === kw)) : [];
  const canWrite = k.mode === "demo" || k.signedIn;

  async function add() {
    const ok = await k.dictUpsert(tab, { key: newKey, value: newValue });
    if (ok) {
      setNewKey("");
      setNewValue("");
    }
  }

  async function save(oldKey: string) {
    const ok = await k.dictUpsert(tab, draft, oldKey);
    if (ok) setEditing(null);
  }

  const valueInput = (value: string, onChange: (v: string) => void, autoFocus = false) => (
    <input
      className="input" value={value} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus}
      list={valueIsCategory ? "dict-category-options" : undefined} placeholder={spec.heads[1]} aria-label={spec.heads[1]}
    />
  );

  return (
    <div className="pane">
      <div className="pane-head">
        <h2>{spec.label} <span className="num faint" style={{ fontWeight: 400 }}>{rows.length}</span></h2>
        <div className="input-wrap" style={{ width: 180 }}>
          <IconSearch size={14} />
          <input className="input" type="search" placeholder="検索" value={query} onChange={(e) => setQuery(e.target.value)} aria-label={`${spec.label}を検索`} style={{ minHeight: 32 }} />
        </div>
      </div>
      <p className="xs muted" style={{ padding: "8px 12px 0" }}>{spec.help}</p>

      {valueIsCategory && (
        <datalist id="dict-category-options">
          {categories.map((c) => <option key={c} value={c} />)}
        </datalist>
      )}

      <form
        className="dict-add"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input className="input" value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder={spec.heads[0]} aria-label={spec.heads[0]} />
        {valueInput(newValue, setNewValue)}
        <button type="submit" className="btn btn-primary" disabled={k.busy || !canWrite || !newKey.trim() || !newValue.trim()}>追加</button>
      </form>

      {shown.length === 0 ? (
        <p className="empty">{q ? "見つかりません。" : "まだありません。上の欄から追加できます。"}</p>
      ) : (
        <table className="table">
          <thead>
            <tr><th>{spec.heads[0]}</th><th>{spec.heads[1]}</th><th className="r">取引</th></tr>
          </thead>
          <tbody>
            {shown.map((r) =>
              editing === r.key ? (
                <tr key={r.key} aria-selected="true">
                  <td colSpan={3}>
                    <form
                      className="stack"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void save(r.key);
                      }}
                    >
                      <div className="dict-edit">
                        <input className="input" value={draft.key} onChange={(e) => setDraft({ ...draft, key: e.target.value })} aria-label={spec.heads[0]} />
                        {valueInput(draft.value, (v) => setDraft({ ...draft, value: v }), true)}
                      </div>
                      <div className="row">
                        {confirm === r.key ? (
                          <button type="button" className="btn btn-danger btn-sm" disabled={k.busy} onClick={() => void k.dictRemove(tab, r.key).then((ok) => ok && setEditing(null))}>本当に削除</button>
                        ) : (
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirm(r.key)}>削除</button>
                        )}
                        <span className="grow" />
                        <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>キャンセル</button>
                        <button type="submit" className="btn btn-primary btn-sm" disabled={k.busy}>保存</button>
                      </div>
                    </form>
                  </td>
                </tr>
              ) : (
                <tr
                  key={r.key} className="click"
                  onClick={() => {
                    if (!canWrite) return;
                    setEditing(r.key);
                    setDraft(r);
                    setConfirm(null);
                  }}
                >
                  <td>{r.key}</td>
                  <td className="muted">{r.value}</td>
                  <td className="r num faint">{counts.get(r.key) ?? 0}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      )}

      {defaults.length > 0 && (
        <details className="defaults">
          <summary className="xs muted">既定のルール {defaults.length} 件（公開の共通ルール・ここでは直せません。同じキーワードを追加すると上書きできます）</summary>
          <table className="table">
            <tbody>
              {defaults.map(([kw, c]) => (
                <tr key={kw}><td>{kw}</td><td className="muted">{c}</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      <p className="xs faint" style={{ padding: "8px 12px 10px" }}>
        辞書を直すと、これから入力する取引に効きます（保存済みの取引の費目は変わりません）。
      </p>
    </div>
  );
}
