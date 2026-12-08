"use client";

// 一覧: 月ごとの取引を日付で束ねて表示。検索・費目で絞り込み、タップで編集。
import { useMemo, useState } from "react";
import { categoryEmoji } from "@/app/lib/categories";
import {
  amountOf, categoryOf, categoryTotals, formatDay, groupByDay, matches, rowsInMonth, sum, UNCATEGORIZED, weekdayOf, yen,
} from "@/app/lib/summary";
import { effectiveCategory, type TxRow } from "@/app/lib/transactions";
import type { Kakei } from "@/app/_components/useKakei";
import MonthHero from "@/app/_components/MonthHero";
import TxItem from "@/app/_components/TxItem";
import TxEditor from "@/app/_components/TxEditor";
import { IconPlus, IconRefresh, IconSearch } from "@/app/_components/Icons";

type Props = {
  k: Kakei;
  month: string;
  setMonth: (m: string) => void;
  monthRange: [string, string];
  slots: Record<string, number>;
  categories: string[];
  resolve: (store: string) => string;
};

export default function ListView({ k, month, setMonth, monthRange, slots, categories, resolve }: Props) {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [editing, setEditing] = useState<TxRow | null | "new">(null);

  const inMonth = useMemo(() => rowsInMonth(k.rows, month), [k.rows, month]);
  const monthCats = useMemo(() => categoryTotals(inMonth), [inMonth]);
  const filtered = useMemo(
    () => inMonth.filter((r) => matches(r, query) && (!cat || categoryOf(r) === cat)),
    [inMonth, query, cat],
  );
  const groups = useMemo(() => groupByDay(filtered), [filtered]);
  const filtering = query.trim() !== "" || cat !== null;
  const ledger = k.dict.ledgers.find((l) => l.id === k.dict.default_ledger);

  return (
    <section className="view">
      <header className="view-head">
        <div>
          <h1 className="view-title">一覧</h1>
          <p className="view-sub">{k.mode === "demo" ? "デモデータ（保存されません）" : k.book?.name ?? ""}</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button className="icon-btn" onClick={() => void k.reload()} disabled={k.busy || k.loading} aria-label="読み直す">
            <IconRefresh size={20} />
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => setEditing("new")} style={{ minHeight: 40 }}>
            <IconPlus size={18} />追加
          </button>
        </div>
      </header>

      <MonthHero rows={k.rows} month={month} setMonth={setMonth} slots={slots} minMonth={monthRange[0]} maxMonth={monthRange[1]} />

      <div className="stack" style={{ gap: 10 }}>
        <div className="input-wrap">
          <IconSearch size={18} />
          <input className="input" type="search" placeholder="店名・メモ・金額で検索" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="検索" />
        </div>
        {monthCats.length > 1 && (
          <div className="chips" role="group" aria-label="費目で絞り込む">
            <button className="chip" aria-pressed={cat === null} onClick={() => setCat(null)}>すべて</button>
            {monthCats.map((c) => (
              <button key={c.category} className="chip" aria-pressed={cat === c.category} onClick={() => setCat(cat === c.category ? null : c.category)}>
                {categoryEmoji(c.category) ? <span aria-hidden="true">{categoryEmoji(c.category)}</span> : <span className="dot" style={{ background: `var(--c${c.category === UNCATEGORIZED ? 0 : slots[c.category] ?? 0})` }} />}
                {c.category}
                <span className="faint num">{c.count}</span>
              </button>
            ))}
          </div>
        )}
        {filtering && (
          <p className="small muted" style={{ padding: "0 4px" }}>
            {filtered.length} 件・合計 <b className="num">{yen(sum(filtered))}</b>
          </p>
        )}
      </div>

      {k.loading ? (
        <div className="stack">
          {[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 148 }} />)}
        </div>
      ) : groups.length === 0 ? (
        <div className="card empty">
          <div className="empty-icon">{filtering ? "🔍" : "🗓️"}</div>
          <b>{filtering ? "見つかりませんでした" : "この月の取引はまだありません"}</b>
          <p className="small">{filtering ? "検索語や費目を変えてみてください" : "「入力」タブで話して記録するか、右上の「追加」から入れられます"}</p>
        </div>
      ) : (
        groups.map((g) => {
          const wd = weekdayOf(g.date);
          return (
            <div key={g.date} className="tx-group">
              <div className="day-head">
                <span className={wd === 0 ? "sun" : wd === 6 ? "sat" : undefined}>{formatDay(g.date)}</span>
                <span className="num">{yen(g.total)}</span>
              </div>
              <div className="card tx-card">
                {g.rows.map((r) => (
                  <TxItem
                    key={r.uid}
                    store={r.store}
                    category={effectiveCategory(r)}
                    amount={amountOf(r)}
                    slot={slots[categoryOf(r)] ?? 0}
                    sub={r.memo}
                    review={!(r.store && r.date && effectiveCategory(r))}
                    onClick={() => setEditing(r)}
                  />
                ))}
              </div>
            </div>
          );
        })
      )}

      {editing !== null && (
        <TxEditor
          row={editing === "new" ? null : editing}
          ledger={k.dict.default_ledger}
          book={ledger?.voice_book ?? "月次"}
          categories={categories}
          slots={slots}
          resolve={resolve}
          busy={k.busy}
          onClose={() => setEditing(null)}
          onSave={async (row, isNew) => {
            const ok = isNew ? await k.add([row]) : await k.update(row);
            if (ok) setEditing(null);
          }}
          onDelete={async (uid) => {
            const ok = await k.remove(uid);
            if (ok) setEditing(null);
          }}
        />
      )}
    </section>
  );
}
