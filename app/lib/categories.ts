// 費目の見た目（絵文字）。純粋データ。知らない費目は頭文字で表す。
const EMOJI: Record<string, string> = {
  食料品: "🥬", 食費: "🥬", 外食: "🍜", コンビニ: "🏪", 日用品: "🧴", 水道光熱: "💡", 光熱費: "💡",
  通信: "📱", 医療: "🏥", レジャー: "🎡", 娯楽: "🎡", 衣類: "👕", 衣服: "👕", 家具家電: "🛋️",
  ネット通販: "📦", 交通: "🚃", 交通費: "🚃", 旅費交通費: "🚃", 住居: "🏠", 家賃: "🏠", 教育: "🎒",
  書籍: "📚", 美容: "💇", 保険: "🛡️", 税金: "🏛️", 子ども: "🧸", 趣味: "🎨", 交際費: "🎁", 車: "🚗",
};

export function categoryEmoji(category: string): string {
  return EMOJI[category] ?? "";
}

// 既定辞書・取引・辞書から費目の候補を集める（重複なし・出現順）。
export function categoryOptions(...lists: Iterable<string>[]): string[] {
  const out = new Set<string>();
  for (const l of lists) for (const c of l) if (c && c.trim()) out.add(c.trim());
  return [...out];
}
