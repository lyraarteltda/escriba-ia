/**
 * Escriba IA — liga as telas ao login, à chave e à navegação. Quem decide o acesso é o servidor (gate compartilhado).
 */
(function () {
  'use strict';
  const X = window.Escriba, { E, K, T, $, $$, PREFIXO } = X, AVISO_APAGADO = PREFIXO + 'apagado'; let ligado = false, armado = 0, apagando = false;

  function liga() {
    if (ligado) { X.mostraPlano(); return; } ligado = true;
    K.quandoFalhar(() => { const a = $('#aviso-disco'); a.textContent = 'Este navegador não está deixando guardar no disco (aba anônima ou pouco espaço). Dá para trabalhar, mas baixe tudo antes de fechar a aba.'; a.hidden = false; }); K.abre();
    X.ligaModelo(); X.ligaConfere(); X.mostraPlano(); document.addEventListener('escriba:chave', X.mostraPlano);
    $('#marca-inicio').addEventListener('click', () => X.vai('inicio', { topo: true })); $$('#passos button').forEach((b) => b.addEventListener('click', () => X.vai(b.dataset.vai, { topo: true })));
    $('#dialogo-x').addEventListener('click', () => X.fechaDialogo()); $('#dialogo .modal-overlay').addEventListener('click', () => X.fechaDialogo()); document.addEventListener('keydown', X.teclas); $('#wipe-btn').addEventListener('click', apagaTudo);
    window.addEventListener('popstate', (e) => X.vai((e.state && e.state.v) || 'inicio', { semHistoria: true })); try { history.replaceState({ v: 'inicio' }, '', location.pathname + location.search); } catch (e) { /* sem histórico */ } X.vai('inicio');
  }

  // ───────────────────────── sair e apagar
  function esquece() { X.quita(); E.caso++; X.paraTudo(); X.fechaDialogo(); E.modelo = E.doc = E.conv = E.cdoc = E.fita = null; E.falas = []; X.esqueceConfere(); X.limpaAviso(); ['#con-corpo', '#mod-folha', '#mod-campos', '#mod-seus-campos', '#meus-modelos', '#lista-conversas'].forEach((s) => { $(s).textContent = ''; }); $('#mod-nome').value = ''; $('#erro-modelo').textContent = ''; $('#ini-conversas').hidden = true; $('#toast').hidden = true; }
  async function apagaTudo() {
    const b = $('#wipe-btn'); if (!armado) { b.textContent = 'Toque de novo para apagar'; armado = setTimeout(() => { armado = 0; b.textContent = 'Apagar meus dados deste navegador'; }, 4000); return; } clearTimeout(armado); armado = 0; apagando = true;
    X.naoGrava(); esquece(); try { Object.keys(localStorage).forEach((k) => { if (k.indexOf(PREFIXO) === 0 || k === 'maestria_member_session' || k === 'maestria_rate_counts') localStorage.removeItem(k); }); } catch (e) { /* sem armazenamento */ } window.ApiKeyManager.clearAllKeys(); await K.limpaTudo();
    try { sessionStorage.setItem(AVISO_APAGADO, '1'); } catch (e) { /* sem armazenamento */ } const s = $('#logout-btn'); if (s) s.click(); location.replace(location.pathname); // recarregar leva junto a tela e a memória (COR-118)
  }
  // O login não tem senha: ao sair, os campos dele saem junto (COR-062), e o microfone e a IA param.
  document.addEventListener('click', (e) => { const t = e.target && e.target.closest ? e.target.closest('#logout-btn') : null; if (!t || !ligado) return; esquece(); ['#gate-email', '#gate-phone'].forEach((s) => { const i = $(s); if (i) i.value = ''; }); const g = $('#gate-error'); if (g) { g.textContent = ''; g.style.display = 'none'; } E.vista = ''; if (!apagando) X.vai('inicio', { semHistoria: true, semFoco: true }); portaria(); }, true); // apagando: abrir o início criaria de novo o banco que acabou de sair

  // ───────────────────────── a portaria: a mesma prancha do começo, com o traço do exemplo
  async function portaria() { const cv = $('#gate-traco'); if (!cv || !cv.clientWidth) return; const L = [X.LEITURAS[0], X.LEITURAS[2], X.LEITURAS[3]]; try { const r = await X.exemplo(); X.prancha(cv, $('#gate-fios'), L, r.mix, r.registro.dur, $$('#gate-leituras li')); } catch (e) { T.desenha(cv, { env: T.falso(3, 700), dur: 102, borda: true, marcas: L }); } }
  window.addEventListener('resize', portaria);

  function quandoApp() { const a = $('#app-screen'); if (a && a.classList.contains('active')) liga(); }
  document.addEventListener('maestria:app-ready', liga); // COR-008/COR-044: três gatilhos, um só começo
  document.addEventListener('DOMContentLoaded', () => {
    portaria(); if (document.fonts) document.fonts.ready.then(portaria); try { if (sessionStorage.getItem(AVISO_APAGADO)) { sessionStorage.removeItem(AVISO_APAGADO); X.toast('Tudo apagado deste navegador: áudios, documentos, chave e sessão.'); } } catch (e) { /* sem armazenamento */ } quandoApp();
    const a = $('#app-screen'); if (a && window.MutationObserver) new MutationObserver(quandoApp).observe(a, { attributes: true, attributeFilter: ['class'] });
  });
})();
