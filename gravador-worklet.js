/**
 * Escriba IA — captura em PCM (AudioWorklet). Entrada 0 = microfone; entrada 1 = a aba da reunião.
 * Os blocos vão direto para o worker por uma porta própria: a página pode ficar ocupada sem perder som.
 */
class EscribaCaptura extends AudioWorkletProcessor {
  constructor(op) {
    super();
    this.dois = !!(op && op.processorOptions && op.processorOptions.dois);
    this.tam = 4800; this.n = 0; this.a = new Float32Array(this.tam); this.b = this.dois ? new Float32Array(this.tam) : null;
    this.vai = null; this.ativo = true;
    this.port.onmessage = (e) => { if (e.data.porta) this.vai = e.data.porta; if (e.data.parar) { this.manda(true); this.ativo = false; } };
  }
  manda(fim) {
    if (!this.vai || (!this.n && !fim)) return;
    const a = this.a.slice(0, this.n), b = this.b ? this.b.slice(0, this.n) : null;
    this.vai.postMessage({ a: a, b: b, fim: !!fim }, b ? [a.buffer, b.buffer] : [a.buffer]);
    this.n = 0;
  }
  mono(ent, i) { if (!ent || !ent.length) return 0; let s = 0; for (let c = 0; c < ent.length; c++) s += ent[c][i] || 0; return s / ent.length; }
  process(ent, sai) {
    if (!this.ativo) return false;
    const q = (sai[0] && sai[0][0] && sai[0][0].length) || 128;
    for (let i = 0; i < q; i++) {
      this.a[this.n] = this.mono(ent[0], i); if (this.b) this.b[this.n] = this.mono(ent[1], i);
      if (++this.n === this.tam) this.manda(false);
    }
    return true;
  }
}
registerProcessor('escriba-captura', EscribaCaptura);
