// 利用者の家計簿シート（ブック）を Drive / Sheets API で扱う。ブラウザ専用。
// スコープは drive.file（このアプリが作ったファイルだけ見える）。
import {
  BOOK_APP_PROPERTY, BOOK_DEFAULT_NAME, BOOK_TAB_NAMES, initialTabValues, type BookTab,
} from "@/app/lib/book";
import type { Dict } from "@/app/lib/dict";
import {
  DICT_TABS, dictRowNumber, dictRowValues, mergedStoreValues, storeRowsFromAliasValues, type DictRow, type DictTab,
} from "@/app/lib/dict-tabs";
import {
  LEGACY_V1_MARKERS, TRANSACTIONS_COLUMNS, V2_COLUMNS, rowNumberOf, rowsFromValues, valuesFromRow, type TxRow,
} from "@/app/lib/transactions";
import { SCHEMA_VERSION } from "@/app/lib/book";

const DRIVE = "https://www.googleapis.com/drive/v3/files";
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";

export type BookRef = { id: string; name: string; url: string };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function call<T>(token: string, url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const j = (await res.json()) as { error?: { message?: string } };
      if (j.error?.message) msg = `${res.status} ${j.error.message}`;
    } catch { /* 本文なし */ }
    throw new ApiError(`Google API エラー: ${msg}`, res.status);
  }
  return (await res.json()) as T;
}

type DriveFile = { id: string; name: string; webViewLink?: string };

const toRef = (f: DriveFile): BookRef => ({
  id: f.id,
  name: f.name,
  url: f.webViewLink ?? `https://docs.google.com/spreadsheets/d/${f.id}/edit`,
});

// appProperties で自分の家計簿ブックを探す（最初に作られたもの）。
export async function findBook(token: string): Promise<BookRef | null> {
  const q =
    `appProperties has { key='${BOOK_APP_PROPERTY.key}' and value='${BOOK_APP_PROPERTY.value}' }` +
    ` and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`;
  const url = `${DRIVE}?q=${encodeURIComponent(q)}&orderBy=createdTime&pageSize=10&fields=files(id,name,webViewLink)`;
  const r = await call<{ files: DriveFile[] }>(token, url);
  return r.files.length ? toRef(r.files[0]) : null;
}

// 新しい家計簿ブックを作り、タブと見出し・初期値を書き込む。
export async function createBook(token: string, base: Dict): Promise<BookRef> {
  const file = await call<DriveFile>(token, `${DRIVE}?fields=id,name,webViewLink`, {
    method: "POST",
    body: JSON.stringify({
      name: BOOK_DEFAULT_NAME,
      mimeType: "application/vnd.google-apps.spreadsheet",
      appProperties: { [BOOK_APP_PROPERTY.key]: BOOK_APP_PROPERTY.value },
    }),
  });

  const meta = await call<{ sheets: { properties: { sheetId: number } }[] }>(
    token, `${SHEETS}/${file.id}?fields=sheets.properties.sheetId`);
  const firstId = meta.sheets[0]?.properties.sheetId ?? 0;
  const [first, ...rest] = BOOK_TAB_NAMES;
  await call(token, `${SHEETS}/${file.id}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      requests: [
        {
          updateSheetProperties: {
            properties: { sheetId: firstId, title: first, gridProperties: { frozenRowCount: 1 } },
            fields: "title,gridProperties.frozenRowCount",
          },
        },
        ...rest.map((title) => ({
          addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } },
        })),
      ],
    }),
  });

  const init = initialTabValues(base);
  await call(token, `${SHEETS}/${file.id}/values:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      valueInputOption: "RAW",
      data: BOOK_TAB_NAMES.map((t) => ({ range: `${t}!A1`, values: init[t] })),
    }),
  });
  return toRef(file);
}

// 見つからなければ作る。created は新規作成したかどうか。
export async function ensureBook(token: string, base: Dict): Promise<{ book: BookRef; created: boolean }> {
  const found = await findBook(token);
  if (found) return { book: found, created: false };
  return { book: await createBook(token, base), created: true };
}

type SheetProps = { properties: { sheetId: number; title: string } };

