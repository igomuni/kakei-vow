// 利用者の家計簿シート（ブック）を Drive / Sheets API で扱う。ブラウザ専用。
// スコープは drive.file（このアプリが作ったファイルだけ見える）。
import {
  BOOK_APP_PROPERTY, BOOK_DEFAULT_NAME, BOOK_TAB_NAMES, initialTabValues, type BookTab,
} from "@/app/lib/book";
import type { Dict } from "@/app/lib/dict";
import { valuesFromRow, type TxRow } from "@/app/lib/transactions";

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
