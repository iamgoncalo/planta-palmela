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
                    first = html.split('</section>', 1)[0]
                    self.assertIn('Afluência do dia', first)
                    self.assertIn('presenças aproximadas', first)
                    self.assertIn('equipas e possíveis regressos', first)
                    self.assertIn('Planta Smart Homes', first)
                    self.assertNotIn('Equivalentes', first)
                    if date == '2026-12-10':
                        source = json.loads((ROOT/'dados'/('serie_'+date+'.json')).read_text())
                        peak = max(source['minutos'],key=lambda row:row[1])
                        self.assertEqual(peak[:2],['17:17',69])
                        self.assertIn(peak[0], first)
