"use client";

// 入力: 話した（書いた）テキスト → その場で解析 → 確認・手直し → 保存。
import { useCallback, useMemo, useState } from "react";
import { fillMissingDates, txRowFromParsed } from "@/app/lib/book";
import { expandRelativeDays, parseText } from "@/app/lib/parse";
import { amountOf, categoryOf, formatDay, todayISO, yen } from "@/app/lib/summary";
import { effectiveCategory, type TxRow } from "@/app/lib/transactions";
import type { Kakei } from "@/app/_components/useKakei";
import { useSpeech } from "@/app/_components/useSpeech";
import TxItem from "@/app/_components/TxItem";
import TxEditor from "@/app/_components/TxEditor";
import { IconMic, IconSparkle, IconX } from "@/app/_components/Icons";

const EXAMPLES = [
  "今日 さくらスーパー 2380円 カフェこもれび 640円",
  "12月7日 みどり青果 1280円 ドラッグストア 980円",
  "昨日 らーめん一番星 1100円",
];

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

  return (
    <section className="view">
      <header className="view-head">
        <div>
          <h1 className="view-title">入力</h1>
          <p className="view-sub">話すだけで、日付・店名・金額・費目に分けます</p>
        </div>
      </header>

      <div className="card composer">
        <textarea
          value={speech.listening && speech.interim ? `${text} ${speech.interim}` : text}
          onChange={(e) => changeText(e.target.value)}
          placeholder={"例: 今日 さくらスーパー 2380円 カフェ 640円\n（「円」で区切ると複数件まとめて入れられます。日付を言わなければ直前の日付か今日になります）"}
          aria-label="音声入力のテキスト"
          readOnly={speech.listening}
        />
        <div className="composer-bar">
          {speech.supported && (
            <button
              type="button" className={`mic${speech.listening ? " on" : ""}`}
              onClick={speech.listening ? speech.stop : speech.start}
              aria-label={speech.listening ? "音声入力を止める" : "音声入力を始める"}
              aria-pressed={speech.listening}
            >
              <IconMic size={22} />
            </button>
          )}
          <p className="hint grow">
            {speech.error
              ? speech.error
              : speech.listening
                ? "聞き取り中… もう一度押すと止まります"
                : speech.supported
                  ? "マイクを押して話すか、キーボードの音声入力で"
                  : "キーボードのマイクで話して入力できます"}
          </p>
          {text && (
            <button type="button" className="icon-btn plain" onClick={() => changeText("")} aria-label="テキストを消す">
              <IconX size={18} />
            </button>
          )}
        </div>
      </div>

      {!text && (
        <div className="stack">
          <p className="section-label">試しに入れてみる</p>
          <div className="examples">
            {EXAMPLES.map((ex) => (
              <button key={ex} type="button" className="chip" onClick={() => changeText(ex)}>
                <IconSparkle size={14} />{ex}
              </button>
            ))}
          </div>
        </div>
      )}

      {drafts.length > 0 && (
        <>
          <div className="row between" style={{ padding: "0 4px" }}>
            <p className="section-label" style={{ padding: 0 }}>解析結果・{drafts.length} 件</p>
            {reviewCount > 0 && <span className="badge badge-warn">要確認 {reviewCount} 件・タップで直せます</span>}
          </div>
          <div className="card tx-card">
            {drafts.map((r, i) => (
              <TxItem
                key={i}
                store={r.store}
                category={effectiveCategory(r)}
                amount={amountOf(r)}
                slot={slots[categoryOf(r)] ?? 0}
                sub={formatDay(r.date)}
                review={!(r.store && r.date && effectiveCategory(r))}
                onClick={() => setEditing(i)}
              />
            ))}
          </div>

          <div className="save-bar">
            <div className="grow">
              <div className="xs faint">{drafts.length} 件の合計</div>
              <div className="total num">{yen(total)}</div>
            </div>
            <button type="button" className="btn btn-primary btn-lg" onClick={save} disabled={k.busy || (k.mode === "google" && !k.signedIn)}>
              {k.mode === "demo" ? "追加する" : "シートに保存"}
            </button>
          </div>
        </>
      )}

      {editing !== null && drafts[editing] && (
        <TxEditor
          row={drafts[editing]}
          ledger={k.dict.default_ledger}
          book={ledger?.voice_book ?? "月次"}
          categories={categories}
          slots={slots}
          resolve={resolve}
          onClose={() => setEditing(null)}
          onSave={(row) => {
            setEdits((prev) => ({ ...prev, [editing]: row }));
            setEditing(null);
          }}
          onDelete={undefined}
        />
      )}
    </section>
  );
}
