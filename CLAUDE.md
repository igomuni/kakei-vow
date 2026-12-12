# CLAUDE.md

音声入力の家計簿アプリ（誰でも使える版）。静的サイト（Next.js `output: "export"`）を
GitHub Pages で配信し、各利用者のデータはその人の Google ドライブのスプレッドシートに置く。
設計の起点: `docs/tasks/multi-user-app/`。

## Quick Reference

```bash
npm run dev          # 開発サーバー
npm run typecheck    # 既定辞書の生成＋tsc
npm run build        # 静的エクスポート（out/）
python3 scripts/gen_dummy.py > dummy.csv   # ダミー取引
```

## Critical Notes

- **公開リポジトリ**。個人の家計データ・個人の店名辞書・秘密情報をコミットしない。
  開発・確認は `scripts/gen_dummy.py` のダミーデータで行う。
- **サーバーを持たない**。client secret・サービスアカウント鍵は使わない。OAuth クライアント ID と
  `NEXT_PUBLIC_*` は公開値。Google のアクセストークンは期限（約1時間）までの間だけ端末の localStorage に置く（開き直してもログインを省くため。ログアウトで消す）。リフレッシュトークンは持たない。
- **金額は1円単位**。支出は正、返金・手当はマイナス。
- **辞書は2層**: 既定辞書 `dict/default/`（公開・同梱）＋各自の辞書（各自のシート）。
  解決順は各自 → 既定。`dict/default/` には一般的なルールだけを置く。
- **列の真実のソース**: `app/lib/transactions.ts` の `TRANSACTIONS_COLUMNS`。
- `app/_generated/` は生成物（追跡外）。`@/*` はリポジトリルート。
- **見た目**: 色・余白は `app/globals.css` のトークン（CSS 変数）経由で使う。ライト/ダークは `:root` の切り替えだけ。
  ログインせずに全画面を試せる**デモモード**（`app/lib/demo.ts` のダミー取引・保存しない）がある。

## Layer Design Rules

| Layer | Directory | 役割 |
|-------|-----------|------|
| Domain Logic | `app/lib/` | 純粋な解析・辞書合成・列定義。HTTP・React・Google API 呼び出し禁止 |
| Client I/O | `app/_client/` | Google ログイン・Sheets/Drive API 呼び出し（ブラウザ） |
| Pages / UI | `app/**/page.tsx`, `app/_components/` | 状態管理・レイアウト・画面部品（`useKakei` が状態と操作の窓口） |
| Dict | `dict/default/` | 既定辞書（公開） |
| Scripts | `scripts/` | 生成・ダミーデータ |

## Agent の行動ルール

- main 直 push はしない。ブランチ → draft PR → マージ。
- コミットメッセージにセッション URL を含めない。
- タスク文書は `docs/tasks/{タスク名}/{YYYYMMDD_HHMM}_{名前}.md`（仕様書は `_spec.md`）。
- コードフェンスには言語タグを付ける（曖昧なら `text`）。
