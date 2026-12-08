"use client";

// 入力 → 解析 → 自分の Google ドライブの家計簿シートへ保存。
import { useMemo, useState } from "react";
import {
  googleClientId, isExpired, requestAccessToken, signOut, type AccessToken,
} from "@/app/_client/google-auth";
import { appendTransactions, ensureBook, readTabs, type BookRef } from "@/app/_client/book-api";
import { txRowFromParsed, userDictFromTabs } from "@/app/lib/book";
import { defaultDict } from "@/app/lib/default-dict";
import { mergeDict, type Dict } from "@/app/lib/dict";
import { parseText, type ParsedRow } from "@/app/lib/parse";
import ImportPanel from "@/app/ImportPanel";

const SAMPLE = "12月7日 青果ストア 1280円 カフェ 540円 12月8日 ドラッグストア 980円";

export default function Home() {
  const [text, setText] = useState(SAMPLE);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [token, setToken] = useState<AccessToken | null>(null);
  const [book, setBook] = useState<BookRef | null>(null);
  const [dict, setDict] = useState<Dict>(defaultDict);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loginReady = googleClientId() !== "";
  const total = useMemo(() => rows.reduce((s, r) => s + r.amount, 0), [rows]);

  // トークンが無い/切れていれば取り直す（ボタン押下の中で呼ぶ）。
  async function freshToken(): Promise<AccessToken> {
    if (token && !isExpired(token)) return token;
    const t = await requestAccessToken();
    setToken(t);
    return t;
  }

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  // シートの辞書タブを読み、既定辞書に重ねる。
  async function loadDict(accessToken: string, b: BookRef) {
    const tabs = await readTabs(accessToken, b.id, ["stores", "aliases", "category_rules", "ledgers", "meta"]);
    setDict(mergeDict(defaultDict, userDictFromTabs(tabs)));
  }

  const login = () =>
    run(async () => {
      const t = await freshToken();
      const { book: b, created } = await ensureBook(t.value, defaultDict);
      setBook(b);
      await loadDict(t.value, b);
      setMessage(created ? "家計簿シートを作成しました。" : "家計簿シートを読み込みました。");
    });

  const reloadDict = () =>
    run(async () => {
      if (!book) return;
      const t = await freshToken();
      await loadDict(t.value, book);
    });

  const logout = () =>
    run(async () => {
      await signOut(token);
      setToken(null);
      setBook(null);
      setDict(defaultDict);
    });

  const parse = () => setRows(parseText(dict, text, dict.default_ledger));

  const save = () =>
    run(async () => {
      if (!book) throw new Error("先にログインしてください");
      const t = await freshToken();
      const now = new Date();
      const n = await appendTransactions(t.value, book.id, rows.map((r) => txRowFromParsed(r, now)));
      setMessage(`${n} 件を保存しました。`);
      setRows([]);
    });

  return (
    <main>
      <h1>kakei-vow 音声家計簿</h1>

      <section className="account">
        {!loginReady && (
          <p className="note">
            ログインはまだ設定されていません（Google のクライアント ID が未設定）。既定の費目ルールで解析だけ試せます。
          </p>
        )}
        {loginReady && !book && (
          <>
            <p className="note">
              データはあなたの Google ドライブのスプレッドシートに保存されます。
              このアプリが見られるのは、このアプリが作ったファイルだけです。
            </p>
            <button onClick={login} disabled={busy}>Google でログイン</button>
          </>
        )}
        {book && (
          <p>
            保存先: <a href={book.url} target="_blank" rel="noreferrer">{book.name}</a>{" "}
            <button onClick={logout} disabled={busy}>ログアウト</button>
          </p>
        )}
      </section>

      <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label="音声入力のテキスト" />
      <p>
        <button onClick={parse} disabled={busy}>解析</button>{" "}
        {book && rows.length > 0 && (
          <button onClick={save} disabled={busy}>シートに保存（{rows.length} 件）</button>
        )}
      </p>

      {message && <p className="ok">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {rows.length > 0 && (
        <table>
          <thead>
            <tr><th>日付</th><th>店名</th><th>金額</th><th>費目</th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={r.needs_review ? "review" : undefined}>
                <td>{r.date || "（日付なし）"}</td>
                <td>{r.store || "（店名なし）"}</td>
                <td className="num">{r.amount.toLocaleString()}</td>
                <td>{r.category || "（未分類）"}</td>
              </tr>
            ))}
            <tr><td colSpan={2}>合計</td><td className="num">{total.toLocaleString()}</td><td /></tr>
          </tbody>
        </table>
      )}

      {book && (
        <ImportPanel book={book} getToken={async () => (await freshToken()).value} onDone={reloadDict} />
      )}
    </main>
  );
}
