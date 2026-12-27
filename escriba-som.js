/**
 * Escriba IA — o som, sem DOM (roda na página, no worker e no Node).
 *
 * Tudo vira UMA fita: MP3 mono de 16 kHz a 32 kbps constantes. Nessa taxa todo quadro tem
 * exatamente 144 bytes e 36 ms, e o LAME não usa reservatório de bits. Por isso o tempo é a
 * posição no arquivo: cortar, juntar, tocar a partir de um segundo e recuperar uma gravação
 * interrompida são só recortes de bytes, sem decodificar nada.
 */
(function (raiz, fabrica) {
  var m = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = m; else raiz.EscribaSom = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FS = 16000, AMOSTRAS = 576, BYTES = 144, SEG = AMOSTRAS / FS, KBPS = 32;
  var JANELA = 800, POR_SEG = FS / JANELA; // envelope: 20 valores por segundo

  // ── Reamostrador em fluxo (sinc janelado): qualquer taxa → 16 kHz ─────────
  function Reamostra(fsEnt) {
    this.r = fsEnt / FS;
    this.igual = Math.abs(this.r - 1) < 1e-9;
    var lar = Math.max(1, this.r), H = Math.ceil(8 * lar), RES = 256, fc = 0.46 / lar;
    this.H = H; this.RES = RES; this.tab = new Float32Array(H * RES + 2);
    for (var i = 0; i <= H * RES; i++) {
      var x = i / RES, y = 2 * Math.PI * fc * x;
      this.tab[i] = 2 * fc * (x === 0 ? 1 : Math.sin(y) / y) * (0.5 + 0.5 * Math.cos(Math.PI * x / H));
    }
    this.resto = new Float32Array(H);
    this.pos = H;
  }
  Reamostra.prototype.passa = function (x, fim) {
    if (this.igual) return x;
    var H = this.H, RES = this.RES, tab = this.tab, r = this.r;
    var buf = new Float32Array(this.resto.length + x.length + (fim ? H : 0));
    buf.set(this.resto, 0); buf.set(x, this.resto.length);
    var pos = this.pos, lim = buf.length - H, n = 0;
    var out = new Float32Array(Math.max(0, Math.ceil((lim - pos) / r) + 1));
    while (pos < lim) {
      var c = Math.floor(pos), s = 0;
      for (var k = c - H + 1; k <= c + H; k++) { var d = k - pos; if (d < 0) d = -d; s += buf[k] * tab[(d * RES + 0.5) | 0]; }
      out[n++] = s; pos += r;
    }
    var corta = Math.max(0, Math.floor(pos) - H);
    this.resto = buf.slice(corta); this.pos = pos - corta;
    return out.subarray(0, n);
  };

  function paraInt16(x) {
    var o = new Int16Array(x.length);
    for (var i = 0; i < x.length; i++) { var v = x[i]; o[i] = v >= 1 ? 32767 : v <= -1 ? -32768 : Math.round(v * 32767); }
    return o;
  }

  // ── Envelope: volume a cada 50 ms, 0 = −80 dBFS ou menos, 255 = 0 dBFS ────
  function Envelope() { this.soma = 0; this.n = 0; }
  Envelope.prototype.passa = function (x, fim) {
    var out = [];
    for (var i = 0; i < x.length; i++) {
      this.soma += x[i] * x[i];
      if (++this.n === JANELA) { out.push(emByte(this.soma / JANELA)); this.soma = 0; this.n = 0; }
    }
    if (fim && this.n > JANELA / 4) { out.push(emByte(this.soma / this.n)); this.soma = 0; this.n = 0; }
    return new Uint8Array(out);
  };
  function emByte(pot) { var db = pot > 0 ? 10 * Math.log10(pot) : -100; return Math.max(0, Math.min(255, Math.round((db + 80) * 255 / 80))); }
  function emDb(b) { return b * 80 / 255 - 80; }

  // ── A fita: tempo ↔ bytes ─────────────────────────────────────────────────
  function duracao(bytes) { return (bytes && bytes.length ? Math.floor(bytes.length / BYTES) : 0) * SEG; }
  function noByte(t) { return Math.max(0, Math.round(t / SEG)) * BYTES; }
  function fatia(fita, t0, t1) { return fita.subarray(Math.min(fita.length, noByte(t0)), Math.min(fita.length, noByte(t1))); }
  function silencio(seg) {
    var q = Math.max(1, Math.round(seg / SEG)), o = new Uint8Array(q * BYTES);
    for (var i = 0; i < q; i++) { o[i * BYTES] = 0xff; o[i * BYTES + 1] = 0xf3; o[i * BYTES + 2] = 0x48; o[i * BYTES + 3] = 0xc4; }
    return o;
  }
  function junta(partes) {
    var t = 0, i; for (i = 0; i < partes.length; i++) t += partes[i].length;
    var o = new Uint8Array(t), p = 0; for (i = 0; i < partes.length; i++) { o.set(partes[i], p); p += partes[i].length; }
    return o;
  }
  // Uma gravação interrompida pode terminar no meio de um quadro: fica só o que está inteiro.
  function soInteiros(fita) { return fita.subarray(0, Math.floor(fita.length / BYTES) * BYTES); }
  function pareceFita(u8) { return !!u8 && u8.length >= BYTES * 2 && u8[0] === 0xff && u8[1] === 0xf3 && u8[2] === 0x48 && u8[BYTES] === 0xff && u8[BYTES + 1] === 0xf3; }

  // ── Codificação em fluxo e em pedaços paralelos (mesmo resultado) ─────────
  function Codificador(lamejs) { this.e = new lamejs.Mp3Encoder(1, FS, KBPS); this.sobra = new Int16Array(0); }
  Codificador.prototype.passa = function (pcm, fim) {
    var tudo = new Int16Array(this.sobra.length + pcm.length), out = [], bloco = AMOSTRAS * 20, i = 0, b;
    tudo.set(this.sobra, 0); tudo.set(pcm, this.sobra.length);
    for (; i + AMOSTRAS <= tudo.length; i += bloco) {
      var ate = Math.min(tudo.length, i + bloco); ate = i + Math.floor((ate - i) / AMOSTRAS) * AMOSTRAS;
      b = this.e.encodeBuffer(tudo.subarray(i, ate)); if (b.length) out.push(new Uint8Array(b.buffer, b.byteOffset, b.length).slice());
      if (ate - i < bloco) { i = ate; break; }
    }
    this.sobra = tudo.slice(Math.min(i, tudo.length));
    if (fim) {
      if (this.sobra.length) { b = this.e.encodeBuffer(this.sobra); if (b.length) out.push(new Uint8Array(b.buffer, b.byteOffset, b.length).slice()); this.sobra = new Int16Array(0); }
      b = this.e.flush(); if (b.length) out.push(new Uint8Array(b.buffer, b.byteOffset, b.length).slice());
    }
    return junta(out);
  };
  var PRE = 4; // quadros de folga antes de cada pedaço, jogados fora depois
  /** Codifica os quadros [q0, q0 + nq) de um áudio maior. `pcm` começa em (q0 − pre) quadros e tem folga no fim. */
  function codificaPedaco(lamejs, pcm, pre, nq) {
    var c = new Codificador(lamejs), m = c.passa(pcm, true);
    return m.subarray(pre * BYTES, (pre + nq) * BYTES);
  }

  // ── Onde cortar: sempre na pausa mais funda perto do limite ───────────────
  function planeja(env, dur, op) {
    op = op || {};
    var max = op.max || 780, min = op.min || Math.min(480, max * 0.6), t = 0, out = [], L = 10;
    while (dur - t > max) {
      var a = Math.floor((t + min) * POR_SEG), b = Math.min(env.length, Math.floor((t + max) * POR_SEG)), melhor = null, nota = Infinity, s = 0, i;
      for (i = a; i < b; i++) {
        s += env[i]; if (i - a >= L) s -= env[i - L];
        if (i - a >= L - 1) { var v = s / L + (b - i) / (b - a) * 6; if (v < nota) { nota = v; melhor = i - L / 2 + 1; } }
      }
      var corte = melhor === null ? t + max : melhor / POR_SEG;
      out.push([t, corte]); t = corte;
    }
    out.push([t, dur]);
    return out;
  }

  // Resumo do envelope em n colunas (pico por coluna), para desenhar a voz.
  function colunas(env, t0, t1, n) {
    var a = t0 * POR_SEG, b = t1 * POR_SEG, o = new Uint8Array(n);
    for (var i = 0; i < n; i++) {
      var x = Math.floor(a + (b - a) * i / n), y = Math.max(x + 1, Math.floor(a + (b - a) * (i + 1) / n)), m = 0;
      for (var k = x; k < y && k < env.length; k++) if (env[k] > m) m = env[k];
      o[i] = m;
    }
    return o;
  }
  function percentil(env, p) {
    var h = new Uint32Array(256), n = 0, i, c = 0;
    for (i = 0; i < env.length; i++) { h[env[i]]++; n++; }
    var alvo = n * p; for (i = 0; i < 256; i++) { c += h[i]; if (c >= alvo) return i; }
    return 255;
  }
  function media(env, t0, t1) {
    var a = Math.max(0, Math.floor(t0 * POR_SEG)), b = Math.min(env.length, Math.max(a + 1, Math.ceil(t1 * POR_SEG))), s = 0;
    for (var i = a; i < b; i++) s += env[i];
    return b > a ? s / (b - a) : 0;
  }

  /**
   * Reunião on-line: dois lados gravados separados (0 = meu microfone, 1 = a aba da reunião).
   * Para cada palavra, o lado com mais voz acima do próprio fundo. Trocas muito curtas são ruído.
   */
  function lados(palavras, envMic, envAba) {
    function regua(e) { var f = percentil(e, 0.1), v = percentil(e, 0.95); return { f: f, l: Math.max(18, v - f) }; }
    var rm = regua(envMic), ra = regua(envAba);
    var o = palavras.map(function (p) {
      var m = (media(envMic, p.i, p.f) - rm.f) / rm.l, a = (media(envAba, p.i, p.f) - ra.f) / ra.l;
      return a >= m ? 1 : 0;
    });
    for (var i = 0; i < o.length;) {
      var j = i; while (j < o.length && o[j] === o[i]) j++;
      if (i > 0 && j < o.length && palavras[j - 1].f - palavras[i].i < 0.45) for (var k = i; k < j; k++) o[k] = o[i - 1];
      i = j;
    }
    return o;
  }

  return {
    FS: FS, AMOSTRAS: AMOSTRAS, BYTES: BYTES, SEG: SEG, KBPS: KBPS, POR_SEG: POR_SEG, PRE: PRE,
    Reamostra: Reamostra, Envelope: Envelope, Codificador: Codificador, paraInt16: paraInt16, codificaPedaco: codificaPedaco,
    duracao: duracao, fatia: fatia, silencio: silencio, junta: junta, soInteiros: soInteiros, pareceFita: pareceFita,
    planeja: planeja, colunas: colunas, percentil: percentil, media: media, emDb: emDb, lados: lados
  };
});
