"use client";

// 画面全体の状態（ログイン・家計簿シート・辞書・取引）と操作。
// データの置き場は2つ: Google（利用者のシート）とデモ（メモリ上のダミー・保存しない）。
import { useCallback, useRef, useState } from "react";
import {
  googleClientId, isExpired, requestAccessToken, signOut, type AccessToken,
} from "@/app/_client/google-auth";
import {
  appendTransactions, deleteTransaction, ensureBook, readTabs, readTransactions, updateTransaction, type BookRef,
} from "@/app/_client/book-api";
import { userDictFromTabs } from "@/app/lib/book";
import { defaultDict } from "@/app/lib/default-dict";
import { demoTransactions } from "@/app/lib/demo";
import { mergeDict, type Dict } from "@/app/lib/dict";
import type { TxRow } from "@/app/lib/transactions";

export type Mode = "welcome" | "demo" | "google";
export type Toast = { id: number; kind: "ok" | "error"; text: string };

export function useKakei() {
  const loginReady = googleClientId() !== "";
  const [mode, setMode] = useState<Mode>(loginReady ? "welcome" : "demo");
  const [token, setToken] = useState<AccessToken | null>(null);
  const [book, setBook] = useState<BookRef | null>(null);
  const [dict, setDict] = useState<Dict>(defaultDict);
  const [rows, setRows] = useState<TxRow[]>(() => (loginReady ? [] : demoTransactions()));
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const tokenRef = useRef<AccessToken | null>(null);
  const toastId = useRef(0);

  const notify = useCallback((kind: Toast["kind"], text: string) => {
    toastId.current += 1;
    setToast({ id: toastId.current, kind, text });
  }, []);

  // トークンが無い/切れていれば取り直す（ボタン押下の中で呼ぶ）。
  const freshToken = useCallback(async (): Promise<string> => {
    const t = tokenRef.current;
    if (t && !isExpired(t)) return t.value;
    const nt = await requestAccessToken();
    tokenRef.current = nt;
    setToken(nt);
    return nt.value;
  }, []);

  async function run<T>(task: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    try {
      return await task();
    } catch (e) {
      notify("error", e instanceof Error ? e.message : String(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  async function loadAll(t: string, b: BookRef) {
    setLoading(true);
    try {
      const [tabs, tx] = await Promise.all([
        readTabs(t, b.id, ["stores", "aliases", "category_rules", "ledgers", "meta"]),
        readTransactions(t, b.id),
      ]);
      setDict(mergeDict(defaultDict, userDictFromTabs(tabs)));
      setRows(tx.reverse());
    } finally {
      setLoading(false);
    }
  }

  const login = () =>
    run(async () => {
      const t = await freshToken();
      const { book: b, created } = await ensureBook(t, defaultDict);
      setBook(b);
      setMode("google");
      setRows([]);
      await loadAll(t, b);
      notify("ok", created ? "家計簿シートを作成しました" : "家計簿シートを読み込みました");
    });

  const reload = () =>
    run(async () => {
      if (mode === "demo") {
        setRows(demoTransactions());
        return;
      }
      if (!book) return;
      await loadAll(await freshToken(), book);
    });

  const logout = () =>
    run(async () => {
      await signOut(tokenRef.current);
      tokenRef.current = null;
      setToken(null);
      setBook(null);
      setDict(defaultDict);
      setRows(loginReady ? [] : demoTransactions());
      setMode(loginReady ? "welcome" : "demo");
    });

  const startDemo = () => {
    setRows(demoTransactions());
    setDict(defaultDict);
    setMode("demo");
  };

  const exitDemo = () => {
    setRows([]);
    setMode("welcome");
  };

  // 追加（新しいものを先頭に）。
  const add = (list: TxRow[]) =>
    run(async () => {
      if (mode === "google") {
        if (!book) throw new Error("先にログインしてください");
        await appendTransactions(await freshToken(), book.id, list);
      }
      setRows((prev) => [...list, ...prev]);
      notify("ok", mode === "demo" ? `${list.length} 件を追加しました（デモ・保存はされません）` : `${list.length} 件を保存しました`);
      return true;
    });

  // 更新（先に画面へ反映し、失敗したら戻す）。
  const update = (row: TxRow) =>
    run(async () => {
      const before = rows;
      setRows((prev) => prev.map((r) => (r.uid === row.uid ? row : r)));
      try {
        if (mode === "google" && book) await updateTransaction(await freshToken(), book.id, row);
      } catch (e) {
        setRows(before);
        throw e;
      }
      notify("ok", "更新しました");
      return true;
    });

  const remove = (uid: string) =>
    run(async () => {
      const before = rows;
      setRows((prev) => prev.filter((r) => r.uid !== uid));
      try {
        if (mode === "google" && book) await deleteTransaction(await freshToken(), book.id, uid);
      } catch (e) {
        setRows(before);
        throw e;
      }
      notify("ok", "削除しました");
      return true;
    });

  const reloadDict = () =>
    run(async () => {
      if (mode !== "google" || !book) return;
      await loadAll(await freshToken(), book);
    });

  return {
    loginReady, mode, signedIn: mode === "google" && !!book, token, book, dict, rows, busy, loading, toast,
    setToast, notify, login, logout, reload, startDemo, exitDemo, add, update, remove, reloadDict, freshToken,
  };
}

export type Kakei = ReturnType<typeof useKakei>;
