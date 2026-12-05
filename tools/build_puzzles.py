"""Build MateLab's puzzle set from the Lichess puzzle database (CC0).

Usage:  python -I tools/build_puzzles.py <lichess_db_puzzle.csv.zst> <output dir>

Keeps well-tested, popular puzzles and samples up to PER_BUCKET of them from each
100-point rating band, written as one small JSON file per band, plus an index.
Needs Python 3.14+ (for the built-in zstd module).
"""
import csv
import json
import random
import sys
from collections import Counter
from compression import zstd
from pathlib import Path

PER_BUCKET = 2000
MIN_RATING, MAX_RATING = 400, 2900
random.seed(7)


def bucket_of(rating: int) -> int:
    return max(MIN_RATING, min(MAX_RATING - 100, rating // 100 * 100))


def main(src: str, out_dir: str) -> None:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    buckets: dict[int, list] = {}
    seen: Counter = Counter()
    total = kept = 0

    with zstd.open(src, "rt", encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            total += 1
            try:
                rating = int(row["Rating"])
                if int(row["RatingDeviation"]) > 90 or int(row["Popularity"]) < 80 or int(row["NbPlays"]) < 200:
                    continue
            except ValueError:
                continue
            if not MIN_RATING <= rating < MAX_RATING:
                continue
            kept += 1
            b = bucket_of(rating)
            item = [row["PuzzleId"], row["FEN"], row["Moves"], rating, row["Themes"]]
            # Reservoir sampling keeps a uniform random sample per band in one pass.
            seen[b] += 1
            lst = buckets.setdefault(b, [])
            if len(lst) < PER_BUCKET:
                lst.append(item)
            else:
                j = random.randrange(seen[b])
                if j < PER_BUCKET:
                    lst[j] = item

    themes: Counter = Counter()
    index = []
    for b in sorted(buckets):
        items = buckets[b]
        for it in items:
            themes.update(it[4].split())
        (out / f"r{b}.json").write_text(json.dumps(items, separators=(",", ":")), encoding="utf-8")
        index.append({"bucket": b, "count": len(items)})
    (out / "index.json").write_text(
        json.dumps({"buckets": index, "themes": dict(themes.most_common())}, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"read {total:,} puzzles, {kept:,} passed filters, wrote {sum(len(v) for v in buckets.values()):,} in {len(buckets)} bands")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
