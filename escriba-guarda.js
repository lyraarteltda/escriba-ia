/**
 * Escriba IA — o que fica guardado neste navegador (IndexedDB): gravações, conversas e modelos.
 * Nada daqui sai do aparelho. Se o navegador não deixar guardar, tudo segue em memória e a tela avisa.
 */
window.EscribaGuarda = (function () {
  'use strict';
  const NOME = 'escriba-ia', LOJAS = ['som', 'registros', 'modelos'];
  let promessa = null, semDisco = false, aoFalhar = null;
  const mem = { som: new Map(), registros: new Map(), modelos: new Map() };

  function abreUma() {
    return new Promise((ok, erro) => {
      const r = indexedDB.open(NOME, 1);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('som')) d.createObjectStore('som'); ['registros', 'modelos'].forEach((l) => { if (!d.objectStoreNames.contains(l)) d.createObjectStore(l, { keyPath: 'id' }); }); };
      r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); r.onblocked = () => erro(new Error('bloqueado'));
    });
  }
  function abre() {
    if (!promessa) promessa = abreUma().then((d) => {
      if (LOJAS.every((l) => d.objectStoreNames.contains(l))) return d;
      d.close(); return new Promise((ok) => { const x = indexedDB.deleteDatabase(NOME); x.onsuccess = x.onerror = x.onblocked = () => ok(); }).then(abreUma); // banco pela metade: refaz uma vez (COR-061)
    }).then((d) => { d.onversionchange = () => { d.close(); promessa = null; }; return d; });
    return promessa;
  }
  function falhou(e) { if (!semDisco) { semDisco = true; if (aoFalhar) aoFalhar(e); } }
  async function faz(loja, modo, f) {
    const d = await abre();
    return new Promise((ok, erro) => { const t = d.transaction(loja, modo), r = f(t.objectStore(loja)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => erro(t.error || new Error('recusado')); if (modo === 'readwrite' && t.commit) t.commit(); /* fecha já: uma página que está saindo não espera o fechamento automático */ });
  }
  const chaveMem = (l, id) => Array.isArray(id) ? id.join('/') : id;
  async function poe(loja, v, id) { if (id === undefined) id = v.id; mem[loja].set(chaveMem(loja, id), v); try { await (loja === 'som' ? faz(loja, 'readwrite', (s) => s.put(v, id)) : faz(loja, 'readwrite', (s) => s.put(v))); if (loja === 'som') mem.som.delete(chaveMem(loja, id)); return true; } catch (e) { falhou(e); return false; } }
  async function le(loja, id) { try { const v = await faz(loja, 'readonly', (s) => s.get(id)); if (v !== undefined) return v; } catch (e) { falhou(e); } return mem[loja].get(chaveMem(loja, id)); }
  async function lista(loja) { let o = []; try { o = await faz(loja, 'readonly', (s) => s.getAll()); } catch (e) { falhou(e); } const ids = new Set(o.map((x) => x.id)); mem[loja].forEach((v) => { if (!ids.has(v.id)) o.push(v); }); return o; }
  async function tira(loja, id) { mem[loja].delete(chaveMem(loja, id)); try { await faz(loja, 'readwrite', (s) => s.delete(id)); } catch (e) { falhou(e); } }

  const faixa = (id) => IDBKeyRange.bound([id, 0], [id, Infinity]);
  /** A fita inteira de uma conversa, montada dos blocos salvos a cada 5 s. */
  async function fita(id) {
    const S = window.EscribaSom; let ks = [], vs = [];
    try { ks = await faz('som', 'readonly', (s) => s.getAllKeys(faixa(id))); vs = await faz('som', 'readonly', (s) => s.getAll(faixa(id))); } catch (e) { falhou(e); }
    const b = ks.map((k, i) => ({ n: k[1], v: vs[i] })); mem.som.forEach((v, k) => { const p = k.split('/'); if (p[0] === id && !b.some((x) => x.n === +p[1])) b.push({ n: +p[1], v: v }); });
    if (!b.length) return null; b.sort((x, y) => x.n - y.n);
    const dois = b.every((x) => x.v.b); return { mp3: S.soInteiros(S.junta(b.map((x) => x.v.mp3))), mix: S.junta(b.map((x) => x.v.mix)), a: dois ? S.junta(b.map((x) => x.v.a)) : null, b: dois ? S.junta(b.map((x) => x.v.b)) : null, blocos: b[b.length - 1].n + 1 };
  }
  async function tiraFita(id) { [...mem.som.keys()].forEach((k) => { if (k.split('/')[0] === id) mem.som.delete(k); }); try { await faz('som', 'readwrite', (s) => s.delete(faixa(id))); } catch (e) { falhou(e); } }
  async function limpaTudo() {
    LOJAS.forEach((l) => mem[l].clear()); try { const d = await abre(); d.close(); } catch (e) { /* não havia banco */ } promessa = null;
    await new Promise((ok) => { let r; try { r = indexedDB.deleteDatabase(NOME); } catch (e) { ok(); return; } r.onsuccess = r.onerror = r.onblocked = () => ok(); setTimeout(ok, 3000); });
  }
  return { abre: () => abre().catch(falhou), poe, le, lista, tira, fita, tiraFita, limpaTudo, quandoFalhar: (f) => { aoFalhar = f; if (semDisco) f(); } };
})();
