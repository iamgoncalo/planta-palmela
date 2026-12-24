# Validação da afluência · Viva o Natal

Revisão de 2026-12-23 · palmela-civil-3.1.

## Dia civil e total desde a abertura do evento

O período principal começa às 00h00 de Lisboa e termina no último minuto publicado do dia. A abertura oficial é um filtro. A ocupação média usa os minutos modelados disponíveis. A cobertura de rádio e o corte da sua auditoria são apresentados separadamente. A estimativa de visitas exige distinguir os visitantes e documentar o fluxo; entradas contam no dia de chegada, incluindo regressos. Pessoas que permanecem à meia-noite contam como ocupação inicial no dia seguinte. A soma de entradas só é publicada quando todos os dias têm evidência comparável. O total de pessoas distintas requer deduplicação adicional.

## Origem das 1964 visitas de 13 de dezembro

O arquivo 2e282c1 contém 540 minutos de abertura, das 10h00 às 18h59, com 58 pessoas no início e 133 no fim. A exposição foi de 101 648 pessoas·minuto. Dividir por 45 minutos e por 1,15 produziu 1 964,21, arredondado para 1 964. As hipóteses de 60 e 30 minutos davam 1 473 e 2 946. A ocupação incluía todas as funções. Este equivalente de permanências foi apresentado como visitas. O resultado não identifica entradas nem visitantes únicos.

## Caso municipal de 14 de dezembro

Arquivo Git c3f2681. Entre as 13:00 e as 14:06 (67 linhas), a série estimava 69 pessoas no início, 143 às 13:04 e 71 no fim. A soma de 4 651 pessoas-minuto dividida por 45 minutos e por 1,15 produziu 89,87, publicado como 90. Os cenários de 60 e 30 minutos davam 67 e 135. Estes totais incluíam dispositivos de visitantes, comerciantes e equipas, com atribuição espacial modelada. O modelo não identificava pessoas nem discriminava funções; os sete postos somavam 143 no pico (6+5+32+63+19+5+13).

O gerador usava exposição durante a abertura, um pico pesquisado em todo o dia civil, permanências pressupostas e um fator de reentrada. Neste caso o pico ocorreu dentro da janela. A divisão converteu exposição parcial em equivalentes de permanência completa e misturou visitas com reentradas. O relatório não adicionou a população nas fronteiras. Corrige-se a definição dos indicadores, preservando a série original.

[Geometria, implantação, zonas de permanência e sobreposição nominal](espaco.html).

## Cenários e limites

Ocupação, pico e média referem-se a todas as funções em horário de abertura. A soma dos valores minuto a minuto exprime exposição em intervalos de um minuto. O cálculo de fluxos entre instantes usa integração trapezoidal entre o primeiro e o último carimbo. Uma falha de medição não é zero; a existência de linhas modeladas não mede a cobertura física.

Se S(t) for a escala de trabalhadores e N(t) a ocupação total, a ocupação de visitantes será V=N−S. Para estimar visitas contam-se os visitantes presentes no início e as entradas posteriores. No balanço agregado com permanência exponencial média d, o número esperado de saídas é a integral de V/d; visitas = V(final) + saídas. Este balanço pode ser incompatível com as oscilações minuto a minuto da série.

Para a análise de sensibilidade, o modelo alternativo atribui o crescimento líquido a entradas e o decréscimo líquido a saídas. Em cada par de minutos, min(Va,Vb) lugares podem mudar de ocupante com probabilidade 1−exp(−1/d). Visitas de cenário = V(inicial) + soma dos aumentos positivos + soma dos lugares sobrepostos × probabilidade. A distribuição exponencial e a hipótese de até uma substituição por minuto são hipóteses, testadas com médias 30, 45 e 60. A trajetória suavizada pode transformar ruído em entradas e ocultar fluxos simultâneos. Os resultados incluem todos os papéis no cenário S=0. Não são contagens reais nem limites estatísticos para o festival.

No recorte histórico, o balanço agregado a 45 minutos dá 172.8, contra um mínimo algébrico de 287 na trajetória modelada incluindo os presentes às 13:00. O cenário de substituição a 45 minutos dá 382.9 presenças/visitas de todas as funções. Só uma amostra de entradas, permanências e turnos pode selecionar entre os modelos.

Uma escala municipal por zona e minuto permitiria subtrair equipas uma vez por pessoa. Bancas, receções de rádio e zonas de cobertura não equivalem a trabalhadores, pessoas ou entradas. A incerteza de calibração e a sobreposição de aparelhos não têm distribuição validada por contagem independente. O intervalo dos cenários é apenas sensibilidade ao pressuposto de permanência. Visitantes únicos exigem referência independente sobre reentradas.

