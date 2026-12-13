"use client";

// 設定: アカウントと保存先・表示テーマ・辞書・データの取り込み・このアプリについて。
import { useMemo, useState } from "react";
import type { Kakei } from "@/app/_components/useKakei";
import { makeLexicon } from "@/app/lib/lexicon";
import { reapplyDictionary } from "@/app/lib/transactions";
import ImportPanel from "@/app/_components/ImportPanel";
import { categorize, storeTags } from "@/app/lib/parse";
import { useTheme, type Theme } from "@/app/_components/theme";
import { IconExternal } from "@/app/_components/Icons";
import { debugOn, setDebug } from "@/app/lib/debug-log";

const THEMES: { id: Theme; label: string }[] = [
  { id: "system", label: "端末に合わせる" },
  { id: "light", label: "ライト" },
  { id: "dark", label: "ダーク" },
];

export default function SettingsView({ k }: { k: Kakei }) {
  const [theme, setTheme] = useTheme();
  const storeCount = k.dictRows("stores").length;
  const aliasCount = Object.keys(k.dict.shared.aliases).length;
  // 辞書で付け直す: 押したら見込みを出し、もう一度押したら書く
  const [plan, setPlan] = useState<ReturnType<typeof reapplyDictionary> | null>(null);
  const lex = useMemo(() => makeLexicon(k.dict, k.rows), [k.dict, k.rows]);
  const [debug, setDebugState] = useState(debugOn);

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
        <div className="settings-row">
          <div className="grow">
            <div>操作ログを記録</div>
            <p className="xs faint">読み込みの時刻や、画面が止まった時間・タップが届いた時刻を記録します。タブの列の右端の「ログ」から見られます。家計のデータは記録せず、どこにも送りません。</p>
          </div>
          <div className="seg" role="group" aria-label="操作ログを記録">
            <button aria-pressed={!debug} onClick={() => { setDebug(false); setDebugState(false); }}>オフ</button>
            <button aria-pressed={debug} onClick={() => { setDebug(true); setDebugState(true); }}>オン</button>
          </div>
        </div>
      </div>

      <div className="pane">
        <div className="pane-head"><h2>辞書</h2></div>
        <div className="settings-row">
          <p className="small muted">
            店名 <b className="num">{storeCount}</b>・聞き取り名 <b className="num">{aliasCount}</b>・費目ルール <b className="num">{k.dict.shared.rules.length}</b>。
            既定の辞書に、あなたのシートの辞書タブを重ねて使います。シートで直して「読み直す」で反映されます。
          </p>
        </div>
        <div className="settings-row">
          <div className="grow">
            <div>辞書で付け直す</div>
            <p className="xs faint">
              保存済みの取引に、いまの辞書を当て直します。聞き取り名に当たる店名は辞書の店名に直し、費目を引き直します。
              手で直した費目はそのままです。タグが空の取引には、店のタグを付けます。
            </p>
            {plan && (
              <p className="xs" role="status" style={{ marginTop: 4 }}>
                {plan.rows.length === 0
                  ? "付け直す取引はありません。"
                  : `店名を直す ${plan.renamed.toLocaleString()} 件・費目が変わる ${plan.categories.toLocaleString()} 件・タグを付ける ${plan.tagged.toLocaleString()} 件（合わせて ${plan.rows.length.toLocaleString()} 件）`}
              </p>
            )}
          </div>
          {plan && plan.rows.length > 0 ? (
            <div className="row" style={{ gap: 6 }}>
              <button className="btn btn-sm" onClick={() => setPlan(null)} disabled={k.busy}>やめる</button>
              <button
                className="btn btn-primary btn-sm" disabled={k.busy}
                onClick={() => void k.reapply(plan.rows).then((ok) => ok && setPlan(null))}
              >付け直す</button>
            </div>
          ) : (
            <button
              className="btn btn-sm" disabled={k.busy || k.loading || k.rows.length === 0}
              onClick={() => setPlan(reapplyDictionary(k.rows, lex.category, lex.tags, new Date(), lex.canonical))}
            >確認する</button>
          )}
        </div>
      </div>

      <div className="pane">
        <div className="pane-head"><h2>データを取り込む</h2></div>
        <div className="pane-pad">
          {k.signedIn && k.book ? (
            <ImportPanel book={k.book} getToken={k.freshToken} onDone={() => void k.reloadDict()} notify={k.notify} resolve={(s) => categorize(k.dict, s, k.dict.default_ledger)} tagsOf={(s) => storeTags(k.dict, s, k.dict.default_ledger)} />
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
