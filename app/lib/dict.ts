// 辞書の型と合成（純粋ロジック。HTTP・React は持ち込まない）。
// 解決順: 各自の辞書（利用者のシート）→ 共有の既定辞書（このリポジトリ・公開）。

export type LedgerInfo = {
  id: string;
  name: string;
  voice_book: string;
  inherit_shared: boolean;
};

// 1つの辞書セット（店名→費目 / 店名→既定のタグ / 聞き取った名前→店名 / キーワード規則）
export type DictSet = {
  stores: Record<string, string>;
  tags: Record<string, string[]>;
  aliases: Record<string, string>;
  rules: [string, string][];
};

export type VoiceConfig = {
  record_delimiter: string;
  default_year?: number | null;
  default_month?: number | null;
};

// 解析に渡す辞書一式
export type Dict = {
  ledgers: LedgerInfo[];
  default_ledger: string;
  voice: VoiceConfig;
  shared: DictSet; // 共有の既定辞書
  byLedger: Record<string, Partial<DictSet>>; // 各自の辞書（家計簿別）
};

export const EMPTY_DICT_SET: DictSet = { stores: {}, tags: {}, aliases: {}, rules: [] };

// 既定辞書に各自の辞書を重ねる。user が無ければ既定辞書のみ。
// user.shared は「各自の共有分」として既定辞書より優先させる。
export function mergeDict(base: Dict, user?: Partial<Dict>): Dict {
  if (!user) return base;
  const us = user.shared ?? EMPTY_DICT_SET;
  return {
    ledgers: user.ledgers?.length ? user.ledgers : base.ledgers,
    default_ledger: user.default_ledger || base.default_ledger,
    voice: { ...base.voice, ...(user.voice ?? {}) },
    shared: {
      stores: { ...base.shared.stores, ...us.stores },
      tags: { ...(base.shared.tags ?? {}), ...(us.tags ?? {}) },
      aliases: { ...base.shared.aliases, ...us.aliases },
      rules: [...(us.rules ?? []), ...base.shared.rules],
    },
    byLedger: { ...base.byLedger, ...(user.byLedger ?? {}) },
  };
}
