/**
 * Escriba IA — Fig. 2: preparar a conversa, gravar (ou trazer o áudio) e mandar preencher.
 */
(function () {
  'use strict';
  const X = window.Escriba, { E, S, I, D, O, K, T, $, $$, el, ic, botao, pl } = X, G = window.EscribaGrava;
  const FRASE = 'Vou gravar a nossa conversa só para preencher o seu documento. Tudo bem para você?', ENSAIO_MAX = 300;
  const celular = () => /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  const corpo = () => { const c = $('#con-corpo'); c.textContent = ''; return c; }, sub = (t) => { $('#con-sub').textContent = t; };
  let aviso = null; // { t, pede } — fica na tela até a próxima ação

  X.telas.conversa = () => {
    const c = E.conv; if (!c) return; if (E.gravando) return; if (E.corre && E.corre.paga === c) { andamento(); return; }
    if (c.etapa === 'antes') antes(); else pronta();
  };
  const faixa = () => aviso && el('p', { class: 'faixa' + (aviso.pede ? ' pede' : ''), role: 'status' }, aviso.t);

  // ───────────────────────── antes
  function antes() {
    const c = E.conv, r = c.registro, cx = corpo(); sub('Diga quem é o cliente e escolha de onde vem o áudio. O documento é «' + c.modelo.nome + '».'); const err = el('p', { class: 'erro', role: 'alert', id: 'con-erro' });
    const grupo = (id, rotulo, dica, props) => el('div', { class: 'form-group' }, el('label', { for: id }, rotulo), el('input', Object.assign({ type: 'text', id, autocomplete: 'off' }, props)), dica && el('p', { class: 'dica' }, dica));
    const op = (v, t, d) => el('label', { class: 'opcao' }, el('input', { type: 'radio', name: 'autoriza', value: v, checked: c.autoriza === v, onchange: () => { c.autoriza = v; c.ensaio = v === 'ensaio'; err.textContent = ''; det(); X.salvaJa(); } }), el('span', null, el('b', null, t), d && el('span', { class: 'dica' }, ' ' + d)));
    const extra = el('div', { class: 'pilha' }), det = () => {
      extra.textContent = ''; if (c.autoriza === 'fala') extra.append(el('p', { class: 'dica' }, 'Comece por esta frase. Eu procuro a resposta na gravação e mostro na conferência:'), el('p', { class: 'frase-autoriza' }, '«' + FRASE + '»'));
      if (c.autoriza === 'escrita') extra.append(el('div', { class: 'form-group' }, el('label', { for: 'con-escrita' }, 'Como foi'), el('input', { type: 'text', id: 'con-escrita', maxlength: '200', value: c.autorizaTexto || '', placeholder: 'Por mensagem, em 27/12/2026', onchange: (e) => { c.autorizaTexto = e.target.value.trim(); X.salvaJa(); } })));
      if (c.autoriza === 'propria') extra.append(el('p', { class: 'dica' }, 'No ditado, conte o atendimento como quem explica a um colega: quem é a pessoa, o que ela pediu, valores, datas e o que ficou combinado.'));
      if (c.autoriza === 'ensaio') extra.append(el('p', { class: 'dica' }, 'O ensaio aceita chave gratuita, vai até 5 minutos e sai com a palavra ENSAIO no nome do arquivo. Use nomes e dados inventados.'));
    };
    const usarForm = () => { r.cliente = $('#con-cliente').value.replace(/\s+/g, ' ').trim(); r.nomes = $('#con-nomes').value.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 60); r.eu = $('#con-eu').value.replace(/\s+/g, ' ').trim(); X.guardaLocal('eu', r.eu || null); X.salvaJa(); };
    const podeIr = () => { usarForm(); aviso = null; if (!c.autoriza) { err.textContent = 'Marque como a pessoa autoriza a gravação.'; $('input[name=autoriza]').focus(); return false; } return true; };
    const jeito = (icone, t, d, faz, ok, porque) => el('button', { type: 'button', class: 'jeito', disabled: !ok, onclick: () => { if (podeIr()) faz(); } }, ic(icone), el('b', null, t), el('span', null, ok ? d : porque));
    const arq = el('input', { id: 'con-arquivo', class: 'so-leitor', type: 'file', multiple: true, tabindex: '-1', 'aria-hidden': 'true', accept: 'audio/*,video/*,.opus,.ogg,.m4a,.mp3,.wav,.aac,.flac,.amr,.mp4,.mov,.mkv,.webm', onchange: () => { const fs = [...arq.files]; arq.value = ''; if (fs.length) traz(fs); } });
    const jeitos = el('div', { class: 'jeitos' }, jeito('mic', 'Gravar aqui', 'Para uma conversa presencial ou um ditado. Deixe o aparelho por perto, com esta tela aberta.', () => grava('mic'), G.temMic(), 'Este navegador não grava áudio. Grave no gravador do celular e use a terceira opção.'), jeito('tela', 'Reunião no computador', 'Meet, Zoom ou Teams aberto numa aba do navegador. Gravo a sua voz e a do cliente em separado.', () => { if (c.autoriza !== 'propria') return grava('reuniao'); err.textContent = 'Numa reunião há mais gente falando: marque como ela autoriza a gravação.'; $('input[name=autoriza]').focus(); }, G.temReuniao(), 'Funciona no Chrome e no Edge, no computador.'), jeito('subir', 'Usar um áudio pronto', 'Gravação do celular, da reunião ou áudios do WhatsApp. Pode trazer vários de uma vez.', () => arq.click(), true), arq);
    ['dragover', 'dragenter'].forEach((t) => jeitos.addEventListener(t, (e) => { e.preventDefault(); jeitos.classList.add('sobre'); })); ['dragleave', 'drop'].forEach((t) => jeitos.addEventListener(t, () => jeitos.classList.remove('sobre'))); jeitos.addEventListener('drop', (e) => { e.preventDefault(); const fs = [...(e.dataTransfer ? e.dataTransfer.files : [])]; if (fs.length && podeIr()) traz(fs); });
    const f = faixa(); if (f) cx.append(f);
    cx.append(el('div', { class: 'duas' }, el('form', { class: 'pilha', onsubmit: (e) => e.preventDefault(), onchange: usarForm }, grupo('con-cliente', 'Nome do cliente', 'Escreva do jeito certo: a transcrição usa a sua grafia.', { value: r.cliente, maxlength: '90' }), grupo('con-nomes', 'Outros nomes que vão aparecer', 'Pessoas, empresas, produtos, bairros. Separe por vírgula.', { value: (r.nomes || []).join(', '), maxlength: '900' }), grupo('con-eu', 'Seu nome', null, { value: r.eu, maxlength: '90' }), el('fieldset', null, el('legend', null, 'Como a pessoa autoriza a gravação?'), op('fala', 'Vou pedir no começo da conversa.'), op('escrita', 'Já autorizou por escrito.'), op('propria', 'Não gravei ninguém.', 'É um ditado meu, ou são áudios que a pessoa me mandou.'), op('ensaio', 'É um ensaio.', 'A conversa é inventada.'), err), extra), el('div', { class: 'pilha' }, el('h3', null, 'De onde vem o áudio?'), jeitos))); det();
  }

  // ───────────────────────── gravar
  const seguraSaida = (e) => { if (!E.gravando && !E.corre) return; e.preventDefault(); e.returnValue = ''; };
  async function grava(modo, seguir) {
    const c = E.conv, eu = E.caso, niveis = []; let quieto = 0, tDesenho = 0, seq = 0, seg0 = 0; if (seguir && E.fita) { seq = E.fita.blocos; seg0 = S.duracao(E.fita.mp3); }
    X.paraSom(); const nota = el('p', { class: 'palco-nota', role: 'status' }), cv = el('canvas', { 'aria-hidden': 'true' }), rel = el('span', { class: 'relogio', role: 'timer', 'aria-label': 'Tempo gravado' }, X.rel(seg0)); let g = null, base = '';
    const diz = (t, ruim) => { nota.textContent = t || base; nota.classList.toggle('alerta', !!ruim); };
    try {
      g = await G.inicia({
        id: c.id, modo, seq,
        aoNivel: (m) => { for (let i = 0; i < m.mix.length; i++) { niveis.push(m.mix[i]); quieto = m.mix[i] < 95 ? quieto + 1 : 0; } if (niveis.length > 4000) niveis.splice(0, niveis.length - 3000); rel.textContent = X.rel(seg0 + m.seg); if (quieto === 0 && nota.dataset.q) { delete nota.dataset.q; diz(''); } else if (quieto > 240 && !nota.dataset.q) { nota.dataset.q = '1'; diz('Quase não estou ouvindo. Aproxime o aparelho ou confira o microfone.', true); } if (!tDesenho) tDesenho = requestAnimationFrame(() => { tDesenho = 0; if (cv.isConnected) T.aoVivo(cv, niveis, g && g.pausado); }); if (c.ensaio && seg0 + m.seg >= ENSAIO_MAX && E.gravando) termina('O ensaio vai até 5 minutos.'); },
        aoSalvo: () => {}, aoSolto: (m) => K.poe('som', m.bloco, [c.id, m.seq]), aoSemEspaco: () => diz('O navegador não está conseguindo guardar no disco. Não feche esta tela antes de terminar.', true),
        aoCair: (motivo) => termina({ mic: 'O microfone foi desligado no meio da gravação.', aba: 'O compartilhamento da aba terminou.', interrompido: 'O aparelho interrompeu a gravação, como acontece quando entra uma ligação.', erro: 'O gravador parou com um erro.' }[motivo] || 'A gravação parou.', true)
      });
    } catch (e) { if (eu !== E.caso) return; aviso = { t: e.tipo ? e.message : 'A gravação não começou. Tente de novo.', pede: true }; X.telas.conversa(); return; }
    if (eu !== E.caso) { g.termina(); return; }
    const antesEra = { etapa: c.etapa }; c.etapa = 'gravando'; c.interrompida = false; if (!seguir) { c.registro.quando = Date.now(); c.registro.semHora = false; c.registro.modo = modo === 'reuniao' ? 'reunião on-line' : c.autoriza === 'propria' ? 'ditado do profissional' : 'presencial'; c.arquivos = null; c.palavras = null; c.prontos = []; } else { c.palavras = null; c.prontos = []; } await X.salva();
    let acabando = false;
    async function termina(motivo, caiu) {
      if (acabando) return; acabando = true; const fim = await g.termina(); window.removeEventListener('beforeunload', seguraSaida); E.gravando = null; if (eu !== E.caso) return; const f = await K.fita(c.id); if (eu !== E.caso) return; E.fita = f;
      if (!f || S.duracao(f.mp3) < 1) { c.etapa = antesEra.etapa === 'gravada' ? 'gravada' : 'antes'; await K.tiraFita(c.id); E.fita = null; aviso = { t: 'A gravação ficou vazia. Confira o microfone e grave de novo.', pede: true }; await X.salva(); X.telas.conversa(); return; }
      c.etapa = 'gravada'; c.mix = f.mix; c.a = f.a; c.b = f.b; c.registro.dur = S.duracao(f.mp3); c.interrompida = !!caiu; aviso = motivo ? { t: motivo + ' ' + X.dura(c.registro.dur) + (caiu ? ' de conversa estão guardados.' : ' de ensaio guardados.'), pede: !!caiu } : fim.forcado ? { t: 'O gravador demorou a fechar. Confira o fim da gravação antes de seguir.', pede: true } : null; await X.salva(); if (E.vista === 'conversa') X.telas.conversa(); else X.vai('conversa');
    }
    E.gravando = { termina }; window.addEventListener('beforeunload', seguraSaida); sub('Gravando para «' + c.modelo.nome + '».');
    const bp = botao('Pausar', () => { const p = !g.pausado; g.pausa(p); bp.lastChild.textContent = p ? 'Continuar' : 'Pausar'; $('use', bp).setAttribute('href', p ? '#i-mic' : '#i-pausar'); diz(p ? 'Em pausa: nada está sendo gravado.' : ''); T.aoVivo(cv, niveis, p); }, { classe: 'btn btn-linha', icone: 'pausar' }), bt = botao('Terminar', () => { bt.disabled = bp.disabled = true; termina(); }, { icone: 'parar' });
    base = modo === 'reuniao' ? 'Use fones de ouvido, para a voz do cliente não entrar no seu microfone.' : celular() ? 'Deixe esta tela aberta: se o celular bloquear ou você trocar de aplicativo, a gravação para.' : 'Cada 5 segundos ficam guardados neste navegador.'; diz('');
    const cx = corpo(), ps = O.perguntas(c.modelo.campos).filter((f) => f.quem === 'conversa'); cx.append(el('div', { class: 'palco' }, c.autoriza === 'fala' && !seguir && el('p', { class: 'palco-frase' }, '«' + FRASE + '»'), cv, el('div', { class: 'palco-linha' }, rel, el('div', { class: 'acoes' }, bp, bt)), nota), el('section', { class: 'bloco roteiro' }, el('h3', null, 'O que este documento pergunta'), el('ul', { class: 'perguntas' }, ps.map((f) => { const li = el('li', { class: c.feitas[f.id] ? 'feita' : '' }, el('label', { class: 'opcao' }, el('input', { type: 'checkbox', checked: !!c.feitas[f.id], onchange: (e) => { c.feitas[f.id] = e.target.checked; li.className = e.target.checked ? 'feita' : ''; X.salvaJa(); } }), el('span', null, f.nome, f.opcoes && el('small', null, f.opcoes.map((o) => o.rotulo).join(', ').slice(0, 120))))); return li; })))); T.aoVivo(cv, niveis, false); bt.focus({ preventScroll: true }); window.scrollTo(0, 0);
  }

  // ───────────────────────── trazer um áudio
  async function traz(arqs) {
    const c = E.conv, eu = E.caso, ac = new AbortController(), barra = el('p', { class: 'dica', role: 'status' }, 'Abrindo…'); arqs = G.ordena(arqs); E.corre = { ac };
    const cx = corpo(); sub('Preparando o áudio neste navegador.'); cx.append(el('div', { class: 'lendo' }, el('p', null, arqs.length > 1 ? 'Juntando ' + arqs.length + ' áudios numa conversa só…' : 'Preparando «' + arqs[0].name + '»…'), barra, botao('Parar', () => ac.abort(), { classe: 'btn btn-linha btn-menor' })));
    try {
      const r = await G.importa(arqs, { sinal: ac.signal, avisa: (p) => { barra.textContent = (p.de > 1 ? 'Áudio ' + (p.arquivo + 1) + ' de ' + p.de + ': ' : '') + Math.round((p.parte || 0) * 100) + '%'; } }); if (eu !== E.caso) return; E.corre = null; const dur = r.mp3.length ? S.duracao(r.mp3) : 0, foi = r.recusados.length ? 'Não usei: ' + r.recusados.join('; ') + '.' : '';
      if (!dur) { aviso = { t: foi || 'Não achei som neste arquivo.', pede: true }; X.telas.conversa(); return; } if (c.ensaio && dur > ENSAIO_MAX) { aviso = { t: 'O ensaio vai até 5 minutos, e este áudio tem ' + X.dura(dur) + '. Escolha um mais curto, ou marque como a pessoa autorizou a gravação.', pede: true }; X.telas.conversa(); return; }
      await K.tiraFita(c.id); await K.poe('som', { mp3: r.mp3, mix: r.mix }, [c.id, 0]); if (eu !== E.caso) return; E.fita = { mp3: r.mp3, mix: r.mix, a: null, b: null, blocos: 1 }; c.arquivos = r.arquivos.length > 1 ? r.arquivos : null; c.mix = r.mix; c.a = c.b = null; c.etapa = 'gravada'; c.palavras = null; c.prontos = []; c.registro.dur = dur; const dia = G.comeco(r.arquivos); c.registro.quando = dia.quando; c.registro.semHora = dia.semHora; c.registro.modo = arqs.length > 1 ? 'mensagens de áudio' : 'gravação enviada'; aviso = foi ? { t: foi, pede: true } : null; await X.salva();
    } catch (e) { if (eu !== E.caso) return; E.corre = null; aviso = e.tipo === 'parou' ? null : { t: e.tipo ? e.message : 'Este áudio não abriu. Tente em .mp3, .m4a ou .wav.', pede: true }; }
    if (E.vista === 'conversa') X.telas.conversa();
  }

  // ───────────────────────── gravada: conferir e mandar preencher
  const paraCampo = (t) => { const d = new Date(t), z = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes()); };
  const custo = (seg) => { const v = 0.035 + seg / 3600 * 0.3; return v < 0.095 ? 'menos de 10 centavos de dólar' : 'perto de ' + (v < 1 ? Math.ceil(v * 20) * 5 + ' centavos de dólar' : 'US$ ' + v.toFixed(2).replace('.', ',')); };
  function pronta() {
    const c = E.conv, cx = corpo(), dur = c.registro.dur; sub('Ouça se quiser. Depois é só mandar preencher.'); const f = faixa(); if (f) cx.append(f); if (c.interrompida && !aviso) cx.append(el('p', { class: 'faixa pede' }, 'Esta gravação foi interrompida, com ' + X.dura(dur) + ' guardados. Você pode continuar de onde parou.'));
    const t = el('div', { class: 'tira' }); cx.append(t); if (E.fita) X.tira(t, { env: E.fita.mix, dur }); else t.append(el('p', null, 'O áudio desta conversa foi apagado deste navegador.'));
    const varios = c.arquivos || [], dias = varios.map((a) => el('span', { class: 'dia' }, I.dataDoAudio(a))), semDia = varios.some((a) => !a.doNome); // áudio sem data no nome segue a data acertada aqui; os outros guardam a deles
    const quando = el('input', { type: 'datetime-local', id: 'con-quando', value: paraCampo(c.registro.quando), onchange: () => { const d = new Date(quando.value); if (isNaN(d)) return; c.registro.quando = +d; c.registro.semHora = false; varios.forEach((a, k) => { if (a.doNome) return; a.quando = +d; a.semHora = false; dias[k].textContent = I.dataDoAudio(a); }); X.salva(); } });
    const gravou = !c.arquivos && c.registro.modo !== 'gravação enviada' && c.registro.modo !== 'mensagens de áudio', refaz = async () => { if (!(await X.confirma('Trocar o áudio?', [c.palavras ? 'O áudio, a transcrição e as respostas saem deste navegador. Os nomes e a autorização ficam.' : 'O áudio atual sai deste navegador. Os nomes e a autorização ficam.'], 'Trocar'))) return; X.paraSom(); await K.tiraFita(c.id); E.fita = null; c.etapa = 'antes'; c.palavras = null; c.prontos = []; c.respostas = null; c.interrompida = false; aviso = null; await X.salva(); X.vai('conversa'); X.telas.conversa(); };
    if (c.arquivos && E.fita) cx.append(el('section', { class: 'ordem' }, el('h3', null, c.arquivos.length + ' áudios, nesta ordem'), el('ol', null, c.arquivos.map((a, k) => el('li', null, X.ouvir(a, 0), el('span', null, a.nome, ' ', dias[k]))))));
    cx.append(el('div', { class: 'pos-gravacao' }, el('div', { class: 'form-group' }, el('label', { for: 'con-quando' }, 'Quando foi a conversa'), quando, el('p', { class: 'dica' }, (varios.length ? 'É daqui que sai a data do documento. Prazos como «sexta-feira» contam do dia de cada áudio.' + (semDia ? ' Se você mudar aqui, os áudios sem data no nome mudam junto.' : '') : 'É daqui que saem a data do documento e prazos como «sexta-feira».') + (c.registro.semHora ? ' O nome do áudio só conta o dia: a hora fica de fora, a não ser que você acerte aqui.' : ''))), el('div', { class: 'pilha' }, el('div', { class: 'acoes' }, botao(c.respostas ? 'Preencher de novo' : 'Preencher o documento', async () => { if (c.respostas && Object.keys(c.respostas).some((k) => c.respostas[k].editado || c.respostas[k].ok) && !(await X.confirma('Preencher de novo?', ['As respostas que você corrigiu ou confirmou serão trocadas por novas.'], 'Preencher de novo'))) return; preenche(); }, { fim: 'seta', id: 'con-preencher', disabled: !E.fita && !c.palavras }), gravou && !c.respostas && E.fita && botao('Continuar gravando', () => grava(c.registro.modo === 'reunião on-line' ? 'reuniao' : 'mic', true), { classe: 'btn btn-linha', icone: 'mic' }), !c.exemplo && botao('Trocar o áudio', refaz, { classe: 'elo' })), el('p', { class: 'dica' }, X.dura(dur) + ' de conversa. Deve gastar ' + custo(dur) + ' da sua chave do Google.'))));
  }

  // ───────────────────────── a IA trabalhando
  const PASSOS = [['transcreve', 'Transcrever, separando quem fala'], ['pessoas', 'Descobrir quem é quem'], ['preenche', 'Preencher o documento'], ['escuta', 'Ouvir de novo nomes, datas e valores']];
  let anda = { passo: 0, nota: '', parte: '' };
  function andamento() {
    const cx = corpo(); sub('Pode deixar esta aba aberta e fazer outra coisa.'); if (E.fita && E.conv.registro.dur) { const cv = el('canvas', { 'aria-hidden': 'true' }); cx.append(el('div', { class: 'lendo-fita' }, cv, el('div', { class: 'agulha varre' }))); requestAnimationFrame(() => { if (cv.isConnected) T.desenha(cv, { env: E.fita.mix, dur: E.conv.registro.dur, linhas: 1 }); }); } cx.append(el('ol', { class: 'etapas', id: 'etapas' }), el('p', { class: 'dica', id: 'etapa-nota', role: 'status' }), el('div', { class: 'acoes' }, botao('Parar', () => { if (E.corre) E.corre.ac.abort(); }, { classe: 'btn btn-linha' }))); pinta();
  }
  function pinta() { const ol = $('#etapas'); if (!ol) return; ol.textContent = ''; PASSOS.forEach((p, k) => ol.append(el('li', { class: k < anda.passo ? 'feita' : k === anda.passo ? 'agora' : '' }, k < anda.passo ? ic('certo') : k === anda.passo ? el('span', { class: 'girando' }) : el('span'), el('span', null, p[1]), el('span', null, k === anda.passo ? anda.parte : '')))); $('#etapa-nota').textContent = anda.nota; }
  const ir = (k, parte) => { anda = { passo: k, nota: '', parte: parte || '' }; pinta(); };
  /** Cada passo é guardado assim que termina: parar ou falhar no meio não paga duas vezes. */
  async function preenche() {
    const c = E.conv, eu = E.caso, ac = new AbortController(); if (E.corre) return; X.paraSom(); aviso = null;
    try { const b = $('#con-preencher'); if (b) b.disabled = true; const ok = c.ensaio && X.temChave() ? true : await X.podeMandar(ac.signal); if (b) b.disabled = false; if (!ok || eu !== E.caso || E.conv !== c) return; } catch (e) { const b = $('#con-preencher'); if (b) b.disabled = false; if (eu === E.caso) { aviso = { t: X.erroIA(e), pede: true }; X.telas.conversa(); } return; }
    E.corre = { ac, paga: c, nota: (t) => { anda.nota = t; const n = $('#etapa-nota'); if (n) n.textContent = t; } }; const vivo = () => eu === E.caso && E.corre && E.corre.ac === ac, para = () => { const e = new Error('Parado.'); e.tipo = 'parou'; throw e; }; anda = { passo: 0, nota: '', parte: '' }; window.addEventListener('beforeunload', seguraSaida); andamento();
    const r = c.registro, vocab = [r.cliente, r.eu].concat(r.nomes || []).filter(Boolean);
    try {
      if (!c.palavras) {
        const ws = await O.transcreve({ ia: X.ia, fita: E.fita.mp3, env: E.fita.mix, envMic: E.fita.a, envAba: E.fita.b, vocab, sinal: ac.signal, prontos: c.prontos, avisa: (f, t) => ir(0, t > 1 ? 'parte ' + Math.min(t, f + 1) + ' de ' + t : ''), guarda: (k, p) => { c.prontos[k] = p; return X.salva(); } }); if (!vivo()) para();
        if (ws.length < 4) { const e = new Error('Não ouvi ninguém falando neste áudio. Toque a gravação acima e confira se há voz.'); e.tipo = 'mudo'; c.prontos = []; throw e; } c.palavras = ws; c.prontos = []; c.pessoas = c.vozes = null; await X.salva();
      }
      X.refazFalas(); ir(1); if (!c.pessoas) { c.pessoas = await O.pessoas({ ia: X.ia, falas: E.falas, eu: r.eu, vocab, sinal: ac.signal }); if (!vivo()) para(); await X.salva(); }
      if (!c.vozes) { ir(1, 'conferindo as vozes'); const v = await O.vozes({ ia: X.ia, palavras: c.palavras, pessoas: c.pessoas, arquivos: c.arquivos, sinal: ac.signal }); if (!vivo()) para(); if (v) { c.vozes = v; X.refazFalas(); await X.salva(); } } // null = não deu para perguntar: segue, e a pessoa troca à mão
      ir(2); const pedido = { ia: X.ia, campos: c.modelo.campos, falas: E.falas, pessoas: c.pessoas, registro: r, fixos: c.modelo.fixos, sinal: ac.signal, arquivos: c.arquivos }, resp = await O.preenche(pedido); if (!vivo()) para(); c.respostas = resp; c.nomesIA = pedido.nomes || []; c.nomesEscuta = {}; c.nomesAbertos = 0; c.ajustes = []; c.mensagem = null; c.etapa = 'conferindo'; if (!r.cliente) r.cliente = O.nomeDoCliente(c); await X.salva();
      ir(3); await revisa(c, ac.signal, vivo); if (!vivo()) return;
    } catch (e) {
      if (eu !== E.caso) return; const meu = E.corre && E.corre.ac === ac; if (meu) E.corre = null; if (E.conv !== c) return; aviso = e.tipo === 'parou' ? { t: 'Parei. O que já tinha sido transcrito está guardado: é só mandar preencher de novo.' } : { t: X.erroIA(e) + (e.tipo === 'mudo' ? '' : ' O que já foi feito está guardado.'), pede: true }; if (c.respostas) { E.corre = null; X.vai('confere', { topo: true }); return; } if (E.vista === 'conversa') X.telas.conversa(); return;
    }
    E.corre = null; await X.salva(); if (E.conv !== c || eu !== E.caso) return; if (E.vista === 'conversa') X.vai('confere', { topo: true }); else X.toast('O documento de ' + (r.cliente || 'seu cliente') + ' está preenchido.');
  }
  /** A segunda escuta e a concordância andam juntas. Se uma falhar, o documento já está preenchido e a tela conta o que faltou. */
  async function revisa(c, sinal, vivo) {
    const ex = c.modelo.campos.some((f) => f.forma === 'exemplo' && f.uso === 'campo'), pedido = { ia: X.ia, campos: c.modelo.campos, respostas: c.respostas, falas: E.falas, fita: E.fita && E.fita.mp3, sinal, ouvidos: O.ouvidos(c, E.falas) }, a = E.fita ? O.escuta(pedido).then((n) => { c.escuta = n; c.nomesEscuta = pedido.nomesEscuta || {}; c.semEscuta = false; }, (e) => { c.semEscuta = e.tipo === 'parou' ? 'Você parou antes da segunda escuta.' : e.message; }) : null;
    const b = ex ? O.concordancia({ ia: X.ia, doc: E.cdoc, campos: c.modelo.campos, respostas: c.respostas, sinal }).then((l) => { c.ajustes = l.map((x) => Object.assign(x, { usar: x.certo })); c.semConcordancia = false; }, () => { c.semConcordancia = true; }) : null; await Promise.all([a, b]); if (vivo()) await X.salva();
  }
  X.ouveDeNovo = async () => { const c = E.conv, eu = E.caso, ac = new AbortController(); if (E.corre) return; if (!(c.ensaio && X.temChave()) && !(await X.podeMandar(ac.signal))) return; E.corre = { ac, paga: c }; X.toast('Ouvindo de novo os nomes, as datas e os valores…'); await revisa(c, ac.signal, () => eu === E.caso); if (eu !== E.caso) return; E.corre = null; if (E.conv === c && E.vista === 'confere') X.telas.confere(); if (c.semEscuta) X.toast(c.semEscuta, true); };
  X.preencheOutro = async (m) => { // o mesmo áudio, noutro documento: não paga a transcrição de novo
    const v = E.conv, fita = E.fita, n = { id: X.novoId(), criado: Date.now(), etapa: 'gravada', modelo: { id: m.id, nome: m.nome, arquivo: m.arquivo, bytes: m.bytes, campos: JSON.parse(JSON.stringify(m.campos)), fixos: Object.assign({}, m.fixos) }, registro: JSON.parse(JSON.stringify(v.registro)), autoriza: v.autoriza, autorizaTexto: v.autorizaTexto, ensaio: v.ensaio, arquivos: v.arquivos, mix: v.mix, a: v.a, b: v.b, palavras: v.palavras, pessoas: v.pessoas, vozes: v.vozes, feitas: {}, prontos: [], somApagado: !fita };
    if (fita) await K.poe('som', { mp3: fita.mp3, mix: fita.mix }, [n.id, 0]); E.modelo = null; await X.abreConversa(n, fita ? Object.assign({}, fita, { blocos: 1 }) : null); await X.salva(); X.vai('conversa', { topo: true }); preenche();
  };
  X.paraTudo = () => { if (E.corre) E.corre.ac.abort(); if (E.gravando) E.gravando.termina(); E.corre = null; X.paraSom(); aviso = null; };
  X.limpaAviso = () => { aviso = null; };
})();
