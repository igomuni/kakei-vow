"use client";

// 画面全体の状態（ログイン・家計簿シート・辞書・取引）と操作。
// データの置き場は2つ: Google（利用者のシート）とデモ（メモリ上のダミー・保存しない）。
import { useCallback, useMemo, useRef, useState } from "react";
import {
  googleClientId, isExpired, requestAccessToken, signOut, type AccessToken,
} from "@/app/_client/google-auth";
import {
  appendTransactions, deleteDictRow, deleteTransaction, deleteTransactions, ensureBook, ensureTabs, readTabs, readTransactions, updateTransaction,
  updateTransactions, upsertDictRow, type BookRef,
} from "@/app/_client/book-api";
import { userDictFromTabs, type BookTab } from "@/app/lib/book";
import { defaultDict } from "@/app/lib/default-dict";
import { demoDictTabs, demoTransactions } from "@/app/lib/demo";
import { attachAlias, dictRowsFromValues, valuesFromDictRows, type DictRow, type DictTab } from "@/app/lib/dict-tabs";
import { mergeDict } from "@/app/lib/dict";
import { isTranscribed, type TxRow } from "@/app/lib/transactions";
import { joinList, splitList } from "@/app/lib/tags";
import { dlog, dtime } from "@/app/lib/debug-log";

export type Mode = "welcome" | "demo" | "google";
export type Toast = { id: number; kind: "ok" | "error"; text: string };

