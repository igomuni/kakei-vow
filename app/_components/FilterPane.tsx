"use client";

// 一覧の左のペイン: 日付（範囲）・曜日・店名・費目（複数選択）・タグ（複数選択・どれか）・Numbers への転記・金額（範囲）で絞り込む。
// スマホでは折りたためる（見出しに指定中の条件の数を出す）。
import { useState, type ReactNode } from "react";
import { activeCount, EMPTY_FILTER, type TxFilter } from "@/app/lib/filter";
import { UNCATEGORIZED } from "@/app/lib/summary";
import MultiSelectCombo from "@/app/_components/MultiSelectCombo";
import CatLabel from "@/app/_components/CatLabel";
import { IconSearch } from "@/app/_components/Icons";

type Props = {
  f: TxFilter;
  setF: (f: TxFilter) => void;
  bounds: { start: string; end: string } | null; // 選んだ期間の初日と末日（全期間は null）
  categories: string[]; // 選べる費目（期間内に出てくるもの）
  catCounts: Map<string, number>;
  tags: string[]; // 選べるタグ（期間内に出てくるもの）
  tagCounts: Map<string, number>;
  slots: Record<string, number>;
  collapsible: boolean;
  lead?: ReactNode; // 畳めるとき、見出しの左に置くもの（一覧／分析の切り替えなど）
};

const WD = ["日", "月", "火", "水", "木", "金", "土"];

export default function FilterPane({ f, setF, bounds, categories, catCounts, tags, tagCounts, slots, collapsible, lead }: Props) {
  const [open, setOpen] = useState(false);
  const n = activeCount(f);
  const set = (patch: Partial<TxFilter>) => setF({ ...f, ...patch });
  const toggleWd = (d: number) => set({ weekdays: f.weekdays.includes(d) ? f.weekdays.filter((x) => x !== d) : [...f.weekdays, d].sort() });

  const body = (
    <>
      <div className="filter-sec">
        <h3>日付</h3>
        <div className="date-range">
          <input
            className="input" type="date" value={f.from || bounds?.start || ""} min={bounds?.start} max={f.to || bounds?.end}
            onChange={(e) => set({ from: e.target.value === bounds?.start ? "" : e.target.value })} aria-label="日付（から）"
          />
          <span className="xs muted">から</span>
          <input
            className="input" type="date" value={f.to || bounds?.end || ""} min={f.from || bounds?.start} max={bounds?.end}
            onChange={(e) => set({ to: e.target.value === bounds?.end ? "" : e.target.value })} aria-label="日付（まで）"
          />
          <span className="xs muted">まで</span>
        </div>
      </div>
      <div className="filter-sec">
        <h3>曜日</h3>
        <div className="weekdays" role="group" aria-label="曜日">
          {WD.map((w, d) => (
            <label key={w} className={d === 0 ? "sun" : d === 6 ? "sat" : ""}>
              <span>{w}</span>
              <input type="checkbox" checked={f.weekdays.includes(d)} onChange={() => toggleWd(d)} aria-label={`${w}曜日`} />
            </label>
          ))}
        </div>
      </div>
      <div className="filter-sec">
        <h3>店名</h3>
        <div className="input-wrap">
          <IconSearch size={16} />
          <input className="input" type="search" placeholder="店名・メモ" value={f.text} onChange={(e) => set({ text: e.target.value })} aria-label="店名・メモで絞り込む" />
        </div>
      </div>
      <div className="filter-sec">
        <h3>費目</h3>
        <MultiSelectCombo
          label="費目" options={categories} selected={f.cats} onChange={(cats) => set({ cats })} counts={catCounts}
          render={(c) => <CatLabel category={c} slot={c === UNCATEGORIZED ? 0 : slots[c] ?? 0} />}
        />
      </div>
      {(tags.length > 0 || f.tags.length > 0) && (
        <div className="filter-sec">
          <h3>タグ</h3>
          <MultiSelectCombo label="タグ" options={tags} selected={f.tags} onChange={(t) => set({ tags: t })} counts={tagCounts} />
        </div>
      )}
      <div className="filter-sec">
        <h3>Numbers</h3>
        <div className="seg" role="group" aria-label="Numbers への転記">
          {([["", "すべて"], ["no", "未転記"], ["yes", "転記済み"]] as const).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={f.transcribed === v} onClick={() => set({ transcribed: v })}>{label}</button>
          ))}
        </div>
      </div>
      <div className="filter-sec">
        <h3>金額（円）</h3>
        <div className="range">
          <input className="input num" inputMode="numeric" placeholder="下限" value={f.min} onChange={(e) => set({ min: e.target.value })} aria-label="金額（以上）" />
          <span className="faint">〜</span>
          <input className="input num" inputMode="numeric" placeholder="上限" value={f.max} onChange={(e) => set({ max: e.target.value })} aria-label="金額（以下）" />
        </div>
      </div>
    </>
  );

  return (
    <div className="filter-pane">
      {collapsible ? (
        <div className="filter-head">
          {lead}
          <button className="filter-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
            <span>フィルタ{n > 0 && <span className="badge badge-accent" style={{ marginLeft: 6 }}>{n}</span>}</span>
            <span aria-hidden="true" className="faint">{open ? "▴" : "▾"}</span>
          </button>
          {n > 0 && <button className="btn btn-sm" onClick={() => setF(EMPTY_FILTER)}>解除</button>}
        </div>
      ) : (
        <div className="filter-head pane-head">
          <h2>フィルタ{n > 0 && <span className="badge badge-accent" style={{ marginLeft: 6 }}>{n}</span>}</h2>
          <button className="btn btn-sm" onClick={() => setF(EMPTY_FILTER)} disabled={n === 0}>解除</button>
        </div>
      )}
      {(!collapsible || open) && (collapsible ? <div className="filter-body">{body}</div> : body)}
    </div>
  );
}
