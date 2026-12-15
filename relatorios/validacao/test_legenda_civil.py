"""Verificar o conteúdo enviado à impressão pelos dois geradores municipais."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class DailyRenderTest(unittest.TestCase):
    def test_published_days(self):
        days = json.loads((ROOT / 'validacao/indicadores.json').read_text())['days']
        with tempfile.TemporaryDirectory() as directory:
            for day in days:
                with self.subTest(date=day['date']):
                    date = day['date']
                    script = 'pdf_inicial.mjs' if date < '2026-12-10' else 'pdf_afluencia.mjs'
                    target = Path(directory) / 'print.html'
                    subprocess.run(['node', ROOT / script, date, target, '--html'], check=True)
                    html = target.read_text()
                    self.assertIn('A ocupação inclui visitantes, comerciantes e equipas.', html)
                    if day['civil']['visits'] is None:
                        self.assertNotIn('Equivalentes', html)
                        self.assertIn('Planta Smart Homes', html)
                    else:
                        self.assertIn(f"Entradas verificadas: {day['civil']['visits']}", html)
                    if date == '2026-12-10':
                        self.assertIn('12:56, antes da abertura', html)
                        self.assertIn('166 pessoas · 17:17', html)
