/**
 * Escriba IA — o traço da voz riscado na fuligem, como no fonautógrafo de 1857.
 * Uma ou mais linhas; cada linha é um pedaço do tempo. Marcas = de onde saiu cada informação.
 */
window.EscribaTraco = (function () {
  'use strict';
  const S = window.EscribaSom, COR = { risco: '#f1ece1', po: 'rgba(241,236,225,.28)', marca: '#ff7a5c', certo: 'rgba(241,236,225,.62)', aqui: '#ffd9a0', eixo: 'rgba(241,236,225,.13)' };
  const azar = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  function mede(cv) { const r = cv.getBoundingClientRect(), d = Math.min(2.5, window.devicePixelRatio || 1), w = Math.max(40, Math.round(r.width)), h = Math.max(20, Math.round(r.height)); if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); } const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); return { c, w, h }; }
  // Papel defumado: fuligem com grão e estrias, sempre igual, e a borda irregular onde a fumaça parou.
  let grao = null; const V = Math.PI * 2 / 240; // o grão se repete a cada 240 px sem emenda
  function fuligem(c, w, h, borda) {
    if (!grao) { grao = document.createElement('canvas'); grao.width = grao.height = 240; const g = grao.getContext('2d'), im = g.createImageData(240, 240); for (let y = 0; y < 240; y++) for (let x = 0; x < 240; x++) { const k = (y * 240 + x) * 4, n = azar(x * 1.7 + y * 311.3) - 0.5, e = Math.sin(V * 13 * y + Math.sin(V * x) * 1.1) * 0.5 + Math.sin(V * (x + y)) * 0.8, v = n * 13 + e * 2.6; im.data[k] = 28 + v; im.data[k + 1] = 25 + v; im.data[k + 2] = 22 + v; im.data[k + 3] = 255; } g.putImageData(im, 0, 0); }
    c.fillStyle = c.createPattern(grao, 'repeat'); if (!borda) { c.fillRect(0, 0, w, h); return; }
    const m = (i, s) => 1.5 + azar(i * 7 + s) * 2.2 + Math.max(0, azar(i * 3 + s * 5) - 0.86) * 26; c.beginPath(); c.moveTo(0, m(0, 1)); for (let x = 0, i = 0; x <= w; x += 5, i++) c.lineTo(x, m(i, 1)); for (let y = 0, i = 0; y <= h; y += 6, i++) c.lineTo(w - m(i, 2) * 0.7, y); for (let x = w, i = 0; x >= 0; x -= 5, i++) c.lineTo(x, h - m(i, 3)); for (let y = h, i = 0; y >= 0; y -= 6, i++) c.lineTo(m(i, 4) * 0.7, y); c.closePath(); c.fill();
  }
  const quantas = (dur, w) => Math.max(1, Math.min(w < 600 ? 2 : 3, Math.ceil(dur / (w < 600 ? 600 : 900))));

  /** o = { env, dur, linhas, marcas: [{i, f, certo}], sel: [i, f], cursor } */
  function desenha(cv, o) {
    const { c, w, h } = mede(cv), L = o.linhas || 1, alt = h / L, dur = Math.max(1, o.dur), porL = dur / L, piso = o.piso !== undefined ? o.piso : S.percentil(o.env, 0.12), topo = Math.max(piso + 30, S.percentil(o.env, 0.985)), passo = 1.6; fuligem(c, w, h, o.borda);
    for (let l = 0; l < L; l++) {
      const y0 = alt * (l + 0.5), t0 = porL * l, n = Math.floor(w / passo), col = S.colunas(o.env, t0, t0 + porL, n);
      c.strokeStyle = COR.eixo; c.lineWidth = 1; c.beginPath(); c.moveTo(0, y0 + 0.5); c.lineTo(w, y0 + 0.5); c.stroke();
      const pt = (i) => { const f = Math.max(0, Math.min(1, (col[i] - piso) / (topo - piso))), a = Math.pow(f, 2.3) * alt * 0.42, s = i % 2 ? 1 : -1; return y0 + s * a * (0.55 + 0.45 * azar(i + l * 9973)) + (azar(i * 3 + 5) - 0.5) * 1.1; };
      const risca = (cor, lg, de, ate) => { c.strokeStyle = cor; c.lineWidth = lg; c.lineJoin = 'round'; c.beginPath(); for (let i = de; i < ate; i++) { const x = i * passo; if (i === de) c.moveTo(x, pt(i)); else c.lineTo(x, pt(i)); } c.stroke(); };
      risca(COR.po, 2.6, 0, n); risca(COR.risco, 1.05, 0, n);
      const x = (t) => (t - t0) / porL * w, dentro = (i, f) => f > t0 && i < t0 + porL;
      (o.marcas || []).forEach((m) => { if (!dentro(m.i, m.f)) return; const a = Math.max(0, x(m.i)), b = Math.min(w, Math.max(x(m.f), a + 3)); c.fillStyle = m.certo ? COR.certo : COR.marca; c.fillRect(a, y0 + alt * 0.43, b - a, m.certo ? 2 : 4); });
      if (o.sel && dentro(o.sel[0], o.sel[1])) { const a = Math.max(0, Math.floor(x(o.sel[0]) / passo) - 1), b = Math.min(n, Math.ceil(x(o.sel[1]) / passo) + 2); c.fillStyle = 'rgba(255,122,92,.16)'; c.fillRect(a * passo, alt * l + 3, Math.max(6, (b - a) * passo), alt - 6); risca(COR.aqui, 2.2, a, Math.max(b, a + 3)); }
      if (o.cursor !== undefined && o.cursor !== null && o.cursor >= t0 && (o.cursor < t0 + porL || l === L - 1)) { c.fillStyle = COR.aqui; c.fillRect(Math.min(w - 2, x(o.cursor)), alt * l + 2, 2, alt - 4); }
    }
  }
  /** Ao vivo: a voz entra pela direita e o papel anda. `niveis` = últimos valores do envelope. */
  function aoVivo(cv, niveis, pausado) {
    const { c, w, h } = mede(cv), y0 = h / 2, passo = 2.2, n = Math.floor(w / passo), v = niveis.slice(-n), des = n - v.length, tot = niveis.length; fuligem(c, w, h);
    c.strokeStyle = COR.eixo; c.beginPath(); c.moveTo(0, y0 + 0.5); c.lineTo(w, y0 + 0.5); c.stroke();
    [[COR.po, 3], [COR.risco, 1.3]].forEach(([cor, lg]) => { c.strokeStyle = cor; c.lineWidth = lg; c.lineJoin = 'round'; c.beginPath(); c.moveTo(0, y0); c.lineTo(des * passo, y0); for (let i = 0; i < v.length; i++) { const k = tot - v.length + i, f = Math.max(0, Math.min(1, (v[i] - 70) / 150)), a = Math.pow(f, 1.4) * h * 0.44; c.lineTo((i + des) * passo, y0 + (k % 2 ? 1 : -1) * a * (0.55 + 0.45 * azar(k)) + (azar(k * 3) - 0.5) * 1.2); } c.stroke(); });
    c.fillStyle = pausado ? 'rgba(241,236,225,.5)' : COR.marca; c.beginPath(); c.arc(w - 6, y0, 4.5, 0, 6.3); c.fill();
  }
  /** Fios finos, como numa prancha de livro: de cada marca no traço até a leitura embaixo. pares = [[x de cima, x de baixo]] em px. */
  function fios(cv, pares) { const { c, h } = mede(cv); c.strokeStyle = c.fillStyle = '#1b1815'; c.lineWidth = 1.2; pares.forEach(([a, b]) => { c.beginPath(); c.moveTo(a, 2); c.lineTo(a, h * 0.36); c.lineTo(b, h * 0.74); c.lineTo(b, h); c.stroke(); c.beginPath(); c.arc(a, 4, 3.4, 0, 6.3); c.fill(); }); }
  const tempoEm = (cv, o, x, y) => { const r = cv.getBoundingClientRect(), L = o.linhas || 1, l = Math.max(0, Math.min(L - 1, Math.floor((y - r.top) / r.height * L))); return Math.max(0, Math.min(o.dur, (l + Math.max(0, Math.min(1, (x - r.left) / r.width))) * o.dur / L)); };
  /** Um risco de enfeite, sempre igual, para a portaria e os cartões. */
  function falso(semente, n) { const o = new Uint8Array(n); let r = semente * 7919 + 13; for (let i = 0; i < n; i++) { r = (r * 9301 + 49297) % 233280; const sil = Math.sin(i / 7.3 + semente) + Math.sin(i / 23.7 + semente * 2) * 0.8; o[i] = sil > -0.25 ? 110 + (r % 110) * Math.min(1, sil + 0.5) : 20 + r % 25; } return o; }
  return { desenha, aoVivo, fios, quantas, tempoEm, falso };
})();
