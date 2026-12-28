/**
 * Escriba IA — o começo e a Fig. 1: o exemplo que se ouve, as conversas guardadas, os modelos e a folha onde se marca
 * o que muda a cada cliente.
 */
(function () {
  'use strict';
  const X = window.Escriba, { E, S, I, D, O, K, T, $, $$, el, ic, botao, pl } = X, F = window.EscribaFolha;
  // Quatro leituras do exemplo, com o segundo certo da gravação (exemplo/registro.json).
  const LEITURAS = [{ i: 13.756, f: 14.702, c: 'Empresa', v: 'Casa Jatobá' }, { i: 36.37, f: 40.31, c: 'O que incomoda', v: 'Oito vendas perdidas no mês' }, { i: 71.628, f: 74.49, c: 'Verba comentada', v: 'R$ 5.000,00' }, { i: 80.124, f: 83.99, c: 'Prazo desejado', v: 'Antes de 15 de março' }];
  const COM = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  // ───────────────────────── o exemplo
  let pExemplo = null, pProntos = null; const busca = async (u, como, seg) => { const r = await fetch(u, window.AbortSignal && AbortSignal.timeout ? { signal: AbortSignal.timeout((seg || 30) * 1000) } : undefined); if (!r.ok) throw new Error(u + ' ' + r.status); return como === 'json' ? r.json() : new Uint8Array(await r.arrayBuffer()); };
  /** Rede lenta: depois de 1 segundo diz o que está abrindo, e o aviso sai quando abre. Com o limite do busca(), nenhum botão fica morto sem explicação. */
  const abrindo = async (p, t) => { const r = setTimeout(() => X.toast(t, false, 120000), 1000); try { return await p; } finally { clearTimeout(r); const a = $('#toast'); if (a.textContent === t) a.hidden = true; } };
  const deBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const exemplo = () => pExemplo || (pExemplo = busca('exemplo/registro.json', 'json').then((r) => { r.mix = deBase64(r.env); return r; }).catch((e) => { pExemplo = null; throw e; }));
  let mp3Ex = null; const somDoExemplo = async () => mp3Ex || (mp3Ex = await busca('exemplo/conversa.mp3', '', 90));
  function prancha(cvTraco, cvFios, leituras, mix, dur, alvos) {
    if (!cvTraco.clientWidth) return; T.desenha(cvTraco, { env: mix, dur, linhas: 1, borda: true, marcas: leituras });
    if (!cvFios.clientWidth) return; const r0 = cvFios.getBoundingClientRect(); T.fios(cvFios, leituras.map((l, k) => { const a = alvos[k].getBoundingClientRect(); return [((l.i + l.f) / 2) / dur * r0.width, a.left - r0.left + 1]; }));
  }
  let redesenha = null; window.addEventListener('resize', () => { if (redesenha) redesenha(); });
  async function abertura() {
    const cx = $('#ini-leituras'); if (cx.childElementCount) { if (redesenha) redesenha(); return; }
    LEITURAS.forEach((l) => { const b = el('button', { type: 'button', 'aria-pressed': 'false', 'aria-label': 'Ouvir ' + X.rel(l.i) + ': ' + l.c + ', ' + l.v, onclick: async () => { try { X.toca(await somDoExemplo(), l.i - 0.3, l.f + 0.5, b); } catch (e) { X.toast('O exemplo não carregou. Recarregue a página.', true); } } }, el('span', { class: 'lt' }, ic('tocar'), X.rel(l.i)), el('span', { class: 'lc' }, l.c), el('span', { class: 'lv' }, l.v.replace('R$ ', 'R$\u00a0'))); cx.append(b); });
    try { const r = await exemplo(); redesenha = () => { if (E.vista === 'inicio') prancha($('#ini-traco'), $('#ini-fios'), LEITURAS, r.mix, r.registro.dur, $$('#ini-leituras button')); }; redesenha(); if (document.fonts) document.fonts.ready.then(redesenha); } catch (e) { /* sem o traço, as respostas continuam ali */ }
  }
  async function abreExemplo() {
    const eu = E.caso; try {
      const [r, mp3, ms] = await abrindo(Promise.all([exemplo(), somDoExemplo(), prontos()]), 'Abrindo o exemplo…'), m = await abrindo(montaPronto(ms.filter((x) => x.id === r.modelo)[0]), 'Abrindo o exemplo…'); if (eu !== E.caso || E.vista !== 'inicio') return;
      m.fixos = {}; O.perguntas(m.campos).forEach((c) => { const x = r.respostas[c.id]; if (c.quem === 'profissional' && x && x.partes.length) m.fixos[X.chaveDe(c.nome)] = x.partes[0].v; });
      const c = { id: 'exemplo', exemplo: true, criado: Date.now(), etapa: 'conferindo', modelo: m, registro: Object.assign({ dur: r.registro.dur }, r.registro), autoriza: 'fala', arquivos: null, mix: r.mix, palavras: r.palavras.map((w) => ({ t: w[0], i: w[1], f: w[2], quem: w[3], arq: 0 })), pessoas: JSON.parse(JSON.stringify(r.pessoas)), respostas: JSON.parse(JSON.stringify(r.respostas)), ajustes: [], mensagem: { texto: r.mensagem, avisos: [] }, feitas: {} };
      E.modelo = null; await X.abreConversa(c, { mp3, mix: r.mix }); c.mensagem.base = O.resumo(m.campos, c.respostas); X.vai('confere', { topo: true });
    } catch (e) { X.toast('O exemplo não carregou. Confira a internet e tente de novo.', true); }
  }

  // ───────────────────────── os modelos
  const prontos = () => pProntos || (pProntos = busca('modelos/modelos.json', 'json').then((j) => j.modelos).catch((e) => { pProntos = null; throw e; }));
  /** Um modelo pronto vira um modelo comum, com os campos já nomeados. */
  async function montaPronto(M) {
    const bytes = await busca('modelos/' + M.arquivo), doc = await D.abre(bytes), esp = D.espacos(doc), j = D.mapa(doc, esp, { documento: M.nome, espacos: esp.map((e) => Object.assign({ id: e.id, faz: 'campo', nome: e.rotulo }, M.campos[e.rotulo] || {})) });
    return { id: 'pronto-' + M.id, nome: M.nome, arquivo: M.arquivo, bytes, campos: j.campos, fixos: {}, criado: Date.now() };
  }
  /** Quem saiu do início enquanto o modelo vinha não é puxado de volta. */
  async function comPronto(M, faz) { const eu = E.caso; try { const m = await abrindo(montaPronto(M), 'Abrindo o modelo…'); if (eu === E.caso && E.vista === 'inicio') await faz(m); } catch (e) { X.toast('Este modelo não carregou. Confira a internet e tente de novo.', true); } }
  const quantos = (m) => pl(O.perguntas(m.campos).length, 'campo', 'campos');
  async function listas() {
    const eu = E.caso, [meus, regs] = await Promise.all([K.lista('modelos'), K.lista('registros')]); if (eu !== E.caso || E.vista !== 'inicio') return;
    const cx = $('#meus-modelos'); cx.textContent = ''; meus.sort((a, b) => (b.mexido || 0) - (a.mexido || 0)).forEach((m) => cx.append(el('article', { class: 'cartao' }, el('h3', null, m.nome), el('p', null, quantos(m)), el('div', { class: 'acoes' }, botao('Usar', () => novaConversa(m), { classe: 'btn btn-menor', aria: 'Usar o modelo ' + m.nome }), botao('Ajustar', () => abreModelo(m), { classe: 'elo', aria: 'Ajustar o modelo ' + m.nome }), botao('Apagar', () => apagaModelo(m), { classe: 'elo', aria: 'Apagar o modelo ' + m.nome }))))); cx.hidden = !meus.length;
    conversas(regs); const tem = new Set(meus.map((m) => m.id)), pr = $('#prontos'); // o que é do membro está neste navegador: não espera a rede
    try { const ms = await prontos(); if (eu !== E.caso) return; pr.textContent = ''; ms.filter((M) => !tem.has('pronto-' + M.id)).forEach((M) => pr.append(el('article', { class: 'cartao' }, el('h3', null, M.nome), el('p', null, M.para), el('div', { class: 'acoes' }, botao('Usar', async (b) => { b.disabled = true; await comPronto(M, novaConversa); b.disabled = false; }, { classe: 'btn btn-menor', aria: 'Usar o modelo ' + M.nome }), botao('Ver a folha', () => comPronto(M, abreModelo), { classe: 'elo', aria: 'Ver a folha do modelo ' + M.nome }))))); } catch (e) { if (eu !== E.caso) return; pr.textContent = ''; pr.append(el('p', { class: 'dica' }, 'Os modelos prontos não carregaram. ', botao('Tentar de novo', () => { pr.textContent = ''; listas(); }, { classe: 'elo' }))); }
    $$('#v-inicio h3')[0].hidden = !pr.childElementCount;
  }
  const NOMES_ETAPA = { antes: 'Falta gravar', gravando: 'Gravação interrompida', gravada: 'Falta preencher' };
  function conversas(regs) {
    regs.sort((a, b) => (b.mexido || 0) - (a.mexido || 0)); const vivas = regs.filter((c) => c.etapa !== 'antes' || c.registro.cliente), ul = $('#lista-conversas'); ul.textContent = ''; $('#ini-conversas').hidden = !vivas.length; $('#ini-abertura').hidden = vivas.length > 0; $('#v-inicio').classList.toggle('com-conversas', vivas.length > 0);
    vivas.forEach((c) => {
      const pend = c.respostas ? X.falta(O.pendencias(c.modelo.campos, c.respostas).length, c.nomesAbertos || 0, c.vozesAbertas || 0) : '', como = c.etapa === 'pronta' ? 'Concluída' : c.respostas ? (pend ? pend + ' para conferir' : 'Conferida') : NOMES_ETAPA[c.etapa] || 'Falta preencher', quem = c.registro.cliente || (c.pessoas && O.nomeDoCliente(c)) || 'Cliente sem nome';
      ul.append(el('li', null, el('div', null, el('p', { class: 'quem' }, quem), el('p', { class: 'de' }, (c.ensaio ? 'Ensaio · ' : '') + c.modelo.nome + ' · ' + X.dataCurta(c.registro.quando || c.criado) + (c.registro.dur ? ' · ' + X.dura(c.registro.dur) : ''))), el('span', { class: 'como' + (pend || c.etapa === 'gravando' ? ' pede' : '') }, como), el('div', { class: 'acoes' }, botao(c.etapa === 'pronta' ? 'Abrir' : 'Continuar', () => retoma(c), { classe: 'btn btn-menor', aria: 'Abrir a conversa com ' + quem }), botao('', () => apagaConversa(c, quem), { classe: 'btn-icone', icone: 'lixo', aria: 'Apagar a conversa com ' + quem }))));
    });
    const som = regs.filter((c) => c.etapa === 'pronta' && !c.somApagado), av = $('#ini-audios'); av.hidden = !som.length; av.textContent = ''; if (som.length) av.append(som.length === 1 ? 'Uma conversa concluída ainda guarda o áudio neste navegador. ' : som.length + ' conversas concluídas ainda guardam o áudio neste navegador. ', botao(som.length === 1 ? 'Apagar o áudio' : 'Apagar os áudios', async () => { for (const c of som) { await K.tiraFita(c.id); c.somApagado = true; await K.poe('registros', c); } X.toast('Áudio apagado. Os documentos e as respostas continuam aqui.'); listas(); }, { classe: 'elo' }));
  }
  async function retoma(c) {
    try { if (!(await X.abreConversa(c))) return; } catch (e) { X.toast('Esta conversa não abriu: ' + (e.recusa ? e.message : 'o arquivo do modelo está com defeito.'), true); return; }
    E.modelo = null; if (c.etapa === 'gravando' || (c.etapa === 'antes' && E.fita)) { c.etapa = E.fita && S.duracao(E.fita.mp3) >= 1 ? 'gravada' : 'antes'; c.interrompida = c.etapa === 'gravada'; if (c.interrompida) { c.registro.dur = S.duracao(E.fita.mp3); c.mix = E.fita.mix; } await X.salva(); }
    X.vai(c.respostas ? (c.etapa === 'pronta' ? 'entrega' : 'confere') : 'conversa', { topo: true });
  }
  async function apagaConversa(c, quem) { if (!(await X.confirma('Apagar esta conversa?', ['O áudio, a transcrição e as respostas de ' + quem + ' saem deste navegador. Não dá para desfazer.'], 'Apagar'))) return; X.naoGrava(c.id); await K.tiraFita(c.id); await K.tira('registros', c.id); if (E.conv && E.conv.id === c.id) { E.conv = null; E.fita = null; E.falas = []; } listas(); X.toast('Conversa apagada.'); }
  async function apagaModelo(m) { if (!(await X.confirma('Apagar o modelo «' + m.nome + '»?', ['Os documentos que você já baixou continuam com você. As conversas guardadas também.'], 'Apagar'))) return; await K.tira('modelos', m.id); if (E.modelo && E.modelo.id === m.id) { E.modelo = null; E.doc = null; } listas(); X.toast('Modelo apagado.'); }
  X.telas.inicio = () => { abertura(); listas(); }; X.atualizaInicio = listas;

  /** A conversa nasce com uma cópia do modelo: mudar o modelo depois não mexe no que já foi preenchido. */
  async function novaConversa(m) {
    X.paraSom(); const c = { id: X.novoId(), criado: Date.now(), etapa: 'antes', modelo: { id: m.id, nome: m.nome, arquivo: m.arquivo, bytes: m.bytes, campos: JSON.parse(JSON.stringify(m.campos)), fixos: Object.assign({}, m.fixos) }, registro: { quando: Date.now(), dur: 0, modo: '', eu: X.leLocal('eu'), cliente: '', nomes: [] }, autoriza: '', feitas: {}, prontos: [] };
    E.modelo = m; E.doc = await D.abre(m.bytes); await X.abreConversa(c, null); X.vai('conversa', { topo: true });
  }
  X.novaConversa = novaConversa; X.meusModelos = async () => { const meus = await K.lista('modelos'), ms = await prontos().catch(() => []), tem = new Set(meus.map((m) => m.id)); return meus.map((m) => ({ nome: m.nome, pega: async () => m })).concat(ms.filter((M) => !tem.has('pronto-' + M.id)).map((M) => ({ nome: M.nome, pega: () => montaPronto(M) }))); };

  // ───────────────────────── trazer um Word
  const erro = (t) => { $('#erro-modelo').textContent = t || ''; };
  async function chega(arq) {
    erro(''); if (!arq) return; const nome = arq.name, ext = (/\.([a-z0-9]+)$/i.exec(nome) || [])[1] || '', e = ext.toLowerCase();
    if (e === 'doc' || e === 'odt' || e === 'rtf') { erro('«' + nome + '» está num formato antigo. Abra no Word e use Salvar como, com o tipo Documento do Word (.docx).'); return; }
    if (e === 'pdf') { erro('Num PDF não dá para escrever as respostas mantendo o seu formato. Use o arquivo do Word de onde ele saiu, ou abra o PDF no Word e salve como .docx.'); return; }
    if (e !== 'docx' && e !== 'docm' && e !== 'dotx') { erro('«' + nome + '» não é um documento do Word. Escolha um arquivo .docx.'); return; }
    if (arq.size > 30e6) { erro('Este arquivo passa de 30 MB. Tire as imagens pesadas e tente de novo.'); return; }
    const eu = E.caso; let bytes, doc; try { bytes = new Uint8Array(await arq.arrayBuffer()); doc = await D.abre(bytes); } catch (x) { erro(x.recusa ? x.message : 'Este arquivo não abriu. Abra no Word, salve de novo como .docx e tente outra vez.'); return; }
    const h = await X.hash(bytes), ja = (await K.lista('modelos')).filter((m) => m.hash === h)[0]; if (eu !== E.caso) return;
    if (ja) { await abreModelo(ja); X.toast('Você já tinha trazido este documento. Abri com os campos do jeito que deixou.'); return; }
    E.conv = null; E.modelo = { id: X.novoId(), nome: nome.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim(), arquivo: nome, bytes, campos: [], fixos: {}, criado: Date.now(), hash: h, novo: true }; E.doc = doc; X.vai('modelo', { topo: true }); leModelo();
  }
  let avisoModelo = null;
  async function leModelo() {
    const eu = E.caso, m = E.modelo, doc = E.doc, esp = D.espacos(doc), ac = new AbortController(); let j = null; avisoModelo = null; if (E.corre) E.corre.ac.abort(); E.corre = { ac, nota: (t) => { const n = $('#mod-lendo .dica'); if (n) n.textContent = t; } };
    if (X.temChave()) {
      const l = $('#mod-lendo'); l.textContent = ''; l.append(el('p', null, 'Lendo o seu documento para achar o que muda a cada cliente…'), el('p', { class: 'dica' }, 'Leva uns 20 segundos.'), botao('Parar e marcar eu mesmo', () => ac.abort(), { classe: 'btn btn-linha btn-menor' })); l.hidden = false; $('#mod-sub').textContent = 'O arquivo é «' + m.nome + '».'; $('#mod-grade').hidden = true; $('#mod-usar').hidden = true;
      try {
        const p = await X.plano(ac.signal); // um documento já preenchido traz dados de alguém: com chave gratuita ele não sai daqui
        if (p === 'gratis' || p === 'incerto') avisoModelo = { t: p === 'gratis' ? 'A sua chave é gratuita, e o documento pode ter dados de cliente: não mandei para o Google. Achei os espaços pela própria folha.' : 'Não consegui confirmar se a sua chave tem faturamento ativo, então não mandei o documento para o Google. Achei os espaços pela própria folha.' };
        else j = await X.ia.escreve(I.pedidoModelo(D.textoComEspacos(doc, esp, 60000)), { sinal: ac.signal, serve: (x) => Array.isArray(x.espacos) || Array.isArray(x.marcados) });
      } catch (e) { if (eu !== E.caso) return; if (e.tipo !== 'parou') avisoModelo = { t: X.erroIA(e) + ' Achei os espaços pela própria folha.', de: true }; }
    } else avisoModelo = { t: 'Sem a chave do Google, achei só os espaços que a folha marca. Com ela, a Escriba também reconhece um documento já preenchido e dá nome a cada campo.', chave: true };
    if (eu !== E.caso || E.modelo !== m) return; E.corre = null; const r = D.mapa(doc, esp, j); m.campos = r.campos; if (r.nome && j) m.nome = r.nome; $('#mod-lendo').hidden = true; $('#mod-grade').hidden = false; $('#mod-usar').hidden = false; await guardaModelo(); if (E.vista === 'modelo') mostraModelo();
  }
  async function guardaModelo() { const m = E.modelo; if (!m || (E.conv && E.conv.exemplo)) return; delete m.novo; m.mexido = Date.now(); const c = E.conv; if (c && c.modelo.id === m.id && !c.respostas) { c.modelo.campos = JSON.parse(JSON.stringify(m.campos)); c.modelo.fixos = Object.assign({}, m.fixos); c.modelo.nome = m.nome; X.salvaJa(); } await K.poe('modelos', m); }
  async function abreModelo(m) { avisoModelo = null; E.conv = null; E.modelo = m; E.doc = await D.abre(m.bytes); X.vai('modelo', { topo: true }); }

  // ───────────────────────── Fig. 1: a folha e a lista do que muda
  const TIPOS = [['texto', 'Texto curto'], ['longo', 'Texto longo'], ['lista', 'Lista'], ['nome', 'Nome'], ['data', 'Data'], ['valor', 'Valor em reais'], ['numero', 'Número'], ['telefone', 'Telefone'], ['documento', 'CPF, CNPJ, processo'], ['email', 'E-mail'], ['endereco', 'Endereço'], ['@data', 'Data da conversa'], ['@meu', 'Meu, sempre igual']], FIXO = { opcao: 'Marcar opções', escolha: 'Escolher da lista', tabela: 'Tabela' };
  let sel = null;
  const tipoNaTela = (c) => c.quem === 'registro' && c.tipo === 'data' ? '@data' : c.quem === 'profissional' ? '@meu' : c.tipo;
  X.telas.modelo = async () => { if (!E.modelo && E.conv) { const g = await K.le('modelos', E.conv.modelo.id); E.modelo = g || Object.assign({}, E.conv.modelo, { campos: JSON.parse(JSON.stringify(E.conv.modelo.campos)), fixos: Object.assign({}, E.conv.modelo.fixos) }); } if (E.modelo && (!E.doc || E.doc.bytes !== E.modelo.bytes)) E.doc = await D.abre(E.modelo.bytes); if (E.vista === 'modelo' && !(E.corre && E.modelo.novo)) mostraModelo(); };
  function mostraModelo() {
    const m = E.modelo, usado = E.conv && E.conv.respostas; $('#mod-nome').value = m.nome; const n = O.perguntas(m.campos).filter((c) => c.quem !== 'profissional').length;
    $('#mod-sub').textContent = n && /^pronto-/.test(m.id) ? 'São ' + pl(n, 'campo', 'campos') + '. Toque num deles para ver onde fica na folha.' : n ? 'Achei ' + pl(n, 'coisa que muda', 'coisas que mudam') + ' a cada cliente. Confira na folha antes de usar.' : 'Ainda não há campo nenhum. Selecione na folha o que muda a cada cliente e toque em «Virar campo».';
    const fx = $('#mod-faixa'); fx.textContent = ''; const a = usado ? { t: E.conv.exemplo ? 'Este é o modelo do exemplo. O que você mudar aqui não fica guardado.' : 'Este modelo já foi usado nesta conversa. O que você mudar aqui vale para os próximos documentos.' } : avisoModelo; fx.hidden = !a; if (a) { fx.append(a.t); if (a.chave) fx.append(' ', botao('Colocar a chave', X.abreChave, { classe: 'elo' })); if ((a.chave || a.de) && X.temChave()) fx.append(' ', botao('Ler de novo com a IA', () => leModelo(), { classe: 'elo' })); }
    $('#mod-usar').disabled = !O.perguntas(m.campos).length; $('#mod-usar').hidden = !!usado; folha(); campos();
  }
  function folha() {
    const m = E.modelo, fx = {}; m.campos.forEach((c) => { if (c.assinatura) return; const ls = D.lugares(E.doc, c); ls.forEach((l, k) => { const col = c.tabela && k < c.tabela.colunas.length ? c.tabela.colunas[k] : null, troca = c.uso !== 'campo' || c.opcoes || c.forma === 'exemplo' ? null : c.tabela ? col || '…' : c.nome; (fx[l[0]] = fx[l[0]] || []).push({ a: l[1], b: l[2], id: c.id, troca }); }); });
    const cx = $('#mod-folha'), y = cx.scrollTop; F.solta(X.urls); F.desenha(cx, E.doc, { campos: m.campos, faixas: fx, urls: X.urls, escolhe: true, nome: (id) => (m.campos.filter((c) => c.id === id)[0] || {}).nome, vazio: () => '…', classe: (id) => { const c = m.campos.filter((x) => x.id === id)[0]; return (c.uso === 'manter' ? 'fora' : c.uso === 'apagar' ? 'some' : '') + (sel === (c.igualA || c.id) ? ' sel' : ''); } }); cx.scrollTop = y;
  }
  function campos() {
    const m = E.modelo, ul = $('#mod-campos'), seus = $('#mod-seus-campos'), fora = $('#mod-fora-lista'); ul.textContent = seus.textContent = fora.textContent = '';
    O.perguntas(m.campos).forEach((c) => {
      const inp = el('input', { type: 'text', value: c.nome, maxlength: '90', 'aria-label': 'Nome do campo', onfocus: () => marca(c.id, true), onchange: () => { const v = inp.value.replace(/\s+/g, ' ').trim(); if (!v) { inp.value = c.nome; return; } const velho = X.chaveDe(c.nome); m.campos.forEach((x) => { if (x.igualA === c.id) x.nome = v; }); if (m.fixos[velho] !== undefined) { m.fixos[X.chaveDe(v)] = m.fixos[velho]; delete m.fixos[velho]; } c.nome = v; mudou(); } });
      const t = el('select', { 'aria-label': 'Tipo de ' + c.nome, onchange: () => { const v = t.value; c.quem = v === '@data' ? 'registro' : v === '@meu' ? 'profissional' : 'conversa'; if (v === '@data') c.tipo = 'data'; else if (v !== '@meu') c.tipo = v; else if (/^(longo|lista)$/.test(c.tipo)) c.tipo = 'texto'; mudou(); } }, (FIXO[c.tipo] ? [[c.tipo, FIXO[c.tipo]]] : TIPOS).map((x) => el('option', { value: x[0], selected: x[0] === tipoNaTela(c) }, x[1])));
      const li = el('li', { class: sel === c.id ? 'sel' : '', 'data-campo': c.id }, inp, t, botao('', () => { m.campos.forEach((x) => { if (x.id === c.id || x.igualA === c.id) x.uso = 'manter'; }); if (c.forma === 'exemplo') m.campos = m.campos.filter((x) => x.id !== c.id && x.igualA !== c.id); sel = null; mudou(); X.toast(c.forma === 'exemplo' ? 'O texto volta a ficar igual em todos os documentos.' : 'Este espaço fica como está na folha.'); }, { classe: 'btn-icone', icone: 'fechar', aria: 'Tirar o campo ' + c.nome })); ul.append(li);
      if (c.quem === 'profissional') { const id = 'fixo-' + c.id, k = X.chaveDe(c.nome), i = el('input', { type: 'text', id, value: m.fixos[k] || '', maxlength: '200', onchange: () => { if (i.value.trim()) m.fixos[k] = i.value.trim(); else delete m.fixos[k]; guardaModelo(); } }); seus.append(el('div', { class: 'form-group' }, el('label', { for: id }, c.nome), i)); }
    });
    if (!ul.childElementCount) ul.append(el('li', { class: 'nenhum' }, el('p', { class: 'dica' }, 'Nenhum campo ainda.'))); $('#mod-seus').hidden = !seus.childElementCount;
    const fs = m.campos.filter((c) => c.uso !== 'campo' && !c.assinatura); $('#mod-fora').hidden = !fs.length; $('#mod-fora summary').textContent = fs.length === 1 ? 'Um trecho ficou de fora' : fs.length + ' trechos ficaram de fora'; fs.forEach((c) => fora.append(el('li', null, el('span', { class: 'fora-nome' }, c.nome + (c.uso === 'apagar' ? ' (some do documento)' : '')), botao('Virar campo', () => { c.uso = 'campo'; sel = c.id; mudou(); }, { classe: 'btn btn-linha btn-menor', aria: 'Virar campo: ' + c.nome }))));
  }
  function mudou() { D.irmaos(E.modelo.campos); if (sel && !E.modelo.campos.some((c) => c.id === sel && c.uso === 'campo')) sel = null; mostraModelo(); guardaModelo(); }
  function marca(id, daLista) {
    const c = E.modelo.campos.filter((x) => x.id === id)[0]; if (!c) return; sel = c.igualA || c.id; $$('#mod-campos li').forEach((l) => l.classList.toggle('sel', l.dataset.campo === sel)); const iguais = new Set(E.modelo.campos.filter((x) => x.id === sel || x.igualA === sel).map((x) => x.id)); $$('#mod-folha .campo').forEach((s) => s.classList.toggle('sel', iguais.has(s.dataset.campo)));
    if (daLista) { const s = $('#mod-folha .campo.sel'), cx = $('#mod-folha'); if (s) { const r = s.getBoundingClientRect(), q = cx.getBoundingClientRect(); if (r.top < q.top + 20 || r.bottom > q.bottom - 20) cx.scrollTop += r.top - q.top - q.height / 3; } }
    else { const l = $('#mod-campos li.sel'); if (l) { l.scrollIntoView({ block: 'nearest' }); $('input', l).focus({ preventScroll: true }); } }
  }
  let trecho = null, tSel = 0;
  function olhaSelecao() { const b = $('#virar-campo'); if (E.vista !== 'modelo' || $('#mod-grade').hidden) { b.hidden = true; return; } trecho = F.selecao($('#mod-folha')); if (!trecho) { b.hidden = true; return; } const r = trecho.caixa; b.hidden = false; b.style.top = (r.bottom + window.scrollY + 8) + 'px'; b.style.left = Math.max(12, Math.min(window.innerWidth - b.offsetWidth - 12, r.left + window.scrollX)) + 'px'; }
  function viraCampo() {
    const t = trecho; if (!t) return; const c = D.campoMarcado(E.doc, E.modelo.campos, t); if (!c) { X.toast('Este trecho já faz parte de um campo.', true); return; }
    E.modelo.campos.push(c); E.modelo.campos.sort((x, y) => x.par - y.par || x.a - y.a); window.getSelection().removeAllRanges(); $('#virar-campo').hidden = true; sel = c.id; mudou(); const i = $('#mod-campos li.sel input'); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); i.select(); } X.toast(c.alvos.length > 1 ? 'Virou campo, em ' + c.alvos.length + ' lugares do documento. Dê um nome a ele.' : 'Virou campo. Dê um nome a ele.');
  }

  // ───────────────────────── modelo escrito à mão
  async function digita() {
    const nome = el('input', { type: 'text', id: 'dig-nome', maxlength: '80', placeholder: 'Ficha de visita' }), linhas = el('textarea', { id: 'dig-linhas', rows: '8', placeholder: 'Nome do cliente\nTelefone\nO que ele procura\nPrazo' }), er = el('p', { class: 'erro', role: 'alert' });
    const v = await X.dialogo({ titulo: 'Escrever a lista de campos', corpo: [el('div', { class: 'form-group' }, el('label', { for: 'dig-nome' }, 'Nome do documento'), nome), el('div', { class: 'form-group' }, el('label', { for: 'dig-linhas' }, 'Um campo por linha'), linhas), er], acoes: [{ rotulo: 'Montar o documento', valor: true, faz: () => { if (!linhas.value.trim()) { er.textContent = 'Escreva pelo menos um campo.'; linhas.focus(); return false; } } }, { rotulo: 'Cancelar', valor: false, classe: 'btn-linha' }] }); if (!v) return;
    const nm = nome.value.trim() || 'Meu documento', ls = linhas.value.split('\n').map((x) => x.replace(/^[\s•\-–\d.)]+/, '').replace(/[:\s_]+$/, '').trim()).filter(Boolean).slice(0, 60), LONGO = /descri|relat|resumo|objetiv|hist[oó]ric|observa|problema|necessidade|procura|dor|situa|expectativa|combinad/i;
    const bytes = await D.novo([{ t: 'titulo', x: nm }].concat(ls.map((x) => ({ t: 'campo', x, longo: LONGO.test(x) }))), { titulo: nm }), doc = await D.abre(bytes), r = D.mapa(doc, D.espacos(doc), null);
    r.campos.forEach((c) => { c.uso = 'campo'; }); E.conv = null; E.modelo = { id: X.novoId(), nome: nm, arquivo: nm + '.docx', bytes, campos: r.campos, fixos: {}, criado: Date.now(), hash: await X.hash(bytes) }; E.doc = doc; avisoModelo = null; await guardaModelo(); X.vai('modelo', { topo: true });
  }

  X.ligaModelo = () => {
    const inp = $('#arq-modelo'), dz = $('#soltar'); inp.addEventListener('change', () => { const f = inp.files[0]; inp.value = ''; chega(f); });
    ['dragover', 'dragenter'].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.add('sobre'); })); ['dragleave', 'drop'].forEach((t) => dz.addEventListener(t, () => dz.classList.remove('sobre'))); dz.addEventListener('drop', (e) => { e.preventDefault(); chega(e.dataTransfer && e.dataTransfer.files[0]); });
    $('#ver-exemplo').addEventListener('click', abreExemplo); $('#digitar-modelo').addEventListener('click', digita); $('#mod-usar').addEventListener('click', () => novaConversa(E.modelo)); $('#mod-nome').addEventListener('change', () => { const v = $('#mod-nome').value.trim(); if (v) { E.modelo.nome = v; guardaModelo(); } else $('#mod-nome').value = E.modelo.nome; });
    const escolhe = (e) => { const s = e.target.closest('.campo'); if (!s || !window.getSelection().isCollapsed) return; if (e.type === 'keydown') { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); } marca(s.dataset.campo); }; $('#mod-folha').addEventListener('click', escolhe); $('#mod-folha').addEventListener('keydown', escolhe);
    document.addEventListener('selectionchange', () => { clearTimeout(tSel); tSel = setTimeout(olhaSelecao, 180); }); const vb = $('#virar-campo'); vb.addEventListener('pointerdown', (e) => e.preventDefault()); vb.addEventListener('click', viraCampo);
  };
  X.COM = COM; X.prancha = prancha; X.exemplo = exemplo; X.LEITURAS = LEITURAS;
})();