// 退避するタブの名前（例: transactions_旧_20261209。重なれば _2, _3 …）。
function asideTitle(have: Set<string>, base: string): string {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  let title = `${base}_旧_${stamp}`;
  for (let i = 2; have.has(title); i++) title = `${base}_旧_${stamp}_${i}`;
  return title;
}

async function renameSheet(token: string, id: string, sheetId: number, title: string): Promise<void> {
  await call(token, `${SHEETS}/${id}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      requests: [{ updateSheetProperties: { properties: { sheetId, title }, fields: "title" } }],
    }),
  });
}

// 範囲の値を文字列で読む（タブ名は何でもよい）。
async function readRange(token: string, id: string, range: string): Promise<string[][]> {
  const r = await call<{ values?: unknown[][] }>(
    token, `${SHEETS}/${id}/values/${encodeURIComponent(range)}?valueRenderOption=UNFORMATTED_VALUE`);
  return (r.values ?? []).map((row) => row.map((c) => String(c ?? "")));
}

async function writeRange(token: string, id: string, range: string, values: (string | number)[][]): Promise<void> {
  await call(token, `${SHEETS}/${id}/values/${encodeURIComponent(range)}?valueInputOption=RAW`, {
    method: "PUT", body: JSON.stringify({ values }),
  });
}

// transactions タブが古い形（schema_version 1）なら、名前を変えて退避する。退避したタブ名を返す。
// 中身は消さない。新しい空の transactions は続く ensureTabs が作る。
async function setAsideLegacyTransactions(token: string, id: string, sheets: SheetProps[]): Promise<string | null> {
  const tx = sheets.find((s) => s.properties.title === "transactions");
  if (!tx) return null;
  const header = ((await readRange(token, id, "transactions!1:1"))[0] ?? []).map((h) => h.trim());
  if (!LEGACY_V1_MARKERS.some((c) => header.includes(c))) return null;
  const title = asideTitle(new Set(sheets.map((s) => s.properties.title)), "transactions");
  await renameSheet(token, id, tx.properties.sheetId, title);
  return title;
}

// schema_version 3 への移行（docs/tasks/store-tags/）。どれも中身は消さない。
// - transactions の見出しが 2 の形なら、末尾に tags 列の見出しを足す。
// - stores の見出しに tags・aliases が無ければ足す。
// - 表記ゆれタブ（aliases）があれば、店名辞書の聞き取り名の列へまとめ、タブは名前を変えて残す。
// - meta の schema_version を上げる。
// 退避した表記ゆれタブの名前を返す（無ければ null）。
async function migrateToV3(token: string, id: string, sheets: SheetProps[]): Promise<string | null> {
  const txHead = ((await readRange(token, id, "transactions!1:1"))[0] ?? []).map((h) => h.trim());
  if (!txHead.includes("tags") && V2_COLUMNS.every((c, i) => txHead[i] === c) && !txHead[V2_COLUMNS.length]) {
    const col = String.fromCharCode(65 + V2_COLUMNS.length);
    await writeRange(token, id, `transactions!${col}1`, [["tags"]]);
  }

  const aliasSheet = sheets.find((s) => s.properties.title === "aliases");
  const stores = await readRange(token, id, "stores");
  const storeHead = (stores[0] ?? []).map((h) => h.trim());
  const headerDone = DICT_TABS.stores.cols.every((c) => storeHead.includes(c));
  let aside: string | null = null;
  if (aliasSheet || !headerDone) {
    const incoming = aliasSheet ? storeRowsFromAliasValues(await readRange(token, id, "aliases")) : [];
    const merged = mergedStoreValues(stores, incoming);
    await call(token, `${SHEETS}/${id}/values/${encodeURIComponent("stores")}:clear`, { method: "POST", body: "{}" });
    await writeRange(token, id, "stores!A1", merged.values);
    if (aliasSheet) {
      aside = asideTitle(new Set(sheets.map((s) => s.properties.title)), "aliases");
      await renameSheet(token, id, aliasSheet.properties.sheetId, aside);
    }
  }

  const meta = await readRange(token, id, "meta");
  const mi = meta.findIndex((r) => r[0]?.trim() === "schema_version");
  if (mi > 0 && Number(meta[mi][1]) < SCHEMA_VERSION) await writeRange(token, id, `meta!B${mi + 1}`, [[String(SCHEMA_VERSION)]]);
  else if (mi < 0 && meta.length) await appendValues(token, id, "meta", [["schema_version", String(SCHEMA_VERSION)]]);
  return aside;
}

export type EnsureTabsResult = { made: BookTab[]; setAside: string | null; aliasesMoved: string | null };

// 足りないタブを見出し（と初期値）付きで作り直す。
// タブをリネームして退避すると、次の読み込みで空のタブが新しくできる（バックアップ的な使い方）。
// transactions が古い形なら先に退避する（新しい形で取り込み直してもらう）。
// そのあと、新しい形（schema_version 3）へ移す。
export async function ensureTabs(token: string, id: string, base: Dict): Promise<EnsureTabsResult> {
  const meta = await call<{ sheets?: SheetProps[] }>(token, `${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`);
  const sheets = meta.sheets ?? [];
  const setAside = await setAsideLegacyTransactions(token, id, sheets);
  const have = new Set(sheets.map((s) => s.properties.title));
  if (setAside) have.delete("transactions");
  const missing = BOOK_TAB_NAMES.filter((t) => !have.has(t));
  if (missing.length > 0) {
    await call(token, `${SHEETS}/${id}:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } },
        })),
      }),
    });
    const init = initialTabValues(base);
    await call(token, `${SHEETS}/${id}/values:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({
        valueInputOption: "RAW",
        data: missing.map((t) => ({ range: `${t}!A1`, values: init[t] })),
      }),
    });
  }
  const aliasesMoved = await migrateToV3(token, id, sheets.filter((s) => s.properties.title !== "transactions" || !setAside));
  return { made: missing, setAside, aliasesMoved };
}

// 指定タブの値をまとめて読む（見出し込み）。
export async function readTabs(
  token: string, id: string, tabs: BookTab[],
): Promise<Partial<Record<BookTab, string[][]>>> {
  const qs = tabs.map((t) => `ranges=${encodeURIComponent(t)}`).join("&");
  const r = await call<{ valueRanges?: { values?: string[][] }[] }>(
    token, `${SHEETS}/${id}/values:batchGet?${qs}&valueRenderOption=UNFORMATTED_VALUE`);
  const out: Partial<Record<BookTab, string[][]>> = {};
  tabs.forEach((t, i) => {
    out[t] = (r.valueRanges?.[i]?.values ?? []).map((row) => row.map((c) => String(c ?? "")));
  });
  return out;
}

// 指定タブの末尾に行を追記する（列順はタブの見出しどおりに並べて渡す）。
export async function appendValues(
  token: string, id: string, tab: BookTab, values: (string | number)[][],
): Promise<number> {
  if (values.length === 0) return 0;
  const r = await call<{ updates?: { updatedRows?: number } }>(
    token,
    `${SHEETS}/${id}/values/${encodeURIComponent(`${tab}!A1`)}:append` +
      `?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: "POST", body: JSON.stringify({ values }) },
  );
  return r.updates?.updatedRows ?? values.length;
}

