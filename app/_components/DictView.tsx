"use client";

// 辞書の一覧・追加・編集・削除（店名辞書・費目ルール）。各自のシートの辞書タブを直す。
// 店名辞書は 1 店 1 行: 店名・費目・タグ・聞き取り名（音声で崩れた名前）。
import { useMemo, useState } from "react";
import { DICT_TABS, type DictRow, type DictTab } from "@/app/lib/dict-tabs";
import { splitList } from "@/app/lib/tags";
import type { Kakei } from "@/app/_components/useKakei";
import { IconSearch } from "@/app/_components/Icons";

type Props = { k: Kakei; tab: DictTab; categories: string[] };

const EMPTY: DictRow = { key: "", value: "", tags: "", aliases: "" };

export default function DictView({ k, tab, categories }: Props) {
  const spec = DICT_TABS[tab];
  const isStores = tab === "stores";
  const rows = k.dictRows(tab);
  const [query, setQuery] = useState("");
  const [add, setAdd] = useState<DictRow>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<DictRow>(EMPTY);
  const [confirm, setConfirm] = useState<string | null>(null);

  // その行が当たる取引の件数（店名辞書=店名が一致・ルール=店名に含む）
  const counts = useMemo(() => {
    const out = new Map<string, number>();
    for (const r of rows) {
      let n = 0;
      for (const t of k.rows) if (isStores ? t.store === r.key : t.store.includes(r.key)) n++;
      out.set(r.key, n);
    }
    return out;
  }, [rows, k.rows, isStores]);

  const q = query.trim().toLowerCase();
  const shown = q ? rows.filter((r) => `${r.key} ${r.value} ${r.tags ?? ""} ${r.aliases ?? ""}`.toLowerCase().includes(q)) : rows;
  const defaults = tab === "category_rules" ? k.dict.shared.rules.filter(([kw]) => !rows.some((r) => r.key === kw)) : [];
  const canWrite = k.mode === "demo" || k.signedIn;
  const canAdd = !!add.key.trim() && (isStores ? !!(add.value.trim() || add.tags?.trim() || add.aliases?.trim()) : !!add.value.trim());

  async function submitAdd() {
    if (await k.dictUpsert(tab, add)) setAdd(EMPTY);
  }

  async function save(oldKey: string) {
    if (await k.dictUpsert(tab, draft, oldKey)) setEditing(null);
  }

  // 入力欄（店名辞書は 4 つ・費目ルールは 2 つ）
  const fields = (r: DictRow, set: (r: DictRow) => void, autoFocus = false) => (
    <>
      <input className="input" value={r.key} onChange={(e) => set({ ...r, key: e.target.value })} placeholder={spec.heads[0]} aria-label={spec.heads[0]} />
      <input
        className="input" value={r.value} onChange={(e) => set({ ...r, value: e.target.value })} autoFocus={autoFocus}
        list="dict-category-options" placeholder={spec.heads[1]} aria-label={spec.heads[1]}
      />
      {isStores && (
        <>
          <input className="input" value={r.tags ?? ""} onChange={(e) => set({ ...r, tags: e.target.value })} placeholder="タグ（、区切り）" aria-label="タグ" />
          <input className="input" value={r.aliases ?? ""} onChange={(e) => set({ ...r, aliases: e.target.value })} placeholder="聞き取り名（、区切り）" aria-label="聞き取り名" />
        </>
      )}
    </>
  );

  const cols = isStores ? 5 : 3;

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

      <datalist id="dict-category-options">
        {categories.map((c) => <option key={c} value={c} />)}
      </datalist>

      <form
        className={`dict-add${isStores ? " wide" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          void submitAdd();
        }}
      >
        {fields(add, setAdd)}
        <button type="submit" className="btn btn-primary" disabled={k.busy || !canWrite || !canAdd}>追加</button>
      </form>

      {shown.length === 0 ? (
        <p className="empty">{q ? "見つかりません。" : "まだありません。上の欄から追加できます。"}</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>{spec.heads[0]}</th><th>{spec.heads[1]}</th>
              {isStores && <><th>タグ</th><th className="only-wide">聞き取り名</th></>}
              <th className="r">取引</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) =>
              editing === r.key ? (
                <tr key={r.key} aria-selected="true">
                  <td colSpan={cols}>
                    <form
                      className="stack"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void save(r.key);
                      }}
                    >
                      <div className={`dict-edit${isStores ? " wide" : ""}`}>{fields(draft, setDraft, true)}</div>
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
                    setDraft({ ...EMPTY, ...r });
                    setConfirm(null);
                  }}
                >
                  <td>{r.key}</td>
                  <td className="muted">{r.value || <span className="faint">（なし）</span>}</td>
                  {isStores && (
                    <>
                      <td>{splitList(r.tags).map((t) => <span key={t} className="tag">{t}</span>)}</td>
                      <td className="xs faint only-wide">{splitList(r.aliases).join("、")}</td>
                    </>
                  )}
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
        辞書を直すと、これから入力する取引に効きます。保存済みの取引には、設定の「辞書で付け直す」で当て直せます。
      </p>
    </div>
  );
}
