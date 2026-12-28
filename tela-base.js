/**
 * Escriba IA — a base das telas: peças de página, janelas, avisos, o tocador, a tira de fuligem, a IA e a navegação.
 * As telas (tela-modelo.js, tela-conversa.js, tela-confere.js) se registram em Escriba.telas; o app.js liga tudo.
 */
window.Escriba = (function () {
  'use strict';
  const S = window.EscribaSom, I = window.EscribaIA, D = window.EscribaDocx, O = window.EscribaOficio, K = window.EscribaGuarda, T = window.EscribaTraco, PREFIXO = 'escriba-ia_';
  /** O estado inteiro. `caso` muda quando a pessoa sai: todo passo demorado confere antes de mexer na tela. */
  const E = { vista: 'inicio', modelo: null, doc: null, conv: null, cdoc: null, fita: null, falas: [], caso: 0, gravando: null, corre: null, prontos: null, exemplo: null };
  const telas = {}, urls = [];

  // ───────────────────────── página
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  function el(t, p, ...f) {
    const e = document.createElement(t);
    for (const k in p || {}) { const v = p[k]; if (v === undefined || v === null || v === false) continue; if (k === 'class') e.className = v; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'selected') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
    f.flat(3).forEach((x) => { if (x !== null && x !== undefined && x !== false) e.append(x); }); return e;
  }
  function ic(n) { const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + n); s.append(u); return s; }
  const botao = (rotulo, faz, o) => { o = o || {}; const b = el('button', { type: 'button', class: o.classe || 'btn', id: o.id, disabled: o.disabled, 'aria-label': o.aria }, o.icone && ic(o.icone), rotulo, o.fim && ic(o.fim)); if (faz) b.addEventListener('click', () => faz(b)); return b; };
  const pl = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
  /** «1 resposta, 2 nomes e 3 falas sem dono»: o que ainda pede conferência, contado pelo que é. */
  const falta = (respostas, nomes, falas) => { const l = [respostas && pl(respostas, 'resposta', 'respostas'), nomes && pl(nomes, 'nome', 'nomes'), falas && pl(falas, 'fala sem dono', 'falas sem dono')].filter(Boolean); return (l.length > 2 ? l.slice(0, -1).join(', ') + ' e ' : l.length > 1 ? l[0] + ' e ' : '') + (l[l.length - 1] || ''); };
  const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const rel = I.relogio, chaveDe = O.chave;
  const dataCurta = (t) => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
  /** Duração por extenso curto: «48 s», «12 min», «1 h 05 min». */
  const dura = (s) => { s = Math.round(s || 0); if (s < 60) return s + ' s'; const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') + ' min' : ''); };
  const nomeArq = (s) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 120) || 'documento';
  function baixa(bytes, nome, tipo) { const u = URL.createObjectURL(new Blob([bytes], { type: tipo })), a = el('a', { href: u, download: nome }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
  const guardaLocal = (k, v) => { try { if (v === null) localStorage.removeItem(PREFIXO + k); else localStorage.setItem(PREFIXO + k, v); } catch (e) { /* sem armazenamento */ } };
  const leLocal = (k) => { try { return localStorage.getItem(PREFIXO + k) || ''; } catch (e) { return ''; } };
  async function hash(bytes) { try { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join(''); } catch (e) { return 'sem-' + bytes.length + '-' + bytes[bytes.length >> 1]; } }

  // ───────────────────────── avisos e janelas
  let tToast = 0; function toast(msg, ruim, ms) { const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (ruim ? ' erro-toast' : ''); t.hidden = false; clearTimeout(tToast); tToast = setTimeout(() => { t.hidden = true; }, ms || (ruim ? 8000 : 4500)); }
  let volta = null, aoFechar = null;
  function fechaDialogo(res) { const d = $('#dialogo'); if (d.hidden) return; d.hidden = true; $('#dialogo-corpo').textContent = ''; $('#dialogo-acoes').textContent = ''; const f = aoFechar, v = volta; aoFechar = volta = null; if (v && v.isConnected && !v.closest('[hidden]')) v.focus(); if (f) f(res); }
  /** Janela única: { titulo, corpo: [nós], acoes: [{rotulo, valor, classe, faz}] } → promessa com o valor do botão (ou undefined ao fechar). `faz` devolvendo false mantém aberta. */
  function dialogo(o) {
    fechaDialogo(); volta = document.activeElement; $('#dialogo-t').textContent = o.titulo; $('#dialogo-corpo').append(...[].concat(o.corpo).filter(Boolean).map((x) => typeof x === 'string' ? el('p', null, x) : x));
    (o.acoes || []).forEach((a) => $('#dialogo-acoes').append(botao(a.rotulo, async () => { if (a.faz && (await a.faz()) === false) return; fechaDialogo(a.valor); }, { classe: 'btn ' + (a.classe || '') })));
    $('#dialogo').hidden = false; const f = $('#dialogo-corpo input:not([type=hidden]), #dialogo-corpo textarea, #dialogo-corpo select') || $('#dialogo-acoes button') || $('#dialogo-x'); f.focus();
    return new Promise((ok) => { aoFechar = ok; });
  }
  const confirma = (titulo, corpo, sim, nao) => dialogo({ titulo, corpo, acoes: [{ rotulo: sim, valor: true }, { rotulo: nao || 'Cancelar', valor: false, classe: 'btn-linha' }] });
  function teclas(e) {
    const m = $$('.modal').filter((x) => !x.hidden).pop(); if (!m) return; if (e.key === 'Escape' && m.id === 'dialogo') { fechaDialogo(); return; } if (e.key !== 'Tab') return;
    const f = $$('button, a[href], input, textarea, select, summary, [tabindex="0"]', m).filter((x) => !x.disabled && x.offsetParent !== null); if (!f.length) return; const a = document.activeElement;
    if (e.shiftKey && (a === f[0] || !m.contains(a))) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && (a === f[f.length - 1] || !m.contains(a))) { e.preventDefault(); f[0].focus(); }
  }

  // ───────────────────────── o tocador: sempre um pedaço da própria fita
  const P = { som: new Audio(), agora: null, ouvintes: new Set() };
  const conta = () => P.ouvintes.forEach((f) => f(P.agora));
  function paraSom() { const a = P.agora; if (!a) return; P.agora = null; P.som.pause(); P.som.removeAttribute('src'); URL.revokeObjectURL(a.url); if (a.btn) { a.btn.classList.remove('tocando'); a.btn.setAttribute('aria-pressed', 'false'); const u = $('use', a.btn); if (u) u.setAttribute('href', '#i-tocar'); } conta(); }
  function toca(mp3, i, f, btn) {
    if (P.agora && btn && P.agora.btn === btn) { paraSom(); return; } paraSom(); if (!mp3) { toast('O áudio desta conversa foi apagado deste navegador.', true); return; }
    const t0 = Math.max(0, Math.floor(i / S.SEG) * S.SEG), b = S.fatia(mp3, t0, f); if (!b.length) return; const a = { i: t0, f, btn, t: t0, url: URL.createObjectURL(new Blob([b], { type: 'audio/mpeg' })) }; P.agora = a; P.som.src = a.url;
    if (btn) { btn.classList.add('tocando'); btn.setAttribute('aria-pressed', 'true'); const u = $('use', btn); if (u) u.setAttribute('href', '#i-pausar'); }
    P.som.play().then(() => { const q = () => { if (P.agora !== a) return; a.t = t0 + P.som.currentTime; conta(); requestAnimationFrame(q); }; q(); }, (e) => { if (P.agora !== a) return; paraSom(); if (e.name !== 'AbortError') toast('O navegador não tocou este trecho. Toque de novo.', true); });
  }
  P.som.addEventListener('ended', paraSom);
  /** Botão que toca um trecho: «00:36». */
  function ouvir(p, folga, rotulo) { const g = folga === undefined ? 0.25 : folga; return el('button', { type: 'button', class: 'ouvir', 'aria-pressed': 'false', 'aria-label': 'Ouvir o trecho de ' + rel(p.i), onclick: (e) => toca(E.fita && E.fita.mp3, Math.max(0, p.i - g), p.f + g + 0.15, e.currentTarget) }, ic('tocar'), rotulo || rel(p.i)); }

  // ───────────────────────── a tira de fuligem: o traço da conversa, que toca onde se clica
  /** o = { env, dur, marcas() → [{i, f, certo, id}], sel() → [i, f] | null, aoMarca(id) } */
  function tira(cx, o) {
    cx.textContent = ''; let cur = 0; const piso = S.percentil(o.env, 0.12);
    const hora = el('span', null, rel(0)), bt = el('button', { type: 'button', class: 'tira-toca', 'aria-label': 'Ouvir a conversa', 'aria-pressed': 'false', onclick: () => toca(E.fita && E.fita.mp3, cur >= o.dur - 0.3 ? 0 : cur, o.dur, bt) }, ic('tocar'), hora);
    const cv = el('canvas', { tabindex: '0', role: 'slider', 'aria-label': 'Traço da conversa. Use as setas para andar e Enter para ouvir.', 'aria-valuemin': '0', 'aria-valuemax': Math.round(o.dur), 'aria-valuenow': '0', 'aria-valuetext': rel(0) }), ag = el('div', { class: 'agulha' }), papel = el('div', { class: 'tira-papel' }, cv, ag); cx.append(bt, papel);
    let L = 1; const op = () => ({ env: o.env, dur: o.dur, linhas: L, marcas: o.marcas ? o.marcas() : [], sel: o.sel ? o.sel() : null, piso });
    function poe(t) { cur = Math.max(0, Math.min(o.dur, t)); hora.textContent = rel(cur); cv.setAttribute('aria-valuenow', Math.round(cur)); cv.setAttribute('aria-valuetext', rel(cur) + ' de ' + rel(o.dur)); const porL = o.dur / L, l = Math.min(L - 1, Math.floor(cur / porL)), h = cv.clientHeight / L; ag.style.transform = 'translate(' + ((cur - l * porL) / porL * cv.clientWidth).toFixed(1) + 'px,' + (l * h).toFixed(1) + 'px)'; ag.style.height = h + 'px'; }
    function desenha() { if (!cx.isConnected || !cv.clientWidth) return; L = T.quantas(o.dur, cv.clientWidth); cv.style.height = [0, 124, 176, 228][L] + 'px'; T.desenha(cv, op()); poe(cur); }
    const segue = (a) => { if (!cx.isConnected) { P.ouvintes.delete(segue); return; } if (a) poe(a.t); }; P.ouvintes.add(segue);
    const irPara = (t) => { poe(t); if (P.agora) toca(E.fita && E.fita.mp3, cur, o.dur, null); };
    let arrasta = false; cv.addEventListener('pointerdown', (e) => { arrasta = true; cv.setPointerCapture(e.pointerId); irPara(T.tempoEm(cv, op(), e.clientX, e.clientY)); }); cv.addEventListener('pointermove', (e) => { if (arrasta) poe(T.tempoEm(cv, op(), e.clientX, e.clientY)); });
    cv.addEventListener('pointerup', (e) => { if (!arrasta) return; arrasta = false; const t = T.tempoEm(cv, op(), e.clientX, e.clientY), m = (o.marcas ? o.marcas() : []).filter((x) => t >= x.i - o.dur / 160 && t <= x.f + o.dur / 160)[0]; if (m && o.aoMarca) { poe(m.i); o.aoMarca(m.id); } toca(E.fita && E.fita.mp3, m ? m.i : t, o.dur, bt); });
    cv.addEventListener('pointercancel', () => { arrasta = false; });
    cv.addEventListener('keydown', (e) => { const p = { ArrowRight: 5, ArrowLeft: -5, PageDown: 60, PageUp: -60 }[e.key]; if (p) { e.preventDefault(); irPara(cur + p); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); irPara(e.key === 'Home' ? 0 : o.dur); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bt.click(); } });
    if (window.ResizeObserver) new ResizeObserver(() => desenha()).observe(papel); requestAnimationFrame(desenha); return { desenha, poe, em: () => cur };
  }

  // ───────────────────────── a IA, sempre com a chave da pessoa
  let visto = 0;
  const ia = I.cria({
    chave: () => window.ApiKeyManager.getKey('gemini'), buscar: (u, o) => fetch(u, o),
    // o limitador devolve null quando o limite do minuto estoura: aqui isso vira uma espera
    limita: async (f) => { const r = await window.RateLimiter.executeWithLimit('gemini', f); if (r === null) { const e = new Error('Muitos pedidos no mesmo minuto. Espero um pouco e continuo.'); e.tipo = 'ritmo'; e.repete = true; e.ms = 15000; throw e; } return r; },
    avisa: (e, ms) => { if (E.corre && E.corre.nota) E.corre.nota(e.message + ' Tento de novo em ' + Math.max(1, Math.round(ms / 1000)) + ' s.'); },
    conta: (g) => { const d = g.usd - visto; visto = g.usd; if (E.corre && E.corre.paga) E.corre.paga.gasto = (E.corre.paga.gasto || 0) + d; }
  });
  const temChave = () => window.ApiKeyManager.hasRequiredKeys();
  const digital = (k) => { let h = 5381; for (let i = 0; i < k.length; i++) h = (h * 33 ^ k.charCodeAt(i)) >>> 0; return h.toString(36) + k.length; };
  const planoGuardado = () => { try { const p = JSON.parse(leLocal('plano') || 'null'); return p && p.h === digital(window.ApiKeyManager.getKey('gemini')) && Date.now() - p.quando < 30 * 864e5 ? p.plano : ''; } catch (e) { return ''; } };
  const guardaPlano = (plano) => { guardaLocal('plano', JSON.stringify({ h: digital(window.ApiKeyManager.getKey('gemini')), plano, quando: Date.now() })); mostraPlano(); };
  function mostraPlano() { const p = planoGuardado(), n = $('#modal-plano'); n.textContent = !temChave() ? '' : p === 'pago' ? 'Esta chave tem faturamento ativo: pode usar com clientes.' : p === 'declarado' ? 'Você disse que esta chave tem faturamento ativo.' : p === 'gratis' ? 'Esta chave é gratuita: serve só para ensaio, com conversa inventada.' : 'Na primeira conversa eu confiro se esta chave tem faturamento ativo.'; $('#key-chip-label').textContent = temChave() ? 'Chave do Google' : 'Falta a chave'; $('#manage-keys-btn').classList.toggle('falta', !temChave()); }
  const abreChave = () => $('#manage-keys-btn').click();
  /**
   * Conteúdo de cliente só vai ao Google com chave paga: nos termos da chave gratuita o Google usa o que recebe e pede
   * para não mandar nada confidencial. Devolve 'pago' | 'declarado' | 'gratis' | 'incerto'.
   */
  async function plano(sinal) { const p = planoGuardado(); if (p && p !== 'gratis') return p; const r = await ia.conferePagamento(sinal); if (r.plano !== 'incerto') guardaPlano(r.plano); return r.plano; }
  /** Pode mandar? Conversa a pessoa quando não. */
  async function podeMandar(sinal) {
    if (!temChave()) { const ir = await confirma('Falta a sua chave do Google', ['É com ela que a Escriba transcreve a conversa e preenche o documento. O que você já fez aqui fica guardado.'], 'Colocar a chave', 'Agora não'); if (ir) abreChave(); return false; }
    const p = await plano(sinal); if (p === 'pago' || p === 'declarado') return true;
    if (p === 'gratis') { const v = await dialogo({ titulo: 'Esta chave é gratuita', corpo: ['Numa chave gratuita, o Google pode usar o que recebe para melhorar os produtos dele, e pede para não enviar nada confidencial. Por isso a conversa do seu cliente não sai daqui com ela.', 'Ative o faturamento em aistudio.google.com/apikey, na linha da sua chave, e toque em «Já ativei». Para só experimentar, marque «É um ensaio» na tela da conversa.'], acoes: [{ rotulo: 'Já ativei', valor: 1 }, { rotulo: 'Trocar a chave', valor: 2, classe: 'btn-linha' }] }); if (v === 2) abreChave(); if (v === 1) { guardaLocal('plano', null); return podeMandar(sinal); } return false; }
    const c = await confirma('A sua chave tem faturamento ativo?', ['Não consegui confirmar com o Google. Conversa de cliente só pode ir com uma chave paga: na gratuita, o Google usa o que recebe para melhorar os produtos dele. Dá para ver em aistudio.google.com/apikey, na linha da sua chave.'], 'Sim, está ativo', 'Ainda não'); if (c) { guardaPlano('declarado'); return true; } return false;
  }
  /** O que dizer de um erro da IA; erro de chave abre a janela da chave. */
  function erroIA(e) { if (e.tipo === 'chave' || e.tipo === 'sem-chave') setTimeout(abreChave, 50); return e.tipo ? e.message : 'Algo falhou aqui no navegador. Tente de novo.'; }

  // ───────────────────────── guardar e abrir conversas
  let tSalva = 0, ultima = 0, devendo = null; // devendo = a conversa com uma mudança ainda não gravada
  const grava = (c) => { if (!c || c.exemplo) return Promise.resolve(true); ultima = c.mexido = Date.now(); return K.poe('registros', c); };
  /** Grava já o que ficou esperando, seja qual for a conversa aberta agora. */
  function quita() { const c = devendo; clearTimeout(tSalva); tSalva = 0; devendo = null; return grava(c); }
  async function salva() { if (devendo && devendo !== E.conv) quita(); clearTimeout(tSalva); tSalva = 0; devendo = null; return grava(E.conv); }
  /** A primeira mudança grava na hora; as que vêm em seguida vão juntas, no máximo meio segundo depois. O Safari não termina uma gravação começada quando a página já está fechando. */
  const salvaJa = () => { if (devendo && devendo !== E.conv) quita(); devendo = E.conv; if (!tSalva) tSalva = setTimeout(quita, Math.max(0, ultima + 500 - Date.now())); };
  /** Conversa apagada não volta por causa de uma mudança que esperava. Sem id, vale para todas. */
  const naoGrava = (id) => { if (devendo && (!id || devendo.id === id)) { clearTimeout(tSalva); tSalva = 0; devendo = null; } };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') quita(); }); window.addEventListener('pagehide', quita);
  function refazFalas() { const c = E.conv; E.falas = c && c.palavras ? I.emFalas(O.porArquivo(c.palavras.map((w) => Object.assign({}, w)), c.arquivos)) : []; }
  async function abreConversa(c, fita) { paraSom(); const eu = E.caso; E.conv = c; E.cdoc = await D.abre(c.modelo.bytes); E.fita = fita !== undefined ? fita : c.somApagado ? null : await K.fita(c.id); if (eu !== E.caso) return false; refazFalas(); return true; }
  const respostaDe = (id) => E.conv.respostas && E.conv.respostas[id];
  /** As respostas no formato do motor do Word. O que está vazio fica como no papel. */
  function paraOWord(c) { const o = {}; O.perguntas(c.modelo.campos).forEach((f) => { const r = c.respostas[f.id]; o[f.id] = !r || !r.partes.length ? { vazio: true } : { partes: r.partes, marcas: r.marcas, extra: r.extra }; }); return o; }
  const vazia = (f) => { const r = respostaDe(f.id); return !r || !r.partes.length; };
  const ajustesUsados = (c) => (c.ajustes || []).filter((a) => a.usar);

  // ───────────────────────── navegação
  const NOMES = { inicio: 'Escriba IA', modelo: 'Modelo', conversa: 'Conversa', confere: 'Conferência', entrega: 'Entrega' };
  const pode = (v) => v === 'inicio' || (v === 'modelo' && !!(E.modelo || E.conv)) || (v === 'conversa' && !!E.conv) || ((v === 'confere' || v === 'entrega') && !!(E.conv && E.conv.respostas));
  function vai(v, o) {
    o = o || {}; if (!pode(v)) v = 'inicio'; if (E.gravando && v !== 'conversa') { toast('A gravação está aberta. Termine ou pause antes de sair daqui.', true); return; }
    const mudou = E.vista !== v; if (mudou) paraSom(); E.vista = v; $$('.vista').forEach((s) => { s.hidden = s.id !== 'v-' + v; }); $('#passos').hidden = v === 'inicio';
    $$('#passos button').forEach((b) => { const x = b.dataset.vai; b.disabled = !pode(x); if (x === v) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    if (telas[v]) telas[v](); document.title = v === 'inicio' ? 'Escriba IA — Maestros da IA' : NOMES[v] + ' — Escriba IA';
    if (!o.semHistoria && mudou) { try { history.pushState({ v }, '', '#' + v); } catch (e) { /* sem histórico */ } } if (mudou || o.topo) { window.scrollTo(0, 0); const t = $('#v-' + v + ' .titulo-vista'); if (t && !o.semFoco) t.focus({ preventScroll: true }); }
  }
  return { E, S, I, D, O, K, T, PREFIXO, telas, urls, $, $$, el, ic, botao, pl, falta, novoId, rel, chaveDe, dataCurta, dura, nomeArq, baixa, guardaLocal, leLocal, hash, toast, dialogo, confirma, fechaDialogo, teclas, P, toca, paraSom, ouvir, tira, ia, temChave, mostraPlano, podeMandar, plano, planoGuardado, abreChave, erroIA, salva, salvaJa, quita, naoGrava, refazFalas, abreConversa, respostaDe, paraOWord, vazia, ajustesUsados, vai, pode };
})();
