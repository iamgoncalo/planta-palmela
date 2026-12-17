# Proposta v12 (17/12/2026, hora de Lisboa) — NÃO aplicada aos nós nem à produção

## 1. Cobertura até 100 %
TOTAL(t) = Σ leituras ativas ÷ Σ pesos ativos ÷ cobertura(t).
cobertura(t) = união, dentro dos polígonos do Largo, dos círculos dos sensores ATIVOS no minuto t, com o raio efetivo de cada um (a partir do thr_dbm aplicado).
Por defeito cobertura = 0,84 (raios ~30 m, medidos na v7) enquanto os raios não forem verificados no terreno. Parâmetro editável (manual > auto > defeito).
Com os raios configurados (5 m; 05 = 4 m; 07 = 22,5 m) a cobertura é 0,208 de 10 a 17/12 (constante: os 7 ativos).

## 2. thr_dbm adaptativo por sensor (proposta)
- Limites: −92 a −60 dBm.
- No máximo 1 passo de 3 dB por hora.
- Sinal de comportamento: razão entre a leitura do sensor e a mediana dos vizinhos na mesma hora; se o sensor lê sistematicamente muito abaixo/acima e a causa é alcance, propor ±3 dB. [CONFIRMAR: regra de decisão a validar com contagens manuais.]
- Prioridade: manual > auto > defeito.
- Cada alteração gera uma linha em config_history (quem, quando, antes, depois).
- Envio aos nós só pelo mecanismo existente (festival_sensor_config → GET /config, lido a cada 60 s) e só depois de OK do Gonçalo. Os nós 02 e 06 (fw antigo, cfg_applied 0) não aplicariam.

## 3. Anti-oscilação
Por minuto: y(t) = ema_alpha·x(t) + (1 − ema_alpha)·y(t−1), depois limitado a y(t−1)·(1 ± max_step_pct_per_min).
Valores por defeito do código: ema_alpha 0,3 e max_step_pct_per_min 5 % (index.ts, resolveConfig). Valores atuais na BD: [CONFIRMAR].
Resultado 10–17/12: total com saltos minuto a minuto > 20 %: 101 → 0 (máx 5 %). Por sensor: 0 saltos > 20 % depois do filtro.
Hora a hora continua a haver variações > 20 % (19 de 46 transições): são subidas e descidas reais de abertura/fecho e picos, não oscilação do sensor; não se devem cortar.
