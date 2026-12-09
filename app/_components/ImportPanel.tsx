"use client";

// 既存データの取り込み（CSV または別の Google スプレッドシート → 自分の家計簿シート）。
// 読み込んだ内容はブラウザ内だけで処理し、Google のシートにだけ書き込む。
import { useState } from "react";
import {
  appendTransactions, appendValues, readSpreadsheetForImport, readTabs, type BookRef,
} from "@/app/_client/book-api";
import { pickSpreadsheet, pickerConfigured, spreadsheetIdFromUrl } from "@/app/_client/picker";
import { recordsFromValues, type BookTab } from "@/app/lib/book";
import {
  detectKind, dictRowsFromCSV, parseCSV, txRowsFromCSV, withoutExisting, yearlyTotals, type ImportKind,
} from "@/app/lib/importer";
import type { TxRow } from "@/app/lib/transactions";
import { yen } from "@/app/lib/summary";
import { IconUpload } from "@/app/_components/Icons";

const KIND_LABEL: Record<ImportKind, string> = {
  transactions: "取引",
  stores: "店名辞書",
  aliases: "表記ゆれ",
  category_rules: "費目ルール",
};

// 重複判定のキー列（タブの先頭列）
const KEY_COLUMN: Record<ImportKind, string> = {
  transactions: "uid",
  stores: "store",
  aliases: "alias",
  category_rules: "keyword",
};

type Plan = {
  file: string;
  kind: ImportKind | null;
  tx: TxRow[]; // 取引（重複除去後）
  dict: string[][]; // 辞書（重複除去後）
  read: number; // CSV の行数
  invalid: number;
  duplicates: number;
};

type Source = { name: string; values: string[][] };

type Props = {
  book: BookRef;
  getToken: () => Promise<string>;
  onDone: () => void; // 取り込んだら読み直す
  notify: (kind: "ok" | "error", text: string) => void;
  resolve: (store: string) => string; // 店名 → 辞書の費目（費目が空の行に付ける）
};

