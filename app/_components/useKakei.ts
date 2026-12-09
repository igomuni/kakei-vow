"use client";

// 画面全体の状態（ログイン・家計簿シート・辞書・取引）と操作。
// データの置き場は2つ: Google（利用者のシート）とデモ（メモリ上のダミー・保存しない）。
import { useCallback, useMemo, useRef, useState } from "react";
import {
  googleClientId, isExpired, requestAccessToken, signOut, type AccessToken,
} from "@/app/_client/google-auth";
import {
  appendTransactions, deleteDictRow, deleteTransaction, ensureBook, ensureTabs, readTabs, readTransactions, updateTransaction,
  upsertDictRow, type BookRef,
} from "@/app/_client/book-api";
import { userDictFromTabs, type BookTab } from "@/app/lib/book";
import { defaultDict } from "@/app/lib/default-dict";
import { demoDictTabs, demoTransactions } from "@/app/lib/demo";
import { dictRowsFromValues, valuesFromDictRows, type DictRow, type DictTab } from "@/app/lib/dict-tabs";
import { mergeDict } from "@/app/lib/dict";
import type { TxRow } from "@/app/lib/transactions";

export type Mode = "welcome" | "demo" | "google";
export type Toast = { id: number; kind: "ok" | "error"; text: string };

export function useKakei() {
  const loginReady = googleClientId() !== "";
  const [mode, setMode] = useState<Mode>(loginReady ? "welcome" : "demo");
  const [token, setToken] = useState<AccessToken | null>(null);
  const [book, setBook] = useState<BookRef | null>(null);
  // 各自の辞書タブ（見出し込みの値）。辞書はここから既定辞書に重ねて作る。
  const [tabs, setTabs] = useState<Partial<Record<BookTab, string[][]>>>(() => (loginReady ? {} : demoDictTabs()));
  const dict = useMemo(() => mergeDict(defaultDict, userDictFromTabs(tabs)), [tabs]);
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

  // 読み込む前に足りないタブを作り直す。作り直したタブがあれば、その知らせを返す。
  async function loadAll(t: string, b: BookRef): Promise<string> {
    setLoading(true);
    try {
      const { made, setAside } = await ensureTabs(t, b.id, defaultDict);
      const [tb, tx] = await Promise.all([
        readTabs(t, b.id, ["stores", "aliases", "category_rules", "ledgers", "meta"]),
        readTransactions(t, b.id),
      ]);
      setTabs(tb);
      setRows(tx.reverse());
      if (setAside) {
        return `（取引タブが古い形だったので「${setAside}」に名前を変えて残し、新しい取引タブを作りました。設定の「取り込み」から入れ直してください）`;
      }
      return made.length ? `（見つからないタブを作り直しました: ${made.join("、")}）` : "";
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
      const note = await loadAll(t, b);
      notify("ok", (created ? "家計簿シートを作成しました" : "家計簿シートを読み込みました") + note);
    });

  const reload = () =>
    run(async () => {
      if (mode === "demo") {
        setRows(demoTransactions());
        setTabs(demoDictTabs());
        return;
      }
      if (!book) return;
      const note = await loadAll(await freshToken(), book);
      if (note) notify("ok", `読み込みました${note}`);
    });

  const logout = () =>
    run(async () => {
      await signOut(tokenRef.current);
      tokenRef.current = null;
      setToken(null);
      setBook(null);
      setTabs(loginReady ? {} : demoDictTabs());
      setRows(loginReady ? [] : demoTransactions());
      setMode(loginReady ? "welcome" : "demo");
    });

  const startDemo = () => {
    setRows(demoTransactions());
    setTabs(demoDictTabs());
    setMode("demo");
  };

  const exitDemo = () => {
    setRows([]);
    setTabs({});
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

  // ---- 各自の辞書（店名・表記ゆれ・費目ルール） ----
  const dictRows = (tab: DictTab): DictRow[] => dictRowsFromValues(tab, tabs[tab] ?? []);
  const setDictRows = (tab: DictTab, list: DictRow[]) => setTabs((prev) => ({ ...prev, [tab]: valuesFromDictRows(tab, list) }));

  // 追加・編集（oldKey があればその行を置き換える）。
  const dictUpsert = (tab: DictTab, row: DictRow, oldKey?: string) =>
    run(async () => {
      if (!row.key.trim() || !row.value.trim()) throw new Error("両方の欄を入れてください");
      const before = dictRows(tab);
      const r = { key: row.key.trim(), value: row.value.trim() };
      const target = oldKey ?? r.key;
      const exists = before.some((x) => x.key === target);
      if (oldKey === undefined && before.some((x) => x.key === r.key)) throw new Error(`「${r.key}」はもうあります（行を押して直してください）`);
      if (oldKey !== undefined && oldKey !== r.key && before.some((x) => x.key === r.key)) throw new Error(`「${r.key}」はもうあります`);
      setDictRows(tab, exists ? before.map((x) => (x.key === target ? r : x)) : [...before, r]);
      try {
        if (mode === "google" && book) await upsertDictRow(await freshToken(), book.id, tab, r, oldKey);
      } catch (e) {
        setDictRows(tab, before);
        throw e;
      }
      notify("ok", oldKey === undefined ? "辞書に追加しました" : "辞書を更新しました");
      return true;
    });

  const dictRemove = (tab: DictTab, key: string) =>
    run(async () => {
      const before = dictRows(tab);
      setDictRows(tab, before.filter((x) => x.key !== key));
      try {
        if (mode === "google" && book) await deleteDictRow(await freshToken(), book.id, tab, key);
      } catch (e) {
        setDictRows(tab, before);
        throw e;
      }
      notify("ok", "辞書から削除しました");
      return true;
    });

  // 直した内容を辞書に覚える（表記ゆれ: 原文→店名 / 店名辞書: 店名→費目）。同じキーがあれば置き換える。
  const learn = async (items: { tab: "aliases" | "stores"; key: string; value: string }[]) => {
    const done: string[] = [];
    for (const it of items) {
      const exists = dictRows(it.tab).some((x) => x.key === it.key);
      const ok = await dictUpsert(it.tab, { key: it.key, value: it.value }, exists ? it.key : undefined);
      if (!ok) return false;
      done.push(it.tab === "aliases" ? `表記ゆれ「${it.key}→${it.value}」` : `店名辞書「${it.key}: ${it.value}」`);
    }
    if (done.length) notify("ok", `${done.join("・")}を覚えました`);
    return true;
  };

  const reloadDict = () =>
    run(async () => {
      if (mode !== "google" || !book) return;
      await loadAll(await freshToken(), book);
    });

  return {
    loginReady, mode, signedIn: mode === "google" && !!book, token, book, dict, rows, busy, loading, toast,
    setToast, notify, login, logout, reload, startDemo, exitDemo, add, update, remove, reloadDict, freshToken,
    dictRows, dictUpsert, dictRemove, learn,
  };
}

export type Kakei = ReturnType<typeof useKakei>;
