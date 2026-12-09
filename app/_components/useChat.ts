"use client";

// 入力のチャット: 送ったテキストと、その解析結果（返答）を 1 組ずつ持つ。返答ごとに登録・取り消しする。
// この端末の localStorage にだけ置く（シートには登録した取引だけを書く）。
import { useCallback, useEffect, useState } from "react";
import type { TxRow } from "@/app/lib/transactions";

export type TurnStatus = "pending" | "saved" | "discarded";
export type ChatTurn = { id: string; at: string; text: string; rows: TxRow[]; status: TurnStatus };

const MAX = 200;

function load(key: string): ChatTurn[] {
  try {
    const raw = localStorage.getItem(key);
    const v = raw ? (JSON.parse(raw) as ChatTurn[]) : [];
    return Array.isArray(v) ? v.filter((t) => t && Array.isArray(t.rows)) : [];
  } catch {
    return [];
  }
}

export function useChat(mode: string) {
  const key = `kakei:chat2:${mode}`;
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

  const send = useCallback((text: string, rows: TxRow[]) => {
    const turn: ChatTurn = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: new Date().toISOString(), text, rows, status: "pending" };
    setTurns((t) => [...t, turn].slice(-MAX));
  }, []);
  const patch = useCallback((id: string, p: Partial<ChatTurn>) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, ...p } : x))), []);
  // 未登録のカードの行を書き換える（最新の状態に対して当てる）
  const mapPendingRows = useCallback((f: (r: TxRow) => TxRow) =>
    setTurns((t) => t.map((x) => (x.status === "pending" ? { ...x, rows: x.rows.map(f) } : x))), []);
  const remove = useCallback((id: string) => setTurns((t) => t.filter((x) => x.id !== id)), []);
  const clear = useCallback(() => setTurns([]), []);
  return { turns, send, patch, mapPendingRows, remove, clear };
}