export default function ImportPanel({ book, getToken, onDone, notify, resolve }: Props) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [busy, setBusy] = useState(false);
  const [sheetUrl, setSheetUrl] = useState("");
  const [skipped, setSkipped] = useState<string[]>([]); // 種類を判定できず飛ばしたタブ

  // 取り込み元（名前＋2次元配列）→ 取り込み計画。skipUnknown なら判定できないものは計画に入れない。
  async function prepare(load: (token: string) => Promise<Source[]>, skipUnknown: boolean) {
    setBusy(true);
    try {
      const token = await getToken();
      const sources = await load(token);
      if (sources.length === 0) return;
      const tabs = await readTabs(token, book.id, ["transactions", "stores", "aliases", "category_rules"]);
      const existing = (k: ImportKind) =>
        new Set(recordsFromValues(tabs[k as BookTab] ?? []).map((r) => r[KEY_COLUMN[k]]).filter(Boolean));

      const out: Plan[] = [];
      const skip: string[] = [];
      for (const { name, values } of sources) {
        const kind = values.length ? detectKind(values[0]) : null;
        if (!kind) {
          if (skipUnknown) skip.push(name);
          else out.push({ file: name, kind: null, tx: [], dict: [], read: values.length, invalid: 0, duplicates: 0 });
          continue;
        }
        if (kind === "transactions") {
          const { rows, invalid } = txRowsFromCSV(values, new Date(), resolve);
          const tx = withoutExisting(rows, existing(kind), (r) => r.uid);
          out.push({ file: name, kind, tx, dict: [], read: values.length - 1, invalid, duplicates: rows.length - tx.length });
        } else {
          const rows = dictRowsFromCSV(kind, values);
          const dict = withoutExisting(rows, existing(kind), (r) => r[0]);
          out.push({ file: name, kind, tx: [], dict, read: values.length - 1, invalid: values.length - 1 - rows.length, duplicates: rows.length - dict.length });
        }
      }
      setPlans(out);
      setSkipped(skip);
      if (skipUnknown && out.length === 0) notify("error", "取り込める見出しのタブが見つかりませんでした");
    } catch (e) {
      notify("error", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const fromFiles = (files: File[]) =>
    files.length &&
    prepare(async () => Promise.all(files.map(async (f) => ({ name: f.name, values: parseCSV(await f.text()) }))), false);

  // Google のファイル選択画面でシートを選ばせ、その全タブを取り込み元にする。
  const fromSheet = () =>
    prepare(async (token) => {
      const picked = await pickSpreadsheet(token, spreadsheetIdFromUrl(sheetUrl));
      if (!picked) return [];
      if (picked.id === book.id) throw new Error("自分の家計簿シートそのものは取り込み元にできません");
      const sheet = await readSpreadsheetForImport(token, picked.id);
      return sheet.tabs.map((t) => ({ name: `${sheet.title} / ${t.name}`, values: t.values }));
    }, true);

  async function commit() {
    setBusy(true);
    try {
      const token = await getToken();
      let tx = 0;
      let dict = 0;
      for (const p of plans) {
        if (p.kind === "transactions") tx += await appendTransactions(token, book.id, p.tx);
        else if (p.kind) dict += await appendValues(token, book.id, p.kind, p.dict);
      }
      notify("ok", `取引 ${tx} 件、辞書 ${dict} 件を取り込みました`);
      setPlans([]);
      setSkipped([]);
      if (tx > 0 || dict > 0) onDone();
    } catch (e) {
      notify("error", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const ready = plans.some((p) => p.tx.length || p.dict.length);

  return (
    <div className="stack">
      <p className="small muted">
        CSV（取引・店名辞書・表記ゆれ・費目ルール）を選ぶと、見出しから種類を判定します。
        すでにシートにある行（同じ uid・店名・キーワード）は取り込みません。ファイルはブラウザの中だけで読み、送るのはあなたのシートだけです。
      </p>
      <label className="dropzone">
        <IconUpload size={26} />
        <b>{busy ? "読み込み中…" : "CSV ファイルを選ぶ"}</b>
        <span className="xs">複数まとめて選べます</span>
        <input
          type="file"
          accept=".csv,text/csv"
          multiple
          disabled={busy}
          onChange={(e) => {
            // FileList は value を空にすると消えるので、先に配列へ写す
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void fromFiles(files);
          }}
          aria-label="取り込む CSV"
        />
      </label>

      {pickerConfigured() && (
        <div className="stack">
          <p className="small muted">
            または、Google スプレッドシートから直接取り込めます。URL を貼って（空でも可）選択画面で選ぶと、
            そのシートだけをこのアプリが読めるようになります。見出しで判定できるタブ（取引・辞書）だけを取り込みます。
          </p>
          <input
            className="input"
            type="url"
            inputMode="url"
            placeholder="https://docs.google.com/spreadsheets/d/…"
            value={sheetUrl}
            onChange={(e) => setSheetUrl(e.target.value)}
            disabled={busy}
            aria-label="取り込むスプレッドシートの URL"
          />
          <button className="btn btn-block" onClick={() => void fromSheet()} disabled={busy}>
            {busy ? "読み込み中…" : "スプレッドシートを選んで読み込む"}
          </button>
        </div>
      )}

      {skipped.length > 0 && (
        <p className="xs muted">対象外のタブ（見出しで判定できず）: {skipped.join("、")}</p>
      )}

      {plans.map((p) => (
        <div key={p.file} className="plan">
          <div className="row between wrap">
            <b className="small" style={{ wordBreak: "break-all" }}>{p.file}</b>
            {p.kind ? <span className="badge badge-accent">{KIND_LABEL[p.kind]}</span> : <span className="badge badge-warn">判定できません</span>}
          </div>
          <p className="xs muted" style={{ marginTop: 4 }}>
            {p.kind
              ? `${p.read} 行 → 追加 ${p.kind === "transactions" ? p.tx.length : p.dict.length} 件（重複 ${p.duplicates}・読めない行 ${p.invalid}）`
              : "見出し行を確認してください"}
          </p>
          {p.kind === "transactions" && p.tx.length > 0 && (
            <table className="num">
              <thead><tr><th>年</th><th>件数</th><th>合計</th></tr></thead>
              <tbody>
                {yearlyTotals(p.tx).map((y) => (
                  <tr key={y.year}>
                    <td>{y.year}</td>
                    <td>{y.count.toLocaleString()}</td>
                    <td>{yen(y.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}

      {ready && <button className="btn btn-primary btn-block" onClick={commit} disabled={busy}>シートに取り込む</button>}
    </div>
  );
}
