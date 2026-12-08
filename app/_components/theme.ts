"use client";

// 表示テーマ（端末に合わせる / ライト / ダーク）。選択はこの端末の localStorage にだけ残す。
import { useEffect, useState } from "react";
import { THEME_KEY } from "@/app/_components/theme-boot";

export type Theme = "system" | "light" | "dark";

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    const t = localStorage.getItem(THEME_KEY);
    if (t === "light" || t === "dark") setTheme(t);
  }, []);
  const change = (t: Theme) => {
    setTheme(t);
    const el = document.documentElement;
    if (t === "system") {
      delete el.dataset.theme;
      localStorage.removeItem(THEME_KEY);
    } else {
      el.dataset.theme = t;
      localStorage.setItem(THEME_KEY, t);
    }
  };
  return [theme, change];
}
