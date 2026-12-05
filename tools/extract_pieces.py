"""Extract the cburnett piece SVGs (by Colin M.L. Burnett; GPLv2+/BSD/GFDL) that chessground
ships base64-encoded in its CSS, into public/pieces/cburnett/{wK,bQ,...}.svg.

Usage:  python -I tools/extract_pieces.py node_modules/chessground/assets/chessground.cburnett.css public/pieces/cburnett
"""
import base64
import re
import sys
from pathlib import Path

ROLE = {"pawn": "P", "knight": "N", "bishop": "B", "rook": "R", "queen": "Q", "king": "K"}
COLOR = {"white": "w", "black": "b"}

css = Path(sys.argv[1]).read_text(encoding="utf-8")
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
pattern = re.compile(r"piece\.(\w+)\.(white|black)\s*\{\s*background-image:\s*url\(['\"]?data:image/svg\+xml;base64,([A-Za-z0-9+/=]+)")
count = 0
for role, color, data in pattern.findall(css):
    if role in ROLE:
        (out / f"{COLOR[color]}{ROLE[role]}.svg").write_bytes(base64.b64decode(data))
        count += 1
print(f"wrote {count} pieces")
