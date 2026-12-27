/**
 * Escriba IA — a folha: desenha na tela um documento do Word já aberto, com o formato dele, e deixa cada campo
 * clicável. Dois usos: o modelo (campos pelo lugar que ocupam) e o documento preenchido (campos pelos sinais que o
 * motor do Word deixa na prévia).
 */
window.EscribaFolha = (function () {
  'use strict';
  const D = window.EscribaDocx, { ini: M0, fim: M1, base: MB } = D.SINAIS;
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined && x !== null) e.textContent = x; return e; };
  const IMG = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };

  /** [{a, b, id}] a partir dos sinais da prévia; `some` = posições dos sinais, que não aparecem. */
  function dosSinais(t, campos) { const o = [], some = []; let ab = null; for (let i = 0; i < t.length; i++) { if (t[i] === M0) { ab = { a: i + 2, b: i + 2, id: (campos[t.charCodeAt(i + 1) - MB] || {}).id }; some.push(i, i + 1); i++; } else if (t[i] === M1 && ab) { ab.b = i; some.push(i); o.push(ab); ab = null; } } return { faixas: o, some: new Set(some) }; }

  function estilo(no, par, s) {
    const r = D.junta(par.base, D.rprDe(s)); if (r.oculto) no.hidden = true; if (r.b) no.classList.add('fb'); if (r.i) no.classList.add('fi'); if (r.u) no.classList.add('fu'); if (r.risca) no.classList.add('fs'); if (r.caps) no.classList.add('fcaps'); if (r.hl) no.classList.add('fhl');
    if (r.c && !/^(000000|auto)$/i.test(r.c)) no.style.color = '#' + r.c; const k = (r.s || 11) / 11; if (k > 1.09) no.style.fontSize = Math.min(2, k).toFixed(2) + 'em';
  }

  /**
   * o = { campos, sinais: bool, faixas: {par: [{a,b,id,troca}]}, classe(id) → texto, nome(id), vazio(id) → texto, urls: [], escolhe: bool }
   */
  function desenha(raiz, doc, o) {
    raiz.textContent = ''; const folha = el('div', 'folha-papel');
    const parte = (lista, cls) => { const p = lista.filter((x) => x.uso === 'default')[0] || lista[0]; if (!p || !p.blocos.length) return; const c = el('div', cls); blocos(c, p.blocos); if (c.textContent.trim() || c.querySelector('img')) folha.appendChild(c); };
    parte(doc.cab, 'folha-cab'); const corpo = el('div', 'folha-corpo'); blocos(corpo, doc.corpo); folha.appendChild(corpo); parte(doc.rod, 'folha-rod'); raiz.appendChild(folha);

    function blocos(pai, bs) { bs.forEach((b) => { if (b.t === 'p') pai.appendChild(paragrafo(doc.paras[b.id], b)); else if (b.t === 'tab') pai.appendChild(tabela(b)); else { const c = el('div', 'folha-caixa'); blocos(c, b.blocos); pai.appendChild(c); } }); }

    function paragrafo(par, b) {
      const p = el(b.nivel !== undefined && b.nivel < 3 ? 'h' + Math.min(6, b.nivel + 3) : 'p', 'fp al-' + b.al); if (o.escolhe) p.dataset.par = par.id; if (b.rec > 6) p.style.paddingLeft = Math.min(80, b.rec) + 'px';
      if (b.marca) p.appendChild(el('span', 'fmarca', b.marca + ' '));
      par.imgs.forEach((im) => { const z = doc.mapa[im.path], ext = im.path.split('.').pop().toLowerCase(); if (!z || !IMG[ext]) { p.appendChild(el('span', 'fimg-fora', 'imagem')); return; } const u = URL.createObjectURL(new Blob([z.bytes], { type: IMG[ext] })), i = el('img', 'fimg'); o.urls.push(u); i.src = u; i.alt = ''; if (im.w) i.width = Math.min(620, im.w); p.appendChild(i); });
      const S = o.sinais ? dosSinais(par.texto, o.campos) : { faixas: ((o.faixas && o.faixas[par.id]) || []).slice().sort((x, y) => x.a - y.a), some: new Set() }, L = par.texto.length;
      const chip = (f) => { const c = el('span', 'campo ' + (o.classe ? o.classe(f.id) : '')); c.dataset.campo = f.id; c.tabIndex = 0; c.setAttribute('role', 'button'); return c; };
      let k = 0, atual = null; const fecha = () => { if (!atual) return; const { f, no } = atual; const nada = !/[^\s_]/.test(no.textContent); if (!no.textContent.trim()) no.textContent = o.vazio(f.id); if (nada) no.classList.add('campo-vazio'); no.setAttribute('aria-label', o.nome(f.id) + (nada ? ', em branco' : ': ' + no.textContent)); atual = null; };
      const abre = (f) => { atual = { f, no: chip(f) }; p.appendChild(atual.no); if (f.troca) atual.no.textContent = f.troca; };
      const pula = (pos) => { for (;;) { if (atual && pos >= atual.f.b && !(atual.f.b === atual.f.a && pos < atual.f.a)) fecha(); const f = S.faixas[k]; if (!atual && f && f.a <= pos) { k++; abre(f); if (f.b <= pos) { fecha(); continue; } } else break; } };
      par.segs.forEach((s) => {
        let i = s.i0; while (i < s.i1) {
          pula(i); let j = i + 1; const lim = atual ? atual.f.b : S.faixas[k] ? S.faixas[k].a : L; if (s.k === 't' && !S.some.has(i)) while (j < s.i1 && j < Math.max(lim, i + 1) && !S.some.has(j)) j++;
          if (!S.some.has(i) && !(atual && atual.f.troca)) {
            if (s.k === 'br') (atual ? atual.no : p).appendChild(el('br')); else { const x = el('span', s.k === 'tab' ? 'ftab' : '', s.k === 'tab' ? '\t' : par.texto.slice(i, j)); if (o.escolhe) x.dataset.a = i; estilo(x, par, s); (atual ? atual.no : p).appendChild(x); }
          }
          i = j;
        }
      });
      pula(L); while (S.faixas[k]) { abre(S.faixas[k++]); fecha(); } fecha(); if (!p.textContent && !p.querySelector('img')) p.appendChild(el('br')); return p;
    }

    function tabela(b) {
      const cx = el('div', 'folha-tab'), t = el('table'), tb = el('tbody'); t.appendChild(tb); cx.appendChild(t);
      b.linhas.forEach((lin, li) => { const tr = el('tr'); lin.cels.forEach((c) => { if (c.segue) return; const td = el('td'); let n = 1; while (b.linhas[li + n] && b.linhas[li + n].cels.some((x) => x.segue && x.col === c.col)) n++; if (n > 1) td.rowSpan = n; if (c.vao > 1) td.colSpan = c.vao; const w = D.larguraDe(c); if (w) td.style.width = Math.round(w / 15) + 'px'; if (c.fundo && !/^FFFFFF$/i.test(c.fundo)) td.style.backgroundColor = '#' + c.fundo; blocos(td, c.blocos); tr.appendChild(td); }); tb.appendChild(tr); });
      return cx;
    }
    return folha;
  }

  /** O trecho que a pessoa selecionou com o mouse, em posições do documento: { par, a, b, texto } ou null. */
  function selecao(raiz) {
    const s = window.getSelection(); if (!s || s.isCollapsed || !s.rangeCount) return null; const r = s.getRangeAt(0); if (!raiz.contains(r.startContainer) || !raiz.contains(r.endContainer)) return null;
    const onde = (no, off) => { const e = no.nodeType === 3 ? no.parentElement : no, x = e && e.closest('[data-a]'), p = e && e.closest('[data-par]'); return p ? { par: +p.dataset.par, a: x ? +x.dataset.a + (no.nodeType === 3 ? off : 0) : null } : null; };
    const i = onde(r.startContainer, r.startOffset), f = onde(r.endContainer, r.endOffset); if (!i || !f || i.a === null) return null;
    const a = i.a, b = i.par === f.par && f.a !== null ? f.a : a + s.toString().split('\n')[0].length, t = s.toString().split('\n')[0].trim(); return b > a && t ? { par: i.par, a, b, texto: t, caixa: r.getBoundingClientRect(), varios: i.par !== f.par } : null;
  }
  return { desenha, selecao, solta: (urls) => { urls.forEach((u) => URL.revokeObjectURL(u)); urls.length = 0; } };
})();
