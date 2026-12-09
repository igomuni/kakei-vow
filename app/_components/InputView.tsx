"use client";

// 入力: チャットのように、下の入力欄から送ると右に送った文のカード、左に解析結果（返答）のカードが出る。
// 返答ごとに行を直して「登録」するか「取り消す」。送ったあと入力欄は空になり、続けて次を送れる。
// PC は「チャット | 最近入れた取引・各辞書（タブ）」の 2 ペイン。スマホは上のタブで切り替える。
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { fillMissingDates, txRowFromParsed } from "@/app/lib/book";
import { expandRelativeDays, parseText } from "@/app/lib/parse";
import { amountOf, todayISO, weekdayOf, yen } from "@/app/lib/summary";
import { effectiveCategory, type TxRow } from "@/app/lib/transactions";
import type { Kakei } from "@/app/_components/useKakei";
import { useSpeech } from "@/app/_components/useSpeech";
import CatLabel from "@/app/_components/CatLabel";
import DictView from "@/app/_components/DictView";
import { DICT_TABS, DICT_TAB_NAMES, type DictTab } from "@/app/lib/dict-tabs";
import TxEditor from "@/app/_components/TxEditor";
import { IconMic } from "@/app/_components/Icons";
import { useMedia } from "@/app/_components/useMedia";
import { usePersisted } from "@/app/_components/usePersisted";
import Splitter from "@/app/_components/Splitter";
import { useStickyBar } from "@/app/_components/useStickyBar";
import { useChat, type ChatTurn } from "@/app/_components/useChat";
import type { Learn } from "@/app/_components/TxForm";
import type { Lexicon } from "@/app/lib/lexicon";

const EXAMPLE = "今日 さくらスーパー 2380円 カフェこもれび 640円";
const WD = ["日", "月", "火", "水", "木", "金", "土"];
const CHAT_W = { def: 520, min: 360, max: 900 };
const RECENT = 50;

type Tab = "chat" | "recent" | DictTab;
type Editing = { kind: "draft"; turn: string; index: number } | { kind: "saved"; uid: string };

type Props = {
  k: Kakei;
  slots: Record<string, number>;
  categories: string[];
  lex: Lexicon;
};

const fmtTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const fmtDay = (date: string) => {
  if (!date) return "—";
  const wd = weekdayOf(date);
  return (
    <>
      {Number(date.slice(5, 7))}/{Number(date.slice(8, 10))}
      <span className={`wd${wd === 0 ? " sun" : wd === 6 ? " sat" : ""}`}>{WD[wd]}</span>
    </>
  );
};