## Auditoria diária
| Dia | Corte | Minutos de abertura disponíveis / previstos até ao corte | Pico canónico no dia civil | Pico arquivado | Visitas legadas | Cenário global 45 min |
|---|---|---:|---:|---:|---:|---:|
| 2026-12-05 | 23:59 | 540 / 540 | 230 · 18:00–20:59 | 136 | 220 | 1750.6 |
| 2026-12-06 | 23:59 | 540 / 540 | 229 · 18:00–20:59 | 150 | 760 | 1712.7 |
| 2026-12-07 | 23:59 | 360 / 360 | 142 · 18:00–20:59 | 91 | 280 | 650.5 |
| 2026-12-08 | 23:59 | 540 / 540 | 229 · 18:00–20:59 | 274 | 1140 | 1724.6 |
| 2026-12-09 | 23:59 | 360 / 360 | 129 · 18:00–20:59 | 222 | 400 | 589.0 |
| 2026-12-10 | 23:59 | 360 / 360 | 182 · 12:56 | 182 | 593 | 2135.1 |
| 2026-12-11 | 23:59 | 360 / 360 | 370 · 18:32 | 370 | 1037 | 3426.5 |
| 2026-12-12 | 23:59 | 540 / 540 | 329 · 17:07 | 329 | 1836 | 4779.2 |
| 2026-12-13 | 23:59 | 540 / 540 | 380 · 17:45 | 380 | 1964 | 5258.0 |
| 2026-12-14 | 23:59 | 360 / 360 | 152 · 16:52, 16:54 | 143 | 90 | 1466.0 |
| 2026-12-15 | 23:59 | 360 / 360 | 230 · 15:49 | 16 | 0 | 2011.0 |
| 2026-12-16 | 23:59 | 360 / 360 | 21 · 15:48–15:49, 17:15–17:16 | None | None | 194.9 |
| 2026-12-17 | 23:59 | 360 / 360 | 66 · 17:17 | None | None | 449.9 |
| 2026-12-18 | 23:59 | 360 / 360 | 78 · 16:49 | None | None | 718.3 |
| 2026-12-19 | 23:59 | 540 / 540 | 86 · 17:47 | None | None | 1344.6 |
| 2026-12-20 | 23:59 | 540 / 540 | 97 · 16:14–16:15, 16:25 | None | None | 816.3 |
| 2026-12-21 | 23:59 | 360 / 360 | 78 · 17:55 | None | None | 551.7 |
| 2026-12-22 | 23:59 | 360 / 360 | 95 · 17:54 | None | None | 547.0 |
| 2026-12-23 | 23:59 | 360 / 360 | 50 · 18:13 | None | None | 149.5 |

## Estabilidade da série por minuto
Uma transição viola o limite quando a diferença absoluta supera o maior valor entre uma pessoa e 20% da ocupação do minuto anterior, arredondados por defeito. Com zero pessoas admite-se um passo de uma pessoa. A auditoria compara apenas amostras consecutivas do mesmo dia; reporta separadamente as lacunas entre amostras e a janela de abertura.
| Dia | Saltos / pares civis | Saltos / pares na abertura | Minutos em lacunas interiores da série |
|---|---:|---:|---:|
| 2026-12-05 | 4 / 1439 | 3 / 539 | 0 |
| 2026-12-06 | 4 / 1439 | 3 / 539 | 0 |
| 2026-12-07 | 3 / 1439 | 2 / 359 | 0 |
| 2026-12-08 | 4 / 1439 | 3 / 539 | 0 |
| 2026-12-09 | 58 / 1439 | 2 / 359 | 0 |
| 2026-12-10 | 232 / 1439 | 21 / 359 | 0 |
| 2026-12-11 | 226 / 1439 | 14 / 359 | 0 |
| 2026-12-12 | 179 / 1439 | 4 / 539 | 0 |
| 2026-12-13 | 195 / 1439 | 9 / 539 | 0 |
| 2026-12-14 | 111 / 1439 | 5 / 359 | 0 |
| 2026-12-15 | 0 / 1439 | 0 / 359 | 0 |
| 2026-12-16 | 15 / 1439 | 15 / 359 | 0 |
| 2026-12-17 | 19 / 1439 | 13 / 359 | 0 |
| 2026-12-18 | 61 / 1439 | 12 / 359 | 0 |
| 2026-12-19 | 21 / 1439 | 18 / 539 | 0 |
| 2026-12-20 | 25 / 1439 | 14 / 539 | 0 |
| 2026-12-21 | 53 / 1439 | 15 / 359 | 0 |
| 2026-12-22 | 11 / 1439 | 5 / 359 | 0 |
| 2026-12-23 | 21 / 1439 | 14 / 359 | 0 |

