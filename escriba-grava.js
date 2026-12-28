/**
 * Escriba IA — de onde vem o som: microfone, reunião no computador (aba + microfone) ou arquivo pronto.
 * O som passa direto do AudioWorklet para o worker, que codifica e guarda a cada 5 segundos.
 */
window.EscribaGrava = (function () {
  'use strict';
  const S = window.EscribaSom;
  function Erro(tipo, msg) { const e = new Error(msg); e.tipo = tipo; return e; }
  const temMic = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.AudioWorkletNode && window.Worker);
  // Compartilhar o som de uma aba só existe em Chrome, Edge e parentes, no computador.
  const temReuniao = () => temMic() && !!navigator.mediaDevices.getDisplayMedia && /Chrome\//.test(navigator.userAgent) && !/Mobile|Android/.test(navigator.userAgent);

  function erroMic(e) {
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return Erro('permissao', 'O navegador não deixou usar o microfone. Clique no cadeado ao lado do endereço, permita o microfone e tente de novo.');
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return Erro('sem-mic', 'Não achei um microfone neste aparelho. Conecte um e tente de novo.');
    if (n === 'NotReadableError' || n === 'AbortError') return Erro('ocupado', 'Outro programa está usando o microfone. Feche a chamada ou o gravador aberto e tente de novo.');
    return Erro('mic', 'O microfone não abriu. Recarregue a página e tente de novo.');
  }

  /** o = { id, modo: 'mic' | 'reuniao', seq, aoNivel, aoSalvo, aoSolto, aoSemEspaco, aoCair(motivo) } */
  async function inicia(o) {
    let tela = null, mic = null; const dois = o.modo === 'reuniao';
    if (dois) {
      try { tela = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 1, width: 320 }, audio: { suppressLocalAudioPlayback: false }, systemAudio: 'include', surfaceSwitching: 'exclude', selfBrowserSurface: 'exclude' }); }
      catch (e) { throw e && e.name === 'NotAllowedError' ? Erro('desistiu', 'Nenhuma aba foi escolhida. Clique de novo e escolha a aba da reunião.') : Erro('tela', 'O navegador não abriu a escolha da aba. Use o Chrome ou o Edge no computador.'); }
      if (!tela.getAudioTracks().length) { tela.getTracks().forEach((t) => t.stop()); throw Erro('aba-muda', 'A aba veio sem som. Escolha a aba da reunião e deixe marcado «Compartilhar também o áudio da guia».'); }
      tela.getVideoTracks().forEach((t) => { t.enabled = false; });
    }
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: dois, noiseSuppression: dois, autoGainControl: true, channelCount: 1 } }); }
    catch (e) { if (tela) tela.getTracks().forEach((t) => t.stop()); throw erroMic(e); }
    const AC = window.AudioContext || window.webkitAudioContext, ctx = new AC(); let worker = null, fechado = false, trava = null;
    function solta() { [mic, tela].forEach((s) => { if (s) s.getTracks().forEach((t) => { t.onended = null; t.stop(); }); }); ctx.onstatechange = null; ctx.close().catch(() => {}); if (trava) trava.release().catch(() => {}); trava = null; document.removeEventListener('visibilitychange', acorda); }
    async function acorda() { if (document.visibilityState !== 'visible' || !navigator.wakeLock || fechado) return; try { trava = await navigator.wakeLock.request('screen'); } catch (e) { /* bateria fraca: segue sem */ } }
    try {
      await ctx.resume(); await ctx.audioWorklet.addModule('gravador-worklet.js');
      worker = new Worker('escriba-som-worker.js');
      const no = new AudioWorkletNode(ctx, 'escriba-captura', { numberOfInputs: 2, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { dois } }), mudo = ctx.createGain(); mudo.gain.value = 0; no.connect(mudo).connect(ctx.destination);
      const canal = new MessageChannel(); worker.postMessage({ tipo: 'abre', id: o.id, lados: dois ? 2 : 1, fs: ctx.sampleRate, seq: o.seq || 0, porta: canal.port2 }, [canal.port2]); no.port.postMessage({ porta: canal.port1 }, [canal.port1]);
      let aoFim = null; const g = { seg: 0, pausado: false, dois };
      worker.onmessage = (e) => { const m = e.data; if (m.tipo === 'nivel') { g.seg = m.seg; o.aoNivel(m); } else if (m.tipo === 'salvo') o.aoSalvo(m); else if (m.tipo === 'solto') o.aoSolto(m); else if (m.tipo === 'sem-espaco') o.aoSemEspaco(m); else if (m.tipo === 'fim' && aoFim) aoFim(m); else if (m.tipo === 'erro') o.aoCair('erro'); };
      worker.onerror = () => { if (!fechado) o.aoCair('erro'); };
      ctx.createMediaStreamSource(mic).connect(no, 0, 0); if (tela) ctx.createMediaStreamSource(tela).connect(no, 0, 1);
      mic.getTracks().forEach((t) => { t.onended = () => { if (!fechado) o.aoCair('mic'); }; }); if (tela) tela.getTracks().forEach((t) => { t.onended = () => { if (!fechado) o.aoCair('aba'); }; });
      ctx.onstatechange = () => { if (!fechado && ctx.state === 'interrupted') o.aoCair('interrompido'); };
      acorda(); document.addEventListener('visibilitychange', acorda);
      g.pausa = (sim) => { g.pausado = sim; worker.postMessage({ tipo: 'pausa', sim }); };
      g.termina = () => { if (fechado) return Promise.resolve({ seg: g.seg }); fechado = true; return new Promise((ok) => { const t = setTimeout(() => { solta(); worker.terminate(); ok({ seg: g.seg, forcado: true }); }, 6000); aoFim = (m) => { clearTimeout(t); solta(); worker.terminate(); ok({ seg: m.seg }); }; no.port.postMessage({ parar: true }); }); };
      return g;
    } catch (e) { fechado = true; solta(); if (worker) worker.terminate(); throw e.tipo ? e : Erro('som', 'O gravador não abriu neste navegador. Atualize o navegador ou grave no celular e envie o arquivo.'); }
  }

  // ───────────────────────── arquivos prontos (áudio ou vídeo) → a mesma fita
  const MAX_H = 4, MAX_INTEIRO = 1.5; // horas: no total; e quando o navegador só sabe decodificar o arquivo inteiro na memória
  /** Deixa a tela respirar sem setTimeout: em aba de fundo ele só acorda uma vez por segundo, e a leitura se arrastaria. */
  const cede = () => new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
  async function porMediabunny(arq, bloco, sinal) {
    const M = await import('./vendor/mediabunny.min.mjs'), ent = new M.Input({ source: new M.BlobSource(arq), formats: M.ALL_FORMATS });
    const tr = await ent.getPrimaryAudioTrack(); if (!tr) throw Erro('sem-som', 'não tem som');
    if (!(await tr.canDecode())) throw Erro('codec', 'codec'); const dur = await tr.computeDuration(); if (dur > MAX_H * 3600) throw Erro('longo', 'passa de ' + MAX_H + ' horas');
    let buf = null, k = 0, n = 0, relogio = performance.now();
    for await (const s of new M.AudioSampleSink(tr).samples()) {
      if (sinal.aborted) { s.close(); throw Erro('parou', 'Parado.'); }
      const q = s.numberOfFrames, c = s.numberOfChannels, mono = new Float32Array(q); if (!buf || buf.length < q) buf = new Float32Array(q);
      for (k = 0; k < c; k++) { s.copyTo(buf, { planeIndex: k, format: 'f32-planar' }); for (let i = 0; i < q; i++) mono[i] += buf[i] / c; }
      const r = s.sampleRate, t = s.timestamp; s.close(); await bloco(mono, r, dur ? Math.min(1, t / dur) : 0); n += q; if (performance.now() - relogio > 40) { await cede(); relogio = performance.now(); }
    }
    if (!n) throw Erro('vazio', 'está vazio');
  }
  /** Decodifica um arquivo inteiro na memória, já em 16 kHz quando o navegador deixa: três vezes menos memória que na taxa da placa de som. */
  async function inteiro(bytes) {
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext, AC = window.AudioContext || window.webkitAudioContext; let ctx; try { ctx = new OC(1, 1, S.FS); } catch (e) { ctx = new AC(); }
    try { return await ctx.decodeAudioData(bytes); } finally { if (ctx.close) ctx.close().catch(() => {}); }
  }
  async function porNavegador(arq, bloco) {
    const pesado = () => Erro('grande', 'é grande demais para este navegador: use o Chrome no computador, ou divida o áudio'); if (arq.size > 300e6) throw pesado(); let b, dur = 0;
    try { const M = await import('./vendor/mediabunny.min.mjs'), tr = await new M.Input({ source: new M.BlobSource(arq), formats: M.ALL_FORMATS }).getPrimaryAudioTrack(); dur = tr ? await tr.computeDuration() : 0; } catch (e) { /* formato que só o navegador conhece */ }
    if (dur > MAX_H * 3600) throw Erro('longo', 'passa de ' + MAX_H + ' horas'); if (dur > MAX_INTEIRO * 3600) throw pesado();
    try { b = await inteiro(await arq.arrayBuffer()); } catch (e) { throw Erro('codec', 'não abriu como áudio neste navegador (se ele toca em outro programa, converta para .mp3 e traga de novo)'); }
    if (b.duration > MAX_H * 3600) throw Erro('longo', 'passa de ' + MAX_H + ' horas');
    const Q = b.sampleRate * 10; for (let i = 0; i < b.length; i += Q) { const m = new Float32Array(Math.min(Q, b.length - i)); for (let c = 0; c < b.numberOfChannels; c++) { const x = b.getChannelData(c); for (let k = 0; k < m.length; k++) m[k] += x[i + k] / b.numberOfChannels; } await bloco(m, b.sampleRate, i / b.length); }
  }
  /** O volume de uma fita nossa que voltou como arquivo: decodifica de 5 em 5 minutos (cada quadro é independente), então a memória não cresce com a duração. */
  async function volume(mp3, sinal, diz) {
    const dur = S.duracao(mp3), env = new Uint8Array(Math.round(dur * S.POR_SEG)).fill(120), Q = 300;
    for (let t = 0; t < dur; t += Q) { if (sinal.aborted) throw Erro('parou', 'Parado.'); diz(t / dur); const f = S.fatia(mp3, t, t + Q), b = await inteiro(f.slice().buffer).catch(() => null); if (!b) return env; const x = b.getChannelData(0), y = b.sampleRate === S.FS ? x : new S.Reamostra(b.sampleRate).passa(x, true), e = new S.Envelope().passa(y, true), p = Math.round(t * S.POR_SEG); env.set(e.subarray(0, Math.max(0, Math.min(e.length, Math.round(Math.min(Q, dur - t) * S.POR_SEG), env.length - p))), p); }
    return env;
  }
  /** Lê uma lista de arquivos e devolve uma fita só: { mp3, mix, arquivos: [{ i, f, nome, quando }] , recusados } */
  async function importa(arqs, op) {
    const pecas = [], envs = [], lista = [], recusados = []; let t = 0;
    const W = Math.max(1, Math.min(matchMedia('(pointer: coarse)').matches ? 2 : 4, (navigator.hardwareConcurrency || 4) - 1)), wks /* cada um ocupa mais de 100 MB: no celular, só dois */ = Array.from({ length: W }, () => new Worker('escriba-som-worker.js')); let vez = 0;
    const codifica = (pcm, pre, nq) => new Promise((ok, no) => { const w = wks[vez++ % W], id = vez, ouve = (e) => { if (e.data.n !== id) return; w.removeEventListener('message', ouve); if (e.data.tipo === 'pedaco') ok(e.data.mp3); else no(Erro('som', e.data.msg)); }; w.addEventListener('message', ouve); w.postMessage({ tipo: 'pedaco', n: id, pcm: pcm.buffer, pre, nq }, [pcm.buffer]); });
    try {
      for (let a = 0; a < arqs.length; a++) {
        const arq = arqs[a], diz = (p) => op.avisa({ arquivo: a, de: arqs.length, nome: arq.name, parte: p }); diz(0);
        try {
          if (!arq.size) throw Erro('vazio', 'está vazio');
          const cab = new Uint8Array(await arq.slice(0, 4320).arrayBuffer()); let mp3, env;
          const faz = async (motor) => {
            let ra = null, taxa = 0, junto = null, nj = 0; const ev = new S.Envelope(), envP = [], fila = [], NQ = 1500, P = S.PRE;
            const pcm = new Int16Array((NQ + 2 * P + 2) * S.AMOSTRAS); let np = 0, ini = 0; // mesa fixa: `pcm[0]` é a amostra `ini`, e `np` amostras estão ocupadas
            const poe = (y) => { if (!y.length) return; envP.push(ev.passa(y, false)); for (let k = 0; k < y.length;) { const q = Math.min(y.length - k, pcm.length - np); pcm.set(S.paraInt16(y.subarray(k, k + q)), np); np += q; k += q; solta(false); } };
            const passa = () => { if (nj) poe(ra.passa(junto.slice(0, nj), false)); nj = 0; }; // de meio em meio segundo, e não pacote a pacote
            let q0 = 0; const solta = (fim) => {
              const tot = ini + np; for (;;) {
                const nq = fim ? Math.min(NQ, Math.ceil(tot / S.AMOSTRAS) - q0) : NQ; if (nq <= 0 || (!fim && tot < (q0 + nq + P) * S.AMOSTRAS)) break;
                const pre = Math.min(q0, P), de = (q0 - pre) * S.AMOSTRAS, ate = Math.min(tot, (q0 + nq + P) * S.AMOSTRAS), corte = new Int16Array((nq + pre + P) * S.AMOSTRAS); corte.set(pcm.subarray(de - ini, ate - ini)); fila.push(codifica(corte, pre, nq)); q0 += nq;
                const guarda = Math.max(0, (q0 - P) * S.AMOSTRAS); if (guarda > ini) { pcm.copyWithin(0, guarda - ini, np); np -= guarda - ini; ini = guarda; } if (fim && q0 >= Math.ceil(tot / S.AMOSTRAS)) break;
              }
            };
            await motor(arq, async (m, fs, p) => { if (op.sinal.aborted) throw Erro('parou', 'Parado.'); if (!ra || taxa !== fs) { if (ra) { passa(); poe(ra.passa(new Float32Array(0), true)); } ra = new S.Reamostra(fs); taxa = fs; junto = new Float32Array(Math.ceil(fs / 2)); } for (let k = 0; k < m.length;) { const q = Math.min(m.length - k, junto.length - nj); junto.set(m.subarray(k, k + q), nj); nj += q; k += q; if (nj === junto.length) passa(); } if (fila.length > 6) await fila[fila.length - 5]; diz(p); }, op.sinal);
            if (!ra) throw Erro('vazio', 'está vazio'); passa(); poe(ra.passa(new Float32Array(0), true)); envP.push(ev.passa(new Float32Array(0), true)); solta(true); mp3 = S.junta(await Promise.all(fila)); env = S.junta(envP);
          };
          if (S.pareceFita(cab) && arq.size % S.BYTES === 0) { mp3 = new Uint8Array(await arq.arrayBuffer()); if (S.duracao(mp3) > MAX_H * 3600) throw Erro('longo', 'passa de ' + MAX_H + ' horas'); env = await volume(mp3, op.sinal, diz); }
          else try { if (typeof AudioDecoder === 'undefined') throw Erro('codec', 'codec'); await faz(porMediabunny); } catch (e) { if (/^(parou|sem-som|longo|vazio)$/.test(e.tipo)) throw e; await faz(porNavegador); }
          const d = S.duracao(mp3); if (d < 1) throw Erro('curto', 'tem menos de 1 segundo');
          const n = Math.round(d * S.POR_SEG), ej = new Uint8Array(n); ej.set(env.subarray(0, n)); if (pecas.length) { const z = S.silencio(0.8); pecas.push(z); envs.push(new Uint8Array(Math.round(S.duracao(z) * S.POR_SEG))); t += S.duracao(z); }
          lista.push(Object.assign({ i: t, f: t + d, nome: arq.name }, quando(arq))); pecas.push(mp3); envs.push(ej); t += d;
        } catch (e) { if (e.tipo === 'parou') throw e; recusados.push(arq.name + ' ' + (e.tipo === 'codec' && e.message === 'codec' ? 'não abriu como áudio neste navegador' : e.tipo ? e.message : 'não abriu')); }
      }
    } finally { wks.forEach((w) => w.terminate()); }
    if (t > MAX_H * 3600) throw Erro('longo', 'Os áudios juntos passam de ' + MAX_H + ' horas. Divida em duas conversas.');
    const mix = new Uint8Array(Math.round(t * S.POR_SEG) + 1); let p = 0; envs.forEach((e) => { mix.set(e.subarray(0, Math.max(0, mix.length - p)), p); p += e.length; });
    return { mp3: S.junta(pecas), mix, arquivos: lista, recusados };
  }
  // 2026-12-22 at 09.14.33, 20261222_091433, 20261222091433 · Samsung: 261222_091433 · escrito à mão: 22-12-2026 14h30
  const HORA = '([01]\\d|2[0-3])', MIN = '([0-5]\\d)(?!\\d{3})', ENTRE = '(?:[ _T.\\-]{1,3}|\\s+(?:at|às|as|à\\(s\\))\\s+';
  const A_M_D = new RegExp('(20\\d\\d)[-_.]?(0[1-9]|1[0-2])[-_.]?([0-2]\\d|3[01])(?:' + ENTRE + '|(?=\\d{6}(?!\\d)))' + HORA + '[.\\-_h:]?' + MIN + ')?'), AMD = /(?:^|\D)(2\d)(0[1-9]|1[0-2])([0-2]\d|3[01])_([01]\d|2[0-3])([0-5]\d)[0-5]\d(?!\d)/, D_M_A = new RegExp('(?:^|\\D)([0-2]?\\d|3[01])[-_.](0?[1-9]|1[0-2])[-_.](20\\d\\d)(?!\\d)(?:' + ENTRE + ')' + HORA + '[.\\-_h:]' + MIN + ')?');
  /** [ano, mês, dia, hora, minuto] que o nome conta, ou null. O Mac guarda «às» em duas letras: junta antes de ler. */
  function dataNoNome(nome) {
    const n = String(nome || '').normalize('NFC'), h = (x) => (x === undefined ? null : +x); let m = A_M_D.exec(n);
    if (m && m[4] && /GMT$/.test(n.slice(0, m.index))) { const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])); return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()]; } // o Zoom escreve a hora de Greenwich
    if (m) return [+m[1], +m[2], +m[3], h(m[4]), h(m[5])]; if ((m = AMD.exec(n))) return [2000 + +m[1], +m[2], +m[3], +m[4], +m[5]]; if ((m = D_M_A.exec(n))) return [+m[3], +m[2], +m[1], h(m[4]), h(m[5])]; return null;
  }
  /**
   * A data que o nome do arquivo conta (WhatsApp, Zoom, Meet, Teams, gravador do celular); senão, a data do arquivo: { quando, semHora }.
   * «PTT-20261207-WA0002» diz só o dia: 0002 é a ordem do áudio, não a hora. A hora vem do arquivo, se ele for do mesmo dia.
   */
  function quando(a) {
    const m = dataNoNome(a.name), t = a.lastModified || Date.now(); if (!m) return { quando: t, semHora: false };
    if (m[3] !== null) return { quando: +new Date(m[0], m[1] - 1, m[2], m[3], m[4]), semHora: false, doNome: true }; const d = new Date(t); if (d.getFullYear() === m[0] && d.getMonth() === m[1] - 1 && d.getDate() === m[2]) return { quando: t, semHora: false, doNome: true };
    return { quando: +new Date(m[0], m[1] - 1, m[2], 12), semHora: true, doNome: true };
  }
  /** Ordem da conversa: pelo nome, que no WhatsApp e no gravador segue o tempo; pelo dia primeiro, quando todos os nomes contam o dia, e pela hora, quando todos a contam. */
  function ordena(arqs) {
    const l = arqs.map((a) => ({ a, d: dataNoNome(a.name), t: a.name.replace(/\.[^.]+$/, '') })), todos = l.every((x) => x.d), horas = todos && l.every((x) => x.d[3] !== null), n = (x) => (todos ? ((x.d[0] * 100 + x.d[1]) * 100 + x.d[2]) * 10000 + (horas ? x.d[3] * 100 + x.d[4] : 0) : 0);
    return l.sort((x, y) => n(x) - n(y) || x.t.localeCompare(y.t, 'pt', { numeric: true })).map((x) => x.a);
  }
  /** A data da conversa: a do áudio mais antigo entre os que contam o dia no nome; se nenhum conta, a do primeiro. */
  function comeco(lista) { return lista.filter((a) => a.doNome).sort((a, b) => a.quando - b.quando)[0] || lista[0]; }
  return { temMic, temReuniao, inicia, importa, quando, ordena, comeco, MAX_H };
})();
