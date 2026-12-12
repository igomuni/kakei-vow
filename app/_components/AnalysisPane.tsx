"use client";

// 一覧の右のペイン: 期間の合計・前月比・費目の内訳（円グラフ。押すとその費目で絞り込み）・月の推移（全期間）・日ごとの支出。
// 1 か月を選んでいるときは、月の推移を「同じ月の年ごとの比較」（例: 各年の 9 月）に切り替えられる。
import { useMemo } from "react";
import {
  amountOf, categoryTotals, currentMonth, dailyTotals, formatMonth, monthTotals, previousBasis, sum, UNCATEGORIZED, yen,
} from "@/app/lib/summary";
import { rowMonth, type TxRow } from "@/app/lib/transactions";
import BarChart from "@/app/_components/BarChart";
import ScrollBarChart from "@/app/_components/ScrollBarChart";
import CatLabel from "@/app/_components/CatLabel";
import PieChart, { type Slice } from "@/app/_components/PieChart";
import { usePersisted } from "@/app/_components/usePersisted";
import { isSingleMonth, periodBounds, periodLabel, periodMonths } from "@/app/lib/period";

type Props = {
  rows: TxRow[]; // 全取引（月の推移・前月比用）
  scope: TxRow[]; // 期間内（検索で絞ったあと・費目で絞る前）
  month: string; // "all" | "YYYY-MM" | "YYYY-MM~YYYY-MM"
  months: string[]; // 選べる月（古い順）
  cat: string | null;
  onCat: (c: string | null) => void;
  onMonth: (m: string) => void;
  slots: Record<string, number>;
};

const man = (n: number) => (n === 0 ? "0" : n >= 10000 ? `${+(n / 10000).toFixed(1)}万` : n.toLocaleString("ja-JP"));

