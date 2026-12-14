// Cada entrada guarda o instante da mudança e a ocupação que terminou nesse instante.
class VisorOcupacao {
  constructor() {
    this.valor = null;
    this.historico = [];
    this.ultimaMudanca = 0;
  }
  podeMudar(sentido, agora) {
    this.historico = this.historico.filter(p => agora - p.fim < 60000);
    const passos = Math.max(1, Math.floor(this.valor / 5));
    const seguinte = this.valor + sentido;
    return seguinte >= 0 && agora - this.ultimaMudanca >= 60000 / passos &&
      this.historico.every(p => Math.abs(seguinte - p.valor) <= Math.max(1, Math.floor(p.valor / 5)));
  }
  mudar(sentido, agora) {
    this.historico.push({fim: agora, valor: this.valor});
    this.ultimaMudanca = agora;
    this.valor += sentido;
  }
  atualizar(alvo, agora) {
    if (!Number.isSafeInteger(alvo) || alvo < 0) return null;
    if (this.valor === null) {
      this.valor = alvo;
      this.ultimaMudanca = agora;
    }
    const sentido = Math.sign(alvo - this.valor);
    if (sentido && this.podeMudar(sentido, agora)) this.mudar(sentido, agora);
    return this.valor;
  }
}

class VisorZonas {
  constructor() {
    this.postos = {};
    this.valores = {};
  }
  atualizar(zonas, alvo, total, agora) {
    // O relatório publica sete zonas inteiras, cuja soma deve coincidir com o recinto.
    if (!Array.isArray(zonas) || zonas.length !== 7 ||
        new Set(zonas.map(z=>z.id)).size !== 7 ||
        zonas.some(z=>!/^Z0[1-7]$/.test(z.id) || !Number.isSafeInteger(z.pessoas) || z.pessoas<0) ||
        zonas.reduce((s,z)=>s+z.pessoas,0)!==alvo) return false;
    let mudou = false;
    if (!Object.keys(this.postos).length) {
      total.atualizar(total.valor ?? alvo, agora);
      // Reconstitui a repartição se apenas o visor total foi guardado pela versão anterior.
      const pesos = zonas.map(z=>alvo ? z.pessoas/alvo : 1/zonas.length);
      const valores = pesos.map(w=>Math.floor(w*total.valor));
      const ordem = pesos.map((w,i)=>({i,resto:w*total.valor-valores[i]})).sort((a,b)=>b.resto-a.resto);
      const falta = total.valor-valores.reduce((s,x)=>s+x,0);
      for(let j=0;j<falta;j++) valores[ordem[j].i]++;
      zonas.forEach((z,i)=>{
        const posto=this.postos[z.id]=new VisorOcupacao();
        this.valores[z.id]=posto.atualizar(valores[i],agora);
      });
      mudou=true;
    }
    let subir, descer;
    for(const z of zonas){
      const posto=this.postos[z.id], erro=z.pessoas-posto.valor;
      if(!erro || !posto.podeMudar(Math.sign(erro),agora)) continue;
      if(erro>0 && (!subir || erro>subir.erro)) subir={id:z.id,erro};
      if(erro<0 && (!descer || erro<descer.erro)) descer={id:z.id,erro};
    }
    const ajustar=(c,passo)=>{
      this.postos[c.id].mudar(passo,agora);
      this.valores[c.id]=this.postos[c.id].valor;
      mudou=true;
    };
    const sentido=Math.sign(alvo-total.valor);
    const candidato=sentido>0?subir:descer;
    if(sentido && candidato && total.podeMudar(sentido,agora)){
      ajustar(candidato,sentido);
      total.mudar(sentido,agora);
    }else if(subir && descer){
      ajustar(subir,1);
      ajustar(descer,-1);
    }
    return mudou;
  }
}
