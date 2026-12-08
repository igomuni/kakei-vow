// 費目の候補。純粋データ。

// 既定辞書・取引・辞書から費目の候補を集める（重複なし・出現順）。
export function categoryOptions(...lists: Iterable<string>[]): string[] {
  const out = new Set<string>();
  for (const l of lists) for (const c of l) if (c && c.trim()) out.add(c.trim());
  return [...out];
}
