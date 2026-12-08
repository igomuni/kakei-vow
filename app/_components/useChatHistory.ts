"use client";

// 入力のやり取りの履歴（話した・書いたテキストと、保存した取引）。この端末の localStorage にだけ置く。
import { useCallback, useEffect, useState } from "react";

export type ChatRow = { date: string; store: string; category: string; amount: number; memo: string };
export type ChatTurn = { id: string; at: string; text: string; rows: ChatRow[] };

const MAX = 200;

function load(key: string): ChatTurn[] {
  try {
    const raw = localStorage.getItem(key);
    const v = raw ? (JSON.parse(raw) as ChatTurn[]) : [];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function useChatHistory(mode: string) {
  const key = `kakei:chat:${mode}`;
  const [turns, setTurns] = useState<ChatTurn[]>(() => load(key));
  const [loadedKey, setLoadedKey] = useState(key);
  if (loadedKey !== key) {
    setLoadedKey(key);
    setTurns(load(key));
  }
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(turns));
    } catch {
      /* 保存できなくても動く */
    }
  }, [key, turns]);

  const push = useCallback((text: string, rows: ChatRow[]) => {
    const turn: ChatTurn = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: new Date().toISOString(), text, rows };
    setTurns((t) => [...t, turn].slice(-MAX));
  }, []);
  const clear = useCallback(() => setTurns([]), []);
  return { turns, push, clear };
}
