import fs from 'node:fs';
import * as R from '/workspace/verif_palmela_17dez/repo3/supabase/functions/palmela/v15_completo/relatorio_v15.js';
import J from '/workspace/verif_palmela_17dez/repo3/supabase/functions/palmela/v15_completo/dados_v15.js';
const out = '/tmp/v15html'; fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(out + '/ext.html', R.consolidado(J, false)); fs.writeFileSync(out + '/int.html', R.consolidado(J, true));
for (let d = 5; d <= 17; d++) fs.writeFileSync(`${out}/d${d}.html`, R.diario(J, d));
console.log('catalogo', R.catalogo(J).relatorios.length, 'total', R.catalogo(J).total_presencas);