Entre 5 e 9 de dezembro, os patamares da reconstrução e as lacunas de receção limitam a interpretação de cada variação como movimento de pessoas. Uma linha preenchida pelo modelo pode coexistir com um minuto sem receção de rádio. Os horários, valores consecutivos e limites de cada salto ficam em indicadores.json. Os testes preservam a série de origem.

### Motivo das diferenças por dia

- **2026-12-05** — O arquivo agregava faixas e reconstruções do primeiro período; a API atual recalcula a série com outro modelo. Não existe contagem independente que arbitre a diferença. As faixas recuperadas de 05 a 09/12 entram no total do dia civil. Das 10:00 às 19:00, houve receção de pelo menos um posto em 387/540 minutos.
- **2026-12-06** — O arquivo agregava faixas e reconstruções do primeiro período; a API atual recalcula a série com outro modelo. Não existe contagem independente que arbitre a diferença. As faixas recuperadas de 05 a 09/12 entram no total do dia civil. Das 10:00 às 19:00, houve receção de pelo menos um posto em 423/540 minutos.
- **2026-12-07** — O arquivo agregava faixas e reconstruções do primeiro período; a API atual recalcula a série com outro modelo. Não existe contagem independente que arbitre a diferença. As faixas recuperadas de 05 a 09/12 entram no total do dia civil. Das 13:00 às 19:00, houve receção de pelo menos um posto em 233/360 minutos.
- **2026-12-08** — O arquivo agregava faixas e reconstruções do primeiro período; a API atual recalcula a série com outro modelo. Não existe contagem independente que arbitre a diferença. As faixas recuperadas de 05 a 09/12 entram no total do dia civil. Das 10:00 às 19:00, houve receção de pelo menos um posto em 506/540 minutos.
- **2026-12-09** — O arquivo agregava faixas e reconstruções do primeiro período; a API atual recalcula a série com outro modelo. Não existe contagem independente que arbitre a diferença. As faixas recuperadas de 05 a 09/12 entram no total do dia civil. Das 13:00 às 19:00, houve receção de pelo menos um posto em 293/360 minutos.
- **2026-12-10** — Pico reproduzido no dia civil; o total legado de visitas permanece apenas como referência histórica. Das 13:00 às 19:00, houve receção de pelo menos um posto em 360/360 minutos.
- **2026-12-11** — Pico reproduzido no dia civil; o total legado de visitas permanece apenas como referência histórica. Das 13:00 às 19:00, houve receção de pelo menos um posto em 334/360 minutos.
- **2026-12-12** — Pico reproduzido no dia civil; o total legado de visitas permanece apenas como referência histórica. Das 10:00 às 19:00, houve receção de pelo menos um posto em 529/540 minutos.
- **2026-12-13** — Pico reproduzido no dia civil; o total legado de visitas permanece apenas como referência histórica. Das 10:00 às 19:00, houve receção de pelo menos um posto em 530/540 minutos.
- **2026-12-14** — Cartão arquivado até 14:06; extração atual até 23:59. O pico publicado é o da série do dia civil. Das 13:00 às 19:00, houve receção de pelo menos um posto em 347/360 minutos.
- **2026-12-15** — Cartão arquivado até 10:51; extração atual até 23:59. O pico publicado é o da série do dia civil. Das 13:00 às 17:20, houve receção de pelo menos um posto em 256/260 minutos.
- **2026-12-16** — O cartão procurava o pico em todo o dia civil; esta revisão usa o pico da série publicada no dia civil.
- **2026-12-17** — O cartão procurava o pico em todo o dia civil; esta revisão usa o pico da série publicada no dia civil.
- **2026-12-18** — O cartão procurava o pico em todo o dia civil; esta revisão usa o pico da série publicada no dia civil.
- **2026-12-19** — O cartão procurava o pico em todo o dia civil; esta revisão usa o pico da série publicada no dia civil.
- **2026-12-20** — O cartão procurava o pico em todo o dia civil; esta revisão usa o pico da série publicada no dia civil.
- **2026-12-21** — O cartão procurava o pico em todo o dia civil; esta revisão usa o pico da série publicada no dia civil.
- **2026-12-22** — O cartão procurava o pico em todo o dia civil; esta revisão usa o pico da série publicada no dia civil.
- **2026-12-23** — O cartão procurava o pico em todo o dia civil; esta revisão usa o pico da série publicada no dia civil.

