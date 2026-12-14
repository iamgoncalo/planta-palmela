// Cada entrada guarda o instante da mudança e a ocupação que terminou nesse instante.
class VisorOcupacao {
  constructor() {
    this.valor = null;
    this.historico = [];
    this.ultimaMudanca = 0;
  }
  atualizar(alvo, agora) {
    if (!Number.isSafeInteger(alvo) || alvo < 0) return null;
    if (this.valor === null) {
      this.valor = alvo;
      this.ultimaMudanca = agora;
      return alvo;
    }
    this.historico = this.historico.filter(p => agora - p.fim < 60000);
    const sentido = Math.sign(alvo - this.valor);
    if (!sentido) return this.valor;

    // Distribui os passos pelo minuto mesmo quando chegam várias leituras em atraso.
    const passos = Math.max(1, Math.floor(this.valor / 5));
    if (agora - this.ultimaMudanca < 60000 / passos) return this.valor;
    const seguinte = this.valor + sentido;
    for (const p of this.historico) {
      if (Math.abs(seguinte - p.valor) > Math.max(1, Math.floor(p.valor / 5))) return this.valor;
    }
    this.historico.push({fim: agora, valor: this.valor});
    this.ultimaMudanca = agora;
    this.valor = seguinte;
    return seguinte;
  }
}