// transactions タブの末尾に追記する。
export function appendTransactions(token: string, id: string, rows: TxRow[]): Promise<number> {
  return appendValues(token, id, "transactions", rows.map(valuesFromRow));
}

// transactions タブを全件読む。
export async function readTransactions(token: string, id: string): Promise<TxRow[]> {
  const tabs = await readTabs(token, id, ["transactions"]);
  return rowsFromValues(tabs.transactions ?? []).filter((r) => r.uid);
}

// 書き込む直前に uid の行番号を引き直す（他の端末で行がずれていても正しい行に書く）。
async function locate(token: string, id: string, uid: string): Promise<number> {
  const tabs = await readTabs(token, id, ["transactions"]);
  const values = tabs.transactions ?? [];
  const header = values[0] ?? [];
  if (TRANSACTIONS_COLUMNS.some((c, i) => header[i] !== c)) {
    throw new Error("transactions タブの見出しが想定と違うため、書き込みを止めました");
  }
  const n = rowNumberOf(values, uid);
  if (n < 0) throw new Error("この取引はシートに見つかりませんでした（別の端末で削除された可能性があります）");
  return n;
}

const LAST_COL = String.fromCharCode(64 + TRANSACTIONS_COLUMNS.length); // 15列 → O

// 1件を上書きする（uid で行を特定）。
export async function updateTransaction(token: string, id: string, row: TxRow): Promise<void> {
  const n = await locate(token, id, row.uid);
  await call(
    token,
    `${SHEETS}/${id}/values/${encodeURIComponent(`transactions!A${n}:${LAST_COL}${n}`)}?valueInputOption=RAW`,
    { method: "PUT", body: JSON.stringify({ values: [valuesFromRow(row)] }) },
  );
}

