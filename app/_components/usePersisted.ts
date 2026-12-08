"use client";

// localStorage に覚える状態（ペインの幅など）。読めない・壊れているときは既定値。
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

export function usePersisted<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* 保存できなくても動く */
    }
  }, [key, v]);
  return [v, setV];
}
