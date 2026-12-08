"use client";

// スマホでの追加・編集シート（下から出る）。中身は TxForm。
import { useEffect } from "react";
import { createPortal } from "react-dom";
import TxForm, { type TxFormProps } from "@/app/_components/TxForm";
import { IconX } from "@/app/_components/Icons";

export default function TxEditor(props: Omit<TxFormProps, "onCancel"> & { onClose: () => void }) {
  const { onClose, row } = props;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  // 画面の切り替え（transform）の内側だと fixed がずれるので body 直下に出す
  return createPortal(
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="editor-title">
        <div className="pane-head">
          <h2 id="editor-title">{row === null ? "取引を追加" : "取引を編集"}</h2>
          <button className="icon-btn plain" onClick={onClose} aria-label="閉じる"><IconX size={18} /></button>
        </div>
        <TxForm {...props} autoFocus onCancel={onClose} />
      </div>
    </div>,
    document.body,
  );
}
