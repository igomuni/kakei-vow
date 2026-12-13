"use client";

// 取引の行のクリップボード（このアプリの中だけ・タブを閉じるまで）。
// 月次とブックの一覧で共有するので、モジュールに 1 つだけ持つ。
import { useSyncExternalStore } from "react";
import type { TxRow } from "@/app/lib/transactions";

let copied: TxRow[] = [];
const listeners = new Set<() => void>();

export function setRowClipboard(rows: TxRow[]) {
  copied = rows;
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};
const snapshot = () => copied;
const server = (): TxRow[] => [];

export function useRowClipboard(): TxRow[] {
  return useSyncExternalStore(subscribe, snapshot, server);
}