// 何件もまとめて上書きする（uid で行を特定。読むのは 1 回だけ）。見つからない行は数えて返す。
export async function updateTransactions(token: string, id: string, rows: TxRow[]): Promise<{ updated: number; missing: number }> {
  if (rows.length === 0) return { updated: 0, missing: 0 };
  const values = (await readTabs(token, id, ["transactions"])).transactions ?? [];
  const header = values[0] ?? [];
  if (TRANSACTIONS_COLUMNS.some((c, i) => header[i] !== c)) {
    throw new Error("transactions タブの見出しが想定と違うため、書き込みを止めました");
  }
  const uidCol = header.indexOf("uid");
  const at = new Map<string, number>();
  for (let i = 1; i < values.length; i++) at.set(String(values[i]?.[uidCol] ?? ""), i + 1);
  const data: { range: string; values: (string | number)[][] }[] = [];
  let missing = 0;
  for (const r of rows) {
    const n = at.get(r.uid);
    if (!n) {
      missing++;
      continue;
    }
    data.push({ range: `transactions!A${n}:${LAST_COL}${n}`, values: [valuesFromRow(r)] });
  }
  for (let i = 0; i < data.length; i += 500) {
    await call(token, `${SHEETS}/${id}/values:batchUpdate`, {
      method: "POST",
      body: JSON.stringify({ valueInputOption: "RAW", data: data.slice(i, i + 500) }),
    });
  }
  return { updated: data.length, missing };
}

// 指定タブの n 行目（1 始まり）を行ごと消す。
async function deleteRow(token: string, id: string, tab: BookTab, n: number): Promise<void> {
  const meta = await call<{ sheets: { properties: { sheetId: number; title: string } }[] }>(
    token, `${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`);
  const sheet = meta.sheets.find((s) => s.properties.title === tab);
  if (!sheet) throw new Error(`${tab} タブが見つかりません`);
  await call(token, `${SHEETS}/${id}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      requests: [{
        deleteDimension: {
          range: { sheetId: sheet.properties.sheetId, dimension: "ROWS", startIndex: n - 1, endIndex: n },
        },
      }],
    }),
  });
}

// 1件を削除する（行ごと消す）。
export async function deleteTransaction(token: string, id: string, uid: string): Promise<void> {
  const n = await locate(token, id, uid);
  await deleteRow(token, id, "transactions", n);
}

// 何件もまとめて削除する（uid で行を特定。読むのは 1 回だけ）。見つからない行は数えて返す。
export async function deleteTransactions(token: string, id: string, uids: string[]): Promise<{ deleted: number; missing: number }> {
  if (uids.length === 0) return { deleted: 0, missing: 0 };
  const values = (await readTabs(token, id, ["transactions"])).transactions ?? [];
  const header = values[0] ?? [];
  if (TRANSACTIONS_COLUMNS.some((c, i) => header[i] !== c)) {
    throw new Error("transactions タブの見出しが想定と違うため、書き込みを止めました");
  }
  const rowsN: number[] = [];
  let missing = 0;
  for (const uid of new Set(uids)) {
    const n = rowNumberOf(values, uid);
    if (n < 0) missing++;
    else rowsN.push(n);
  }
  if (rowsN.length === 0) return { deleted: 0, missing };
  const meta = await call<{ sheets: { properties: { sheetId: number; title: string } }[] }>(
    token, `${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`);
  const sheet = meta.sheets.find((s) => s.properties.title === "transactions");
  if (!sheet) throw new Error("transactions タブが見つかりません");
  // 下の行から消せば、上の行の番号はずれない
  rowsN.sort((a, b) => b - a);
  await call(token, `${SHEETS}/${id}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      requests: rowsN.map((n) => ({
        deleteDimension: { range: { sheetId: sheet.properties.sheetId, dimension: "ROWS", startIndex: n - 1, endIndex: n } },
      })),
    }),
  });
  return { deleted: rowsN.length, missing };
}

