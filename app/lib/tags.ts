// タグ（取引・店名辞書の複数の値の列）の読み書き。純粋ロジック。
// シートのセルには「、」区切りで書く。読むときは「、 , ， ; ；」と改行のどれで区切ってもよい。

const SEP = /[、,，;；\n]+/;

// セルの文字列 → 値の配列（前後の空白を除き、空と重複を除く・順は保つ）。
export function splitList(s: string | undefined): string[] {
  const out: string[] = [];
  for (const t of String(s ?? "").split(SEP)) {
    const v = t.trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

// 値の配列 → セルの文字列。
export function joinList(list: Iterable<string>): string {
  return splitList([...list].join("、")).join("、");
}

// 店名を変えたときのタグ: 元の店の既定タグを外し、新しい店の既定タグを足す（人が足したタグは残す）。
export function retag(current: string, oldDefaults: string[], newDefaults: string[]): string {
  const kept = splitList(current).filter((t) => !oldDefaults.includes(t));
  return joinList([...newDefaults, ...kept]);
}

// タグごとの件数（多い順・同数は名前順）。
export function tagTotals(rows: { tags: string }[]): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) for (const t of splitList(r.tags)) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja"));
}
