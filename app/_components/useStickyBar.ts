"use client";

// スマホで見出しの下に貼り付ける操作バーの高さを CSS 変数 --bar-h にする（表の見出しをその下に貼るため）。
import { useEffect, type RefObject } from "react";

export function useStickyBar(ref: RefObject<HTMLElement | null>, active: boolean, key?: unknown) {
  useEffect(() => {
    const root = document.documentElement.style;
    const el = ref.current;
    if (!active || !el) {
      root.setProperty("--bar-h", "0px");
      return;
    }
    const ro = new ResizeObserver(() => root.setProperty("--bar-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.setProperty("--bar-h", "0px");
    };
  }, [ref, active, key]);
}
