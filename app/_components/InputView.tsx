"use client";

// 入力: 話した（書いた）テキスト → その場で解析 → 表で確認・手直し → 保存。
import { useCallback, useMemo, useState } from "react";
import { fillMissingDates, txRowFromParsed } from "@/app/lib/book";
import { expandRelativeDays, parseText } from "@/app/lib/parse";
import { amountOf, categoryOf, todayISO, weekdayOf, yen } from "@/app/lib/summary";
import { effectiveCategory, type TxRow } from "@/app/lib/transactions";
import type { Kakei } from "@/app/_components/useKakei";
import { useSpeech } from "@/app/_components/useSpeech";
import CatLabel from "@/app/_components/CatLabel";
import DictView from "@/app/_components/DictView";
import { DICT_TABS, DICT_TAB_NAMES, type DictTab } from "@/app/lib/dict-tabs";
import TxEditor from "@/app/_components/TxEditor";
import { IconMic, IconX } from "@/app/_components/Icons";

const EXAMPLE = "今日 さくらスーパー 2380円 カフェこもれび 640円";
const WD = ["日", "月", "火", "水", "木", "金", "土"];

type Props = {
  k: Kakei;
  slots: Record<string, number>;
  categories: string[];
  resolve: (store: string) => string;
};

export default function InputView({ k, slots, categories, resolve }: Props) {
  const [text, setText] = useState("");
  const [edits, setEdits] = useState<Record<number, TxRow>>({});
  const [editing, setEditing] = useState<number | null>(null);
  const [sub, setSub] = useState<"tx" | DictTab>("tx");

  const changeText = (t: string) => {
    setText(t);
    setEdits({});
  };

  const appendSpoken = useCallback((t: string) => {
    setText((prev) => (prev ? `${prev.trimEnd()} ${t.trim()}` : t.trim()));
    setEdits({});
  }, []);
  const speech = useSpeech(appendSpoken);

  // テキストが変わるたびに解析する（uid は解析ごとに振り直される）。
  const parsed = useMemo(() => {
    const now = new Date();
    const rows = parseText(k.dict, expandRelativeDays(text, now), k.dict.default_ledger).map((p) => txRowFromParsed(p, now));
    return fillMissingDates(rows, todayISO(now));
  }, [text, k.dict]);
  const drafts = parsed.map((r, i) => edits[i] ?? r);
  const total = drafts.reduce((s, r) => s + amountOf(r), 0);
  const reviewCount = drafts.filter((r) => !(r.store && r.date && effectiveCategory(r))).length;

  async function save() {
    const ok = await k.add(drafts);
    if (ok) changeText("");
  }

  const ledger = k.dict.ledgers.find((l) => l.id === k.dict.default_ledger);

  const subtabs = (
    <div className="subtabs" role="group" aria-label="入力するもの">
      <button className="chip" aria-pressed={sub === "tx"} onClick={() => setSub("tx")}>取引</button>
      {DICT_TAB_NAMES.map((t) => (
        <button key={t} className="chip" aria-pressed={sub === t} onClick={() => setSub(t)}>
          {DICT_TABS[t].label}<span className="num faint">{k.dictRows(t).length}</span>
        </button>
      ))}
    </div>
  );

  if (sub !== "tx") {
    return (
      <section className="view">
        {subtabs}
        <DictView key={sub} k={k} tab={sub} categories={categories} />
      </section>
    );
  }

  return (
    <section className="view">
      {subtabs}
      <div className="pane composer">
        <textarea
          value={speech.listening && speech.interim ? `${text} ${speech.interim}` : text}
          onChange={(e) => changeText(e.target.value)}
          placeholder={`例: ${EXAMPLE}`}
          aria-label="音声入力のテキスト"
          readOnly={speech.listening}
        />
        <div className="composer-bar">
          {speech.supported && (
            <button
              type="button" className={`icon-btn mic${speech.listening ? " on" : ""}`} style={{ width: 36, height: 36 }}
              onClick={speech.listening ? speech.stop : speech.start}
              aria-label={speech.listening ? "音声入力を止める" : "音声入力を始める"}
              aria-pressed={speech.listening}
            >
              <IconMic size={18} />
            </button>
          )}
          <p className="xs faint grow">
            {speech.error
              ? speech.error
              : speech.listening
                ? "聞き取り中…（もう一度押すと止まります）"
                : "「円」で区切ると複数件まとめて入れられます。日付を言わなければ直前の行の日付か今日になります。"}
          </p>
          {text ? (
            <button type="button" className="icon-btn plain" onClick={() => changeText("")} aria-label="テキストを消す"><IconX size={16} /></button>
          ) : (
            <button type="button" className="btn btn-sm" onClick={() => changeText(EXAMPLE)}>例を入れる</button>
          )}
        </div>
      </div>

      {drafts.length > 0 && (
        <div className="pane">
          <div className="pane-head">
            <h2>解析結果 <span className="num">{drafts.length}</span> 件</h2>
            {reviewCount > 0 ? <span className="badge badge-warn">要確認 {reviewCount} 件（行を押して直す）</span> : <span className="xs faint">行を押すと直せます</span>}
          </div>
          <table className="table">
            <thead>
              <tr><th>日付</th><th>店名</th><th className="only-wide">費目</th><th className="r">金額</th></tr>
            </thead>
            <tbody>
              {drafts.map((r, i) => {
                const review = !(r.store && r.date && effectiveCategory(r));
                const wd = weekdayOf(r.date);
                return (
                  <tr key={i} className={`click${review ? " review" : ""}`} onClick={() => setEditing(i)}>
                    <td className="day">
                      {r.date ? <>{Number(r.date.slice(5, 7))}/{Number(r.date.slice(8, 10))}<span className={`wd${wd === 0 ? " sun" : wd === 6 ? " sat" : ""}`}>{WD[wd]}</span></> : "—"}
                    </td>
                    <td className="store">
                      <span className="store-name">{r.store || "（店名なし）"}</span>
                      <span className="sub only-narrow">{categoryOf(r)}</span>
                    </td>
                    <td className="cat only-wide"><CatLabel category={effectiveCategory(r)} slot={slots[categoryOf(r)] ?? 0} /></td>
                    <td className={`amt${amountOf(r) < 0 ? " neg" : ""}`}>{yen(amountOf(r))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="save-row">
            <div className="grow">
              <span className="xs muted">合計 </span>
              <b className="num" style={{ fontSize: 16 }}>{yen(total)}</b>
            </div>
            <button type="button" className="btn btn-primary btn-lg" onClick={save} disabled={k.busy || (k.mode === "google" && !k.signedIn)}>
              {k.mode === "demo" ? `${drafts.length} 件を追加` : `${drafts.length} 件をシートに保存`}
            </button>
          </div>
        </div>
      )}

      {editing !== null && drafts[editing] && (
        <TxEditor
          row={drafts[editing]}
          ledger={k.dict.default_ledger}
          book={ledger?.voice_book ?? "月次"}
          categories={categories}
          resolve={resolve}
          onClose={() => setEditing(null)}
          onSave={(row) => {
            setEdits((prev) => ({ ...prev, [editing]: row }));
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}
