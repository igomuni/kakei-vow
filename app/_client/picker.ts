// Google のファイル選択画面（Google Picker）。ブラウザ専用。
// drive.file 権限では、利用者がここで選んだファイルだけをアプリが読めるようになる。
// 必要な公開値: NEXT_PUBLIC_GOOGLE_API_KEY（参照元を制限したブラウザ用キー）と
// NEXT_PUBLIC_GOOGLE_APP_ID（Google Cloud のプロジェクト番号）。

const GAPI_SRC = "https://apis.google.com/js/api.js";

type PickerDoc = { id: string; name?: string; url?: string };
type PickerData = { action: string; docs?: PickerDoc[] };

type DocsView = {
  setMimeTypes: (m: string) => DocsView;
  setFileIds?: (ids: string) => DocsView;
  setMode?: (m: unknown) => DocsView;
};

type PickerBuilderT = {
  addView: (v: DocsView) => PickerBuilderT;
  setOAuthToken: (t: string) => PickerBuilderT;
  setDeveloperKey: (k: string) => PickerBuilderT;
  setAppId: (id: string) => PickerBuilderT;
  setOrigin: (o: string) => PickerBuilderT;
  setLocale: (l: string) => PickerBuilderT;
  setTitle: (t: string) => PickerBuilderT;
  setCallback: (cb: (d: PickerData) => void) => PickerBuilderT;
  build: () => { setVisible: (v: boolean) => void };
};

type PickerNS = {
  DocsView: new (viewId?: unknown) => DocsView;
  ViewId: { SPREADSHEETS: unknown };
  DocsViewMode?: { LIST: unknown };
  PickerBuilder: new () => PickerBuilderT;
  Action: { PICKED: string; CANCEL: string };
};

declare global {
  interface Window {
    gapi?: { load: (name: string, cb: () => void) => void };
  }
}

// Picker の App ID（Google Cloud のプロジェクト番号）。
// OAuth クライアント ID は「<プロジェクト番号>-xxxx.apps.googleusercontent.com」なので、そこから取るのが確実。
// 番号が食い違うと、選んだファイルへの読み取り許可がこのアプリに付かず 403 になる。
export function pickerAppId(): string {
  const fromClient = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "").match(/^(\d+)-/)?.[1];
  return fromClient || (process.env.NEXT_PUBLIC_GOOGLE_APP_ID ?? "").trim();
}

export function pickerConfigured(): boolean {
  return !!(process.env.NEXT_PUBLIC_GOOGLE_API_KEY && pickerAppId());
}

// スプレッドシートの URL（または ID そのもの）から ID を取り出す。
export function spreadsheetIdFromUrl(input: string): string | null {
  const s = input.trim();
  const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : null;
}

let loading: Promise<PickerNS> | null = null;

function loadPicker(): Promise<PickerNS> {
  const ns = () => (window as unknown as { google?: { picker?: PickerNS } }).google?.picker;
  if (ns()) return Promise.resolve(ns()!);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const fail = () => {
      loading = null;
      reject(new Error("Google のファイル選択画面を読み込めませんでした"));
    };
    const onGapi = () => window.gapi?.load("picker", () => (ns() ? resolve(ns()!) : fail()));
    if (window.gapi) return onGapi();
    const s = document.createElement("script");
    s.src = GAPI_SRC;
    s.async = true;
    s.onload = onGapi;
    s.onerror = fail;
    document.head.appendChild(s);
  });
  return loading;
}

// スプレッドシートを1つ選ばせる。preselectId があれば、その1件だけを表示する。
// 選ばれたら { id, name }、キャンセルなら null。
export async function pickSpreadsheet(
  token: string, preselectId?: string | null,
): Promise<{ id: string; name: string } | null> {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_API_KEY ?? "";
  const appId = pickerAppId();
  if (!apiKey || !appId) throw new Error("ファイル選択画面の設定（API キーとプロジェクト番号）がありません");
  const picker = await loadPicker();

  const view = new picker.DocsView(picker.ViewId.SPREADSHEETS).setMimeTypes("application/vnd.google-apps.spreadsheet");
  if (preselectId && view.setFileIds) view.setFileIds(preselectId);
  if (picker.DocsViewMode && view.setMode) view.setMode(picker.DocsViewMode.LIST);

  return new Promise((resolve) => {
    new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(apiKey)
      .setAppId(appId)
      .setOrigin(window.location.protocol + "//" + window.location.host)
      .setLocale("ja")
      .setTitle("取り込むスプレッドシートを選ぶ")
      .setCallback((d) => {
        if (d.action === picker.Action.PICKED && d.docs?.[0]) {
          resolve({ id: d.docs[0].id, name: d.docs[0].name ?? "スプレッドシート" });
        } else if (d.action === picker.Action.CANCEL) {
          resolve(null);
        }
      })
      .build()
      .setVisible(true);
  });
}
