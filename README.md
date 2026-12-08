# kakei-vow — 音声入力の家計簿（誰でも使える版）

音声入力で書き起こしたテキストを解析して、家計簿として記録するウェブアプリ。

- **配信**: GitHub Pages（静的サイト。サーバーなし）
- **データ**: 各利用者の Google ドライブのスプレッドシート。運営側はデータを持たない
- **使い始め**: 「Google でログイン」を押すだけ（初回にアプリがシートを自動作成）

設計: [docs/tasks/multi-user-app/](docs/tasks/multi-user-app/)

## 開発

```bash
npm install
npm run dev                                   # http://localhost:3000
npm run typecheck                             # 型チェック
npm run build                                 # 静的エクスポート（out/）
python3 scripts/gen_dummy.py > dummy.csv      # ダミーの取引 CSV
```

## 辞書

| 置き場 | 内容 | 公開 |
|--------|------|------|
| `dict/default/` | 一般的なキーワード→費目の既定ルール | 公開（ビルドに同梱） |
| 各自のシート | 店名辞書・表記ゆれ・追加ルール | 本人のみ |

解決順は「各自の辞書 → 既定辞書」。

## 配信の設定（GitHub Actions の Variables）

すべて公開値（秘密ではない）。ビルド時に画面へ埋め込まれる。

| 変数 | 内容 | 無いとき |
|------|------|----------|
| `GOOGLE_CLIENT_ID` | OAuth クライアント ID（ウェブ） | ログインを出さない（デモのみ） |
| `GOOGLE_API_KEY` | Google Picker 用の API キー。ウェブサイト制限で配信元と `https://docs.google.com/*` を許可し、API 制限で Google Picker API のみにする | スプレッドシートからの取り込みを出さない |
| `GOOGLE_APP_ID` | Google Cloud のプロジェクト番号（数字）。省略可: OAuth クライアント ID の先頭の番号を優先して使う | 同上 |
