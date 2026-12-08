// 共有の既定辞書（ビルド時に dict/default/ から生成した JSON）。
import data from "@/app/_generated/default-dict.json";
import type { Dict } from "@/app/lib/dict";

export const defaultDict: Dict = data as Dict;
