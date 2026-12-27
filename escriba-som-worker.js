/**
 * Escriba IA — worker do som.
 *  - gravação: recebe o microfone (e a aba) direto do AudioWorklet por uma porta própria, reduz para
 *    16 kHz, codifica e GRAVA no navegador a cada 5 s. Se a página travar ou fechar, o que já foi
 *    gravado está salvo.
 *  - arquivo: codifica pedaços de um áudio maior, em paralelo com outros workers.
 */
importScripts('escriba-som.js', 'vendor/lame.min.js');
var S = self.EscribaSom, L = self.lamejs, ses = null;

function abreBanco() {
  return new Promise(function (ok, erro) {
    var r = indexedDB.open('escriba-ia');
    r.onsuccess = function () { ok(r.result); };
    r.onerror = function () { erro(r.error); };
  });
}
function guarda(db, chave, valor) {
  return new Promise(function (ok, erro) {
    var t = db.transaction('som', 'readwrite'); t.objectStore('som').put(valor, chave);
    t.oncomplete = function () { ok(); }; t.onerror = t.onabort = function () { erro(t.error || new Error('gravação recusada')); };
  });
}

function Sessao(m) {
  this.id = m.id; this.dois = m.lados === 2; this.fs = m.fs; this.seq = m.seq || 0;
  this.ra = new S.Reamostra(m.fs); this.rb = new S.Reamostra(m.fs);
  this.ea = new S.Envelope(); this.eb = new S.Envelope(); this.em = new S.Envelope();
  this.cod = new S.Codificador(L);
  this.pend = { mp3: [], mix: [], a: [], b: [], n: 0 }; this.total = 0; this.fila = Promise.resolve(); this.db = null; this.pausado = false; this.falhou = false;
}
Sessao.prototype.passa = function (a, b, fim) {
  if (this.pausado && !fim) return;
  var x = this.ra.passa(a, fim), y = null, i;
  if (this.dois) { y = this.rb.passa(b || new Float32Array(a.length), fim); var n = Math.min(x.length, y.length), mix = new Float32Array(n); for (i = 0; i < n; i++) mix[i] = x[i] + y[i]; }
  var som = this.dois ? mix : x, ea = this.ea.passa(x, fim), em = this.em.passa(som, fim), eb = this.dois ? this.eb.passa(y, fim) : null;
  var mp3 = this.cod.passa(S.paraInt16(som), fim);
  this.pend.mp3.push(mp3); this.pend.mix.push(em); this.pend.a.push(ea); if (eb) this.pend.b.push(eb); this.pend.n += mp3.length; this.total += mp3.length;
  self.postMessage({ tipo: 'nivel', id: this.id, seg: this.total / S.BYTES * S.SEG, mix: em, a: ea, b: eb });
  if (this.pend.n >= S.BYTES * 139 || fim) this.salva(fim);
};
Sessao.prototype.salva = function (fim) {
  var p = this.pend, eu = this, seq = this.seq++;
  if (!p.n && !fim) return;
  this.pend = { mp3: [], mix: [], a: [], b: [], n: 0 };
  var bloco = { mp3: S.junta(p.mp3), mix: S.junta(p.mix), a: S.junta(p.a), b: this.dois ? S.junta(p.b) : null };
  this.fila = this.fila.then(function () { return eu.db || abreBanco().then(function (d) { eu.db = d; return d; }); })
    .then(function (d) { return guarda(d, [eu.id, seq], bloco); })
    .then(function () { self.postMessage({ tipo: 'salvo', id: eu.id, seq: seq, seg: eu.total / S.BYTES * S.SEG }); })
    .catch(function (e) { if (!eu.falhou) { eu.falhou = true; self.postMessage({ tipo: 'sem-espaco', id: eu.id, msg: String((e && e.message) || e) }); } self.postMessage({ tipo: 'solto', id: eu.id, seq: seq, bloco: bloco }); })
    .then(function () { if (fim) self.postMessage({ tipo: 'fim', id: eu.id, seg: eu.total / S.BYTES * S.SEG, blocos: eu.seq }); });
};

self.onmessage = function (ev) {
  var m = ev.data || {};
  try {
    if (m.tipo === 'abre') {
      ses = new Sessao(m);
      if (m.porta) {
        m.porta.onmessage = function (e) {
          if (!ses) return;
          if (e.data.fim) { ses.passa(e.data.a || new Float32Array(0), e.data.b, true); ses = null; }
          else ses.passa(e.data.a, e.data.b, false);
        };
      }
    } else if (m.tipo === 'pausa') { if (ses) ses.pausado = !!m.sim; }
    else if (m.tipo === 'pedaco') {
      var mp3 = S.codificaPedaco(L, new Int16Array(m.pcm), m.pre, m.nq).slice();
      self.postMessage({ tipo: 'pedaco', n: m.n, mp3: mp3 }, [mp3.buffer]);
    }
  } catch (e) { self.postMessage({ tipo: 'erro', n: m.n, msg: String((e && e.message) || e) }); }
};