export default function InputView({ k, slots, categories, lex }: Props) {
  const wide = useMedia("(min-width: 1024px)");
  const [tab, setTab] = useState<Tab>("chat");
  const [sideTab, setSideTab] = useState<Exclude<Tab, "chat">>("recent");
  const [chatW, setChatW] = usePersisted("kakei:chatWidth", CHAT_W.def);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useStickyBar(barRef, !wide, tab);
  const chat = useChat(k.mode);

  const appendSpoken = useCallback((t: string) => setText((prev) => (prev ? `${prev.trimEnd()} ${t.trim()}` : t.trim())), []);
  const speech = useSpeech(appendSpoken);

  const parse = useCallback((t: string): TxRow[] => {
    const now = new Date();
    const rows = parseText(k.dict, expandRelativeDays(t, now), k.dict.default_ledger).map((p) => {
      // 聞き取り名・既知の店名・ゆるい一致で店名を決め、費目は辞書＋自分で直した費目から付け直す
      const store = lex.match(p.store_raw).store;
      return txRowFromParsed({ ...p, store, category: store ? lex.category(store) : "" }, now, store ? lex.tags(store).join("、") : "");
    });
    return fillMissingDates(rows, todayISO(now));
  }, [k.dict, lex]);

  const send = (t = text) => {
    const body = t.trim();
    if (!body) return;
    if (speech.listening) speech.stop();
    chat.send(body, parse(body));
    setText("");
    inputRef.current?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // PC: Enter で送信（Shift+Enter で改行）。変換中の Enter は送らない。スマホは送信ボタン。
    if (wide && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  async function register(turn: ChatTurn) {
    if (!turn.rows.length) return;
    const ok = await k.add(turn.rows);
    if (ok) chat.patch(turn.id, { status: "saved" });
  }
  const rewrite = (turn: ChatTurn) => {
    setText(turn.text);
    chat.remove(turn.id);
    inputRef.current?.focus();
  };

  // スマホでタブを切り替えたら、チャットは最新（下）、ほかは先頭から見せる
  useEffect(() => {
    if (wide) return;
    window.scrollTo({ top: tab === "chat" ? document.body.scrollHeight : 0 });
  }, [tab, wide]);

  // 新しいカードが出たら、いちばん下（最新）を見せる
  const lastId = chat.turns.at(-1)?.id;
  useEffect(() => {
    if (wide) {
      const el = logRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    } else if (tab === "chat" && lastId) {
      window.scrollTo({ top: document.body.scrollHeight });
    }
  }, [lastId, wide, tab]);

  const pending = chat.turns.filter((t) => t.status === "pending").length;
  const canSave = !(k.mode === "google" && !k.signedIn);

  const turnCard = (t: ChatTurn) => {
    const sum = t.rows.reduce((s, r) => s + amountOf(r), 0);
    const review = t.rows.filter((r) => !(r.store && r.date && effectiveCategory(r))).length;
    return (
      <div key={t.id} className={`turn ${t.status}`}>
        <div className="bubble me">
          <p>{t.text}</p>
          <time className="xs faint">{fmtTime(t.at)}</time>
        </div>
        <div className="bubble app">
          {t.status === "discarded" ? (
            <p className="xs faint">取り消しました（{t.rows.length} 件）</p>
          ) : t.rows.length === 0 ? (
            <>
              <p className="xs muted">金額が見つかりませんでした。「店名 金額円」の形で入れてください。</p>
              <div className="bubble-actions">
                <button className="btn btn-sm" onClick={() => rewrite(t)}>文を直す</button>
                <button className="btn btn-sm" onClick={() => chat.remove(t.id)}>消す</button>
              </div>
            </>
          ) : (
            <>
              <div className="bubble-head">
                <span className="xs muted">
                  {t.status === "saved" ? "登録しました" : "この内容で登録しますか"}・{t.rows.length} 件・<b className="num">{yen(sum)}</b>
                </span>
                {t.status === "pending" && review > 0 && <span className="badge badge-warn">要確認 {review}</span>}
                {t.status === "saved" && <span className="badge badge-accent">登録済み</span>}
              </div>
              <ul className="chat-rows">
                {t.rows.map((r, i) => {
                  const bad = !(r.store && r.date && effectiveCategory(r));
                  return (
                    <li key={r.uid || i}>
                      <button
                        className={`chat-row${bad && t.status === "pending" ? " review" : ""}`}
                        onClick={() => setEditing(t.status === "saved" ? { kind: "saved", uid: r.uid } : { kind: "draft", turn: t.id, index: i })}
                        title="押すと直せます"
                      >
                        <span className="num faint day">{fmtDay(r.date)}</span>
                        <span className="grow name">{r.store || "（店名なし）"}{r.memo && <span className="faint">・{r.memo}</span>}</span>
                        <CatLabel category={effectiveCategory(r)} slot={slots[effectiveCategory(r)] ?? 0} />
                        <span className={`num amt${amountOf(r) < 0 ? " neg" : ""}`}>{yen(amountOf(r))}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {t.status === "pending" && (
                <div className="bubble-actions">
                  <button className="btn btn-primary btn-sm" onClick={() => void register(t)} disabled={k.busy || !canSave}>
                    {t.rows.length} 件を登録
                  </button>
                  <button className="btn btn-sm" onClick={() => rewrite(t)}>文を直す</button>
                  <button className="btn btn-sm" onClick={() => chat.patch(t.id, { status: "discarded" })}>取り消す</button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  const chatView = (
    <div className="chat">
      <div className="chat-log" ref={logRef} aria-label="入力のやり取り">
        {chat.turns.length === 0 ? (
          <div className="chat-empty">
            <p>下の欄に「店名 金額円」を話すか書いて送ってください。「円」で区切ると何件でもまとめて送れます。</p>
            <p>送ると解析結果がカードで返ってくるので、直してから「登録」します。やり取りはこの端末にだけ残ります。</p>
            <button className="btn btn-sm" onClick={() => send(EXAMPLE)}>例を送る</button>
          </div>
        ) : (
          <div className="chat-tools">
            {confirmClear ? (
              <>
                <span className="xs muted">やり取りをすべて消しますか（登録した取引は消えません。未登録のカードは消えます）</span>
                <button className="btn btn-sm btn-danger" onClick={() => { chat.clear(); setConfirmClear(false); }}>消す</button>
                <button className="btn btn-sm" onClick={() => setConfirmClear(false)}>やめる</button>
              </>
            ) : (
              <button className="btn btn-sm" onClick={() => setConfirmClear(true)}>履歴を消す</button>
            )}
          </div>
        )}
        {chat.turns.map(turnCard)}
      </div>
      <div className="pane chat-composer">
        <textarea
          ref={inputRef}
          value={speech.listening && speech.interim ? `${text} ${speech.interim}` : text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          placeholder={speech.listening ? "聞き取り中…" : wide ? `例: ${EXAMPLE}` : "店名 金額円（話すか書く）"}
          aria-label="入力する文"
          readOnly={speech.listening}
          rows={2}
        />
        <div className="composer-bar">
          {speech.supported && (
            <button
              type="button" className={`icon-btn mic${speech.listening ? " on" : ""}`}
              onClick={speech.listening ? speech.stop : speech.start}
              aria-label={speech.listening ? "音声入力を止める" : "音声入力を始める"} aria-pressed={speech.listening}
            >
              <IconMic size={18} />
            </button>
          )}
          <p className="xs faint grow">{speech.error || (wide ? "Enter で送信・Shift+Enter で改行" : "")}</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => send()} disabled={!text.trim()}>送信</button>
        </div>
      </div>
    </div>
  );

  const recentRows = useMemo(
    () => [...k.rows].sort((a, b) => (b.created_at || "").localeCompare(a.created_at || "")).slice(0, RECENT),
    [k.rows],
  );
  const recentView = (
    <div className="pane">
      <div className="pane-head"><h2>最近入れた取引</h2><span className="xs faint">新しい順・押すと直せます</span></div>
      {recentRows.length === 0 ? (
        <p className="empty">まだありません。</p>
      ) : (
        <table className="table">
          <tbody>
            {recentRows.map((r) => (
              <tr key={r.uid} className="click" onClick={() => setEditing({ kind: "saved", uid: r.uid })}>
                <td className="day">{fmtDay(r.date)}</td>
                <td className="store">
                  <span className="store-name">{r.store || "（店名なし）"}</span>
                  <span className="sub">{effectiveCategory(r)}{r.memo ? `・${r.memo}` : ""}</span>
                </td>
                <td className={`amt${amountOf(r) < 0 ? " neg" : ""}`}>{yen(amountOf(r))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );

  const tabs = (which: "side" | "all") => {
    const list: { id: Tab; label: string; n?: number }[] = [
      ...(which === "all" ? [{ id: "chat" as Tab, label: "チャット", n: pending || undefined }] : []),
      { id: "recent", label: "最近の取引" },
      ...DICT_TAB_NAMES.map((t) => ({ id: t as Tab, label: DICT_TABS[t].label, n: k.dictRows(t).length })),
    ];
    const cur = which === "all" ? tab : sideTab;
    const set = (t: Tab) => (which === "all" ? setTab(t) : setSideTab(t as Exclude<Tab, "chat">));
    return (
      <div className="subtabs" role="tablist" aria-label="入力の画面">
        {list.map((t) => (
          <button key={t.id} role="tab" className="chip" aria-pressed={cur === t.id} onClick={() => set(t.id)}>
            {t.label}{t.n !== undefined && <span className="num faint">{t.n}</span>}
          </button>
        ))}
      </div>
    );
  };
  const sideContent = (t: Exclude<Tab, "chat">) => (t === "recent" ? recentView : <DictView key={t} k={k} tab={t} categories={categories} />);

  // 編集中の行
  const draftTurn = editing?.kind === "draft" ? chat.turns.find((t) => t.id === editing.turn) : undefined;
  const editRow = editing?.kind === "draft" ? draftTurn?.rows[editing.index] ?? null : editing ? k.rows.find((r) => r.uid === editing.uid) ?? null : null;

  return (
    <section className="view">
      {wide ? (
        <div className="input-layout" style={{ "--cw": `${chatW}px` } as CSSProperties}>
          <div className="pane chat-pane" aria-label="チャット">{chatView}</div>
          <Splitter label="チャットの幅" width={chatW} limits={CHAT_W} dir={1} onChange={setChatW} />
          <div className="stack side-tabs">
            {tabs("side")}
            {sideContent(sideTab)}
          </div>
        </div>
      ) : (
        <>
          <div className="sticky-bar plain" ref={barRef}>{tabs("all")}</div>
          {tab === "chat" ? chatView : sideContent(tab)}
        </>
      )}

      {editing && editRow && (
        <TxEditor
          key={editRow.uid}
          row={editRow}
          book=""
          categories={categories}
          lex={lex}
          busy={k.busy}
          onClose={() => setEditing(null)}
          onSave={async (row) => {
            if (editing.kind === "draft" && draftTurn) {
              chat.patch(draftTurn.id, { rows: draftTurn.rows.map((r, i) => (i === editing.index ? row : r)) });
              setEditing(null);
              return true;
            } else if (await k.update(row)) {
              // チャットの登録済みカードにも反映する
              const turn = chat.turns.find((t) => t.rows.some((r) => r.uid === row.uid));
              if (turn) chat.patch(turn.id, { rows: turn.rows.map((r) => (r.uid === row.uid ? row : r)) });
              setEditing(null);
              return true;
            }
            return false;
          }}
          onLearn={async (items: Learn[], row: TxRow) => {
            if (!(await k.learn(items))) return;
            // 未登録のカードで同じ原文の行にも、覚えた店名を当てる
            const alias = items.find((x) => x.tab === "aliases");
            if (!alias) return;
            chat.mapPendingRows((r) => (r.uid !== row.uid && (r.store_raw || r.store) === alias.key
              ? { ...r, store: row.store, category: row.category, category_override: r.category_override || row.category_override, tags: r.tags || row.tags }
              : r));
          }}
          onDelete={async (uid) => {
            if (editing.kind === "draft" && draftTurn) {
              chat.patch(draftTurn.id, { rows: draftTurn.rows.filter((_, i) => i !== editing.index) });
              setEditing(null);
            } else if (await k.remove(uid)) {
              const turn = chat.turns.find((t) => t.rows.some((r) => r.uid === uid));
              if (turn) chat.patch(turn.id, { rows: turn.rows.filter((r) => r.uid !== uid) });
              setEditing(null);
            }
          }}
        />
      )}
    </section>
  );
}
