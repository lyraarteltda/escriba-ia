/**
 * Escriba IA — o ofício: a ordem do trabalho, da fita ao documento pronto. Sem DOM.
 * Junta as três peças (som, IA e Word). Cada passo devolve um resultado inteiro ou falha com uma
 * frase; o que já foi pago (um pedaço transcrito) é guardado antes de seguir.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./escriba-som.js'), require('./escriba-ia.js'), require('./escriba-docx.js'));
  else raiz.EscribaOficio = fabrica(raiz.EscribaSom, raiz.EscribaIA, raiz.EscribaDocx);
})(typeof self !== 'undefined' ? self : this, function (S, I, D) {
  'use strict';

  var PAPEL = { profissional: 'Profissional', cliente: 'Cliente', participante: 'Participante' };

  // ───────────────────────── 1. transcrever, pedaço por pedaço, com as mesmas pessoas do começo ao fim
  /**
   * c = { ia, fita, env, envMic, envAba, vocab, sinal, prontos: [[palavras]…], avisa(feitos, total), guarda(k, palavras) }
   * Um pedaço tem no máximo 13 min (o transcritor separa vozes até 15). Do segundo em diante, amostras
   * curtas de cada voz já conhecida vão coladas no começo: o rótulo delas diz quem é quem.
   */
  function transcreve(c) {
    var dur = S.duracao(c.fita), pl = c.plano || S.planeja(c.env, dur), feitos = (c.prontos || []).slice(0, pl.length), k = feitos.length;
    function passo() {
      if (c.avisa) c.avisa(k, pl.length); if (k >= pl.length) return Promise.resolve(fecha(c, [].concat.apply([], feitos)));
      var am = k ? amostras([].concat.apply([], feitos)) : [], partes = [], pos = 0, faixas = [];
      am.forEach(function (a) { var s = S.fatia(c.fita, a.i, a.f), z = S.silencio(0.7); partes.push(s, z); faixas.push({ i: pos, f: pos + S.duracao(s), quem: a.quem }); pos += S.duracao(s) + S.duracao(z); });
      partes.push(S.fatia(c.fita, pl[k][0], pl[k][1]));
      return c.ia.transcreve(S.junta(partes), c.vocab, c.sinal).then(function (ws) { var r = rotula(ws, faixas, pos, pl[k][0], pl[k][1], feitos); feitos.push(r); k++; return Promise.resolve(c.guarda && c.guarda(k - 1, r)).then(passo); });
    }
    return passo();
  }
  function rotula(ws, faixas, pos, t0, t1, feitos) {
    var votos = {}, nome = {}, n = 0; feitos.forEach(function (f) { f.forEach(function (w) { n = Math.max(n, +w.quem.slice(1) || 0); }); });
    ws.forEach(function (w) { var m = (w.i + w.f) / 2, x = faixas.filter(function (y) { return m >= y.i - 0.2 && m <= y.f + 0.2; })[0]; if (m < pos - 0.35 && x) { votos[w.spk] = votos[w.spk] || {}; votos[w.spk][x.quem] = (votos[w.spk][x.quem] || 0) + 1; } });
    Object.keys(votos).forEach(function (s) { nome[s] = Object.keys(votos[s]).sort(function (a, b) { return votos[s][b] - votos[s][a]; })[0]; });
    return ws.filter(function (w) { return (w.i + w.f) / 2 >= pos - 0.35; }).map(function (w) { if (!nome[w.spk]) nome[w.spk] = 'p' + (++n); return { t: w.t, i: Math.min(t1, Math.max(t0, w.i - pos + t0)), f: Math.min(t1, Math.max(t0, w.f - pos + t0)), quem: nome[w.spk] }; });
  }
  function amostras(palavras) { // a fala mais longa de cada pessoa, até 8 s
    var m = {}, o = []; I.emFalas(palavras).forEach(function (f) { var d = f.f - f.i; if (!m[f.quem] || d > m[f.quem].d) m[f.quem] = { d: d, i: f.i, f: f.f }; });
    Object.keys(m).forEach(function (q) { if (m[q].d >= 1.2) o.push({ quem: q, i: m[q].i, f: Math.min(m[q].f, m[q].i + 8) }); }); return o.slice(0, 7);
  }
  function fecha(c, ws) {
    if (c.envMic && c.envAba && ws.length) { // reunião on-line: o lado da gravação manda mais que a voz
      var L = S.lados(ws, c.envMic, c.envAba), q = {}, dono = {};
      ws.forEach(function (w, i) { q[w.quem] = q[w.quem] || [0, 0]; q[w.quem][L[i]]++; });
      var daAba = Object.keys(q).filter(function (x) { return q[x][1] > q[x][0]; }).sort(function (a, b) { return q[b][1] - q[a][1]; });
      ws.forEach(function (w, i) { dono[i] = L[i] === 0 ? 'eu' : daAba.indexOf(w.quem) >= 0 ? w.quem : null; });
      var ult = daAba[0] || 'p1'; ws = ws.map(function (w, i) { if (dono[i] === null) dono[i] = ult; else if (dono[i] !== 'eu') ult = dono[i]; return { t: w.t, i: w.i, f: w.f, quem: dono[i] }; });
    }
    return ws;
  }
  /** Vários áudios numa fita só: cada palavra sabe de qual arquivo veio. */
  function porArquivo(ws, arquivos) { if (!arquivos || arquivos.length < 2) return ws.map(function (w) { w.arq = 0; return w; }); return ws.map(function (w) { var m = (w.i + w.f) / 2, k = 0; arquivos.forEach(function (a, i) { if (m >= a.i) k = i; }); w.arq = k; return w; }); }

  // ───────────────────────── 2. quem é quem
  function pessoas(c) {
    var ids = [], q = {}; c.falas.forEach(function (f) { if (!q[f.quem]) { q[f.quem] = { papel: 'participante', nome: '' }; ids.push(f.quem); } });
    if (!ids.length) return Promise.resolve(q); if (q.eu) q.eu = { papel: 'profissional', nome: c.eu || '' };
    var L = I.linhas(c.falas.slice(0, 160), function (x) { return x; });
    return c.ia.json(I.LEVE, I.pedidoPessoas(L, { eu: c.eu, vocab: c.vocab }), { sinal: c.sinal, max: 4000, serve: function (j) { return Array.isArray(j.pessoas); } }).then(function (j) {
      var tudo = I.fatias(c.falas.map(function (f) { return f.texto; }).join(' ') + ' ' + (c.vocab || []).join(' ') + ' ' + (c.eu || '')), temProf = !!q.eu;
      j.pessoas.forEach(function (p) {
        var id = p && String(p.id), papel = String(p && p.papel || '').toLowerCase(); if (!q[id] || id === 'eu') return;
        papel = /prof/.test(papel) ? (temProf ? 'participante' : 'profissional') : /clien/.test(papel) ? 'cliente' : 'participante'; if (papel === 'profissional') temProf = true;
        var n = I.limpaTexto(p.nome); if (n && !I.fatias(n).every(function (w) { return w.length < 3 || I.temNome(tudo, w); })) n = ''; // nome que ninguém disse não entra
        q[id] = { papel: papel, nome: papel === 'profissional' && c.eu ? c.eu : n };
      });
      return q;
    }, function (e) { if (e.tipo === 'parou' || e.tipo === 'chave' || e.tipo === 'cota') throw e; return q; }); // sem isto dá para seguir: a pessoa corrige na tela
  }
  function rotulo(q, id) { if (String(id).indexOf('|') > 0) return osDois(id, function (x) { return rotulo(q, x); }); var p = q[id] || { papel: 'participante', nome: '' }; var outros = Object.keys(q).filter(function (x) { return q[x].papel === p.papel; }); return p.nome ? p.nome : PAPEL[p.papel] + (outros.length > 1 ? ' ' + (outros.indexOf(id) + 1) : ''); }
  function paraIA(q, id) { if (String(id).indexOf('|') > 0) return osDois(id, function (x) { return paraIA(q, x); }); var p = q[id] || { papel: 'participante', nome: '' }, r = rotulo(q, id); return p.nome ? PAPEL[p.papel] + ' (' + p.nome + ')' : r; }

  /** «p2|p4» é a fala que não deu para saber de quem é: «Osvaldo ou Renato». Nunca entra em `pessoas`. */
  function osDois(id, nome) { var n = id.split('|').map(nome); return n.slice(0, -1).join(', ') + ' ou ' + n[n.length - 1]; }
  function semDono(falas) { return falas.filter(function (f) { return String(f.quem).indexOf('|') > 0; }); }

  // ───────────────────────── 2b. quem disse cada fala
  /** O pedaço citado dentro da fala, levado até o começo e o fim da frase: ninguém troca de voz no meio dela. */
  function pedaco(f, trecho) {
    var q = I.fatias(trecho), T = [], a, b, i; f.p.forEach(function (w, k) { var n = I.norma(w.t); if (n) T.push([n, k]); }); if (!q.length || (q.length < 3 && q.length < T.length)) return null;
    for (i = 0; i + q.length <= T.length; i++) if (q.every(function (x, k) { return T[i + k][0] === x; })) { a = T[i][1]; b = T[i + q.length - 1][1]; while (a > 0 && !/[.?!…]$/.test(f.p[a - 1].t)) a--; while (b < f.p.length - 1 && !/[.?!…]$/.test(f.p[b].t)) b++; return f.p.slice(a, b + 1); }
    return null;
  }
  /**
   * A máquina que separa as vozes às vezes junta duas pessoas parecidas numa só, e o documento daria a uma o que a outra disse. O próprio texto acusa.
   * Primeiro se pergunta onde há troca. Se as mesmas vozes aparecem trocadas em mais de 5% das falas delas, estão misturadas: pergunta-se de novo, fala por fala, sem mostrar a etiqueta velha.
   * O que as duas respostas não resolvem fica com os dois nomes, para a pessoa ouvir e dizer. Muda c.palavras e devolve { grupo, falas: [{ n, de, para }] }; null = não deu para perguntar.
   */
  function vozes(c) {
    var ids = Object.keys(c.pessoas).filter(function (x) { return x !== 'eu'; }), W = c.palavras.map(function (w, k) { return Object.assign({}, w, { k: k }); }), sus = [], T = [], grupo = [], F; // «eu» veio pelo microfone: esse não se discute
    if (ids.length < 2) return Promise.resolve({ grupo: [], falas: [] });
    var nome = function (id) { var p = c.pessoas[id]; return id + (p && p.nome ? ' (' + p.nome + ')' : ''); }, gente = Object.keys(c.pessoas).map(function (k) { return k + ' = ' + (c.pessoas[k].nome || 'sem nome') + ', ' + c.pessoas[k].papel; }).join('; '), corta = function () { return I.emFalas(porArquivo(W, c.arquivos)); }, para = function (e) { return e.tipo === 'parou' || e.tipo === 'chave'; }; // sem cota agora, o preenchimento vem depois e diz
    F = corta();
    return c.ia.escreve(I.pedidoVozes(gente, I.linhas(F, nome, c.arquivos)), { sinal: c.sinal, max: 16000, limite: 180000, serve: function (j) { return Array.isArray(j.trocas); } }).then(function (j) {
      j.trocas.forEach(function (x) {
        var f = x && F[x.l - 1], q = x && String(x.para), ws = f && ids.indexOf(f.quem) >= 0 && ids.indexOf(q) >= 0 && q !== f.quem && pedaco(f, x.trecho); if (!ws || ws.some(function (w) { return sus[w.k]; })) return;
        var s = { de: f.quem, para: q, prova: /alta/i.test(x.certeza) }; T.push(s); ws.forEach(function (w) { sus[w.k] = s; });
      });
      if (!T.length) return { grupo: [], falas: [] };
      F.forEach(function (f) { f.p[0].ini = 1; }); W.forEach(function (w, k) { if (k && sus[k] !== sus[k - 1]) w.ini = 1; });
      var n = {}; T.forEach(function (s) { var k = [s.de, s.para].sort().join('|'); n[k] = (n[k] || 0) + 1; });
      Object.keys(n).forEach(function (k) { var d = k.split('|'); if (n[k] / F.filter(function (f) { return d.indexOf(f.quem) >= 0; }).length > 0.05) d.forEach(function (x) { if (grupo.indexOf(x) < 0) grupo.push(x); }); }); grupo.sort(); F = corta();
      if (!grupo.length) return decide(null);
      var lista = F.filter(function (f) { return grupo.indexOf(f.quem) >= 0; }).map(function (f) { return f.n; });
      return c.ia.escreve(I.pedidoDono(gente, I.linhas(F, function (id) { return grupo.indexOf(id) >= 0 ? grupo.join(' ou ') : nome(id); }, c.arquivos), grupo.map(nome), lista), { sinal: c.sinal, max: 32000, limite: 240000, serve: function (r) { return Array.isArray(r.falas); } }).then(function (r) { return decide(r.falas); }, function (e) { if (para(e)) throw e; return decide(null); });
    }, function (e) { if (para(e)) throw e; return null; }); // sem isto dá para seguir: a pessoa corrige na tela
    function decide(resp) {
      var R = {}, mist = {}, mudou = [], doGrupo = function (f) { return resp && grupo.indexOf(f.quem) >= 0; };
      (resp || []).forEach(function (x) { if (x && F[x.l - 1] && grupo.indexOf(String(x.quem)) >= 0) R[x.l] = { quem: String(x.quem), firme: /alta|m[eé]dia/i.test(x.certeza) }; });
      T.forEach(function (s) { mist[s.de] = 1; }); F.forEach(function (f) { var r = R[f.n]; if (doGrupo(f) && r && r.firme && r.quem !== f.quem) mist[f.quem] = 1; }); // etiquetas que já se viu guardarem fala dos outros
      F.forEach(function (f) {
        var s = sus[f.p[0].k], prova = s && s.prova ? s.para : '', r = R[f.n], q = f.quem;
        if (!doGrupo(f)) { if (s) q = prova || [s.de, s.para].sort().join('|'); }
        else if (r && r.firme) q = prova && prova !== r.quem ? grupo.join('|') : r.quem;
        else if (prova) q = r && r.quem !== prova ? grupo.join('|') : prova;
        else if (s || mist[f.quem]) q = grupo.join('|');
        if (q !== f.quem) { mudou.push({ n: f.n, de: f.quem, para: q }); f.p.forEach(function (w) { w.quem = q; }); }
      });
      W.forEach(function (w) { var o = c.palavras[w.k]; o.quem = w.quem; if (w.ini) o.ini = 1; });
      return { grupo: grupo, falas: mudou };
    }
  }
  /** O texto desta parte diz o nome de alguma destas pessoas (ou o papel, de quem não tem nome)? */
  function citaPessoa(parte, ids, q) { var t = I.fatias(I.textoDaParte(parte)); return ids.some(function (id) { var x = q[id]; return !!x && (x.nome ? I.fatias(x.nome).filter(function (w) { return w.length > 2; }) : [I.norma(PAPEL[x.papel])]).some(function (w) { return I.temNome(t, w); }); }); }
  /** A pessoa disse de quem é a fala n. As respostas que se apoiam nela e citam o nome errado voltam para conferir: devolve os campos. As falas não mudam de número. */
  function mudaVoz(c, falas, n, para) {
    var f = falas[n - 1], de = f && String(f.quem), k = 0, volta = []; if (!f || !c.pessoas[para] || de === para) return volta; c.vozes = c.vozes || { grupo: [], falas: [] }; // quem escolheu à mão não vê a escolha desfeita ao preencher de novo
    falas.forEach(function (x) { if (c.palavras[k]) c.palavras[k].ini = 1; if (x === f) x.p.forEach(function (w, j) { w.quem = para; c.palavras[k + j].quem = para; }); k += x.p.length; }); f.quem = para;
    var errados = de.split('|').filter(function (x) { return x !== para; });
    Object.keys(c.respostas || {}).forEach(function (id) {
      var r = c.respostas[id], foi = false; r.partes.forEach(function (p) {
        var v = p.provas.filter(function (x) { return x.fala === n; }); if (!v.length) return; v.forEach(function (x) { x.quem = para; }); p.avisos = (p.avisos || []).filter(function (a) { return !(a.t === 'voz' && a.n === n); });
        if (citaPessoa(p, errados, c.pessoas)) { p.avisos.push({ t: 'voz', n: n, x: 'Quem falou neste trecho foi ' + rotulo(c.pessoas, para) + ': confira o nome no texto.' }); foi = true; }
      }); if (foi) { r.ok = false; volta.push(id); }
    });
    return volta;
  }

  /** A autorização da gravação dita na conversa: alguém fala em gravar e outra pessoa concorda logo depois. */
  var GRAVAR = /(^|[^a-zà-ÿ])grav(?:o|a|ar|ando|amos|ei|ou|ação|acao|ações|ado|ada|aremos|arei|ador)(?![a-zà-ÿ])/i;
  function autorizacao(falas) {
    var SIM = /(^|[^a-zà-ÿ])(sim|pode|podemos|concordo|autorizo|autorizado|autorizada|aceito|claro|com certeza|tudo bem|sem problema|beleza|t[aá] bom|ok|okay)([^a-zà-ÿ]|$)/i, NAO = /(^|[^a-zà-ÿ])(n[aã]o (?:autorizo|concordo|quero|gostaria|pode)|prefiro que n[aã]o|melhor n[aã]o)([^a-zà-ÿ]|$)/i;
    for (var i = 0; i < falas.length && falas[i].i < 600; i++) {
      if (!GRAVAR.test(falas[i].texto)) continue;
      if (NAO.test(falas[i].texto)) return { nega: true, fala: falas[i].n, i: falas[i].i, f: falas[i].f, texto: falas[i].texto, quem: falas[i].quem };
      for (var k = i + 1; k < falas.length && k <= i + 4 && falas[k].i - falas[i].f < 25; k++) {
        if (falas[k].quem === falas[i].quem) continue;
        if (NAO.test(falas[k].texto)) return { nega: true, fala: falas[k].n, i: falas[k].i, f: falas[k].f, texto: falas[k].texto, quem: falas[k].quem };
        if (SIM.test(falas[k].texto)) return { fala: falas[k].n, i: falas[i].i, f: falas[k].f, texto: falas[k].texto, quem: falas[k].quem, pedido: falas[i].texto };
      }
      if (/autorizo/i.test(falas[i].texto)) return { fala: falas[i].n, i: falas[i].i, f: falas[i].f, texto: falas[i].texto, quem: falas[i].quem };
    }
    return null;
  }

  /** Ninguém foi gravado conversando: só o profissional fala ('ditado') ou cada áudio traz uma voz só ('mensagens'). Duas vozes no mesmo áudio são uma conversa, e a resposta é ''. */
  function semConversa(pessoas, falas) {
    var por = {}, vozes = {}; (falas || []).forEach(function (f) { String(f.quem).split('|').forEach(function (q) { (por[f.arq || 0] = por[f.arq || 0] || {})[q] = 1; vozes[q] = 1; }); });
    var v = Object.keys(vozes); if (!v.length) return ''; if (v.every(function (q) { return ((pessoas || {})[q] || {}).papel === 'profissional'; })) return 'ditado';
    return Object.keys(por).every(function (a) { return Object.keys(por[a]).length === 1; }) ? 'mensagens' : '';
  }

  // ───────────────────────── 3. preencher
  function linhaZero(r) {
    var d = r.quando instanceof Date ? r.quando : new Date(r.quando), sem = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'][d.getDay()];
    return 'data da conversa: ' + dataBr(d) + ' (' + sem + ')' + (r.semHora ? '' : '; início: ' + hora(d)) + (r.dur ? '; duração: ' + Math.max(1, Math.round(r.dur / 60)) + ' min' : '') + (r.modo ? '; ' + r.modo : '') + (r.eu ? '; profissional: ' + r.eu : '') + (r.cliente ? '; cliente: ' + r.cliente : '') + (r.nomes && r.nomes.length ? '; outros nomes e termos: ' + r.nomes.join(', ') : '') + '.';
  }
  var ACENTOS = 'A sua resposta anterior veio sem os acentos do português. Responda de novo, no mesmo formato JSON, com todos os acentos (você, não, informações, até).';
  function dois(n) { return (n < 10 ? '0' : '') + n; }
  function dataBr(d) { return dois(d.getDate()) + '/' + dois(d.getMonth() + 1) + '/' + d.getFullYear(); }
  function hora(d) { return dois(d.getHours()) + ':' + dois(d.getMinutes()); }

  function perguntas(campos) { return campos.filter(function (c) { return c.uso === 'campo' && !c.igualA && !c.assinatura; }); }
  function paraAIA(c) { return { id: c.id, nome: c.nome, tipo: c.tipo, dica: c.dica, opcoes: c.opcoes ? c.opcoes.map(function (o) { return o.rotulo; }) : undefined, colunas: c.tabela ? c.tabela.colunas : undefined, escolhas: c.escolhas, exemplo: c.exemplo && (c.tipo === 'longo' || c.tipo === 'lista') ? c.exemplo : undefined }; }
  function chave(nome) { return D.semAcento(nome).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }

  var EMPRESA = /empresa|raz[aã]o|escrit[oó]rio|contratad[ao]|ag[eê]ncia|est[uú]dio|cl[ií]nica|loja|fantasia|testemunha/i; // «Responsável» é a pessoa; «Contratada» pode ser a firma dela
  /** c = { ia, campos, falas, pessoas, registro, fixos, sinal, avisa } → respostas por campo, já conferidas */
  function preenche(c) {
    var r = {}, ir = [], reg = linhaZero(c.registro), vocab = (c.registro.nomes || []).concat(c.registro.cliente || [], c.registro.eu || []), d0 = c.registro.quando instanceof Date ? c.registro.quando : new Date(c.registro.quando);
    perguntas(c.campos).forEach(function (f) {
      if (f.quem === 'profissional') { var v = (c.fixos || {})[chave(f.nome)] || (f.tipo === 'nome' && !EMPRESA.test(f.nome) && c.registro.eu) || ''; r[f.id] = v ? { status: 'fixo', partes: [{ v: v, provas: [], avisos: [], fixo: true }], marcas: [], nota: '' } : { status: 'nao_dito', partes: [], marcas: [], nota: '', faltaFixo: true }; return; }
      if (f.quem === 'registro' && f.tipo === 'data') { r[f.id] = { status: 'registro', partes: [{ v: dataBr(d0), provas: [], avisos: [], registro: true }], marcas: [], nota: '' }; return; }
      ir.push(paraAIA(f));
    });
    if (!ir.length || !c.falas.length) { ir.forEach(function (f) { r[f.id] = { status: 'nao_dito', partes: [], marcas: [], nota: '' }; }); return Promise.resolve(r); }
    var L = I.linhas(c.falas, function (id) { return paraIA(c.pessoas, id); }, c.arquivos), lotes = [], i; for (i = 0; i < ir.length; i += 40) lotes.push(ir.slice(i, i + 40));
    function lote(fs, volta) {
      return c.ia.escreve(I.pedidoPreencher(fs, L, { registro: reg }), { sinal: c.sinal, limite: 240000, serve: function (j) { return !Array.isArray(j.campos) ? false : I.semAcentos(JSON.stringify(j.campos.map(function (x) { return x && x.partes; }))) ? ACENTOS : true; } }).then(function (j) {
        var veio = {}; j.campos.forEach(function (x) { if (x && x.id !== undefined) veio[String(x.id).toLowerCase()] = 1; }); var o = I.confere(fs, j, c.falas, { registro: reg, vocab: vocab }), falta = fs.filter(function (f) { return !veio[f.id]; });
        fs.forEach(function (f) { r[f.id] = o[f.id]; }); c.nomes = (c.nomes || []).concat(Array.isArray(j.nomes) ? j.nomes.filter(function (x) { return typeof x === 'string' && x.length < 80; }).slice(0, 80) : []); if (falta.length && !volta) return lote(falta, 1);
      });
    }
    return Promise.all(lotes.map(function (l) { return lote(l, 0); })).then(function () {
      var doDia = function (p) { var v = p.provas[0], x = v && c.falas[v.fala - 1], a = c.arquivos && c.arquivos.length > 1 && x && c.arquivos[x.arq]; return a && a.quando ? new Date(a.quando) : d0; }; // «sexta» conta do dia daquele áudio
      perguntas(c.campos).forEach(function (f) { // prazo dito de boca vira sugestão de data, nunca troca sozinha
        var x = r[f.id]; if (!x) return; x.partes.forEach(function (p) { if (p.cel) p.cel.forEach(function (t, k) { var s = /prazo|data|quando|at[eé]/i.test(f.tabela.colunas[k] || '') && I.dataRelativa(t, doDia(p)); if (s) { p.sugere = p.sugere || {}; p.sugere[k] = s + I.horaDita(t); } }); else if (f.tipo === 'data' || /prazo/i.test(f.nome)) { var s = I.dataRelativa(p.v, doDia(p)); if (s) p.sugere = s + I.horaDita(p.v); } });
      });
      perguntas(c.campos).forEach(function (f) { var x = r[f.id]; if (x) x.partes.forEach(function (p) { var d = p.provas.filter(function (v) { return String(v.quem).indexOf('|') > 0; })[0]; if (d && citaPessoa(p, d.quem.split('|'), c.pessoas)) p.avisos.push({ t: 'voz', n: d.fala, x: 'Não deu para saber quem falou este trecho, se ' + rotulo(c.pessoas, d.quem) + '. Ouça e confira o nome.' }); }); });
      return r;
    });
  }

  // ───────────────────────── 4. ouvir de novo o que é crítico, sem saber o que o primeiro entendeu
  function escuta(c) {
    var campos = perguntas(c.campos), itens = I.paraOuvir(campos, c.respostas, c.falas, { dur: S.duracao(c.fita), max: c.max || 24 }), por = {}; campos.forEach(function (f) { por[f.id] = f; });
    var nomes = I.paraOuvirNomes(c.ouvidos || [], c.falas, { dur: S.duracao(c.fita), max: Math.min(10, (c.max || 24) - itens.length) }); c.nomesEscuta = {};
    if (!itens.length && !nomes.length) return Promise.resolve({ ouvidos: 0, diferentes: 0 });
    return c.ia.escuta(itens.concat(nomes).map(function (x) { return { mp3: S.fatia(c.fita, x.i, x.f), n: I.fatias(x.dito).length }; }), c.sinal).then(function (tx) {
      var n = { ouvidos: 0, diferentes: 0 }; nomes.forEach(function (x, k) { var t = tx[itens.length + k]; if (t) c.nomesEscuta[x.nome] = t.slice(0, 4000); });
      itens.forEach(function (x, k) {
        var p = c.respostas[x.campo] && c.respostas[x.campo].partes[x.parte]; if (!p || tx[k] === null) return; var res = I.comparaEscuta(por[x.campo], p, tx[k], x.dito), PIOR = { igual: 0, inaudivel: 1, diferente: 2 };
        if (!p.escuta || PIOR[res] > PIOR[p.escuta.r]) p.escuta = { r: res, texto: tx[k], i: x.i, f: x.f }; if (res !== 'inaudivel') n.ouvidos++;
        if (res === 'diferente') { n.diferentes++; p.avisos.push({ t: 'escuta', x: 'Uma segunda escuta entendeu outra coisa: «' + tx[k].slice(0, 160) + '»' }); }
      });
      return n;
    });
  }

  // ───────────────────────── 5. concordância num modelo que serviu para outra pessoa
  function comRespostas(doc, campos, respostas) { // {parágrafo: [[a, b, texto novo]]}
    var por = {}; campos.forEach(function (c) { if (c.uso !== 'campo' || !c.alvos) return; var r = respostas[c.igualA || c.id]; c.alvos.forEach(function (a) { (por[a.par] = por[a.par] || []).push([a.a, a.b, r && r.partes.length ? r.partes.map(I.textoDaParte).join(' ') : '____']); }); (c.some || []).forEach(function (id) { (por[id] = por[id] || []).push([0, 1e9, '']); }); }); return por;
  }
  function concordancia(c) {
    var doc = c.doc, por = comRespostas(doc, c.campos, c.respostas), exemplo = c.campos.filter(function (f) { return f.forma === 'exemplo' && f.uso === 'campo'; }); if (!exemplo.length) return Promise.resolve([]);
    var L = []; doc.paras.forEach(function (p) { if (!p.texto.trim()) return; var t = p.texto; (por[p.id] || []).slice().sort(function (x, y) { return y[0] - x[0]; }).forEach(function (f) { t = t.slice(0, f[0]) + '⟦' + f[2] + '⟧' + t.slice(f[1]); }); if (t.replace(/⟦[^⟧]*⟧/g, '').trim()) L.push('P' + p.id + ' | ' + t.replace(/\s*\n\s*/g, ' / ')); });
    var quem = perguntas(c.campos).filter(function (f) { return f.tipo === 'nome'; }).map(function (f) { var r = c.respostas[f.id]; return f.nome + ': ' + (r && r.partes.length ? r.partes[0].v : 'não informado') + (f.exemplo ? ' (antes era ' + f.exemplo + ')' : ''); }).join('; ');
    return c.ia.json(I.SEGUNDO, I.pedidoConcordancia(L.join('\n').slice(0, 80000), quem || 'não informado'), { sinal: c.sinal, max: 8000, serve: function (j) { return Array.isArray(j.ajustes); } }).then(function (j) {
      var o = [], visto = {}; j.ajustes.slice(0, 60).forEach(function (a) {
        var p = doc.paras[+a.p], de = String(a.de || '').trim(), para = String(a.para || '').trim(); if (!p || !de || !I.trocaDeConcordancia(de, para)) return;
        var i = -1, vez = [], livre = function (k) { return !(por[p.id] || []).some(function (f) { return k < f[1] && k + de.length > f[0]; }); }; while ((i = p.texto.indexOf(de, i + 1)) >= 0) if (livre(i) && !/[A-Za-zÀ-ÿ0-9]/.test((p.texto[i - 1] || '') + (p.texto[i + de.length] || ''))) vez.push(i);
        if (!vez.length) return; var k0 = vez.filter(function (x) { return !visto[p.id + ':' + x]; })[0]; if (k0 === undefined) return; visto[p.id + ':' + k0] = 1;
        o.push({ par: p.id, a: k0, b: k0 + de.length, de: de, para: para, certo: vez.length === 1, volta: p.texto.slice(Math.max(0, k0 - 40), k0 + de.length + 40) });
      }); return o;
    });
  }

  // ───────────────────────── o que sobrou do cliente antigo num modelo que veio preenchido
  var COMUM = /^(janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|segunda|terça|quarta|quinta|sexta|sábado|domingo|cliente|contratante|contratad[oa]|reclamante|reclamad[oa]|autor[a]?|réu|ré|estado|município|cidade|brasil|whatsapp|word|internet|carteira|trabalho|justiça|lei|código|fgts|inss|clt)$/i;
  /** Nomes próprios e números que o texto antigo trazia e que a resposta nova não traz. */
  function antigos(campos, respostas) {
    var novo = resumo(campos, respostas).toLowerCase(), o = [];
    function poe(x) { x = x.trim().replace(/[.,;:]+$/, ''); if (x.length > 3 && novo.indexOf(x.toLowerCase()) < 0 && o.indexOf(x) < 0) o.push(x); }
    campos.forEach(function (c) {
      if (c.forma !== 'exemplo' || c.uso !== 'campo' || !c.exemplo) return; if (c.tipo !== 'longo' && c.tipo !== 'lista') { poe(c.exemplo); return; }
      var re = /[A-ZÀ-Ý][a-zà-ÿ]+(?:(?:\s+(?:d[aeo]s?|e))?\s+[A-ZÀ-Ý][a-zà-ÿ]+)*/g, m; while ((m = re.exec(c.exemplo))) { var ini = /(^|[.!?:\n]\s*)$/.test(c.exemplo.slice(0, m.index)), w = m[0].split(/\s+/); if ((ini && w.length < 2) || w.every(function (x) { return COMUM.test(x) || x.length < 3; })) continue; if (ini && w.length === 2 && COMUM.test(w[0])) continue; poe(m[0]); }
      (c.exemplo.match(/\d[\d./-]{4,}\d/g) || []).forEach(poe);
    });
    return o;
  }

  // ───────────────────────── 6. mensagem para o cliente
  var FALTA_CONFIRMAR = ' (a confirmar)';
  function resumo(campos, respostas) { return perguntas(campos).map(function (f) { var r = respostas[f.id], t = r && r.partes.length ? r.partes.map(I.textoDaParte).join('; ') : ''; return t ? '- ' + f.nome + ': ' + t + (r.status !== 'pedido' ? '' : r.ok && t.slice(-FALTA_CONFIRMAR.length) !== FALTA_CONFIRMAR ? ' (confirmado pelo profissional)' : ' (pedido, ainda sem resposta)') : ''; }).filter(Boolean).join('\n'); }
  var SOBRA = /^(?:outras? |demais )?(?:observa[cç][oõ]es|observa[cç][aã]o|anota[cç][oõ]es|coment[aá]rios|informa[cç][oõ]es (?:adicionais|complementares))/i; // lugar para o que sobra: vazio não é pergunta esquecida
  function faltas(campos, respostas) { return perguntas(campos).filter(function (f) { var r = respostas[f.id]; return (!r || !r.partes.length) && !(r && r.dispensa) && f.quem === 'conversa' && !SOBRA.test(f.nome); }); }
  var VAGAS = /^(d[aeo]s?|em|n[ao]|por|para|com|ou|nome|numero|cliente|empresa|completo|atual|combinad[oa]s?)$/;
  /** O texto fala deste campo? Procura o começo das palavras do nome dele. */
  function falaDe(t, nome) {
    var m = I.fatias(t), w = I.fatias(nome).filter(function (x) { return x.length > 1; }), fortes = w.filter(function (x) { return !VAGAS.test(x); });
    return (fortes.length ? fortes : w).some(function (x) { var k = x.length < 5 ? x : x.slice(0, Math.min(6, x.length - 1)); return m.some(function (y) { return x.length < 4 ? y === x : y.indexOf(k) === 0; }); });
  }
  /** Campos em branco que a mensagem não parece pedir: lembrete para quem lê, não acusação. */
  function foraDaMensagem(t, campos, respostas) { return faltas(campos, respostas).map(function (f) { return f.nome; }).filter(function (n) { return !falaDe(t, n); }); }
  /** As perguntas entram por aqui, uma por campo em branco: escrita corrida, a IA esquecia alguma. O que o texto já pergunta não se repete. */
  function comPerguntas(t, lista) {
    var q = (Array.isArray(lista) ? lista : []).map(function (p) { return { c: I.limpaTexto(p && p.campo), p: I.limpaTexto(p && p.pergunta).replace(/\*+/g, '').replace(/\s*[—–]\s*/g, ', ').replace(/^\s*\d{1,2}[.)]\s*/, '').replace(/\s+/g, ' ') }; });
    q = q.filter(function (x, k) { return x.p && !(/\?/.test(t) && x.c && falaDe(t, x.c)) && q.findIndex(function (y) { return y.p === x.p; }) === k; }).slice(0, 8); if (!q.length) return t;
    return t.trim() + '\n\nPara completar o documento, me responda, por favor:\n' + (q.length < 2 ? q[0].p : q.map(function (x, k) { return (k + 1) + '. ' + x.p; }).join('\n'));
  }
  function mensagem(c) {
    var L = c.falas ? I.linhas(c.falas, function (id) { return paraIA(c.pessoas || {}, id); }, c.arquivos) : '', res = resumo(c.campos, c.respostas), fl = faltas(c.campos, c.respostas).map(function (f) { return f.nome; });
    return c.ia.escreve(I.pedidoMensagem(res, { eu: c.registro.eu, cliente: c.registro.cliente || nomeDoCliente(c), faltas: fl.slice(0, 12), conversa: L }), { sinal: c.sinal, max: 4000, serve: function (j) { return typeof j.mensagem !== 'string' || j.mensagem.trim().length < 20 ? false : I.semAcentos(j.mensagem + ' ' + (Array.isArray(j.perguntas) ? j.perguntas : []).map(function (p) { return (p && p.pergunta) || ''; }).join(' ')) ? ACENTOS : true; } }).then(function (j) {
      var t = I.limpaTexto(j.mensagem).replace(/\*+/g, '').replace(/\s*[—–]\s*/g, ', ').replace(/\n{3,}/g, '\n\n'); if (!/(^|\n)\s*2[.)]\s/.test(t)) t = t.replace(/(^|\n)\s*1[.)]\s+/, '$1'); t = comPerguntas(t, j.perguntas); // uma pergunta só não precisa de número
      var nums = I.faltamNumeros(t.replace(/(^|\n)\s*\d{1,2}[.)]\s/g, '$1'), res + ' ' + L + ' ' + linhaZero(c.registro) + ' ' + fl.join(' '), 'texto');
      return { texto: t, avisos: nums.length ? ['Confira: ' + (nums.length > 1 ? 'os números ' + nums.join(', ') + ' não foram ditos' : 'o número ' + nums[0] + ' não foi dito') + ' na conversa.'] : [] };
    });
  }
  /** Anexo: a transcrição com quem falou e quando, a autorização da gravação e as respostas com o segundo de cada uma. */
  function anexo(c) {
    var b = [{ t: 'titulo', x: c.ditado ? 'Transcrição do ditado' : 'Transcrição da conversa' }, { t: 'meta', x: 'Documento: ' + c.nome }, { t: 'meta', x: 'Data: ' + dataBr(new Date(c.registro.quando)) + (c.registro.semHora ? '' : ', ' + hora(new Date(c.registro.quando))) + ' · Duração: ' + I.relogio(c.registro.dur || 0) }, { t: 'meta', x: 'Participantes: ' + Object.keys(c.pessoas).map(function (q) { return rotulo(c.pessoas, q); }).join(', ') }];
    if (c.ensaio) b.push({ t: 'meta', x: 'ENSAIO: conversa fictícia, sem valor de registro.' });
    b.push({ t: 'secao', x: 'Autorização da gravação' }, { t: 'p', x: c.autorizacao && !c.autorizacao.nega ? 'Dita aos ' + I.relogio(c.autorizacao.i) + ', por ' + rotulo(c.pessoas, c.autorizacao.quem) + ': «' + c.autorizacao.texto + '»' : c.autorizacaoEscrita || 'Não localizada na gravação.' });
    b.push({ t: 'secao', x: 'De onde saiu cada informação' }); perguntas(c.campos).forEach(function (f) { var r = c.respostas[f.id]; if (!r || !r.partes.length) return; var h = []; r.partes.forEach(function (p) { p.provas.forEach(function (x) { var s = I.relogio(x.i); if (h.indexOf(s) < 0) h.push(s); }); }); b.push({ t: 'p', x: f.nome + ': ' + (h.length ? h.slice(0, 8).join(', ') : r.status === 'registro' ? 'dados do registro' : r.status === 'fixo' ? 'dados do profissional' : 'escrito pelo profissional') }); });
    b.push({ t: 'secao', x: c.ditado ? 'Ditado' : 'Conversa' }); c.falas.forEach(function (f) { b.push({ t: 'fala', hora: I.relogio(f.i), quem: rotulo(c.pessoas, f.quem), x: f.texto }); });
    b.push({ t: 'meta', x: 'Transcrição automática feita por inteligência artificial. Pode conter erros.' });
    return D.novo(b, { titulo: 'Transcrição · ' + c.nome });
  }
  function nomeDoCliente(c) { var q = c.pessoas || {}, k = Object.keys(q).filter(function (x) { return q[x].papel === 'cliente' && q[x].nome; })[0]; return k ? q[k].nome : ''; }

  /** Os nomes que só o áudio contou e que ninguém confirmou ainda. c = a conversa guardada. */
  function ouvidos(c, falas) { var r = c.registro; return c.respostas && falas.length ? I.nomesOuvidos(perguntas(c.modelo.campos), c.respostas, falas, { vocab: (r.nomes || []).concat(r.cliente || [], r.eu || []), ia: c.nomesIA, escutas: c.nomesEscuta }) : []; }
  /** O que ainda pede os olhos da pessoa, em ordem de gravidade. */
  function pendencias(campos, respostas) {
    var G = { 'sem-prova': 0, numero: 0, digito: 0, nome: 0, escuta: 0, voz: 0, conflito: 1, deduzido: 1, pedido: 1, grafia: 2, ano: 2 }, o = [];
    perguntas(campos).forEach(function (f) { var r = respostas[f.id]; if (!r || r.ok) return; var g = 9; r.partes.forEach(function (p) { (p.avisos || []).forEach(function (a) { g = Math.min(g, G[a.t] === undefined ? 2 : G[a.t]); }); }); if (g < 9) o.push({ id: f.id, g: g }); });
    return o.sort(function (a, b) { return a.g - b.g; });
  }

  return { transcreve: transcreve, porArquivo: porArquivo, pessoas: pessoas, vozes: vozes, mudaVoz: mudaVoz, semDono: semDono, rotulo: rotulo, paraIA: paraIA, autorizacao: autorizacao, semConversa: semConversa, linhaZero: linhaZero, dataBr: dataBr, hora: hora, perguntas: perguntas, chave: chave, preenche: preenche, escuta: escuta, concordancia: concordancia, antigos: antigos, resumo: resumo, FALTA_CONFIRMAR: FALTA_CONFIRMAR, faltas: faltas, foraDaMensagem: foraDaMensagem, mensagem: mensagem, anexo: anexo, ouvidos: ouvidos, pendencias: pendencias, nomeDoCliente: nomeDoCliente, PAPEL: PAPEL };
});