export function useKakei() {
  const loginReady = googleClientId() !== "";
  const [mode, setMode] = useState<Mode>(loginReady ? "welcome" : "demo");
  const [token, setToken] = useState<AccessToken | null>(null);
  const [book, setBook] = useState<BookRef | null>(null);
  // 各自の辞書タブ（見出し込みの値）。辞書はここから既定辞書に重ねて作る。
  const [tabs, setTabs] = useState<Partial<Record<BookTab, string[][]>>>(() => (loginReady ? {} : demoDictTabs()));
  const dict = useMemo(() => dtime("辞書を組み立て", () => mergeDict(defaultDict, userDictFromTabs(tabs))), [tabs]);
  const [rows, setRows] = useState<TxRow[]>(() => (loginReady ? [] : demoTransactions()));
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const tokenRef = useRef<AccessToken | null>(null);
  const toastId = useRef(0);

  const notify = useCallback((kind: Toast["kind"], text: string) => {
    toastId.current += 1;
    dlog(`お知らせ(${kind}): ${text}`);
    setToast({ id: toastId.current, kind, text });
  }, []);

  // トークンが無い/切れていれば取り直す（ボタン押下の中で呼ぶ）。
  const freshToken = useCallback(async (): Promise<string> => {
    const t = tokenRef.current;
    if (t && !isExpired(t)) return t.value;
    dlog("ログインの画面を開く");
    const nt = await requestAccessToken();
    dlog("ログインから戻った（トークン取得）");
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
    dlog("読み込み: タブを確かめる");
    try {
      const { made, setAside, aliasesMoved } = await ensureTabs(t, b.id, defaultDict);
      dlog("読み込み: 辞書と取引を読む");
      const [tb, tx] = await Promise.all([
        readTabs(t, b.id, ["stores", "category_rules", "ledgers", "meta"]),
        readTransactions(t, b.id),
      ]);
      dlog(`読み込み: 届いた（取引 ${tx.length} 件）`);
      setTabs(tb);
      setRows(tx.reverse());
      if (setAside) {
        return `（取引タブが古い形だったので「${setAside}」に名前を変えて残し、新しい取引タブを作りました。設定の「取り込み」から入れ直してください）`;
      }
      const notes: string[] = [];
      if (aliasesMoved) notes.push(`表記ゆれを店名辞書の「聞き取り名」にまとめました（元のタブは「${aliasesMoved}」として残しています）`);
      if (made.length) notes.push(`見つからないタブを作り直しました: ${made.join("、")}`);
      return notes.length ? `（${notes.join("。")}）` : "";
    } finally {
      setLoading(false);
      dlog("読み込み: 終わり");
    }
  }

  const login = () =>
    run(async () => {
      dlog("ログイン: 押された");
      const t = await freshToken();
      dlog("ログイン: 家計簿シートを探す");
      const { book: b, created } = await ensureBook(t, defaultDict);
      dlog("ログイン: シートが決まった");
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

  // ---- 各自の辞書（店名辞書・費目ルール） ----
  const dictRows = (tab: DictTab): DictRow[] => dictRowsFromValues(tab, tabs[tab] ?? []);
  const setDictRows = (tab: DictTab, list: DictRow[]) => setTabs((prev) => ({ ...prev, [tab]: valuesFromDictRows(tab, list) }));

  // 行をまとめて書く（キーが同じ行は置き換え、無ければ足す）。先に画面へ反映し、失敗したら戻す。
  async function putDictRows(tab: DictTab, list: DictRow[], before: DictRow[]): Promise<DictRow[]> {
    let next = before;
    for (const r of list) next = next.some((x) => x.key === r.key) ? next.map((x) => (x.key === r.key ? r : x)) : [...next, r];
    setDictRows(tab, next);
    try {
      if (mode === "google" && book) {
        const t = await freshToken();
        for (const r of list) await upsertDictRow(t, book.id, tab, r, before.some((x) => x.key === r.key) ? r.key : undefined);
      }
    } catch (e) {
      setDictRows(tab, before);
      throw e;
    }
    return next;
  }

  const clean = (r: DictRow): DictRow => ({
    key: r.key.trim(), value: r.value.trim(), tags: joinList(splitList(r.tags)), aliases: joinList(splitList(r.aliases)),
  });

  // 追加・編集（oldKey があればその行を置き換える）。店名辞書は費目が空でもよい（タグや聞き取り名だけの店）。
  const dictUpsert = (tab: DictTab, row: DictRow, oldKey?: string) =>
    run(async () => {
      const r = clean(row);
      if (!r.key) throw new Error(`${tab === "stores" ? "店名" : "キーワード"}を入れてください`);
      if (tab === "category_rules" && !r.value) throw new Error("費目を入れてください");
      if (tab === "stores" && !r.value && !r.tags && !r.aliases) throw new Error("費目・タグ・聞き取り名のどれかを入れてください");
      const before = dictRows(tab);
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
      // 聞き取り名は 1 つの店にだけ付ける（ほかの店にあれば外す）
      if (tab === "stores") {
        const now = dictRows(tab).map((x) => (x.key === target ? r : x));
        const others = splitList(r.aliases).flatMap((a) => attachAlias(now, a, r.key)).filter((x) => x.key !== r.key);
        if (others.length) await putDictRows(tab, others, now);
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

  // 直した内容を辞書に覚える（聞き取り名: 原文→店名 / 費目: 店名→費目）。店名辞書の 1 行にまとめて書く。
  const learn = (items: { tab: "aliases" | "stores"; key: string; value: string }[]) =>
    run(async () => {
      const done: string[] = [];
      let before = dictRows("stores");
      for (const it of items) {
        if (it.tab === "aliases") {
          before = await putDictRows("stores", attachAlias(before, it.key, it.value), before);
          done.push(`聞き取り名「${it.key}→${it.value}」`);
        } else {
          const cur = before.find((x) => x.key === it.key) ?? { key: it.key, value: "", tags: "", aliases: "" };
          before = await putDictRows("stores", [{ ...cur, value: it.value }], before);
          done.push(`店名辞書「${it.key}: ${it.value}」`);
        }
      }
      if (done.length) notify("ok", `${done.join("・")}を覚えました`);
      return true;
    });

  // 辞書で付け直す: 費目（辞書の値の列。手で直した費目はそのまま）と、タグが空の行に店の既定のタグ。
  const reapply = (changed: TxRow[]) =>
    run(async () => {
      if (changed.length === 0) return true;
      const before = rows;
      const by = new Map(changed.map((r) => [r.uid, r]));
      setRows((prev) => prev.map((r) => by.get(r.uid) ?? r));
      try {
        if (mode === "google" && book) {
          const { missing } = await updateTransactions(await freshToken(), book.id, changed);
          if (missing) notify("error", `${missing} 件はシートに見つかりませんでした（読み直してください）`);
        }
      } catch (e) {
        setRows(before);
        throw e;
      }
      notify("ok", `${changed.length} 件を付け直しました${mode === "demo" ? "（デモ・保存はされません）" : ""}`);
      return true;
    });

  // 辞書に無い店名 alias を辞書に載せる（月次の一覧から）。
  // - category が null: 辞書にある店名 to の聞き取り名にする。
  // - category があれば: 店名 to を新しく店名辞書に足し（費目 category）、alias が to と違えば to の聞き取り名にする。
  // あわせて changed（店名・費目を直した行）を書く。
  const linkStore = (alias: string, to: string, category: string | null, changed: TxRow[]) =>
    run(async () => {
      const a = alias.trim();
      const t = to.trim();
      if (!a || !t) throw new Error("店名を入れてください");
      if (category !== null && !category.trim()) throw new Error("費目を選んでください");
      if (category === null && a === t) throw new Error("同じ店名には紐付けられません");
      let before = dictRows("stores");
      if (category !== null) {
        const cur = before.find((x) => x.key === t) ?? { key: t, value: "", tags: "", aliases: "" };
        before = await putDictRows("stores", [{ ...cur, value: category.trim() }], before);
      }
      if (a !== t) before = await putDictRows("stores", attachAlias(before, a, t), before);
      if (changed.length) {
        const prev = rows;
        const by = new Map(changed.map((r) => [r.uid, r]));
        setRows((p) => p.map((r) => by.get(r.uid) ?? r));
        try {
          if (mode === "google" && book) {
            const { missing } = await updateTransactions(await freshToken(), book.id, changed);
            if (missing) notify("error", `${missing} 件はシートに見つかりませんでした（読み直してください）`);
          }
        } catch (e) {
          setRows(prev);
          throw e;
        }
      }
      const demo = mode === "demo" ? "（デモ・保存はされません）" : "";
      const what = category !== null && a === t
        ? `「${t}」を店名辞書に足しました（${category}）`
        : `「${a}」を「${t}」の聞き取り名にして、${changed.length} 件の店名を直しました`;
      notify("ok", what + demo);
      return true;
    });

  // 何件もまとめて削除する（先に画面から消し、失敗したら戻す）。
  const removeMany = (uids: string[]) =>
    run(async () => {
      if (uids.length === 0) return true;
      const before = rows;
      const gone = new Set(uids);
      setRows((prev) => prev.filter((r) => !gone.has(r.uid)));
      try {
        if (mode === "google" && book) {
          const { missing } = await deleteTransactions(await freshToken(), book.id, uids);
          if (missing) notify("error", `${missing} 件はシートに見つかりませんでした（読み直してください）`);
        }
      } catch (e) {
        setRows(before);
        throw e;
      }
      notify("ok", `${uids.length} 件を削除しました${mode === "demo" ? "（デモ・保存はされません）" : ""}`);
      return true;
    });

  // Numbers に転記済みの印を付ける（まだ印の無い行だけ。付いている日時は動かさない）。
  const markTranscribed = (list: TxRow[]) =>
    run(async () => {
      const now = new Date().toISOString();
      const changed = list
        .filter((r) => !isTranscribed(r))
        .map((r) => ({ ...r, transcribed_at: now, updated_at: now }));
      if (changed.length === 0) return true;
      const before = rows;
      const by = new Map(changed.map((r) => [r.uid, r]));
      setRows((prev) => prev.map((r) => by.get(r.uid) ?? r));
      try {
        if (mode === "google" && book) {
          const { missing } = await updateTransactions(await freshToken(), book.id, changed);
          if (missing) notify("error", `${missing} 件はシートに見つかりませんでした（読み直してください）`);
        }
      } catch (e) {
        setRows(before);
        throw e;
      }
      notify("ok", `${changed.length} 件を転記済みにしました${mode === "demo" ? "（デモ・保存はされません）" : ""}`);
      return true;
    });

  const reloadDict = () =>
    run(async () => {
      if (mode !== "google" || !book) return;
      await loadAll(await freshToken(), book);
    });

  return {
    loginReady, mode, signedIn: mode === "google" && !!book, token, book, dict, rows, busy, loading, toast,
    setToast, notify, login, logout, reload, startDemo, exitDemo, add, update, remove, removeMany, markTranscribed, reloadDict, freshToken,
    dictRows, dictUpsert, dictRemove, learn, reapply, linkStore,
  };
}

export type Kakei = ReturnType<typeof useKakei>;