export default function AnalysisPane({ rows, scope, month, months, cat, onCat, onMonth, slots }: Props) {
  const all = !isSingleMonth(month); // 1 か月でない（全期間・範囲）
  const range = periodBounds(month);
  const [showTable, setShowTable] = usePersisted("kakei:catTableOpen", true);
  const total = sum(scope);
  const cats = useMemo(() => categoryTotals(scope), [scope]);
  const slotOf = (c: string) => (c === UNCATEGORIZED ? 0 : slots[c] ?? 0);
  // 円グラフ: 正の額だけ。色のない費目（slot 0）は「その他」にまとめる
  const slices = useMemo(() => {
    const out: Slice[] = [];
    let rest = 0;
    for (const c of cats) {
      if (c.total <= 0) continue;
      const slot = c.category === UNCATEGORIZED ? 0 : slots[c.category] ?? 0;
      if (slot === 0) rest += c.total;
      else out.push({ key: c.category, label: c.category, value: c.total, slot, selectable: true });
    }
    if (rest > 0) out.push({ key: "__rest", label: "その他", value: rest, slot: 0, selectable: false });
    return out;
  }, [cats, slots]);
  const trend = useMemo(() => (months.length ? monthTotals(rows, months[months.length - 1], months.length) : []), [rows, months]);
  // 選んだ月と同じ月の、年ごとの支出（データのある年だけ・古い順）
  const [trendMode, setTrendMode] = usePersisted<"months" | "years">("kakei:trendMode", "months");
  const mm = all ? "" : month.slice(5, 7);
  const sameMonth = useMemo(() => {
    if (!mm) return [];
    const map = new Map<string, number>();
    for (const r of rows) {
      const m = rowMonth(r);
      if (m.slice(5, 7) === mm) map.set(m, (map.get(m) ?? 0) + amountOf(r));
    }
    return [...map].sort(([a], [b]) => a.localeCompare(b)).map(([m, total]) => ({ month: m, total }));
  }, [rows, mm]);
  const showYears = !all && trendMode === "years";
  const daily = useMemo(() => (all ? [] : dailyTotals(rows, month)), [rows, month, all]);

  const now = new Date();
  const days = all ? 0 : month === currentMonth(now) ? now.getDate() : daily.length;
  const basis = all ? null : previousBasis(rows, month, now);
  const diff = basis ? total - basis.total : 0;
  const monthsWithRows = new Set(scope.map(rowMonth).filter(Boolean)).size;

  return (
    <div className="analysis">
      <div className="stats2">
        <div className="stat">
          <div className="stat-label">{`${periodLabel(month)}の合計`}</div>
          <div className="stat-value">{yen(total)}</div>
          <div className="stat-sub">{scope.length.toLocaleString()} 件</div>
        </div>
        {basis ? (
          <div className="stat">
            <div className="stat-label">{basis.sameDay ? "先月の同じ日まで" : "前月"}</div>
            <div className="stat-value">{yen(basis.total)}</div>
            <div className={`stat-sub ${diff > 0 ? "up" : diff < 0 ? "down" : ""}`}>
              {basis.has ? `${diff > 0 ? "+" : diff < 0 ? "−" : "±"}${yen(Math.abs(diff))}${basis.total > 0 ? `（${diff > 0 ? "+" : ""}${Math.round((diff / basis.total) * 100)}%）` : ""}` : "データなし"}
            </div>
          </div>
        ) : (
          <div className="stat">
            <div className="stat-label">月平均</div>
            <div className="stat-value">{yen(Math.round(total / (range ? periodMonths(month) : monthsWithRows || 1)))}</div>
            <div className="stat-sub">{range ? periodMonths(month) : monthsWithRows} か月</div>
          </div>
        )}
        {!all && (
          <div className="stat">
            <div className="stat-label">1日あたり</div>
            <div className="stat-value">{yen(days ? Math.round(total / days) : 0)}</div>
            <div className="stat-sub">{days} 日で計算</div>
          </div>
        )}
      </div>

      <section>
        <div className="sec-head">
          <h2>{showYears ? `${Number(mm)}月の年ごとの比較` : "月ごとの支出"}</h2>
          {all ? (
            <span className="xs faint">横にスクロール・押すとその月へ</span>
          ) : (
            <div className="seg" role="group" aria-label="支出のグラフ">
              <button aria-pressed={!showYears} onClick={() => setTrendMode("months")}>月の推移</button>
              <button aria-pressed={showYears} onClick={() => setTrendMode("years")}>年の比較</button>
            </div>
          )}
        </div>
        {showYears ? (
          sameMonth.length === 0 ? (
            <p className="empty">{Number(mm)}月の取引はまだありません。</p>
          ) : (
            <>
              <BarChart
                bars={sameMonth.map((t) => ({ key: t.month, label: formatMonth(t.month), tick: `${t.month.slice(0, 4)}年`, value: t.total }))}
                active={sameMonth.some((t) => t.month === month) ? month : undefined}
                height={140}
                format={yen}
                axis={man}
                onSelect={onMonth}
                ariaLabel={`${Number(mm)}月の年ごとの支出: ${sameMonth.map((t) => `${formatMonth(t.month)} ${yen(t.total)}`).join("、")}`}
              />
              <p className="xs faint" style={{ padding: "0 12px 4px" }}>
                {sameMonth.length === 1 ? `${Number(mm)}月のデータは ${sameMonth[0].month.slice(0, 4)} 年だけです。` : "押すとその年の月へ"}
              </p>
            </>
          )
        ) : (
        <ScrollBarChart
          bars={trend.map((t) => ({ key: t.month, label: formatMonth(t.month), value: t.total }))}
          active={range ? range.to : undefined}
          range={range ?? undefined}
          format={yen}
          axis={man}
          onSelect={onMonth}
          ariaLabel={`月ごとの支出（全期間）: ${trend.map((t) => `${formatMonth(t.month)} ${yen(t.total)}`).join("、")}`}
        />
        )}
      </section>

      <section>
        <div className="sec-head"><h2>費目の内訳</h2><span className="xs faint">押すとその費目だけ表示</span></div>
        {cats.length === 0 ? (
          <p className="empty">取引がありません。</p>
        ) : (
          <>
          <div className="pie-block">
            <PieChart
              slices={slices} active={cat} onSelect={(c) => onCat(cat === c ? null : c)} format={yen}
              ariaLabel={`費目の内訳: ${cats.map((c) => `${c.category} ${yen(c.total)}`).join("、")}`}
            />
          </div>
          <button className="expander" aria-expanded={showTable} onClick={() => setShowTable(!showTable)}>
            <span aria-hidden="true">{showTable ? "▾" : "▸"}</span>費目ごとの金額{showTable ? "" : `（${cats.length}）`}
          </button>
          {showTable && (
          <table className="table">
            <tbody>
              {cats.map((c) => {
                const slot = slotOf(c.category);
                return (
                  <tr key={c.category} className="click" aria-selected={cat === c.category} onClick={() => onCat(cat === c.category ? null : c.category)}>
                    <td><CatLabel category={c.category} slot={slot} /></td>
                    <td className="amt">{yen(c.total)}</td>
                    <td className="r num faint" style={{ width: 1 }}>{total > 0 ? `${Math.round((c.total / total) * 100)}%` : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          )}
          </>
        )}
      </section>

      {!all && (
        <section>
          <div className="sec-head"><h2>日ごとの支出</h2><span className="xs faint">{formatMonth(month)}</span></div>
          <BarChart
            bars={daily.map((v, i) => ({
              key: String(i + 1), label: `${Number(month.slice(5))}/${i + 1}`, value: v,
              tick: [1, 10, 20, daily.length].includes(i + 1) ? String(i + 1) : undefined,
            }))}
            height={120}
            format={yen}
            axis={man}
            ariaLabel={`${formatMonth(month)}の日ごとの支出`}
          />
        </section>
      )}
    </div>
  );
}
