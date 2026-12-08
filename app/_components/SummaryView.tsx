"use client";

// 分析: 月の合計・前月比・費目の内訳・月の推移・日ごとの支出。
import { useMemo } from "react";
import {
  categoryTotals, currentMonth, dailyTotals, formatMonth, monthTotals, previousBasis, rowsInMonth, sum, UNCATEGORIZED, yen,
} from "@/app/lib/summary";
import type { Kakei } from "@/app/_components/useKakei";
import MonthHero from "@/app/_components/MonthHero";
import BarChart from "@/app/_components/BarChart";
import { CatIcon } from "@/app/_components/TxItem";

type Props = {
  k: Kakei;
  month: string;
  setMonth: (m: string) => void;
  monthRange: [string, string];
  slots: Record<string, number>;
};

const short = (n: number) => (Math.abs(n) >= 10000 ? `${(n / 10000).toFixed(1)}万` : n.toLocaleString("ja-JP"));

export default function SummaryView({ k, month, setMonth, monthRange, slots }: Props) {
  const inMonth = useMemo(() => rowsInMonth(k.rows, month), [k.rows, month]);
  const total = sum(inMonth);
  const cats = useMemo(() => categoryTotals(inMonth).filter((c) => c.total > 0), [inMonth]);
  const catMax = Math.max(1, ...cats.map((c) => c.total));
  const catSum = cats.reduce((s, c) => s + c.total, 0);
  const trend = useMemo(() => monthTotals(k.rows, month, 6), [k.rows, month]);
  const daily = useMemo(() => dailyTotals(k.rows, month), [k.rows, month]);

  // 1日平均は、今月なら今日まで・過去の月なら月の日数で割る
  const now = new Date();
  const days = month === currentMonth(now) ? now.getDate() : daily.length;
  const avg = days ? Math.round(total / days) : 0;
  const basis = previousBasis(k.rows, month, now);
  const prev = basis.total;
  const pct = prev > 0 ? Math.round(((total - prev) / prev) * 100) : null;
  const top = cats[0];

  return (
    <section className="view wide">
      <header className="view-head">
        <div>
          <h1 className="view-title">分析</h1>
          <p className="view-sub">{formatMonth(month)}・{k.mode === "demo" ? "デモデータ" : "あなたのシート"}</p>
        </div>
      </header>

      <div className="summary-grid">
        <div className="stack" style={{ gap: 16 }}>
          <MonthHero rows={k.rows} month={month} setMonth={setMonth} slots={slots} minMonth={monthRange[0]} maxMonth={monthRange[1]} />

          <div className="kpis">
            <div className="kpi">
              <div className="kpi-label">1日あたり</div>
              <div className="kpi-value num">{yen(avg)}</div>
              <div className="xs faint">{days} 日で計算</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">{basis.sameDay ? "先月同日比" : "前月比"}</div>
              <div className={`kpi-value num ${pct === null ? "" : pct > 0 ? "up" : "down"}`}>
                {pct === null ? "—" : `${pct > 0 ? "+" : ""}${pct}%`}
              </div>
              <div className="xs faint num">{basis.sameDay ? "先月同日" : "前月"} {yen(prev)}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">いちばん多い</div>
              <div className="kpi-value" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{top ? top.category : "—"}</div>
              <div className="xs faint num">{top ? yen(top.total) : ""}</div>
            </div>
          </div>

          <div className="card stack">
            <div className="card-title">月の推移<span className="faint">直近 6 か月・棒を押すとその月へ</span></div>
            <BarChart
              bars={trend.map((t) => ({ key: t.month, label: formatMonth(t.month), tick: `${Number(t.month.slice(5))}月`, value: t.total }))}
              active={month}
              format={yen}
              onSelect={(m) => m <= monthRange[1] && setMonth(m)}
              ariaLabel={`直近6か月の支出: ${trend.map((t) => `${formatMonth(t.month)} ${yen(t.total)}`).join("、")}`}
            />
          </div>

          <div className="card stack">
            <div className="card-title">日ごとの支出<span className="faint">最大 {yen(Math.max(0, ...daily))}</span></div>
            <BarChart
              bars={daily.map((v, i) => ({
                key: String(i + 1), label: `${Number(month.slice(5))}/${i + 1}`,
                tick: [1, 10, 20, daily.length].includes(i + 1) ? String(i + 1) : undefined, value: v,
              }))}
              color="var(--c1)"
              height={150}
              format={yen}
              ariaLabel={`${formatMonth(month)}の日ごとの支出`}
            />
          </div>
        </div>

        <div className="card stack">
          <div className="card-title">費目の内訳<span className="faint num">{cats.length} 費目・{short(catSum)}円</span></div>
          {cats.length === 0 ? (
            <div className="empty"><div className="empty-icon">📊</div><p className="small">この月の支出はまだありません</p></div>
          ) : (
            <div className="cat-rows">
              {cats.map((c) => {
                const slot = c.category === UNCATEGORIZED ? 0 : slots[c.category] ?? 0;
                return (
                  <div key={c.category} className="cat-row">
                    <div className="name">
                      <CatIcon category={c.category} slot={slot} />
                      <div style={{ minWidth: 0 }}>
                        <div>{c.category}</div>
                        <div className="xs faint num">{c.count} 件・{Math.round((c.total / catSum) * 100)}%</div>
                      </div>
                    </div>
                    <div className="val num">{yen(c.total)}</div>
                    <div className="meter" aria-hidden="true">
                      <span style={{ width: `${(c.total / catMax) * 100}%`, background: `var(--c${slot})` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
