#!/usr/bin/env python3
"""ダミーの取引 CSV を作る（開発・Claude セッション・取り込み機能のテスト用）。

実データは使わない。店名・金額はすべて架空。列は app/lib/transactions.ts の
TRANSACTIONS_COLUMNS と同じ順にする。

使い方:
    python3 scripts/gen_dummy.py --months 12 --seed 1 > dummy_transactions.csv
"""
import argparse
import csv
import random
import sys
from datetime import date, datetime, timedelta, timezone

COLUMNS = [
    "uid", "date", "month", "book", "amount", "store", "store_raw", "memo",
    "category", "category_override", "source", "transcribed_at", "created_at", "updated_at",
]

# 架空の店名 → (費目, 金額の下限, 上限)
STORES = {
    "さくらスーパー": ("食料品", 800, 6000),
    "みどり青果": ("食料品", 300, 2500),
    "ひまわりベーカリー": ("食料品", 300, 1500),
    "コンビニあおば": ("コンビニ", 150, 1200),
    "カフェこもれび": ("外食", 400, 1500),
    "らーめん一番星": ("外食", 800, 2500),
    "つばめドラッグ": ("日用品", 300, 4000),
    "ほしぞら電力": ("水道光熱", 4000, 12000),
    "はなまる歯科": ("医療", 1000, 5000),
    "そよかぜ書店": ("", 500, 3000),  # 未分類の例
}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--months", type=int, default=12)
    ap.add_argument("--per-month", type=int, default=25)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--end", default=date.today().strftime("%Y-%m"), help="最終月 YYYY-MM")
    args = ap.parse_args()

    rng = random.Random(args.seed)
    ey, em = map(int, args.end.split("-"))
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    w = csv.writer(sys.stdout, lineterminator="\n")
    w.writerow(COLUMNS)

    n = 0
    for k in range(args.months - 1, -1, -1):
        y, m = ey, em - k
        while m < 1:
            y, m = y - 1, m + 12
        first = date(y, m, 1)
        days = ((first.replace(day=28) + timedelta(days=4)).replace(day=1) - first).days
        for _ in range(args.per_month):
            store = rng.choice(list(STORES))
            cat, lo, hi = STORES[store]
            d = first + timedelta(days=rng.randrange(days))
            # ときどき前月末のレシートを今月に入れる（計上月は今月のまま）
            if rng.random() < 0.05:
                d = first - timedelta(days=rng.randrange(1, 6))
            n += 1
            w.writerow([
                f"dummy-{n:05d}", d.isoformat(), f"{y:04d}-{m:02d}", "",
                rng.randrange(lo, hi + 1, 10), store, "", "",
                cat, "", "csv", "", now, now,
            ])


if __name__ == "__main__":
    main()
