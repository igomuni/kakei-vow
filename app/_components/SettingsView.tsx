"use client";

// 設定: アカウントと保存先・表示テーマ・データの取り込み・このアプリについて。
import type { Kakei } from "@/app/_components/useKakei";
import ImportPanel from "@/app/_components/ImportPanel";
import { useTheme, type Theme } from "@/app/_components/theme";
import {
  IconExternal, IconGoogle, IconLogout, IconMonitor, IconMoon, IconRefresh, IconShield, IconSun,
} from "@/app/_components/Icons";

const THEMES: { id: Theme; label: string; icon: React.ReactNode }[] = [
  { id: "system", label: "自動", icon: <IconMonitor size={16} /> },
  { id: "light", label: "ライト", icon: <IconSun size={16} /> },
  { id: "dark", label: "ダーク", icon: <IconMoon size={16} /> },
];

export default function SettingsView({ k }: { k: Kakei }) {
  const [theme, setTheme] = useTheme();
  const storeCount = Object.keys(k.dict.shared.stores).length;
  const aliasCount = Object.keys(k.dict.shared.aliases).length;

  return (
    <section className="view">
      <header className="view-head">
        <div>
          <h1 className="view-title">設定</h1>
          <p className="view-sub">保存先・表示・データの取り込み</p>
        </div>
      </header>

      <p className="section-label">アカウント</p>
      <div className="card list-card">
        {k.signedIn && k.book ? (
          <>
            <div className="list-item">
              <div className="ic"><IconGoogle /></div>
              <div className="grow">
                <b>Google でログイン中</b>
                <p className="xs faint">トークンはこの画面のメモリにだけ置き、約1時間で切れます</p>
              </div>
            </div>
            <a className="list-item" href={k.book.url} target="_blank" rel="noreferrer" style={{ color: "inherit", textDecoration: "none" }}>
              <div className="ic">📗</div>
              <div className="grow">
                <b>{k.book.name}</b>
                <p className="xs faint">保存先のスプレッドシートを開く</p>
              </div>
              <IconExternal size={18} />
            </a>
            <div className="list-item">
              <button className="btn btn-ghost btn-sm" onClick={() => void k.reloadDict()} disabled={k.busy}><IconRefresh size={16} />読み直す</button>
              <span className="grow" />
              <button className="btn btn-danger btn-sm" onClick={() => void k.logout()} disabled={k.busy}><IconLogout size={16} />ログアウト</button>
            </div>
          </>
        ) : (
          <div className="list-item">
            <div className="ic">🧪</div>
            <div className="grow">
              <b>デモモード</b>
              <p className="xs faint">ダミーデータで動いています。変更は保存されません</p>
            </div>
            {k.loginReady && (
              <button className="btn btn-primary btn-sm" onClick={() => void k.login()} disabled={k.busy}>ログイン</button>
            )}
          </div>
        )}
      </div>

      <p className="section-label">表示</p>
      <div className="card list-card">
        <div className="list-item">
          <div className="grow"><b>テーマ</b></div>
          <div className="seg" role="group" aria-label="テーマ">
            {THEMES.map((t) => (
              <button key={t.id} aria-pressed={theme === t.id} onClick={() => setTheme(t.id)}>{t.icon}{t.label}</button>
            ))}
          </div>
        </div>
      </div>

      <p className="section-label">辞書</p>
      <div className="card list-card">
        <div className="list-item">
          <div className="ic">📖</div>
          <div className="grow">
            <b className="num">店名 {storeCount}・表記ゆれ {aliasCount}・ルール {k.dict.shared.rules.length}</b>
            <p className="xs faint">既定の辞書に、あなたのシートの辞書タブを重ねて使っています。シートで直して「読み直す」で反映されます</p>
          </div>
        </div>
      </div>

      <p className="section-label">データを取り込む</p>
      <div className="card">
        {k.signedIn && k.book ? (
          <ImportPanel
            book={k.book}
            getToken={k.freshToken}
            onDone={() => void k.reloadDict()}
            notify={k.notify}
          />
        ) : (
          <p className="small muted">ログインすると、これまでの家計簿（CSV）を自分のシートへ取り込めます。</p>
        )}
      </div>

      <p className="section-label">このアプリについて</p>
      <div className="card stack">
        <div className="feature">
          <div className="feature-ic"><IconShield size={18} /></div>
          <div>
            <b>データはあなたの Google ドライブだけに</b>
            <p>運営側のサーバーはありません。アプリが見られるのは、このアプリが作ったスプレッドシートだけです（drive.file）。</p>
          </div>
        </div>
        <p className="xs faint">
          kakei-vow ・ <a href="https://github.com/igomuni/kakei-vow" target="_blank" rel="noreferrer">ソースコード</a>
        </p>
      </div>
    </section>
  );
}
