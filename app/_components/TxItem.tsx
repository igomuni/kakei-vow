// 取引1行の表示（一覧・入力の解析結果で共通）。
import { categoryEmoji } from "@/app/lib/categories";
import { UNCATEGORIZED, yen } from "@/app/lib/summary";
import { IconAlert } from "@/app/_components/Icons";

export function CatIcon({ category, slot }: { category: string; slot: number }) {
  const emoji = categoryEmoji(category);
  return (
    <div className="tx-icon" style={{ color: `var(--c${slot})` }} aria-hidden="true">
      {emoji ? <span>{emoji}</span> : <span className="letter">{category === UNCATEGORIZED ? "?" : category.slice(0, 1)}</span>}
    </div>
  );
}

type Props = {
  store: string;
  category: string; // 実効費目（空なら未分類）
  amount: number;
  slot: number;
  sub?: string; // 費目の後ろに出す補足（メモ・日付など）
  review?: boolean;
  onClick?: () => void;
};

export default function TxItem({ store, category, amount, slot, sub, review, onClick }: Props) {
  const cat = category || UNCATEGORIZED;
  const body = (
    <>
      <CatIcon category={cat} slot={category ? slot : 0} />
      <div className="tx-main">
        <div className="tx-store">{store || <span className="faint">店名なし</span>}</div>
        <div className="tx-sub">
          {review ? (
            <span className="badge badge-warn"><IconAlert size={11} strokeWidth={2.4} />要確認</span>
          ) : null}
          <span>{cat}</span>
          {sub ? <span className="memo">・{sub}</span> : null}
        </div>
      </div>
      <div className={`tx-amount num${amount < 0 ? " neg" : ""}`}>{yen(amount)}</div>
    </>
  );
  const cls = `tx${review ? " review" : ""}`;
  return onClick ? (
    <button type="button" className={cls} onClick={onClick}>{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  );
}
