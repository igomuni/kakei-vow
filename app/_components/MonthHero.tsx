// 月の合計カード（一覧・分析の先頭）。前月比と費目の内訳バー付き。
import {
  categoryTotals, formatMonth, previousBasis, rowsInMonth, shiftMonth, sum, yen,
} from "@/app/lib/summary";
import type { TxRow } from "@/app/lib/transactions";
import { IconChevronLeft, IconChevronRight } from "@/app/_components/Icons";

type Props = {
  rows: TxRow[];
  month: string;
  setMonth: (m: string) => void;
  slots: Record<string, number>;
  minMonth?: string;
  maxMonth?: string;
};

export default function MonthHero({ rows, month, setMonth, slots, minMonth, maxMonth }: Props) {
  const inMonth = rowsInMonth(rows, month);
  const total = sum(inMonth);
  const prev = previousBasis(rows, month);
  const diff = total - prev.total;
  const cats = categoryTotals(inMonth).filter((c) => c.total > 0);
  const positive = cats.reduce((s, c) => s + c.total, 0);

  return (
    <div className="hero">
      <div className="hero-label">
        <span>{formatMonth(month)}の支出</span>
        <span className="row month-nav" style={{ gap: 6 }}>
          <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} disabled={!!minMonth && month <= minMonth} aria-label="前の月">
            <IconChevronLeft size={18} />
          </button>
          <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} disabled={!!maxMonth && month >= maxMonth} aria-label="次の月">
            <IconChevronRight size={18} />
          </button>
        </span>
      </div>
      <div className="hero-amount num" aria-live="polite">
        <span className="yen">¥</span>{Math.abs(total).toLocaleString("ja-JP")}
      </div>
      <div className="hero-meta">
        <span className="hero-pill">{inMonth.length} 件</span>
        {prev.has && (
          <span className="hero-pill">
            {prev.sameDay ? "先月の同じ日まで比" : "前月比"} {diff === 0 ? "±0" : `${diff > 0 ? "+" : "−"}${yen(Math.abs(diff))}`}
          </span>
        )}
      </div>
      {positive > 0 && (
        <div className="hero-bar" role="img" aria-label={`費目の内訳: ${cats.map((c) => `${c.category} ${yen(c.total)}`).join("、")}`}>
          {cats.map((c) => (
            <span key={c.category} style={{ width: `${(c.total / positive) * 100}%`, background: `color-mix(in srgb, var(--c${slots[c.category] ?? 0}) 70%, white)` }} />
          ))}
        </div>
      )}
    </div>
  );
}