// ---- 辞書タブ（店名辞書・費目ルール） ----

// 辞書タブを読み、見出しとキーの行番号を引く（書き込む直前に毎回読む）。
async function locateDict(token: string, id: string, tab: DictTab, key: string): Promise<{ header: string[]; n: number }> {
  const values = (await readTabs(token, id, [tab]))[tab] ?? [];
  const header = (values[0] ?? []).map((h) => String(h ?? "").trim());
  return { header, n: dictRowNumber(tab, values, key) };
}

// 辞書に 1 行足す。同じキーがあれば上書きする。
export async function upsertDictRow(token: string, id: string, tab: DictTab, row: DictRow, oldKey?: string): Promise<void> {
  const { header, n } = await locateDict(token, id, tab, oldKey ?? row.key);
  if (header.length === 0) throw new Error(`${tab} タブに見出しがありません`);
  if (n < 0) {
    if (oldKey !== undefined && oldKey !== row.key) throw new Error("この行はシートに見つかりませんでした（別の端末で変わった可能性があります）");
    await appendValues(token, id, tab, [dictRowValues(tab, header, row)]);
    return;
  }
  const last = String.fromCharCode(64 + Math.max(header.length, DICT_TABS[tab].cols.length));
  await call(
    token,
    `${SHEETS}/${id}/values/${encodeURIComponent(`${tab}!A${n}:${last}${n}`)}?valueInputOption=RAW`,
    { method: "PUT", body: JSON.stringify({ values: [dictRowValues(tab, header, row)] }) },
  );
}

// 辞書から 1 行消す。
export async function deleteDictRow(token: string, id: string, tab: DictTab, key: string): Promise<void> {
  const { n } = await locateDict(token, id, tab, key);
  if (n < 0) throw new Error("この行はシートに見つかりませんでした（別の端末で消された可能性があります）");
  await deleteRow(token, id, tab, n);
}

// 店名辞書に行を重ねて書き戻す（無い店は足し、ある店は空の費目を埋め、タグと聞き取り名を足し合わせる）。
export async function mergeIntoStores(
  token: string, id: string, incoming: DictRow[],
): Promise<{ added: number; filled: number; kept: number }> {
  const current = await readRange(token, id, "stores");
  const m = mergedStoreValues(current, incoming);
  await call(token, `${SHEETS}/${id}/values/${encodeURIComponent("stores")}:clear`, { method: "POST", body: "{}" });
  await writeRange(token, id, "stores!A1", m.values);
  return { added: m.added, filled: m.filled, kept: m.kept };
}

// 取り込み元のスプレッドシート（Picker で選ばれたもの）の全タブを、表示どおりの文字列で読む。
// 日付が日付型のセルでも「2026/01/05」のような文字で受け取れるよう FORMATTED_VALUE で読む。
export async function readSpreadsheetForImport(
  token: string, id: string,
): Promise<{ title: string; tabs: { name: string; values: string[][] }[] }> {
  const meta = await call<{ properties: { title: string }; sheets: { properties: { title: string } }[] }>(
    token, `${SHEETS}/${id}?fields=properties.title,sheets.properties.title`).catch((e: unknown) => {
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) {
      throw new ApiError(
        "選んだシートを読む許可がアプリに付きませんでした。選択画面でシートを選び直すか、" +
        "設定（プロジェクト番号）が OAuth クライアントと同じプロジェクトか確認してください。", e.status);
    }
    throw e;
  });
  const names = meta.sheets.map((s) => s.properties.title);
  if (names.length === 0) return { title: meta.properties.title, tabs: [] };
  const qs = names.map((n) => `ranges=${encodeURIComponent(`'${n.replace(/'/g, "''")}'`)}`).join("&");
  const r = await call<{ valueRanges?: { values?: unknown[][] }[] }>(
    token, `${SHEETS}/${id}/values:batchGet?${qs}&valueRenderOption=FORMATTED_VALUE`);
  return {
    title: meta.properties.title,
    tabs: names.map((name, i) => ({
      name,
      values: (r.valueRanges?.[i]?.values ?? [])
        .map((row) => row.map((c) => String(c ?? "")))
        .filter((row) => row.some((c) => c.trim() !== "")),
    })),
  };
}
