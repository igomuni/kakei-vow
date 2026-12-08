"use client";

// ようこそ画面（ログイン前）。
import type { Kakei } from "@/app/_components/useKakei";
import { IconGoogle, IconMic, IconShield, IconChart } from "@/app/_components/Icons";

export default function Welcome({ k }: { k: Kakei }) {
  return (
    <main className="welcome">
      <div className="welcome-inner">
        <div className="brand">
          <div className="brand-mark"><IconMic size={18} /></div>
          <div>kakei-vow<small>音声家計簿</small></div>
        </div>

        <div className="welcome-art" aria-hidden="true">
          <h1>話すだけで、<br />家計簿がつく。</h1>
          <div className="bubble">「今日 さくらスーパー 2380円<br />カフェ 640円」</div>
          <div className="bubble-out">
            <div><span>🥬 さくらスーパー</span><span>¥2,380</span></div>
            <div><span>🍜 カフェ</span><span>¥640</span></div>
          </div>
        </div>

        <div className="stack" style={{ gap: 10 }}>
          <button className="btn btn-outline btn-lg btn-block" onClick={() => void k.login()} disabled={k.busy}>
            <IconGoogle />{k.busy ? "ログイン中…" : "Google でログイン"}
          </button>
          <button className="btn btn-soft btn-lg btn-block" onClick={k.startDemo}>ダミーデータで試してみる</button>
          <p className="xs faint" style={{ textAlign: "center" }}>
            初回は家計簿のスプレッドシートをあなたのドライブに作ります
          </p>
        </div>
        <div className="features">
          <div className="feature">
            <div className="feature-ic"><IconMic size={18} /></div>
            <div><b>声でまとめて入力</b><p>日付・店名・金額を話すと、自動で分けて費目もつけます。</p></div>
          </div>
          <div className="feature">
            <div className="feature-ic"><IconShield size={18} /></div>
            <div><b>データはあなたのドライブに</b><p>保存先は自分の Google スプレッドシート。運営側のサーバーはありません。</p></div>
          </div>
          <div className="feature">
            <div className="feature-ic"><IconChart size={18} /></div>
            <div><b>月ごとにふり返る</b><p>費目の内訳や月の推移をグラフで確認できます。</p></div>
          </div>
        </div>

      </div>
    </main>
  );
}
