"use client";

// ようこそ画面（ログイン前）。
import type { Kakei } from "@/app/_components/useKakei";
import { IconGoogle } from "@/app/_components/Icons";

export default function Welcome({ k }: { k: Kakei }) {
  return (
    <main className="welcome">
      <div className="stack" style={{ gap: 6 }}>
        <h1>音声家計簿</h1>
        <p className="muted">話した内容を、日付・店名・金額・費目に分けて家計簿にします。データは自分の Google ドライブのスプレッドシートに保存されます。</p>
      </div>

      <div className="pane">
        <div className="pane-head"><span className="xs muted">「今日 さくらスーパー 2380円 カフェ 640円」</span></div>
        <table className="table">
          <tbody>
            <tr><td className="day">今日</td><td className="store"><span className="store-name">さくらスーパー</span></td><td className="cat">食料品</td><td className="amt">¥2,380</td></tr>
            <tr><td className="day">今日</td><td className="store"><span className="store-name">カフェ</span></td><td className="cat">外食</td><td className="amt">¥640</td></tr>
          </tbody>
        </table>
      </div>

      <div className="stack">
        <button className="btn btn-lg btn-block" onClick={() => void k.login()} disabled={k.busy}>
          <IconGoogle />{k.busy ? "ログイン中…" : "Google でログイン"}
        </button>
        <button className="btn btn-block" onClick={k.startDemo}>ログインせずにダミーデータで試す</button>
      </div>

      <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
        <li>初回は家計簿のスプレッドシートをあなたのドライブに作ります。</li>
        <li>このアプリが見られるのは、このアプリが作ったファイルだけです。</li>
        <li>運営側のサーバーはなく、データを集めることはありません。</li>
      </ul>
    </main>
  );
}
