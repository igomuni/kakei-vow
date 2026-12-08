"use client";

import { useEffect, useState } from "react";

// メディアクエリに合うかどうか（PC では一覧の右に編集ペインを出す、などに使う）。
export function useMedia(query: string): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setOk(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return ok;
}