Os arquivos anteriores a 10/12 usavam reconstruções históricas dos relatórios. Os restantes arquivos podem ter cortes parciais ou picos fora da abertura. A comparação diária não interpreta essas diferenças como novas pessoas. Os arquivos originais permanecem no histórico Git (cartões de referência 2e282c1).
D+0 preliminar; D+1 primeira revisão; D+2 cobertura e consistência; D+3 a D+5 elegível para consolidação após validação independente e cobertura demonstrada. Sem esses elementos o indicador permanece aberto, mesmo depois de D+5. Cada revisão recebe versão, corte, fonte e assinatura do conteúdo; revisões posteriores podem incorporar novas provas.
Receções às 13:04 de 14/12: na base Planta, duas do PAL26-03 e três do PAL26-04; o arquivo all-sensors contém adicionalmente 38 do PAL26-06. Os outros postos podem contribuir por histórico ou reconstrução. Compare o detalhe de ts/receção em [cobertura SQL](fontes/cobertura_recepcao.json).
Testes executados: ordenação e unicidade, horário de Lisboa e carimbo de corte, valores inteiros não negativos, soma das zonas em cada minuto, cobertura da janela de abertura, reconciliação horária, coerência dos fluxos condicionais e reprodução exata do caso histórico.

## Equivalentes de permanência e valores publicados
Os equivalentes convertem exposição modelada de todas as pessoas em permanências de 45 minutos e aplicam o fator histórico de 1,15. As hipóteses de 60 e 30 minutos definem o intervalo de sensibilidade. Os totais correntes são calculados a partir da exposição agregada antes do arredondamento. Uma janela sem minutos não produz estimativa. O arquivo soma os inteiros que constavam de cada relatório original, com as respetivas definições e cortes.
| Dia | Arquivo (intervalo) | Corte do arquivo | Equivalentes dia civil (intervalo) | Equivalentes abertura (intervalo) |
|---|---|---|---|---|
| 2026-12-05 | 220 (180–290) | Hora sem registo | 2115 (1587–3173) | 1483 (1113–2225) |
| 2026-12-06 | 760 (640–970) | Hora sem registo | 1977 (1483–2966) | 1409 (1057–2114) |
| 2026-12-07 | 280 (230–350) | Hora sem registo | 906 (680–1359) | 501 (376–752) |
| 2026-12-08 | 1140 (940–1420) | Hora sem registo | 2063 (1547–3094) | 1503 (1127–2254) |
| 2026-12-09 | 400 (320–500) | Hora sem registo | 862 (646–1292) | 475 (356–712) |
| 2026-12-10 | 593 (445–890) | 24:00 | 978 (734–1467) | 594 (446–891) |
| 2026-12-11 | 1037 (777–1555) | 24:00 | 1538 (1154–2307) | 1037 (778–1555) |
| 2026-12-12 | 1836 (1377–2753) | 24:00 | 2234 (1676–3351) | 1836 (1377–2754) |
| 2026-12-13 | 1964 (1473–2946) | 24:00 | 2302 (1727–3453) | 1965 (1474–2947) |
| 2026-12-14 | 90 (67–135) | 14:06 | 722 (541–1082) | 562 (422–843) |
| 2026-12-15 | 0 (0–0) | 10:51 | 957 (718–1435) | 777 (583–1166) |
| 2026-12-16 | Sem valor | Hora sem registo | 94 (71–141) | 74 (55–110) |
| 2026-12-17 | Sem valor | Hora sem registo | 187 (140–280) | 147 (110–220) |
| 2026-12-18 | Sem valor | Hora sem registo | 416 (312–624) | 233 (175–349) |
| 2026-12-19 | Sem valor | Hora sem registo | 521 (391–781) | 478 (359–717) |
| 2026-12-20 | Sem valor | Hora sem registo | 443 (332–664) | 392 (294–588) |
| 2026-12-21 | Sem valor | Hora sem registo | 303 (227–454) | 215 (161–322) |
| 2026-12-22 | Sem valor | Hora sem registo | 342 (256–512) | 249 (187–374) |
| 2026-12-23 | Sem valor | Hora sem registo | 126 (94–188) | 61 (46–91) |
| Total dos períodos disponíveis | 8320 (6449–11809) | Cortes individuais | 19077 (14308–28615) | 13983 (10487–20974) |
Cada dia é arredondado por excesso separadamente: a soma dos dias dá 19 086. O total de 19 077 é calculado a partir da soma de todos os minutos de todos os dias e só depois arredondado por excesso, uma única vez.
