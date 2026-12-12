// Google ログイン（Google Identity Services のトークンモデル）。ブラウザ専用。
// トークンは Google API への直接呼び出しにだけ使い、どこにも送らない。
// 期限は約1時間。リフレッシュトークンは持たないので、切れたら再取得する。
// 開き直すたびにログインしなくて済むよう、期限までの間だけこの端末の localStorage に置く（ログアウトで消す）。

export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";

const GIS_SRC = "https://accounts.google.com/gsi/client";

type TokenResponse = {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
};

type TokenClient = {
  requestAccessToken: (overrides?: { prompt?: string }) => void;
};

type GoogleOAuth2 = {
  initTokenClient: (cfg: {
    client_id: string;
    scope: string;
    callback: (r: TokenResponse) => void;
    error_callback?: (e: { type: string; message?: string }) => void;
  }) => TokenClient;
  revoke: (token: string, done?: () => void) => void;
};

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth2 } };
  }
}

export type AccessToken = { value: string; expiresAt: number };

export function googleClientId(): string {
  return process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";
}

let loading: Promise<GoogleOAuth2> | null = null;

function loadGis(): Promise<GoogleOAuth2> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = GIS_SRC;
    s.async = true;
    s.onload = () => {
      const o = window.google?.accounts?.oauth2;
      if (o) resolve(o);
      else reject(new Error("Google ログインの読み込みに失敗しました"));
    };
    s.onerror = () => {
      loading = null;
      reject(new Error("Google ログインの読み込みに失敗しました"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

// ポップアップでアクセストークンを取得する。ボタン押下などユーザー操作の中で呼ぶこと。
export async function requestAccessToken(prompt: "" | "consent" = ""): Promise<AccessToken> {
  const clientId = googleClientId();
  if (!clientId) throw new Error("Google のクライアント ID が設定されていません");
  const oauth2 = await loadGis();
  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_FILE_SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) {
          reject(new Error(r.error_description || r.error || "ログインできませんでした"));
          return;
        }
        resolve({ value: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 });
      },
      error_callback: (e) => reject(new Error(e.message || e.type || "ログインを中断しました")),
    });
    client.requestAccessToken({ prompt });
  });
}

export function isExpired(t: AccessToken | null, marginMs = 60_000): boolean {
  return !t || Date.now() > t.expiresAt - marginMs;
}

const SAVED_KEY = "kakei:token";

// 取ったトークンを期限つきでこの端末に置く
export function saveToken(t: AccessToken): void {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(t));
  } catch {}
}

// 置いてあるトークン（期限が近いもの・壊れたものは消して null）
export function savedToken(): AccessToken | null {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return null;
    const t = JSON.parse(raw) as Partial<AccessToken>;
    if (typeof t.value === "string" && typeof t.expiresAt === "number" && !isExpired(t as AccessToken)) return t as AccessToken;
  } catch {}
  forgetToken();
  return null;
}

export function forgetToken(): void {
  try {
    localStorage.removeItem(SAVED_KEY);
  } catch {}
}

export async function signOut(t: AccessToken | null): Promise<void> {
  forgetToken();
  if (!t) return;
  const oauth2 = await loadGis().catch(() => null);
  oauth2?.revoke(t.value);
}
