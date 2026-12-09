"use client";

// 設定: アカウントと保存先・表示テーマ・辞書・データの取り込み・このアプリについて。
import type { Kakei } from "@/app/_components/useKakei";
import ImportPanel from "@/app/_components/ImportPanel";
import { categorize } from "@/app/lib/parse";
import { useTheme, type Theme } from "@/app/_components/theme";
import { IconExternal } from "@/app/_components/Icons";

const THEMES: { id: Theme; label: string }[] = [
  { id: "system", label: "端末に合わせる" },
  { id: "light", label: "ライト" },
  { id: "dark", label: "ダーク" },
];

export default function SettingsView({ k }: { k: Kakei }) {
  const [theme, setTheme] = useTheme();
  const storeCount = Object.keys(k.dict.shared.stores).length;
  const aliasCount = Object.keys(k.dict.shared.aliases).length;

  return (
    <section className="view">
      <div className="pane">
        <div className="pane-head"><h2>アカウント</h2></div>
        {k.signedIn && k.book ? (
          <>
            <div className="settings-row">
              <div className="grow">
                <div>Google でログイン中</div>
                <p className="xs faint">トークンはこの画面のメモリにだけ置き、約1時間で切れます。</p>
              </div>
              <button className="btn btn-danger btn-sm" onClick={() => void k.logout()} disabled={k.busy}>ログアウト</button>
            </div>
            <div className="settings-row">
              <div className="grow">
                <div>保存先</div>
                <a className="xs" href={k.book.url} target="_blank" rel="noreferrer">{k.book.name} <IconExternal size={12} /></a>
              </div>
              <button className="btn btn-sm" onClick={() => void k.reloadDict()} disabled={k.busy}>読み直す</button>
            </div>
          </>
        ) : (
          <div className="settings-row">
            <div className="grow">
              <div>デモ表示中</div>
              <p className="xs faint">ダミーデータで動いています。変更は保存されません。</p>
            </div>
            {k.loginReady && <button className="btn btn-primary btn-sm" onClick={() => void k.login()} disabled={k.busy}>Google でログイン</button>}
          </div>
        )}
      </div>

      <div className="pane">
        <div className="pane-head"><h2>表示</h2></div>
        <div className="settings-row">
          <div className="grow">テーマ</div>
          <div className="seg" role="group" aria-label="テーマ">
            {THEMES.map((t) => (
              <button key={t.id} aria-pressed={theme === t.id} onClick={() => setTheme(t.id)}>{t.label}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="pane">
        <div className="pane-head"><h2>辞書</h2></div>
        <div className="settings-row">
          <p className="small muted">
            店名 <b className="num">{storeCount}</b>・表記ゆれ <b className="num">{aliasCount}</b>・費目ルール <b className="num">{k.dict.shared.rules.length}</b>。
            既定の辞書に、あなたのシートの辞書タブを重ねて使います。シートで直して「読み直す」で反映されます。
          </p>
        </div>
      </div>

      <div className="pane">
        <div className="pane-head"><h2>データを取り込む</h2></div>
        <div className="pane-pad">
          {k.signedIn && k.book ? (
            <ImportPanel book={k.book} getToken={k.freshToken} onDone={() => void k.reloadDict()} notify={k.notify} resolve={(s) => categorize(k.dict, s, k.dict.default_ledger)} />
          ) : (
            <p className="small muted">ログインすると、これまでの家計簿（CSV やスプレッドシート）を自分のシートへ取り込めます。</p>
          )}
        </div>
      </div>

      <div className="pane">
        <div className="pane-head"><h2>このアプリについて</h2></div>
        <div className="pane-pad stack">
          <p className="small muted">
            データはあなたの Google ドライブのスプレッドシートにだけ保存されます。運営側のサーバーはありません。
            このアプリが見られるのは、このアプリが作った（または取り込みで選んだ）ファイルだけです。
          </p>
          <p className="xs faint">kakei-vow・<a href="https://github.com/igomuni/kakei-vow" target="_blank" rel="noreferrer">ソースコード</a></p>
        </div>
      </div>
    </section>
  );
}
