// 費目の表示（色の小さな四角＋名前）。色だけに頼らず必ず名前を添える。
import { UNCATEGORIZED } from "@/app/lib/summary";

export default function CatLabel({ category, slot }: { category: string; slot: number }) {
  const name = category || UNCATEGORIZED;
  return (
    <span className="cat-label">
      <span className="dot" style={{ background: `var(--c${name === UNCATEGORIZED ? 0 : slot})` }} aria-hidden="true" />
      {name}
    </span>
  );
}
