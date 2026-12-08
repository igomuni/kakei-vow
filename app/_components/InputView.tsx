"use client";

// 入力: 話した（書いた）テキスト → その場で解析 → 表で確認・手直し → 保存。
// PC は「入力 | 辞書 | 最近入れた取引」の 3 ペイン（間のつまみで幅を変えられる）。スマホは「取引 / 各辞書」を切り替える。
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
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
import { useMedia } from "@/app/_components/useMedia";
import { usePersisted } from "@/app/_components/usePersisted";
import Splitter from "@/app/_components/Splitter";
import { useStickyBar } from "@/app/_components/useStickyBar";
import { useChatHistory } from "@/app/_components/useChatHistory";

const EXAMPLE = "今日 さくらスーパー 2380円 カフェこもれび 640円";
const WD = ["日", "月", "火", "水", "木", "金", "土"];
const INPUT_W = { def: 420, min: 320, max: 640 };
const RECENT_W = { def: 340, min: 260, max: 560 };
const RECENT = 40;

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
  const wide = useMedia("(min-width: 1024px)");
  const [dictTab, setDictTab] = useState<DictTab>(DICT_TAB_NAMES[0]);
  const [inputW, setInputW] = usePersisted("kakei:inputWidth", INPUT_W.def);
  const [recentW, setRecentW] = usePersisted("kakei:recentWidth", RECENT_W.def);
  const [recentSel, setRecentSel] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  useStickyBar(barRef, !wide, sub);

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

  const chat = useChatHistory(k.mode);
  const logRef = useRef<HTMLDivElement>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  async function save() {
    const saved = drafts;
    const ok = await k.add(saved);
    if (ok) {
      chat.push(text.trim(), saved.map((r) => ({ date: r.date, store: r.store, category: effectiveCategory(r), amount: amountOf(r), memo: r.memo })));
      changeText("");
    }
  }

  // 新しいやり取り・解析結果が出たら、いちばん下（最新）を見せる
  useEffect(() => {
    const el = logRef.current;
    if (!el) return;
    if (wide) el.scrollTop = el.scrollHeight;
    else if (chat.turns.length) window.scrollTo({ top: document.body.scrollHeight });
  }, [chat.turns.length, drafts.length > 0, wide]); // eslint-disable-line react-hooks/exhaustive-deps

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

  if (!wide && sub !== "tx") {
    return (
      <section className="view">
        <div className="sticky-bar plain" ref={barRef}>{subtabs}</div>
        <DictView key={sub} k={k} tab={sub} categories={categories} />
      </section>
    );
  }

  const fmtTime = (iso: string) => {
    const d = new Date(iso);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };

  const draftPane = drafts.length > 0 && (
        <div className="pane bubble-draft">
          <div className="pane-head">
            <h2>解析結果 <span className="num">{drafts.length}</span> 件</h2>
            {reviewCount > 0 ? <span className="badge badge-warn">要確認 {reviewCount} 件（行を押して直す）</span> : <span className="xs faint">行を押すと直せます</span>}
          </div>
          <table className="table">
            <thead>
              <tr><th>日付</th><th>店名</th><th className="only-wide">費目</th><th className="r">金額</th><th className="only-wide memo-col">メモ</th></tr>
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
                      <span className="sub only-narrow">{categoryOf(r)}{r.memo ? `・${r.memo}` : ""}</span>
                    </td>
                    <td className="cat only-wide"><CatLabel category={effectiveCategory(r)} slot={slots[categoryOf(r)] ?? 0} /></td>
                    <td className={`amt${amountOf(r) < 0 ? " neg" : ""}`}>{yen(amountOf(r))}</td>
                    <td className="memo only-wide" title={r.memo || undefined}>{r.memo}</td>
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
      );

  const log = (
    <div className="chat-log" ref={logRef} aria-label="入力の履歴">
      {chat.turns.length === 0 ? (
        <p className="chat-empty">話した（書いた）内容と、保存した取引がここに会話のように残ります。履歴はこの端末にだけ保存されます。</p>
      ) : (
        <div className="chat-tools">
          {confirmClear ? (
            <>
              <span className="xs muted">履歴を消しますか（取引は消えません）</span>
              <button className="btn btn-sm btn-danger" onClick={() => { chat.clear(); setConfirmClear(false); }}>消す</button>
              <button className="btn btn-sm" onClick={() => setConfirmClear(false)}>やめる</button>
            </>
          ) : (
            <button className="btn btn-sm" onClick={() => setConfirmClear(true)}>履歴を消す</button>
          )}
        </div>
      )}
      {chat.turns.map((t) => {
        const sum = t.rows.reduce((s, r) => s + r.amount, 0);
        return (
          <div key={t.id} className="turn">
            <div className="bubble me">
              <p>{t.text || "（手で追加）"}</p>
              <time className="xs faint">{fmtTime(t.at)}</time>
            </div>
            <div className="bubble app">
              <p className="xs muted">{t.rows.length} 件を保存しました・合計 <b className="num">{yen(sum)}</b></p>
              <ul className="chat-rows">
                {t.rows.map((r, i) => (
                  <li key={i}>
                    <span className="num faint">{r.date ? `${Number(r.date.slice(5, 7))}/${Number(r.date.slice(8, 10))}` : "—"}</span>
                    <span className="grow">{r.store || "（店名なし）"}{r.memo && <span className="faint">・{r.memo}</span>}</span>
                    <CatLabel category={r.category} slot={slots[r.category] ?? 0} />
                    <span className={`num${r.amount < 0 ? " neg" : ""}`}>{yen(r.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        );
      })}
      {draftPane}
    </div>
  );

  const entry = (
    <div className="chat">
      {log}
      <div className="pane composer chat-composer">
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

    </div>
  );

  const recent = k.rows.slice(-RECENT).reverse();
  const recentRow = recentSel ? k.rows.find((r) => r.uid === recentSel) ?? null : null;

  return (
    <section className="view">
      {wide ? (
        <div className="list-layout" style={{ "--fw": `${inputW}px`, "--aw": `${recentW}px` } as CSSProperties}>
          <div className="side chat-side" aria-label="入力">{entry}</div>
          <Splitter label="入力の幅" width={inputW} limits={INPUT_W} dir={1} onChange={setInputW} />
          <div className="stack">
            <div className="subtabs" role="group" aria-label="辞書">
              {DICT_TAB_NAMES.map((t) => (
                <button key={t} className="chip" aria-pressed={dictTab === t} onClick={() => setDictTab(t)}>
                  {DICT_TABS[t].label}<span className="num faint">{k.dictRows(t).length}</span>
                </button>
              ))}
            </div>
            <DictView key={dictTab} k={k} tab={dictTab} categories={categories} />
          </div>
          <Splitter label="最近入れた取引の幅" width={recentW} limits={RECENT_W} dir={-1} onChange={setRecentW} />
          <aside className="pane side" aria-label="最近入れた取引">
            <div className="pane-head"><h2>最近入れた取引</h2><span className="xs faint">新しい順・押すと直せます</span></div>
            {recent.length === 0 ? (
              <p className="empty">まだありません。</p>
            ) : (
              <table className="table">
                <tbody>
                  {recent.map((r) => (
                    <tr key={r.uid} className="click" onClick={() => setRecentSel(r.uid)}>
                      <td className="day">{r.date ? `${Number(r.date.slice(5, 7))}/${Number(r.date.slice(8, 10))}` : "—"}</td>
                      <td className="store">
                        <span className="store-name">{r.store || "（店名なし）"}</span>
                        <span className="sub"><CatLabel category={effectiveCategory(r)} slot={slots[categoryOf(r)] ?? 0} /></span>
                      </td>
                      <td className={`amt${amountOf(r) < 0 ? " neg" : ""}`}>{yen(amountOf(r))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </aside>
        </div>
      ) : (
        <>
          <div className="sticky-bar plain" ref={barRef}>{subtabs}</div>
          {entry}
        </>
      )}

      {recentRow && (
        <TxEditor
          key={recentRow.uid} row={recentRow} ledger={k.dict.default_ledger} book={ledger?.voice_book ?? "月次"}
          categories={categories} resolve={resolve} busy={k.busy} onClose={() => setRecentSel(null)}
          onSave={async (row) => { if (await k.update(row)) setRecentSel(null); }}
          onDelete={async (uid) => { if (await k.remove(uid)) setRecentSel(null); }}
        />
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
