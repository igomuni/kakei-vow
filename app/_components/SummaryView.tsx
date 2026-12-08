"use client";

// 分析: 月の合計と前月比、費目の内訳（表と棒）、直近 12 か月の推移、日ごとの支出。
import { useMemo } from "react";
import {
  categoryTotals, currentMonth, dailyTotals, formatMonth, monthTotals, previousBasis, rowsInMonth, sum, UNCATEGORIZED, yen,
} from "@/app/lib/summary";
import type { Kakei } from "@/app/_components/useKakei";
import BarChart from "@/app/_components/BarChart";
import CatLabel from "@/app/_components/CatLabel";

type Props = {
  k: Kakei;
  month: string;
  setMonth: (m: string) => void;
  maxMonth: string;
  slots: Record<string, number>;
};

const man = (n: number) => (n === 0 ? "0" : n >= 10000 ? `${+(n / 10000).toFixed(1)}万` : n.toLocaleString("ja-JP"));

export default function SummaryView({ k, month, setMonth, maxMonth, slots }: Props) {
  const inMonth = useMemo(() => rowsInMonth(k.rows, month), [k.rows, month]);
  const total = sum(inMonth);
  const cats = useMemo(() => categoryTotals(inMonth), [inMonth]);
  const catMax = Math.max(1, ...cats.map((c) => c.total));
  const trend = useMemo(() => monthTotals(k.rows, month, 12), [k.rows, month]);
  const daily = useMemo(() => dailyTotals(k.rows, month), [k.rows, month]);

  const now = new Date();
  const days = month === currentMonth(now) ? now.getDate() : daily.length;
  const avg = days ? Math.round(total / days) : 0;
  const basis = previousBasis(k.rows, month, now);
  const diff = total - basis.total;
  const pct = basis.total > 0 ? Math.round((diff / basis.total) * 100) : null;

  return (
    <section className="view">
      <div className="stats">
        <div className="pane stat">
          <div className="stat-label">支出の合計</div>
          <div className="stat-value">{yen(total)}</div>
          <div className="stat-sub">{inMonth.length} 件</div>
        </div>
        <div className="pane stat">
          <div className="stat-label">{basis.sameDay ? "先月の同じ日まで" : "前月"}</div>
          <div className="stat-value">{yen(basis.total)}</div>
          <div className={`stat-sub ${diff > 0 ? "up" : diff < 0 ? "down" : ""}`}>
            {basis.has ? `${diff > 0 ? "+" : diff < 0 ? "−" : "±"}${yen(Math.abs(diff))}${pct === null ? "" : `（${pct > 0 ? "+" : ""}${pct}%）`}` : "データなし"}
          </div>
        </div>
        <div className="pane stat">
          <div className="stat-label">1日あたり</div>
          <div className="stat-value">{yen(avg)}</div>
          <div className="stat-sub">{days} 日で計算</div>
        </div>
        <div className="pane stat">
          <div className="stat-label">いちばん多い費目</div>
          <div className="stat-value" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{cats[0]?.category ?? "—"}</div>
          <div className="stat-sub">{cats[0] ? `${yen(cats[0].total)}・${total > 0 ? Math.round((cats[0].total / total) * 100) : 0}%` : ""}</div>
        </div>
      </div>

      <div className="summary-grid">
        <div className="pane">
          <div className="pane-head"><h2>費目の内訳</h2><span className="xs faint">{formatMonth(month)}</span></div>
          {cats.length === 0 ? (
            <p className="empty">この月の取引はありません。</p>
          ) : (
            <table className="table">
              <thead>
                <tr><th>費目</th><th className="r">件数</th><th className="r">金額</th><th className="r">割合</th><th className="bar-cell" aria-hidden="true" /></tr>
              </thead>
              <tbody>
                {cats.map((c) => {
                  const slot = c.category === UNCATEGORIZED ? 0 : slots[c.category] ?? 0;
                  return (
                    <tr key={c.category}>
                      <td><CatLabel category={c.category} slot={slot} /></td>
                      <td className="r num muted">{c.count}</td>
                      <td className="amt">{yen(c.total)}</td>
                      <td className="r num muted">{total > 0 ? `${Math.round((c.total / total) * 100)}%` : "—"}</td>
                      <td className="bar-cell" aria-hidden="true">
                        <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(0, (c.total / catMax) * 100)}%`, background: `var(--c${slot})` }} /></div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr><td>合計</td><td className="r num">{inMonth.length}</td><td className="amt">{yen(total)}</td><td /><td /></tr>
              </tfoot>
            </table>
          )}
        </div>

        <div className="stack" style={{ gap: 12 }}>
          <div className="pane">
            <div className="pane-head"><h2>月ごとの支出</h2><span className="xs faint">棒を押すとその月へ</span></div>
            <BarChart
              bars={trend.map((t) => ({
                key: t.month, label: formatMonth(t.month), value: t.total,
                tick: t.month.endsWith("-01") ? `${t.month.slice(2, 4)}/1` : String(Number(t.month.slice(5))),
              }))}
              active={month}
              format={yen}
              axis={man}
              onSelect={(m) => m <= maxMonth && setMonth(m)}
              ariaLabel={`直近12か月の支出: ${trend.map((t) => `${formatMonth(t.month)} ${yen(t.total)}`).join("、")}`}
            />
          </div>
          <div className="pane">
            <div className="pane-head"><h2>日ごとの支出</h2><span className="xs faint">{formatMonth(month)}</span></div>
            <BarChart
              bars={daily.map((v, i) => ({
                key: String(i + 1), label: `${Number(month.slice(5))}/${i + 1}`, value: v,
                tick: [1, 5, 10, 15, 20, 25, daily.length].includes(i + 1) ? String(i + 1) : undefined,
              }))}
              height={130}
              format={yen}
              axis={man}
              ariaLabel={`${formatMonth(month)}の日ごとの支出`}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
