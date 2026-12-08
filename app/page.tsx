"use client";

// 入力 → 解析 → 表示（土台）。Google ログインとシート保存は次の段階で追加する。
import { useMemo, useState } from "react";
import { defaultDict } from "@/app/lib/default-dict";
import { parseText, type ParsedRow } from "@/app/lib/parse";

const SAMPLE = "12月7日 青果ストア 1280円 カフェ 540円 12月8日 ドラッグストア 980円";

export default function Home() {
  const [text, setText] = useState(SAMPLE);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const ledger = defaultDict.default_ledger;
  const total = useMemo(() => rows.reduce((s, r) => s + r.amount, 0), [rows]);

  return (
    <main>
      <h1>kakei-vow 音声家計簿</h1>
      <p className="note">
        データは各自の Google ドライブに保存する予定です（ログインは準備中）。
        今は既定の費目ルールだけで解析を試せます。
      </p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label="音声入力のテキスト" />
      <p>
        <button onClick={() => setRows(parseText(defaultDict, text, ledger))}>解析</button>
      </p>
      {rows.length > 0 && (
        <table>
          <thead>
            <tr><th>日付</th><th>店名</th><th>金額</th><th>費目</th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={r.needs_review ? "review" : undefined}>
                <td>{r.date || "（日付なし）"}</td>
                <td>{r.store || "（店名なし）"}</td>
                <td className="num">{r.amount.toLocaleString()}</td>
                <td>{r.category || "（未分類）"}</td>
              </tr>
            ))}
            <tr><td colSpan={2}>合計</td><td className="num">{total.toLocaleString()}</td><td /></tr>
          </tbody>
        </table>
      )}
    </main>
  );
}
