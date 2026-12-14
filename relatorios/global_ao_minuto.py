"""Publica o corte efetivo do PDF global e a assinatura dos bytes entregues."""
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import subprocess

root = Path(__file__).resolve().parent
day_file = max((root / "cartao").glob("2026-12-??.json"))
card = json.loads(day_file.read_text())
day = day_file.stem
series = json.loads((root / "dados" / f"serie_{day}.json").read_text())
if card["dia"] != day or series["dia"] != day:
    raise ValueError("A data do cartão diverge da série publicada.")
rows = series["minutos"]
occurrences = Counter(r[0] for r in rows if isinstance(r, list) and r and isinstance(r[0], str))
valid = [r for r in rows if isinstance(r, list) and len(r) == 9
         and isinstance(r[0], str) and re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", r[0])
         and occurrences[r[0]] == 1 and all(type(n) is int and n >= 0 for n in r[1:])
         and r[1] == sum(r[2:])]
last = max((r[0] for r in valid), default=None)
if card["parcial"] and card["ate"] != last:
    raise ValueError("O corte do cartão parcial diverge do último minuto válido.")
pdf = root / "pdf" / "relatorio_completo.pdf"
daily = root / "pdf" / f"relatorio_{day}.pdf"
def pages(path):
    return subprocess.check_output(["pdftotext", "-layout", str(path), "-"]).split(b"\f")[:-1]

full = pages(pdf)
day_pages = pages(daily)
if not day_pages or not any(full[i:i+len(day_pages)] == day_pages for i in range(len(full))):
    raise ValueError("O diário atual não está integralmente presente no global.")
receipt = dict(dia=day, ate=last, parcial=card["parcial"], minutos_validos=len(valid),
               paginas=len(full), sha256=hashlib.sha256(pdf.read_bytes()).hexdigest())
(root / "global_ao_minuto.json").write_text(json.dumps(receipt, indent=2) + "\n")
