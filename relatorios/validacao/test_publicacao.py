import unittest
from verificar_publicacao import FORBIDDEN, opening_headline

class Publicacao(unittest.TestCase):
    def test_janela_sem_dados(self):
        self.assertEqual(opening_headline([]), (None, None, None, None))

    def test_zero_na_serie(self):
        self.assertEqual(opening_headline([['13:00', 0]]), (0, 0, '13:00', 0))

    def test_arredondar_depois_de_somar(self):
        self.assertEqual(opening_headline([['13:00',25], ['13:01',26]]), (1,26,'13:01',26))
        self.assertEqual(opening_headline([['13:00',52]]), (2,52,'13:00',52))

    def test_vocabulario(self):
        for word in ('ESTIMATIVA', 'estimados', 'Estimação', '31 %', 'último minuto civil'):
            self.assertRegex(word, FORBIDDEN)
