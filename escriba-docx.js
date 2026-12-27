/**
 * Escriba IA — o Word, sem DOM (roda na página e no Node).
 *
 * Abre um .docx, acha os espaços a preencher, troca só o texto deles e devolve o mesmo arquivo.
 * O XML é lido numa árvore que guarda cada etiqueta como veio: o que não é campo sai igual.
 * Ao abrir, o documento é «limpo»: alterações controladas são aceitas e comentários saem, para
 * que nada escondido de um documento antigo vá junto para o cliente novo.
 */
(function (raiz, fabrica) {
  var m = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = m; else raiz.EscribaDocx = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function Recusa(msg) { var e = new Error(msg); e.recusa = true; return e; }

  // ───────────────────────── bytes e ZIP
  function decodeUtf8(b) { var s = new TextDecoder('utf-8', { ignoreBOM: true }).decode(b); return s.charCodeAt(0) === 0xFEFF ? s.slice(1) : s; }
  function encodeUtf8(s) { return new TextEncoder().encode(s); }
  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xffffffff; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function passa(b, fluxo) { return new Response(new Blob([b]).stream().pipeThrough(fluxo)).arrayBuffer().then(function (x) { return new Uint8Array(x); }); }
  function inflateRaw(b) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(Recusa('Este navegador não abre arquivos do Word. Use o Chrome, o Edge, o Firefox ou o Safari atualizados.'));
    return passa(b, new DecompressionStream('deflate-raw'));
  }
  function deflateRaw(b) { try { return passa(b, new CompressionStream('deflate-raw')).catch(function () { return null; }); } catch (e) { return Promise.resolve(null); } }

  function leZip(input) {
    var bytes = input instanceof Uint8Array ? input : new Uint8Array(input), dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), eocd = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return Promise.reject(Recusa('O arquivo está incompleto. Baixe de novo ou peça outra cópia.'));
    var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), ent = [], soma = 0;
    for (var n = 0; n < count; n++) {
      if (p + 46 > bytes.length || dv.getUint32(p, true) !== 0x02014b50) return Promise.reject(Recusa('O arquivo está danificado. Abra no Word, salve de novo e tente outra vez.'));
      var nl = dv.getUint16(p + 28, true);
      ent.push({ path: decodeUtf8(bytes.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/'), met: dv.getUint16(p + 10, true), tam: dv.getUint32(p + 20, true), cheio: dv.getUint32(p + 24, true), lho: dv.getUint32(p + 42, true), senha: !!(dv.getUint16(p + 8, true) & 1) });
      p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    }
    ent = ent.filter(function (e) { soma += e.cheio; return !/\/$/.test(e.path); });
    if (soma > 300e6) return Promise.reject(Recusa('O documento abre em mais de 300 MB. Tire as imagens grandes e tente de novo.'));
    return Promise.all(ent.map(function (e) {
      if (e.senha) throw Recusa('O documento tem senha. Tire a senha no Word e tente de novo.');
      var a = e.lho + 30 + dv.getUint16(e.lho + 26, true) + dv.getUint16(e.lho + 28, true), dado = bytes.subarray(a, a + e.tam);
      if (e.met === 0) return { path: e.path, bytes: dado.slice() };
      if (e.met !== 8) throw Recusa('O documento usa uma compressão que não conheço. Abra no Word, salve de novo e tente outra vez.');
      return inflateRaw(dado).then(function (u) { return { path: e.path, bytes: u }; }, function (er) { throw er.recusa ? er : Recusa('O documento está danificado. Abra no Word, salve de novo e tente outra vez.'); });
    }));
  }
  function escreveZip(itens) {
    var d = new Date(), hora = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31), dia = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    var partes = [], central = [], pos = 0, fila = Promise.resolve();
    itens.forEach(function (f) {
      fila = fila.then(function () {
        var cru = f.bytes, jaVem = /\.(png|jpe?g|gif|zip|docx|xlsx|pdf|webp)$/i.test(f.path);
        return (cru.length > 200 && !jaVem ? deflateRaw(cru) : Promise.resolve(null)).then(function (z) {
          var usa = z && z.length < cru.length ? z : cru, met = usa === cru ? 0 : 8, nome = encodeUtf8(f.path), crc = crc32(cru);
          var h = new Uint8Array(30 + nome.length), v = new DataView(h.buffer), c = new Uint8Array(46 + nome.length), w = new DataView(c.buffer);
          v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x800, true); v.setUint16(8, met, true); v.setUint16(10, hora, true); v.setUint16(12, dia, true); v.setUint32(14, crc, true); v.setUint32(18, usa.length, true); v.setUint32(22, cru.length, true); v.setUint16(26, nome.length, true); h.set(nome, 30);
          w.setUint32(0, 0x02014b50, true); w.setUint16(4, 0x0314, true); w.setUint32(38, 0x81A40000, true); w.setUint16(6, 20, true); w.setUint16(8, 0x800, true); w.setUint16(10, met, true); w.setUint16(12, hora, true); w.setUint16(14, dia, true); w.setUint32(16, crc, true); w.setUint32(20, usa.length, true); w.setUint32(24, cru.length, true); w.setUint16(28, nome.length, true); w.setUint32(42, pos, true); c.set(nome, 46);
          partes.push(h, usa); central.push(c); pos += h.length + usa.length;
        });
      });
    });
    return fila.then(function () {
      var cd = central.reduce(function (a, c) { return a + c.length; }, 0), fim = new Uint8Array(22), e = new DataView(fim.buffer), out = new Uint8Array(pos + cd + 22), o = 0;
      e.setUint32(0, 0x06054b50, true); e.setUint16(8, itens.length, true); e.setUint16(10, itens.length, true); e.setUint32(12, cd, true); e.setUint32(16, pos, true);
      partes.concat(central, [fim]).forEach(function (x) { out.set(x, o); o += x.length; }); return out;
    });
  }

  // ───────────────────────── XML: árvore que guarda cada etiqueta como veio
  // nó = { n: nome, a: etiqueta de abertura crua, f: filhos (nós ou texto cru) ou null, z: etiqueta de fecho }
  function leXml(s) {
    var i = 0, n = s.length, raiz = { n: '', a: '', f: [], z: '' }, pilha = [raiz], topo = raiz, fim, ruim = 'O documento tem uma parte com defeito. Abra no Word, salve de novo e tente outra vez.';
    while (i < n) {
      var lt = s.indexOf('<', i);
      if (lt < 0) { topo.f.push(s.slice(i)); break; }
      if (lt > i) topo.f.push(s.slice(i, lt));
      var c = s.charCodeAt(lt + 1);
      if (c === 33 || c === 63) {
        var alvo = c === 63 ? '?>' : s.substr(lt, 4) === '<!--' ? '-->' : s.substr(lt, 9) === '<![CDATA[' ? ']]>' : '>';
        fim = s.indexOf(alvo, lt); if (fim < 0) throw Recusa(ruim);
        topo.f.push(s.slice(lt, fim + alvo.length)); i = fim + alvo.length; continue;
      }
      if (c === 47) {
        fim = s.indexOf('>', lt); if (fim < 0 || topo.n !== s.slice(lt + 2, fim).trim() || pilha.length < 2) throw Recusa(ruim);
        topo.z = s.slice(lt, fim + 1); pilha.pop(); topo = pilha[pilha.length - 1]; i = fim + 1; continue;
      }
      var q = 0, j = lt + 1, ch;
      for (; j < n; j++) { ch = s.charCodeAt(j); if (q) { if (ch === q) q = 0; } else if (ch === 34 || ch === 39) q = ch; else if (ch === 62) break; }
      if (j >= n) throw Recusa(ruim);
      var cheio = s.slice(lt, j + 1), so = s.charCodeAt(j - 1) === 47, no = { n: /^<([^\s\/>]+)/.exec(cheio)[1], a: cheio, f: so ? null : [], z: '' };
      topo.f.push(no); if (!so) { pilha.push(no); topo = no; }
      i = j + 1;
    }
    if (pilha.length !== 1) throw Recusa(ruim);
    return raiz;
  }
  function escreveXml(no, out) {
    var eu = !out; out = out || []; out.push(no.a);
    if (no.f) for (var i = 0; i < no.f.length; i++) { var c = no.f[i]; if (typeof c === 'string') out.push(c); else escreveXml(c, out); }
    out.push(no.z); return eu ? out.join('') : out;
  }
  function novoNo(xml) { return leXml(xml).f[0]; }
  function copia(no) { return typeof no === 'string' ? no : { n: no.n, a: no.a, f: no.f ? no.f.map(copia) : null, z: no.z }; }
  function abreNo(no) { if (!no.f) { no.a = no.a.replace(/\s*\/>$/, '>'); no.f = []; no.z = '</' + no.n + '>'; } return no; }
  function filho(no, nome) { if (no && no.f) for (var i = 0; i < no.f.length; i++) if (no.f[i].n === nome) return no.f[i]; return null; }
  function filhos(no, nome) { return no && no.f ? no.f.filter(function (c) { return c.n && (!nome || c.n === nome); }) : []; }
  function acha(no, nome, out) { out = out || []; if (no.f) no.f.forEach(function (c) { if (c.n) { if (c.n === nome) out.push(c); acha(c, nome, out); } }); return out; }
  function tem(no, nome) { if (!no.f) return false; return no.f.some(function (c) { return c.n && (c.n === nome || tem(c, nome)); }); }
  function xmlTxt(s) { return s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, function (t, e) { return e === 'lt' ? '<' : e === 'gt' ? '>' : e === 'amp' ? '&' : e === 'quot' ? '"' : e === 'apos' ? "'" : String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)); }); }
  var PROIBIDO = new RegExp('[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\ufffe\\uffff]', 'g');
  function xmlEsc(s) { return String(s).replace(PROIBIDO, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function atr(no, nome) { if (!no) return null; var m = new RegExp('\\s' + nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')').exec(no.a); return m ? xmlTxt(m[1] !== undefined ? m[1] : m[2]) : null; }
  function poeAtr(no, nome, v) {
    var re = new RegExp('(\\s' + nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*=\\s*)(?:"[^"]*"|\'[^\']*\')'), val = '"' + xmlEsc(v).replace(/"/g, '&quot;') + '"';
    if (re.test(no.a)) no.a = no.a.replace(re, function (t, a) { return a + val; }); else no.a = no.a.replace(/^<[^\s\/>]+/, function (t) { return t + ' ' + nome + '=' + val; });
  }
  function textoDe(no) { return no.f ? xmlTxt(no.f.filter(function (c) { return typeof c === 'string' && c.charCodeAt(0) !== 60; }).join('')) : ''; }

  // ───────────────────────── abrir
  function pasta(p) { var i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i + 1); }
  function resolve(base, alvo) { if (alvo[0] === '/') return alvo.slice(1); var p = (pasta(base) + alvo).split('/'), o = []; p.forEach(function (x) { if (x === '..') o.pop(); else if (x !== '.' && x) o.push(x); }); return o.join('/'); }
  function relsDe(path) { return pasta(path) + '_rels/' + path.slice(pasta(path).length) + '.rels'; }

  /** Abre o .docx. Recusa com uma frase que diz o que fazer. */
  function abre(bytes) {
    var u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (u8.length < 30) return Promise.reject(Recusa('O arquivo está vazio.'));
    if (u8[0] === 0xD0 && u8[1] === 0xCF) return Promise.reject(Recusa('Este é um Word antigo (.doc) ou tem senha. Abra no Word ou no Google Docs, salve como .docx sem senha e solte de novo.'));
    if (u8[0] === 0x25 && u8[1] === 0x50) return Promise.reject(Recusa('Este arquivo é um PDF. Abra no Word ou no Google Docs, salve como .docx e solte de novo.'));
    if (!(u8[0] === 0x50 && u8[1] === 0x4B)) return Promise.reject(Recusa('Este arquivo não é do Word. Salve o seu modelo como .docx e solte de novo.'));
    return leZip(u8).then(function (zip) { return monta(zip, u8); });
  }
  function monta(zip, u8) {
    var mapa = {}; zip.forEach(function (z) { mapa[z.path] = z; });
    function xmlDe(p) { return mapa[p] ? leXml(decodeUtf8(mapa[p].bytes)) : null; }
    if (mapa['mimetype']) throw Recusa('Este arquivo é do LibreOffice (.odt). Salve como .docx e solte de novo.');
    var rr = xmlDe('_rels/.rels'), princ = null;
    if (rr) acha(rr, 'Relationship').forEach(function (r) { if (/\/officeDocument$/.test(atr(r, 'Type') || '')) princ = resolve('', atr(r, 'Target')); });
    princ = princ && mapa[princ] ? princ : 'word/document.xml';
    if (!mapa[princ] || !/^word\//.test(princ)) throw Recusa(mapa['xl/workbook.xml'] ? 'Este arquivo é uma planilha do Excel. O modelo precisa ser um documento do Word (.docx).' : mapa['ppt/presentation.xml'] ? 'Este arquivo é do PowerPoint. O modelo precisa ser um documento do Word (.docx).' : 'Não achei o texto dentro deste arquivo. Abra no Word, salve como .docx e solte de novo.');
    if (mapa['word/vbaProject.bin']) throw Recusa('Este documento tem macros (.docm). Salve como .docx e solte de novo.');
    var doc = { bytes: u8, zip: zip, mapa: mapa, principal: princ, arv: {}, paras: [], tabelas: [], rels: {}, corpo: [], cab: [], rod: [], limpeza: { revisoes: 0, comentarios: 0 } };
    doc.arv[princ] = xmlDe(princ);
    var raizDoc = filhos(doc.arv[princ])[0];
    if (!raizDoc || raizDoc.n !== 'w:document' || !/xmlns:w\s*=/.test(raizDoc.a)) throw Recusa('O documento foi salvo num formato que não conheço. Abra no Word, salve como .docx e solte de novo.');
    var rels = xmlDe(relsDe(princ)), partes = [], est = null, num = null;
    if (rels) acha(rels, 'Relationship').forEach(function (r) {
      var tipo = (atr(r, 'Type') || '').split('/').pop(), alvo = atr(r, 'TargetMode') === 'External' ? null : resolve(princ, atr(r, 'Target') || '');
      doc.rels[atr(r, 'Id')] = alvo;
      if (!alvo || !mapa[alvo]) return;
      if (tipo === 'header' || tipo === 'footer' || tipo === 'footnotes' || tipo === 'endnotes') partes.push({ tipo: tipo, path: alvo });
      if (tipo === 'styles') est = xmlDe(alvo); if (tipo === 'numbering') num = xmlDe(alvo);
    });
    doc.estilos = leEstilos(est); doc.num = leNumeracao(num);
    limpa(doc, doc.arv[princ]);
    var corpo = filho(raizDoc, 'w:body');
    if (!corpo) throw Recusa('Este documento está vazio.');
    var ordem = [], porId = {};
    acha(corpo, 'w:headerReference').concat(acha(corpo, 'w:footerReference')).forEach(function (r) { var a = doc.rels[atr(r, 'r:id')]; if (a && ordem.indexOf(a) < 0) ordem.push(a); if (a) porId[a] = porId[a] || atr(r, 'w:type') || 'default'; });
    partes.sort(function (a, b) { return ordem.indexOf(a.path) - ordem.indexOf(b.path); });
    partes.forEach(function (p) {
      var arv = doc.arv[p.path] = xmlDe(p.path); limpa(doc, arv);
      p.raiz = filhos(arv)[0]; p.uso = porId[p.path] || '';
    });
    function parte(tipo) {
      return partes.filter(function (p) { return p.tipo === tipo; }).map(function (p) { doc._parte = p.path; doc._rels = relsDaParte(xmlDe, p.path); return { uso: p.uso, path: p.path, blocos: anda(doc, p.raiz, { zona: tipo }) }; });
    }
    doc.cab = parte('header');
    doc._parte = princ; doc._rels = doc.rels; doc.corpo = anda(doc, corpo, { zona: 'corpo' });
    doc.rod = parte('footer'); doc.notas = parte('footnotes').concat(parte('endnotes'));
    delete doc._parte; delete doc._rels;
    return doc;
  }
  function relsDaParte(xmlDe, path) { var r = xmlDe(relsDe(path)), o = {}; if (r) acha(r, 'Relationship').forEach(function (x) { o[atr(x, 'Id')] = atr(x, 'TargetMode') === 'External' ? null : resolve(path, atr(x, 'Target') || ''); }); return o; }

  var FORA = { 'w:del': 1, 'w:moveFrom': 1, 'w:rPrChange': 1, 'w:pPrChange': 1, 'w:tblPrChange': 1, 'w:trPrChange': 1, 'w:tcPrChange': 1, 'w:tblGridChange': 1, 'w:sectPrChange': 1, 'w:tblPrExChange': 1, 'w:numberingChange': 1, 'w:cellIns': 1, 'w:cellDel': 1, 'w:cellMerge': 1, 'w:moveFromRangeStart': 1, 'w:moveFromRangeEnd': 1, 'w:moveToRangeStart': 1, 'w:moveToRangeEnd': 1, 'w:commentRangeStart': 1, 'w:commentRangeEnd': 1, 'w:commentReference': 1, 'w:proofErr': 1, 'w:lastRenderedPageBreak': 1 };
  function limpa(doc, no) {
    if (!no.f) return;
    var out = [];
    no.f.forEach(function (c) {
      if (!c.n) { out.push(c); return; }
      if (FORA[c.n]) { if (/^w:(del|moveFrom)$/.test(c.n)) doc.limpeza.revisoes++; if (c.n === 'w:commentReference') doc.limpeza.comentarios++; return; }
      if (c.n === 'w:ins' || c.n === 'w:moveTo') { doc.limpeza.revisoes++; if (c.f) { limpa(doc, c); out.push.apply(out, c.f); } return; }
      if (c.n === 'mc:Fallback' && tem(c, 'w:txbxContent')) return; // cópia da caixa de texto para programas antigos
      var soComentario = c.n === 'w:r' && filho(c, 'w:commentReference');
      limpa(doc, c); if (!(soComentario && filhos(c).every(function (x) { return x.n === 'w:rPr'; }))) out.push(c);
    });
    no.f = out;
  }

  // ───────────────────────── estilos e numeração (para a prévia ficar fiel)
  function liga(no) { if (!no) return undefined; var v = atr(no, 'w:val'); return !(v === '0' || v === 'false' || v === 'off' || v === 'none'); }
  function propR(r) {
    var o = {}; if (!r) return o; var x;
    if ((x = filho(r, 'w:b'))) o.b = liga(x); if ((x = filho(r, 'w:i'))) o.i = liga(x); if ((x = filho(r, 'w:u'))) o.u = liga(x); if ((x = filho(r, 'w:caps'))) o.caps = liga(x);
    if ((x = filho(r, 'w:strike'))) o.risca = liga(x); if ((x = filho(r, 'w:vanish'))) o.oculto = liga(x);
    if ((x = filho(r, 'w:sz'))) o.s = +atr(x, 'w:val') / 2 || undefined; if ((x = filho(r, 'w:color')) && /^[0-9a-fA-F]{6}$/.test(atr(x, 'w:val') || '')) o.c = atr(x, 'w:val');
    if ((x = filho(r, 'w:highlight')) && atr(x, 'w:val') !== 'none') o.hl = atr(x, 'w:val');
    if ((x = filho(r, 'w:shd')) && /^(FFFF00|FFFF99|FFF200|FFFF66|00FF00|FFE599|FFF2CC|FFD966)$/i.test(atr(x, 'w:fill') || '')) o.hl = atr(x, 'w:fill');
    if ((x = filho(r, 'w:rStyle'))) o.est = atr(x, 'w:val'); return o;
  }
  function propP(p) {
    var o = {}; if (!p) return o; var x;
    if ((x = filho(p, 'w:jc'))) o.al = { center: 'center', right: 'right', end: 'right', both: 'justify' }[atr(x, 'w:val')] || 'left';
    if ((x = filho(p, 'w:pStyle'))) o.est = atr(x, 'w:val'); if ((x = filho(p, 'w:outlineLvl'))) o.nivel = +atr(x, 'w:val');
    if ((x = filho(p, 'w:numPr'))) { var n = filho(x, 'w:numId'), l = filho(x, 'w:ilvl'); o.num = n ? atr(n, 'w:val') : undefined; o.lvl = l ? +atr(l, 'w:val') : 0; }
    if ((x = filho(p, 'w:ind'))) o.rec = Math.max(0, +(atr(x, 'w:left') || atr(x, 'w:start') || 0) / 20); return o;
  }
  function junta(a, b) { var o = {}, k; for (k in a) if (a[k] !== undefined) o[k] = a[k]; for (k in b) if (b[k] !== undefined) o[k] = b[k]; return o; }
  function leEstilos(arv) {
    var e = { por: {}, padrao: null, r: { s: 11 }, p: {} }; if (!arv) return e;
    acha(arv, 'w:rPrDefault').forEach(function (d) { e.r = junta(e.r, propR(filho(d, 'w:rPr'))); }); acha(arv, 'w:pPrDefault').forEach(function (d) { e.p = junta(e.p, propP(filho(d, 'w:pPr'))); });
    acha(arv, 'w:style').forEach(function (s) {
      var id = atr(s, 'w:styleId'), b = filho(s, 'w:basedOn'), nm = filho(s, 'w:name');
      e.por[id] = { base: b ? atr(b, 'w:val') : null, r: propR(filho(s, 'w:rPr')), p: propP(filho(s, 'w:pPr')), nome: nm ? atr(nm, 'w:val') : '' };
      if (atr(s, 'w:type') === 'paragraph' && atr(s, 'w:default') === '1') e.padrao = id;
    });
    return e;
  }
  function estilo(e, id) {
    var cadeia = [], v = 0; while (id && e.por[id] && v++ < 12) { cadeia.unshift(e.por[id]); id = e.por[id].base; }
    var r = {}, p = {}, nome = ''; cadeia.forEach(function (c) { r = junta(r, c.r); p = junta(p, c.p); nome = c.nome || nome; });
    return { r: r, p: p, nome: nome };
  }
  function leNumeracao(arv) {
    var o = { abs: {}, num: {}, conta: {} }; if (!arv) return o;
    acha(arv, 'w:abstractNum').forEach(function (a) { var l = {}; filhos(a, 'w:lvl').forEach(function (x) { l[+atr(x, 'w:ilvl')] = { fmt: atr(filho(x, 'w:numFmt'), 'w:val') || 'decimal', txt: atr(filho(x, 'w:lvlText'), 'w:val') || '', ini: +(atr(filho(x, 'w:start'), 'w:val') || 1) }; }); o.abs[atr(a, 'w:abstractNumId')] = l; });
    acha(arv, 'w:num').forEach(function (n) { o.num[atr(n, 'w:numId')] = atr(filho(n, 'w:abstractNumId'), 'w:val'); });
    return o;
  }
  function emLetras(n, f) {
    if (/Letter/.test(f)) { var s = ''; while (n > 0) { n--; s = String.fromCharCode(97 + n % 26) + s; n = Math.floor(n / 26); } return f === 'upperLetter' ? s.toUpperCase() : s; }
    if (/Roman/.test(f)) { var t = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']], o = ''; t.forEach(function (x) { while (n >= x[0]) { o += x[1]; n -= x[0]; } }); return f === 'upperRoman' ? o.toUpperCase() : o; }
    return f === 'decimalZero' && n < 10 ? '0' + n : String(n);
  }
  function marcador(doc, id, lvl) {
    var N = doc.num, a = N.num[id], l = a !== undefined && N.abs[a]; if (!l || !l[lvl] || id === '0') return '';
    if (l[lvl].fmt === 'bullet') return '•'; if (l[lvl].fmt === 'none') return '';
    var c = N.conta[a] = N.conta[a] || {}, k; c[lvl] = c[lvl] === undefined ? l[lvl].ini : c[lvl] + 1;
    for (k in c) if (+k > lvl) delete c[k];
    return l[lvl].txt.replace(/%(\d)/g, function (t, d) { var j = +d - 1; return emLetras(c[j] === undefined ? (l[j] ? l[j].ini : 1) : c[j], l[j] ? l[j].fmt : 'decimal'); });
  }

  // ───────────────────────── o texto de cada parágrafo e de onde veio cada letra
  var VAZIAS = { F0A8: 1, F06F: 1, F071: 1, F072: 1, F0A3: 1, '00A8': 1, '006F': 1 }, CHEIAS = { F0FE: 1, F078: 1, F053: 1, F052: 1, '00FE': 1 };
  var DENTRO = { 'w:hyperlink': 1, 'w:smartTag': 1, 'w:fldSimple': 1, 'w:customXml': 1, 'w:sdtContent': 1, 'w:dir': 1, 'w:bdo': 1 };
  function segmentos(p) {
    var out = [], pos = 0;
    function poe(k, x, no, run, pai, sdt) { out.push({ k: k, x: x, no: no, run: run, pai: pai, sdt: sdt, i0: pos, i1: pos + x.length }); pos += x.length; }
    (function vai(no, run, sdt) {
      if (!no.f) return;
      no.f.forEach(function (c) {
        if (!c.n) return;
        switch (c.n) {
          case 'w:r': vai(c, c, sdt); break;
          case 'w:sdt': vai(filho(c, 'w:sdtContent') || { f: null }, run, c); break;
          case 'w:t': poe('t', textoDe(c), c, run, no, sdt); break;
          case 'w:tab': case 'w:ptab': if (run) poe('tab', '\t', c, run, no, sdt); break;
          case 'w:br': case 'w:cr': if (!/page|column/.test(atr(c, 'w:type') || '')) poe('br', '\n', c, run, no, sdt); break;
          case 'w:noBreakHyphen': poe('hif', '\u2011', c, run, no, sdt); break;
          case 'w:sym': var h = (atr(c, 'w:char') || '').toUpperCase(); if (VAZIAS[h]) poe('sym', '☐', c, run, no, sdt); else if (CHEIAS[h]) poe('sym', '☒', c, run, no, sdt); break;
          case 'w:fldChar': var cb = acha(c, 'w:checkBox')[0]; if (cb) { var on = filho(cb, 'w:checked') ? liga(filho(cb, 'w:checked')) : !!liga(filho(cb, 'w:default')); poe('ff', on ? '☒' : '☐', c, run, no, sdt); } break;
          default: if (DENTRO[c.n]) vai(c, run, sdt);
        }
      });
    })(p, null, null);
    return out;
  }
  function lePara(par) { par.segs = segmentos(par.no); par.texto = par.segs.map(function (s) { return s.x; }).join(''); return par; }

  // ───────────────────────── andar pelo documento: parágrafos, tabelas, caixas de texto
  function anda(doc, no, ctx) {
    var blocos = [];
    filhos(no).forEach(function (c) {
      if (c.n === 'w:p') { var par = novoPara(doc, c, no, ctx); blocos.push(par.bloco); caixas(doc, c, ctx).forEach(function (b) { blocos.push(b); }); }
      else if (c.n === 'w:tbl') blocos.push(tabela(doc, c, ctx));
      else if (c.n === 'w:sdt') { var k = filho(c, 'w:sdtContent'); if (k) blocos.push.apply(blocos, anda(doc, k, junta(ctx, { sdt: c }))); }
      else if (c.n === 'w:customXml' || c.n === 'w:footnote' || c.n === 'w:endnote' || c.n === 'mc:AlternateContent' || c.n === 'mc:Choice') { if (!/separator/i.test(atr(c, 'w:type') || '')) blocos.push.apply(blocos, anda(doc, c, ctx)); }
    });
    return blocos;
  }
  function caixas(doc, p, ctx) {
    var out = [];
    acha(p, 'w:txbxContent').forEach(function (t) { out.push({ t: 'caixa', blocos: anda(doc, t, junta(ctx, { cel: null, sdt: null, zona: ctx.zona })) }); });
    return out;
  }
  function novoPara(doc, no, pai, ctx) {
    var ppr = filho(no, 'w:pPr'), dir = propP(ppr), base = estilo(doc.estilos, dir.est || doc.estilos.padrao), p = junta(junta(doc.estilos.p, base.p), dir);
    var par = { id: doc.paras.length, no: no, pai: pai, parte: doc._parte, zona: ctx.zona, cel: ctx.cel || null, sdt: ctx.sdt || null, rels: doc._rels, base: junta(doc.estilos.r, base.r) };
    lePara(par); doc.paras.push(par);
    par.nivel = p.nivel !== undefined ? p.nivel : /^(heading|t[ií]tulo) ?([1-9])/i.test(base.nome) ? +/([1-9])/.exec(base.nome)[1] - 1 : /^(title|t[ií]tulo)$/i.test(base.nome) ? 0 : undefined;
    par.marca = p.num ? marcador(doc, p.num, p.lvl || 0) : '';
    par.negrito = par.segs.length > 0 && par.segs.every(function (s) { return !s.x.trim() || junta(par.base, rprDe(s)).b; });
    par.imgs = imagens(par, no);
    par.bloco = { t: 'p', id: par.id, al: p.al || 'left', nivel: par.nivel, marca: par.marca, rec: p.rec || 0 };
    return par;
  }
  function rprDe(s) { if (!s.run) return {}; if (!s.run._r) Object.defineProperty(s.run, '_r', { value: propR(filho(s.run, 'w:rPr')), enumerable: false, configurable: true }); return s.run._r; }
  function imagens(par, no) {
    var o = [];
    acha(no, 'w:drawing').forEach(function (d) {
      if (tem(d, 'w:txbxContent')) return;
      var b = acha(d, 'a:blip')[0], e = acha(d, 'wp:extent')[0], alvo = b && par.rels[atr(b, 'r:embed')];
      if (alvo) o.push({ path: alvo, w: e ? Math.round(+atr(e, 'cx') / 9525) : 0, h: e ? Math.round(+atr(e, 'cy') / 9525) : 0 });
    });
    return o;
  }
  function tabela(doc, no, ctx) {
    var tb = { id: doc.tabelas.length, no: no, parte: doc._parte, linhas: [] }; doc.tabelas.push(tb);
    var dona = ctx.cel;
    (function linhas(n) {
      filhos(n).forEach(function (tr) {
        if (tr.n === 'w:sdt') { linhas(filho(tr, 'w:sdtContent') || { f: null }); return; }
        if (tr.n !== 'w:tr') return;
        var lin = { no: tr, pai: n, cels: [], i: tb.linhas.length }, col = 0, pr = filho(tr, 'w:trPr'), antes = pr && filho(pr, 'w:gridBefore');
        if (antes) col += +atr(antes, 'w:val') || 0;
        (function celulas(m) {
          filhos(m).forEach(function (tc) {
            if (tc.n === 'w:sdt') { celulas(filho(tc, 'w:sdtContent') || { f: null }); return; }
            if (tc.n !== 'w:tc') return;
            var tp = filho(tc, 'w:tcPr'), sp = tp && filho(tp, 'w:gridSpan'), vm = tp && filho(tp, 'w:vMerge'), n = sp ? +atr(sp, 'w:val') || 1 : 1;
            var cel = { tab: tb, lin: lin, col: col, vao: n, no: tc, segue: !!vm && atr(vm, 'w:val') !== 'restart', dona: dona };
            var de = doc.paras.length; cel.blocos = anda(doc, tc, junta(ctx, { cel: cel, sdt: null })); cel.paras = doc.paras.slice(de);
            cel.texto = cel.paras.map(function (p) { return p.texto; }).join('\n').trim();
            cel.vazia = !cel.texto && !cel.segue && !cel.paras.some(function (p) { return p.imgs.length || acha(p.no, 'w:drawing').length || acha(p.no, 'w:pict').length; }) && !filho(tc, 'w:tbl');
            var sh = tp && filho(tp, 'w:shd'), f = sh && atr(sh, 'w:fill'); cel.fundo = f && /^[0-9a-fA-F]{6}$/.test(f) ? f : null;
            lin.cels.push(cel); col += n;
          });
        })(tr);
        tb.linhas.push(lin);
      });
    })(no);
    return { t: 'tab', id: tb.id, linhas: tb.linhas };
  }

  // ───────────────────────── achar os espaços a preencher num formulário em branco
  var M = '(?:_+|\\.{3,}|\u2026+|X{2,}|x{2,})', D2 = '(?:_+|\\.{2,}|\u2026|XX|xx)';
  var COMPOSTOS = [
    ['data', new RegExp(D2 + '\\s*\\/\\s*' + D2 + '\\s*\\/\\s*(?:(?:20|19)?(?:_+|\\.{2,}|\u2026)|X{2,4}|x{2,4}|20XX|20xx|20\\d\\d)', 'g')],
    ['data', /(?:^|[:\s])\s{2,}\/\s{2,}\/\s{2,}(?=\s|$|\))/g],
    ['extenso', /(?:_+|\.{3,}|\u2026+)\s*de\s*(?:_+|\.{3,}|\u2026+)(?:\s*de\s*(?:20\d\d|(?:20)?(?:_+|\.{2,}|\u2026+)))?/gi],
    ['telefone', /\(\s*(?:_+|\.{2,}|XX|xx|\s{2})?\s*\)\s*(?:_{2,}|X{2,}|x{2,}|\.{4,})(?:\s?[-. ]?\s?(?:_{2,}|X{2,}|x{2,}|\.{4,})){0,3}/g],
    ['cnpj', /(?:_{2}|X{2}|x{2})\.(?:_{3}|X{3}|x{3})\.(?:_{3}|X{3}|x{3})\/(?:_{4}|X{4}|x{4})-(?:_{2}|X{2}|x{2})/g],
    ['cpf', /(?:_{2,}|X{3}|x{3})\.(?:_{2,}|X{3}|x{3})\.(?:_{2,}|X{3}|x{3})\s*-\s*(?:_+|X{2}|x{2})/g],
    ['valor', /(?:_+|X+|x+)(?:\.(?:_+|X+|x+)){0,4},(?:_+|X{2,}|x{2,})/g], // sem pontos na linha: «.....» repetido faria a expressão explodir
    ['texto', /_{3,}(?:[ \t]*_{3,})*/g], ['texto', /\.{5,}|\u2026{2,}(?:\.*)/g], ['pontos', /(?:^|[\s(])(\.{3,4}|\u2026)(?=[\s\/,;)]|$)/g], ['texto', /[\u2002\u2003]{3,}/g], ['texto', /(?:^|[^A-Za-zÀ-ÿ])([Xx]{3,})(?![A-Za-zÀ-ÿ])/g]
  ];
  var ETIQUETAS = [/\{\{[^{}]{1,90}\}\}/g, /<<[^<>]{1,90}>>/g, /«[^«»]{1,90}»/g, /\$\{[^{}]{1,90}\}/g, /\{[^{}\s][^{}]{1,70}\}/g, /\[[^\[\]]{2,90}\]/g, /<[^<>]{3,60}>/g, /\((?:indicar|informar|inserir|preencher|descrever|especificar|nome |n[uú]mero |endere[cç]o |data |dia,|cidade|cargo |local |valor |qualifica)[^()]{0,90}\)/gi];
  var CAIXA = /\([ \u00a0\u2002]{0,6}[xX✓✔]?[ \u00a0\u2002]{0,6}\)|\[[ \u00a0]{0,6}[xX✓✔]?[ \u00a0]{0,6}\]|[☐□▢❏❑◻⬜☒☑]/g;
  // embaixo de uma linha, «Testemunha» é lugar de assinar; antes dela («Testemunhas: ____») quase sempre é campo
  var ASSINA0 = /assinatura|assinante|carimbo|rubrica|^\s*visto\b/i, ASSINA = /assinatura|assinante|testemunha|carimbo|rubrica|^\s*visto\b/i;
  var PALAVRA_CAMPO = /^(nome|data|inserir|insira|informar|informe|descrev|preench|digite|valor|cliente|cpf|cnpj|rg|endere|n[uú]mero|n[ºo°]|telefone|e-?mail|cidade|cargo|empresa|campo|texto|xx|local|respons|advogad|contratante|contratad|profiss|estado civil|nacionalidade|qualifica)/i;

  function vermelho(c) { return !!c && parseInt(c.slice(0, 2), 16) > 170 && parseInt(c.slice(2, 4), 16) < 90 && parseInt(c.slice(4, 6), 16) < 90; }
  function destacado(s) { var p = rprDe(s); return !!p.hl || vermelho(p.c); }
  function ehTitulo(p) { var t = p.texto.trim(); return t.length > 1 && t.length <= 90 && !/[.;,]$/.test(t) && (p.nivel !== undefined || p.negrito || maiuscula(t) || !!(p.marca && p.marca !== '•')); }
  function tiraRotulo(s) { return s.replace(/[\s\u00a0:;\-–—.]+$/, '').replace(/^[\s\u00a0•\-–—;,.)]+/, '').replace(/\s+/g, ' ').trim(); }
  function maiuscula(s) { return /[A-ZÀ-Ý]/.test(s) && s === s.toUpperCase(); }

  function faixas(par) {
    var t = par.texto, r = [], m;
    function livre(a, b) { return !r.some(function (x) { return a < x.b && b > x.a; }); }
    function poe(a, b, o) { if (b > a && livre(a, b)) { o.a = a; o.b = b; r.push(o); } }
    ETIQUETAS.forEach(function (re, i) {
      re.lastIndex = 0;
      while ((m = re.exec(t))) {
        var d = m[0].replace(/^[\[{<«$(]+|[\]}>»)]+$/g, '').trim();
        if (!/[A-Za-zÀ-ÿ]/.test(d) && !/_{2,}/.test(d)) continue;
        if (i >= 4 && (/^[xX✓✔]$/.test(d) || /^(sic|\.\.\.|…|grifo|nota)/i.test(d) || /^(https?:|www\.|mailto:)|@/.test(d))) continue;
        poe(m.index, m.index + m[0].length, { forma: 'etiqueta', dentro: d.replace(/_{2,}/g, '').trim(), certo: i < 4 || (i < 7 && (PALAVRA_CAMPO.test(d) || maiuscula(d))) });
      }
    });
    COMPOSTOS.forEach(function (c) {
      c[1].lastIndex = 0;
      while ((m = c[1].exec(t))) {
        var a = m.index, b = a + m[0].length;
        if (m[1]) a = b - m[1].length;
        if (c[0] === 'pontos') { poe(a, b, { forma: 'linha', tipo: 'texto', certo: false }); continue; }
        if (c[0] === 'data' && /^[:\s]/.test(m[0])) { a += /^:?\s?/.exec(m[0])[0].length; }
        poe(a, b, { forma: 'linha', tipo: c[0], certo: true });
      }
    });
    // pedaços marcados com caneta (realce) e espaços sublinhados
    var i = 0, S = par.segs;
    while (i < S.length) {
      var p = rprDe(S[i]), j = i;
      if (destacado(S[i])) {
        while (j < S.length && (destacado(S[j]) || (!S[j].x.trim() && S[j + 1] && destacado(S[j + 1])))) j++;
        var a = S[i].i0, b = S[j - 1].i1, x = t.slice(a, b), e0 = /^\s*/.exec(x)[0].length, e1 = /\s*$/.exec(x)[0].length, todo = !(t.slice(0, a) + t.slice(b)).trim(), cx = (CAIXA.lastIndex = 0, CAIXA.test(x));
        // a linha inteira marcada pode ser só um título ou os nomes dos campos: aí não é resposta
        if (x.trim() && !cx && !(todo && (ehTitulo(par) || /:\s*$/.test(x) || /[^:]{2,60}:(?:[ \u00a0]{3,}|\t)/.test(x)))) poe(a + e0, b - e1, { forma: 'realce', tipo: todo || x.length > 90 ? 'longo' : 'texto', dentro: x.trim(), certo: !todo && x.trim().length <= 60 });
        i = j; continue;
      }
      if (p.u && /^[\s\u00a0]+$/.test(S[i].x)) { while (j < S.length && rprDe(S[j]).u && /^[\s\u00a0]*$/.test(S[j].x)) j++; if (S[j - 1].i1 - S[i].i0 >= 3 || t.slice(S[i].i0, S[j - 1].i1).indexOf('\t') >= 0) poe(S[i].i0, S[j - 1].i1, { forma: 'linha', tipo: 'texto', certo: true, sublinha: true }); i = j; continue; }
      if (S[i].sdt && (filho(filho(S[i].sdt, 'w:sdtPr') || { f: null }, 'w:showingPlcHdr'))) { while (j < S.length && S[j].sdt === S[i].sdt) j++; poe(S[i].i0, S[j - 1].i1, { forma: 'controle', dentro: t.slice(S[i].i0, S[j - 1].i1), sdt: S[i].sdt, certo: true }); i = j; continue; }
      i++;
    }
    CAIXA.lastIndex = 0;
    while ((m = CAIXA.exec(t))) { if (/^[(\[]/.test(m[0]) && /[A-Za-zÀ-ÿ0-9]/.test(t[m.index - 1] || ' ')) continue; poe(m.index, m.index + m[0].length, { forma: 'caixa', cheia: /[xX✓✔☒☑]/.test(m[0]), certo: true }); }
    return r.sort(function (x, y) { return x.a - y.a; });
  }

  /** Devolve os espaços do formulário, na ordem de leitura. Código acha; a IA só dá nome e tipo. */
  function espacos(doc) {
    var out = [], P = doc.paras, usado = {}, i;
    function vizinho(par, d) { var q = P[par.id + d]; return q && q.pai === par.pai ? q : null; }
    function antesDe(par) { // o que está escrito logo antes: mesma célula, célula da esquerda, cabeçalho da coluna, parágrafo de cima
      var q = vizinho(par, -1); while (q && !q.texto.trim()) q = vizinho(q, -1);
      if (q && q.texto.trim() && !(q.fx || []).some(function (f) { return f.forma !== 'caixa'; })) return tiraRotulo(q.texto);
      if (par.cel) return rotuloDaCelula(par.cel);
      return q ? tiraRotulo(q.texto).slice(-90) : '';
    }
    P.forEach(function (p) { p.fx = p.zona === 'corpo' || p.zona === 'header' || p.zona === 'footer' ? faixas(p) : []; });
    var emBranco = function (p) { return !!p && !p.texto.trim() && !p.imgs.length && !acha(p.no, 'w:drawing').length && !acha(p.no, 'w:pict').length && !tem(p.no, 'w:sectPr') && !tem(p.no, 'w:br'); };
    var soLinha = function (p) { return !!p && p.fx.length > 0 && p.fx.every(function (f) { return f.forma === 'linha'; }) && !p.texto.replace(/[_.\u2026\s\u2002\u2003]/g, ''); };

    // 1. caixas de marcar: cada grupo é uma pergunta só
    for (i = 0; i < P.length; i++) {
      var cx = P[i].fx.filter(function (f) { return f.forma === 'caixa'; }); if (!cx.length || usado[i]) continue;
      var grupo = [], p = P[i], preg = tiraRotulo(p.texto.slice(0, cx[0].a).replace(/^.*[_.]{3,}/, '')), comeca = !p.texto.slice(0, cx[0].a).trim();
      var q = p;
      while (q) {
        var c2 = q.fx.filter(function (f) { return f.forma === 'caixa'; }), linhaDe = q;
        c2.forEach(function (f, k) {
          var ate = k + 1 < c2.length ? c2[k + 1].a : q.texto.length, prox = q.fx.filter(function (g) { return g.forma !== 'caixa' && g.a >= f.b && g.a < ate; })[0];
          if (k + 1 === c2.length && !prox) { var gap = q.texto.slice(f.b, ate).search(/\S\s{4,}\S|\S\t+\S/); if (gap >= 0) ate = f.b + gap + 1; }
          var rot = tiraRotulo(q.texto.slice(f.b, prox ? prox.a : ate));
          grupo.push({ par: linhaDe.id, a: f.a, b: f.b, rotulo: rot, cheia: f.cheia, extra: prox ? { par: linhaDe.id, a: prox.a, b: prox.b } : null });
          if (prox) prox.daCaixa = true;
        });
        usado[q.id] = 1;
        var n = vizinho(q, 1); q = comeca && n && n.fx.some(function (f) { return f.forma === 'caixa'; }) && !n.texto.slice(0, n.fx.filter(function (f) { return f.forma === 'caixa'; })[0].a).trim() ? n : null;
      }
      // «Sim | ( )»: o nome da opção está na célula ao lado
      grupo.forEach(function (g) { if (!g.rotulo && P[g.par].cel) { var c = P[g.par].cel, k = c.lin.cels.indexOf(c), v = c.lin.cels[k + 1] || c.lin.cels[k - 1]; g.rotulo = v ? tiraRotulo(v.texto) : ''; } });
      if (grupo.length === 1 && comeca && grupo[0].rotulo) preg = grupo[0].rotulo; else if (!preg) preg = antesDe(p) || preg;
      out.push({ forma: 'opcao', tipo: 'opcao', rotulo: preg, opcoes: grupo, par: i, a: cx[0].a, certo: true });
    }

    // 2. linhas, etiquetas, realces e controles dentro do texto
    for (i = 0; i < P.length; i++) {
      p = P[i]; if (p.pulo) continue;
      if (soLinha(p) && !usado['l' + i]) {
        // várias linhas seguidas = uma resposta longa; linha solta com um nome embaixo = assinatura
        var fim = i; while (vizinho(P[fim], 1) && soLinha(P[fim + 1])) fim++;
        var ant = vizinho(p, -1), dep = vizinho(P[fim], 1); while (ant && emBranco(ant)) ant = vizinho(ant, -1);
        var rotAnt = ant && !soLinha(ant) ? ant.texto.trim() : '', abaixo = dep ? dep.texto.trim() : '';
        var assina = fim === i && ((ASSINA.test(abaixo) || ASSINA0.test(rotAnt)) || (abaixo && abaixo.length < 90 && !/:$/.test(abaixo) && (!/[:?]$/.test(rotAnt) || p.id - ant.id > 1) && !dep.fx.length && !ehTitulo(dep)));
        var alvo = { par: i, a: 0, b: p.texto.length }, some = []; for (var k = i + 1; k <= fim; k++) some.push(k);
        for (k = i; k <= fim; k++) usado['l' + k] = 1;
        var ult = ant && out.filter(function (o) { return o.par === ant.id && o.alvos && o.alvos[0].b === ant.texto.replace(/\s+$/, '').length; }).pop();
        if (ult && ult.forma === 'linha' && !assina) { ult.some = (ult.some || []).concat([i], some); ult.tipo = 'longo'; }
        else out.push({ forma: 'linha', tipo: p.fx[0].tipo !== 'texto' && p.fx.length === 1 ? p.fx[0].tipo : fim > i ? 'longo' : 'texto', rotulo: antesDe(p), alvos: [alvo], some: some, par: i, a: 0, certo: !assina, assinatura: assina, inteiro: true });
        continue;
      }
      if (usado['l' + i]) continue;
      p.fx.forEach(function (f, k) {
        if (f.forma === 'caixa' || f.daCaixa) return;
        var ini = k ? p.fx[k - 1].b : 0, rot = tiraRotulo(p.texto.slice(ini, f.a)), depois = p.texto.slice(f.b, k + 1 < p.fx.length ? p.fx[k + 1].a : undefined);
        if (f.dentro && !/clique|toque|escolher um item|click|tap here|enter text|choose an item/i.test(f.dentro)) rot = f.dentro;
        var o = { forma: f.forma, tipo: f.tipo || 'texto', rotulo: rot || (k ? '' : antesDe(p)) || tiraRotulo(depois).slice(0, 60), alvos: [{ par: i, a: f.a, b: f.b }], par: i, a: f.a, certo: f.certo, inteiro: !p.texto.slice(0, f.a).trim() && !p.texto.slice(f.b).trim() };
        if (f.sublinha) o.sublinha = true;
        if (f.sdt) {
          var pr = filho(f.sdt, 'w:sdtPr'), lista = filho(pr, 'w:dropDownList') || filho(pr, 'w:comboBox'), al = filho(pr, 'w:alias') || filho(pr, 'w:tag');
          if (al && atr(al, 'w:val')) o.rotulo = o.rotulo && o.rotulo !== f.dentro ? o.rotulo : atr(al, 'w:val');
          if (filho(pr, 'w:date')) o.tipo = 'data';
          if (lista) { o.tipo = 'escolha'; o.escolhas = filhos(lista, 'w:listItem').map(function (l) { return atr(l, 'w:displayText') || atr(l, 'w:value') || ''; }).filter(function (x) { return x && !/^(escolher|choose|selecione)/i.test(x); }); }
        }
        if (f.forma === 'linha' && !/data|local/i.test(o.rotulo)) { if (ASSINA0.test(o.rotulo)) { o.assinatura = true; o.certo = false; } else if (/testemunha/i.test(o.rotulo)) o.certo = !/\d|[ªº]/.test(o.rotulo); }
        out.push(o);
      });
    }

    // 3. tabelas: célula vazia ao lado de um nome, ou linhas vazias embaixo de um cabeçalho
    doc.tabelas.forEach(function (tb) {
      var L = tb.linhas, feito = {};
      function vazias(lin, de) { return lin.cels.length > 0 && lin.cels.slice(de || 0).every(function (c) { return c.vazia || c.segue; }) && lin.cels.slice(de || 0).some(function (c) { return c.vazia; }); }
      for (var r = 1; r < L.length; r++) {
        var cab = L[r - 1], nCols = cab.cels.length, numerada = /^\d{1,2}[.)ºª]?$/.test((L[r].cels[0] || {}).texto || ''), de = numerada ? 1 : 0;
        if (feito[r] || nCols < 2 || L[r].cels.length !== nCols || !vazias(L[r], de) || cab.cels.some(function (c) { return c.vazia || (c.texto.length > 60); }) || cab.cels.some(function (c) { return c.paras.some(function (x) { return x.fx.length; }); })) continue;
        var fimT = r; while (L[fimT + 1] && L[fimT + 1].cels.length === nCols && vazias(L[fimT + 1], de) && (!numerada || /^\d{1,2}[.)ºª]?$/.test(L[fimT + 1].cels[0].texto))) fimT++;
        var linhas = []; for (k = r; k <= fimT; k++) { linhas.push(k); feito[k] = 1; }
        var ac = P[(L[0].cels[0].paras[0] || {}).id - 1];
        out.push({ forma: 'tabela', tipo: 'tabela', rotulo: ac && ac.texto.trim() && ac.zona === L[0].cels[0].paras[0].zona ? tiraRotulo(ac.texto).slice(0, 90) : cab.cels.map(function (c) { return tiraRotulo(c.texto); }).join(', '), tabela: { id: tb.id, linhas: linhas, de: de, colunas: cab.cels.slice(de).map(function (c) { return tiraRotulo(c.texto); }) }, par: L[r].cels[0].paras[0].id, a: 0, certo: true });
      }
      L.forEach(function (lin) {
        if (feito[lin.i]) return;
        var irmas = {};
        lin.cels.forEach(function (c) {
          if (!c.vazia || !c.paras.length || estreita(c)) return;
          var rot = rotuloDaCelula(c); if (!rot || ASSINA0.test(rot)) return;
          var o = { forma: 'celula', tipo: 'texto', rotulo: rot, alvos: [{ par: c.paras[0].id, a: 0, b: 0 }], some: c.paras.slice(1).map(function (x) { return x.id; }), par: c.paras[0].id, a: 0, certo: true, inteiro: true, cel: true, larg: larguraDe(c) };
          var ja = irmas[rot]; if (ja) { if (o.larg > ja.larg) out.splice(out.indexOf(ja), 1); else return; } // um nome só para várias células coladas: fica a mais larga
          irmas[rot] = o; out.push(o);
        });
      });
    });

    // 4. «Nome:» sem nada depois, e títulos seguidos de linhas em branco
    P.forEach(function (p) {
      if (p.fx.length || !p.texto.trim() || (p.zona !== 'corpo' && p.zona !== 'header')) return;
      var t = p.texto, m2, re = /([^:\t\n]{2,70}):(?=\t|[ \u00a0]{4,}|\s*$)/g, achou = false, dir = p.cel && p.cel.lin.cels[p.cel.lin.cels.indexOf(p.cel) + 1];
      if (t.length <= 220) while ((m2 = re.exec(t))) {
        var noFim = !t.slice(re.lastIndex).trim(), n1 = vizinho(p, 1);
        if (noFim && dir && dir.vazia && !estreita(dir)) { achou = true; break; }
        var vz = [], z = n1; if (noFim) while (z && emBranco(z)) { vz.push(z.id); z = vizinho(z, 1); }
        if (noFim && z && (soLinha(z) || z.fx.some(function (f) { return f.forma === 'caixa'; }) && !z.texto.slice(0, z.fx[0].a).trim())) { achou = true; break; }
        var resposta = noFim && z && !vz.length && (p.cel ? !/:\s*$/.test(z.texto) : (z.marca === '•' || /^[•\-–—*]/.test(z.texto.trim()) || !(ehTitulo(z) || z.fx.length || /^[^:]{2,60}:/.test(z.texto) || /^\d{1,2}\s*[.)\-–]/.test(z.texto.trim()))));
        if (resposta) { achou = true; break; }
        if (noFim && p.cel && vz.length) { out.push({ forma: 'abaixo', tipo: 'texto', rotulo: tiraRotulo(m2[1]), alvos: [{ par: vz[0], a: 0, b: 0 }], some: vz.slice(1), par: vz[0], a: 0, certo: true, inteiro: true }); achou = true; break; }
        out.push({ forma: 'depois', tipo: 'texto', rotulo: tiraRotulo(m2[1]), alvos: [{ par: p.id, a: m2.index + m2[0].length, b: m2.index + m2[0].length }], vazios: vz, par: p.id, a: m2.index + m2[0].length, certo: tiraRotulo(m2[1]).length <= 60 }); achou = true;
      }
      if (achou || p.zona !== 'corpo') return;
      if (p.cel) {
        var C = p.cel.paras, k0 = C.indexOf(p), resto = C.slice(k0 + 1);
        if (resto.length && t.trim().length <= 70 && !/[.;]$/.test(t.trim()) && !C.slice(0, k0).some(function (x) { return x.texto.trim(); }) && resto.every(emBranco) && !(dir && dir.vazia && !estreita(dir)) && !ASSINA0.test(t)) out.push({ forma: 'abaixo', tipo: 'texto', rotulo: tiraRotulo(t), alvos: [{ par: resto[0].id, a: 0, b: 0 }], some: resto.slice(1).map(function (x) { return x.id; }), par: resto[0].id, a: 0, certo: false, inteiro: true });
        return;
      }
      var titulo = ehTitulo(p), v1 = vizinho(p, 1), v = [];
      while (titulo && v1 && emBranco(v1)) { v.push(v1.id); v1 = vizinho(v1, 1); }
      var primeiro = !P.slice(0, p.id).some(function (x) { return x.zona === 'corpo' && x.texto.trim(); });
      if (v.length && !primeiro) out.push({ forma: 'secao', tipo: 'longo', rotulo: tiraRotulo(t), alvos: [{ par: v[0], a: 0, b: 0 }], some: v.slice(1, v1 ? -1 : undefined), par: v[0], a: 0, certo: v.length > 1, inteiro: true });
    });

    out.sort(function (x, y) { return x.par - y.par || x.a - y.a; });
    return out.map(function (o, k) { o.id = 'c' + (k + 1); return o; });
  }
  function larguraDe(c) { var tp = filho(c.no, 'w:tcPr'), w = tp && filho(tp, 'w:tcW'); return w && (atr(w, 'w:type') || 'dxa') === 'dxa' ? +atr(w, 'w:w') || 0 : 0; }
  function estreita(c) { var v = larguraDe(c); return v > 0 && v < 480; }
  function linhaDe(l, k) { var x = l.cels.filter(function (c) { return !c.segue && !estreita(c); }); return x.length > 0 && x.every(function (c) { return !!c[k]; }); }
  function rotuloDaCelula(c) {
    var L = c.lin.cels, k = L.indexOf(c), e = '', a = '', q, T = c.tab.linhas, b;
    // o nome fica EMBAIXO da linha quando a tabela termina numa linha de nomes, com uma linha vazia em cima dela
    if (T.length > 1 && linhaDe(T[T.length - 1], 'texto') && linhaDe(T[T.length - 2], 'vazia') && linhaDe(c.lin, 'vazia') && T[c.lin.i + 1]) { b = T[c.lin.i + 1].cels.filter(function (x) { return x.texto && x.col < c.col + c.vao && x.col + x.vao > c.col; })[0]; if (b) return tiraRotulo(b.texto).slice(0, 110); }
    for (var i = k - 1; i >= 0; i--) if (L[i].texto) { e = tiraRotulo(L[i].texto); break; } else if (L[i].vazia && !estreita(L[i])) break;
    for (i = c.lin.i - 1; i >= 0; i--) { q = c.tab.linhas[i].cels.filter(function (x) { return x.col <= c.col && x.col + x.vao > c.col; })[0]; if (q && q.texto) { var ld = q.lin.cels[q.lin.cels.indexOf(q) + 1]; if (!(ld && ld.vazia && !estreita(ld))) a = tiraRotulo(q.texto); break; } if (!q || !q.segue) break; }
    if (e && a && a.length < 50 && c.tab.linhas[0].cels.length > 2 && !/:$/.test(L[k - 1].texto.trim())) return (e + ' — ' + a).slice(0, 110);
    return (e || a).slice(0, 110);
  }

  // ───────────────────────── o texto que a IA lê
  /** Um parágrafo por linha, com os espaços numerados: «P3 | Nome: ⟦c1⟧». */
  function textoComEspacos(doc, campos, teto) {
    var por = {}; campos.forEach(function (c) {
      if (c.assinatura) return;
      function pe(par, a, b, x) { (por[par] = por[par] || []).push([a, b, x]); }
      if (c.opcoes) c.opcoes.forEach(function (o, k) { pe(o.par, o.a, o.b, '⟦' + c.id + '.' + (k + 1) + '⟧'); if (o.extra) pe(o.extra.par, o.extra.a, o.extra.b, '⟦texto de ' + c.id + '.' + (k + 1) + '⟧'); });
      else if (c.tabela) pe(c.par, 0, 0, '⟦' + c.id + ': tabela com as colunas ' + c.tabela.colunas.join(' | ') + '⟧');
      else c.alvos.forEach(function (a) { pe(a.par, a.a, a.b, '⟦' + c.id + '⟧'); });
    });
    var L = [], soma = 0;
    doc.paras.forEach(function (p) {
      var t = p.texto; (por[p.id] || []).sort(function (x, y) { return y[0] - x[0]; }).forEach(function (f) { t = t.slice(0, f[0]) + f[2] + t.slice(f[1]); });
      if (!t.trim()) return; t = 'P' + p.id + (p.zona === 'header' ? ' (cabeçalho)' : p.zona === 'footer' ? ' (rodapé)' : '') + ' | ' + (p.marca ? p.marca + ' ' : '') + t.replace(/\s*\n\s*/g, ' / ').trim();
      soma += t.length; if (!teto || soma < teto) L.push(t);
    });
    return L.join('\n');
  }

  // ───────────────────────── modelo que já veio preenchido: a IA aponta, o código confere e acha as repetições
  function semAcento(s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function letra(c) { return !!c && /[A-Za-zÀ-ÿ0-9]/.test(c); }
  function ocorrencias(doc, trecho) {
    var o = [], t = trecho.trim(); if (t.length < 2) return o;
    var T = t.toLowerCase();
    doc.paras.forEach(function (p) { var x = p.texto.toLowerCase(), i = -1; if (x.length !== p.texto.length) return; while ((i = x.indexOf(T, i + 1)) >= 0) { if ((letra(t[0]) && letra(p.texto[i - 1])) || (letra(t[t.length - 1]) && letra(p.texto[i + t.length]))) continue; o.push({ par: p.id, a: i, b: i + t.length }); } });
    return o;
  }
  /**
   * marcados = [{nome, tipo, dica, trechos:[{p, texto}], de, ate}] (o que a IA apontou).
   * Devolve { campos, recusados }: só entra o trecho que existe mesmo no parágrafo dito.
   */
  function campoDeExemplo(doc, marcados, ja0) {
    var campos = [], recusados = [], ocup = {}, base = maiorId(ja0);
    function livre(par, a, b) { return !(ocup[par] || []).some(function (x) { return a < x[1] && b > x[0]; }); }
    function toma(par, a, b) { (ocup[par] = ocup[par] || []).push([a, b]); }
    (ja0 || []).forEach(function (c) { lugares(doc, c).forEach(function (l) { toma(l[0], l[1], l[2]); }); });
    // blocos longos primeiro: ocupam parágrafos inteiros
    marcados.filter(function (m) { return m.de !== undefined && m.de !== null; }).forEach(function (m) {
      var a = doc.paras[m.de], b = doc.paras[m.ate === undefined || m.ate === null ? m.de : m.ate];
      if (!a || !b || a.pai !== b.pai || b.id < a.id || !a.texto.trim()) { recusados.push(m); return; }
      var ids = []; for (var i = a.id; i <= b.id; i++) if (doc.paras[i].pai === a.pai) ids.push(i);
      var ini = m.comeco && a.texto.indexOf(m.comeco) > 0 ? a.texto.indexOf(m.comeco) : 0;
      if (ids.some(function (id) { return !livre(id, 0, doc.paras[id].texto.length); })) { recusados.push(m); return; }
      ids.forEach(function (id) { toma(id, 0, Math.max(1, doc.paras[id].texto.length)); });
      campos.push({ forma: 'exemplo', nome: m.nome, tipo: m.tipo === 'lista' ? 'lista' : 'longo', dica: m.dica || '', alvos: [{ par: a.id, a: ini, b: a.texto.length }], some: ids.slice(1), exemplo: ids.map(function (id) { return doc.paras[id].texto; }).join('\n').slice(ini), par: a.id, a: ini, inteiro: ini === 0, certo: true });
    });
    var curtos = []; marcados.forEach(function (m) { if (m.de === undefined || m.de === null) (m.trechos || []).forEach(function (t) { curtos.push({ m: m, t: t }); }); });
    curtos.sort(function (x, y) { return y.t.texto.length - x.t.texto.length; });
    curtos.forEach(function (c) {
      var p = doc.paras[c.t.p], tx = String(c.t.texto || '').trim(), alvos = [], i;
      if (!tx) return;
      if (p && (i = p.texto.indexOf(tx)) >= 0 && livre(p.id, i, i + tx.length)) alvos.push({ par: p.id, a: i, b: i + tx.length });
      // o mesmo dado repetido em outros lugares (cabeçalho, assinatura, meio do texto)
      if (tx.length >= 4 && (/\d/.test(tx) || /[A-ZÀ-Ý]/.test(tx[0]))) ocorrencias(doc, tx).forEach(function (o) { if (livre(o.par, o.a, o.b) && !alvos.some(function (x) { return x.par === o.par && x.a === o.a; })) alvos.push(o); });
      if (!alvos.length) { if (!ocorrencias(doc, tx).length) recusados.push({ nome: c.m.nome, texto: tx }); return; }
      alvos.forEach(function (o) { toma(o.par, o.a, o.b); });
      var ja = campos.filter(function (x) { return x.nome === c.m.nome && x.tipo !== 'longo'; })[0];
      if (ja) { ja.alvos = ja.alvos.concat(alvos); return; }
      campos.push({ forma: 'exemplo', nome: c.m.nome, tipo: c.m.tipo || 'texto', dica: c.m.dica || '', alvos: alvos, exemplo: tx, par: alvos[0].par, a: alvos[0].a, inteiro: false, certo: true });
    });
    campos.forEach(function (c) { c.alvos.sort(function (x, y) { return x.par - y.par || x.a - y.a; }); if (!c.some) { c.par = c.alvos[0].par; c.a = c.alvos[0].a; } });
    campos.sort(function (x, y) { return x.par - y.par || x.a - y.a; });
    return { campos: campos.map(function (c, k) { c.id = 'c' + (base + k + 1); return c; }), recusados: recusados };
  }
  function maiorId(campos) { return (campos || []).reduce(function (m, c) { return Math.max(m, +String(c.id).slice(1) || 0); }, 0); }
  /** Onde um campo mora: [[parágrafo, de, até]]. Parágrafo vazio ou «some» ocupa a linha inteira. */
  function lugares(doc, c) {
    var o = []; (c.alvos || []).forEach(function (a) { o.push([a.par, a.a, Math.max(a.b, a.a + 0.5)]); }); (c.some || []).concat(c.vazios || []).forEach(function (id) { o.push([id, 0, 1e9]); });
    (c.opcoes || []).forEach(function (x) { o.push([x.par, x.a, x.b]); if (x.extra) o.push([x.extra.par, x.extra.a, x.extra.b]); });
    if (c.tabela) c.tabela.linhas.forEach(function (i) { doc.tabelas[c.tabela.id].linhas[i].cels.forEach(function (cel) { cel.paras.forEach(function (p) { o.push([p.id, 0, 1e9]); }); }); });
    return o;
  }
  /** Um lugar sem marca nenhuma no papel («Cliente: , CPF: »): entra logo depois do texto dito. */
  function espacoNovo(doc, m, campos) {
    var p = doc.paras[m.p], tx = String(m.depois_de || '').replace(/[\s\u00a0]+$/, ''), i; if (!p || !p.texto.trim() || !tx) return null;
    i = p.texto.indexOf(tx); if (i < 0 || p.texto.indexOf(tx, i + 1) >= 0 && tx.length < 4) return null;
    var a = i + tx.length, resto = p.texto.slice(a), n = /^[ \u00a0]*/.exec(resto)[0].length, c = resto[n], b = a + (c === undefined || /[.,;:)]/.test(c) ? n : Math.max(0, n - 1));
    if (letra(tx[tx.length - 1]) && letra(resto[0])) return null;
    if (campos.some(function (x) { return lugares(doc, x).some(function (l) { return l[0] === p.id && a <= l[2] && b >= l[1]; }); })) return null;
    return { forma: 'depois', nome: m.nome, tipo: m.tipo || 'texto', dica: m.dica || '', alvos: [{ par: p.id, a: a, b: b }], vazios: [], par: p.id, a: a, certo: true, novo: true };
  }
  var TIPOS = { nome: 1, texto: 1, longo: 1, lista: 1, data: 1, valor: 1, numero: 1, telefone: 1, documento: 1, email: 1, endereco: 1 }, DO_PAPEL = { data: 'data', extenso: 'data', telefone: 'telefone', cpf: 'documento', cnpj: 'documento', valor: 'valor', escolha: 'escolha', opcao: 'opcao', tabela: 'tabela' };
  function nomeLimpo(s) { return String(s === null || s === undefined ? '' : s).replace(/[⟦⟧]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90); }
  function deTitulo(s) { s = s.replace(/^\s*(?:\d{1,2}|[IVX]{1,4}|[a-z])\s*[.)–-]\s*/, ''); return maiuscula(s) && s.length > 4 ? (s[0] + s.slice(1).toLowerCase()).replace(SIGLA, function (x) { return x.toUpperCase(); }) : s; }
  var SIGLA = /(^|[^a-zà-ÿ0-9])(?:oab|cpf|cnpj|rg|cep|ctps|pis|cnh|uf|crea|cau|creci|crc|inss|fgts)(?![a-zà-ÿ0-9])|\/[a-z]{2}(?![a-zà-ÿ0-9])/gi;
  /** Sem IA, o nome e o tipo saem do rótulo escrito no papel: «Salário na carteira: R$» → «Salário na carteira», valor. */
  function doRotulo(s) { return deTitulo(nomeLimpo(String(s || '').replace(/[:\s]*R\$\s*$/, '').replace(/[,;:\s]+$/, ''))); }
  var PELO_NOME = [['valor', /R\$\s*$|^valor\b/i], ['documento', /(?:cpf|cnpj|rg|oab(?:\/[a-z]{2})?)\s*(?:sob\s*)?(?:o\s*)?(?:n[.ºo°]*)?$/i], ['documento', /^(cpf|cnpj|rg|oab|cnh|pis|ctps|processo)\b/i], ['telefone', /^(telefone|celular|whatsapp|fone)\b/i], ['email', /^e-?mail\b/i], ['data', /^data\b/i], ['nome', /^(nome|cliente|contratante|empresa|raz[aã]o social)\b/i]];
  function tipoDoRotulo(c) { if (c.inteiro && c.forma === 'secao') return ''; var x = PELO_NOME.filter(function (t) { return t[1].test(c.rotulo || ''); })[0]; return x ? x[0] : ''; }
  function chaveNome(s) { return semAcento(String(s)).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  /**
   * Junta o que o código achou (espacos) com o que a IA disse (nome, tipo, o que manter, o que apagar, trechos de
   * um documento já preenchido, lugares sem marca). Cada campo ganha `uso`: 'campo' | 'manter' | 'apagar'.
   */
  function mapa(doc, esp, j) {
    var por = {}; j = j || {}; (Array.isArray(j.espacos) ? j.espacos : []).forEach(function (e) { if (e && e.id !== undefined) por[String(e.id).toLowerCase().replace(/[^c0-9]/g, '')] = e; });
    function quem(x) { x = String(x || '').toLowerCase(); return /prof/.test(x) ? 'profissional' : /regis/.test(x) ? 'registro' : 'conversa'; }
    // o que se repete em todo documento do profissional é curto: nome, registro, contato. Tabela, relato e escolha vêm da conversa
    function dono(q, t) { return q === 'profissional' && !/^(nome|texto|documento|telefone|email|endereco|numero)$/.test(t) ? 'conversa' : q; }
    function tipoDe(x) { x = semAcento(String(x || '')).toLowerCase().trim(); return TIPOS[x] ? x : ''; }
    esp.forEach(function (c) {
      var e = por[c.id] || {}, faz = String(e.faz || '').toLowerCase(), t = tipoDe(e.tipo);
      c.uso = c.assinatura ? 'manter' : /apag/.test(faz) && c.alvos && /etiqueta|realce|controle/.test(c.forma) ? 'apagar' : /mant/.test(faz) || (!faz && !c.certo) ? 'manter' : 'campo';
      c.nome = nomeLimpo(e.nome) || doRotulo(c.rotulo) || 'Campo ' + c.id.slice(1); c.dica = nomeLimpo(e.dica);
      c.tipo = DO_PAPEL[c.tipo] || ((t === 'longo' || t === 'lista') && !c.inteiro && c.forma === 'linha' ? 'texto' : t) || (c.tipo === 'longo' ? 'longo' : tipoDoRotulo(c) || 'texto');
      c.quem = dono(quem(e.quem), c.tipo);
    });
    var ex = campoDeExemplo(doc, (Array.isArray(j.marcados) ? j.marcados : []).filter(function (m) { return m && nomeLimpo(m.nome); }).map(function (m) { return { nome: nomeLimpo(m.nome), tipo: tipoDe(m.tipo) || 'texto', dica: nomeLimpo(m.dica), quem: quem(m.quem), de: m.de, ate: m.ate, comeco: m.comeco, trechos: (Array.isArray(m.trechos) ? m.trechos : []).filter(function (x) { return x && x.texto; }).map(function (x) { return { p: +x.p, texto: String(x.texto) }; }) }; }), esp);
    var quemDe = {}; (Array.isArray(j.marcados) ? j.marcados : []).forEach(function (m) { if (m) quemDe[nomeLimpo(m.nome)] = quem(m.quem); });
    ex.campos.forEach(function (c) { c.uso = 'campo'; c.quem = dono(quemDe[c.nome] || 'conversa', c.tipo); });
    var todos = esp.concat(ex.campos), n = maiorId(todos);
    (Array.isArray(j.novos) ? j.novos : []).slice(0, 40).forEach(function (m) { if (!m || !nomeLimpo(m.nome)) return; var c = espacoNovo(doc, { p: +m.p, depois_de: m.depois_de, nome: nomeLimpo(m.nome), tipo: tipoDe(m.tipo) || 'texto', dica: nomeLimpo(m.dica) }, todos); if (!c) { ex.recusados.push(m); return; } c.id = 'c' + (++n); c.uso = 'campo'; c.quem = dono(quem(m.quem), c.tipo); todos.push(c); });
    todos.sort(function (x, y) { return x.par - y.par || x.a - y.a; }); todos.forEach(function (c, k) { c.id = 'c' + (k + 1); });
    return { nome: nomeLimpo(j.documento), campos: irmaos(todos), recusados: ex.recusados };
  }
  /** Dois espaços com o mesmo nome são o mesmo dado: a resposta de um vale para o outro. */
  function irmaos(campos) {
    var v = {}; campos.forEach(function (c) { delete c.igualA; if (c.uso !== 'campo' || /^(opcao|tabela|longo|lista)$/.test(c.tipo)) return; var k = chaveNome(c.nome); if (v[k]) c.igualA = v[k]; else v[k] = c.id; }); return campos;
  }
  /** O membro marcou um trecho com o mouse: vira campo, junto com as repetições dele no documento. */
  function campoMarcado(doc, campos, sel) {
    var p = doc.paras[sel.par]; if (!p) return null; var a = sel.a, b = sel.b; while (a < b && /\s/.test(p.texto[a])) a++; while (b > a && /\s/.test(p.texto[b - 1])) b--; if (b <= a) return null;
    var tx = p.texto.slice(a, b), livre = function (o) { return !campos.some(function (c) { return lugares(doc, c).some(function (l) { return l[0] === o.par && o.a < l[2] && o.b > l[1]; }); }); }, eu = { par: p.id, a: a, b: b }; if (!livre(eu)) return null;
    var alvos = [eu]; if (tx.length >= 4 && (/\d/.test(tx) || /[A-ZÀ-Ý]/.test(tx[0]))) ocorrencias(doc, tx).forEach(function (o) { if (!(o.par === eu.par && o.a === eu.a) && livre(o)) alvos.push(o); });
    alvos.sort(function (x, y) { return x.par - y.par || x.a - y.a; });
    return { id: 'c' + (maiorId(campos) + 1), forma: 'exemplo', nome: sel.nome || tx.slice(0, 40), tipo: sel.tipo || (tx.length > 90 ? 'longo' : 'texto'), dica: '', quem: 'conversa', uso: 'campo', alvos: alvos, exemplo: tx, par: alvos[0].par, a: alvos[0].a, inteiro: alvos.length === 1 && a === 0 && b === p.texto.trim().length, certo: true };
  }

  var DADOS = [['CPF', /\d{3}\.\d{3}\.\d{3}-\d{2}/g], ['CNPJ', /[0-9A-Z]{2}\.[0-9A-Z]{3}\.[0-9A-Z]{3}\/[0-9A-Z]{4}-\d{2}/g], ['processo', /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/g], ['e-mail', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g], ['telefone', /\(\d{2}\)\s?9?\s?\d{4}[-\s]?\d{4}/g], ['valor', /R\$\s?\d[\d.]*(?:,\d{2})?/g], ['data', /\d{1,2}[/.]\d{1,2}[/.]\d{2,4}|\d{1,2}º? de (?:janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?: de \d{4})?/gi], ['CEP', /\d{5}-\d{3}/g]];
  /** Dados que ficaram FORA dos campos num modelo preenchido: repetem em todo documento novo. */
  function dadosFixos(doc, campos) {
    var ocup = {}, o = [], visto = {};
    campos.forEach(function (c) { lugares(doc, c).forEach(function (l) { (ocup[l[0]] = ocup[l[0]] || []).push([l[1], l[2]]); }); });
    doc.paras.forEach(function (p) {
      var pego = [];
      DADOS.forEach(function (d) { var m; d[1].lastIndex = 0; while ((m = d[1].exec(p.texto))) { var a = m.index, b = a + m[0].length; if ((ocup[p.id] || []).concat(pego).some(function (x) { return a < x[1] && b > x[0]; })) continue; pego.push([a, b]); var ch = d[0] + '|' + m[0]; if (visto[ch]) { visto[ch].vezes++; continue; } visto[ch] = { tipo: d[0], texto: m[0], par: p.id, a: a, b: b, vezes: 1, zona: p.zona }; o.push(visto[ch]); } });
    });
    return o;
  }

  // ───────────────────────── escrever
  function poeTexto(no, x) { abreNo(no); no.f = x ? [xmlEsc(x)] : []; if (!/xml:space/.test(no.a)) no.a = no.a.replace(/^<w:t/, '<w:t xml:space="preserve"'); }
  function nosDoTexto(x) { // quebra de linha vira <w:br/>
    var o = []; String(x).split('\n').forEach(function (l, i) { if (i) o.push(novoNo('<w:br/>')); if (l) { var t = novoNo('<w:t xml:space="preserve"></w:t>'); poeTexto(t, l); o.push(t); } }); return o;
  }
  function tiraFilhos(no, nomes) { if (no && no.f) no.f = no.f.filter(function (c) { return !(c.n && nomes[c.n]); }); }
  var MARCA_CAMPO = { 'w:highlight': 1 }, SEM_PESO = { 'w:b': 1, 'w:bCs': 1, 'w:caps': 1, 'w:smallCaps': 1, 'w:u': 1, 'w:highlight': 1, 'w:i': 1, 'w:iCs': 1 };
  function limpaRun(run, sublinha) {
    var r = run && filho(run, 'w:rPr'); if (!r) return; tiraFilhos(r, MARCA_CAMPO);
    var sh = filho(r, 'w:shd'), st = filho(r, 'w:rStyle'); if (sh && propR(r).hl) tiraFilhos(r, { 'w:shd': 1 });
    if (vermelho(propR(r).c)) tiraFilhos(r, { 'w:color': 1 }); // instrução em vermelho: a resposta sai na cor do texto
    if (st && /placeholder|espa[cç]oreservado/i.test(atr(st, 'w:val') || '')) tiraFilhos(r, { 'w:rStyle': 1 });
    if (sublinha) tiraFilhos(r, { 'w:u': 1 });
  }
  function noDoPara(par, seg) { // o filho direto do parágrafo onde este pedaço mora
    var f = par.no.f; for (var i = 0; i < f.length; i++) if (f[i].n && (f[i] === seg.run || contem(f[i], seg.run))) return i; return f.length - 1;
  }
  function contem(no, x) { return !!no.f && no.f.some(function (c) { return c === x || (c.n && contem(c, x)); }); }
  function rprParaVazio(par, vizinha) { // formato de quem vai escrever num parágrafo vazio
    var ppr = filho(par.no, 'w:pPr'), r = ppr && filho(ppr, 'w:rPr'), o = r ? copia(r) : novoNo('<w:rPr></w:rPr>'); abreNo(o);
    var v = vizinha && vizinha.segs.filter(function (s) { return s.run && s.x.trim(); }).pop(), vr = v && filho(v.run, 'w:rPr');
    if (vr) ['w:rFonts', 'w:sz', 'w:szCs', 'w:color'].forEach(function (n) { if (!filho(o, n) && filho(vr, n)) o.f.push(copia(filho(vr, n))); });
    ordenaRpr(o); return o.f.length ? o : null;
  }
  var ORDEM = 'rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath'.split(' ');
  function ordenaRpr(r) { r.f.sort(function (a, b) { return ORDEM.indexOf(String(a.n).slice(2)) - ORDEM.indexOf(String(b.n).slice(2)); }); }
  function novoRun(rpr, texto) { var r = novoNo('<w:r></w:r>'); if (rpr) r.f.push(rpr); r.f.push.apply(r.f, nosDoTexto(texto)); return r; }

  /** Troca o pedaço [a, b) de um parágrafo pelo texto novo, com o formato do que estava ali. */
  function troca(par, a, b, novo, op) {
    op = op || {}; lePara(par);
    var S = par.segs, toc = S.filter(function (s) { return s.i1 > a && s.i0 < b && s.x.length; }), i, r;
    abreNo(par.no);
    if (!toc.length) {
      var antes = S.filter(function (s) { return s.run && s.i1 <= a && s.x.length; }).pop();
      if (antes) {
        r = filho(antes.run, 'w:rPr'); var nr = r ? copia(r) : null;
        if (nr && nr.f) { tiraFilhos(nr, op.depois ? SEM_PESO : MARCA_CAMPO); if (!nr.f.length) nr = null; }
        if (antes.i1 === a) { var k = noDoPara(par, antes); par.no.f.splice(k + 1, 0, novoRun(nr, novo)); return; }
      }
      var depois = S.filter(function (s) { return s.run && s.i0 >= a; })[0];
      par.no.f.splice(depois ? noDoPara(par, depois) : par.no.f.length, 0, novoRun(depois ? (filho(depois.run, 'w:rPr') ? copia(filho(depois.run, 'w:rPr')) : null) : rprParaVazio(par, op.vizinha), novo));
      return;
    }
    // «Nome:______» num pedaço só: o formato já é o do pedaço
    for (i = toc.length - 1; i > 0; i--) apaga(toc[i], a, b);
    var s = toc[0];
    if (s.sdt) soltaControle(s.sdt);
    limpaRun(s.run, op.sublinha);
    if (s.k === 't') {
      var pre = s.x.slice(0, Math.max(0, a - s.i0)), pos = s.x.slice(Math.min(s.x.length, b - s.i0)), nos = nosDoTexto(pre + novo + pos), k2 = s.pai.f.indexOf(s.no);
      if (!nos.length) nos = [novoNo('<w:t xml:space="preserve"></w:t>')];
      s.pai.f.splice.apply(s.pai.f, [k2, 1].concat(nos));
    } else s.pai.f.splice.apply(s.pai.f, [s.pai.f.indexOf(s.no), 1].concat(nosDoTexto(novo)));
  }
  function apaga(s, a, b) {
    if (s.k !== 't') { var k = s.pai.f.indexOf(s.no); if (k >= 0) s.pai.f.splice(k, 1); return; }
    var x = s.x.slice(0, Math.max(0, a - s.i0)) + s.x.slice(Math.min(s.x.length, b - s.i0));
    if (x) poeTexto(s.no, x); else { var j = s.pai.f.indexOf(s.no); if (j >= 0) s.pai.f.splice(j, 1); }
  }
  function soltaControle(sdt) { var pr = filho(sdt, 'w:sdtPr'); tiraFilhos(pr, { 'w:showingPlcHdr': 1, 'w:dataBinding': 1, 'w15:dataBinding': 1 }); var d = pr && filho(pr, 'w:date'); if (d) d.a = d.a.replace(/\sw:fullDate\s*=\s*"[^"]*"/, ''); }
  function marcaCaixa(par, o, liga2) {
    lePara(par);
    var s = par.segs.filter(function (x) { return x.i0 <= o.a && x.i1 > o.a; })[0]; if (!s) return;
    if (s.k === 'sym') { poeAtr(s.no, 'w:font', 'Wingdings'); poeAtr(s.no, 'w:char', liga2 ? 'F0FE' : 'F0A8'); return 1; }
    if (s.k === 'ff') { var cb = acha(s.no, 'w:checkBox')[0]; abreNo(cb); tiraFilhos(cb, { 'w:checked': 1 }); cb.f.push(novoNo('<w:checked w:val="' + (liga2 ? 1 : 0) + '"/>')); return 1; }
    var x = par.texto.slice(o.a, o.b), novo = x.length === 1 ? (liga2 ? '☒' : '☐') : x[0] + (liga2 ? (x.length >= 5 ? ' X ' : 'X') : (/[xX✓✔]/.test(x) ? ' ' : x.slice(1, -1))) + x[x.length - 1];
    if (novo !== x) troca(par, o.a, o.b, novo);
    if (s.sdt) { var ck = acha(s.sdt, 'w14:checked')[0]; if (ck) poeAtr(ck, 'w14:val', liga2 ? '1' : '0'); }
    return novo.length;
  }
  function semIds(no) { if (!no.f && !no.a) return no; no.a = no.a.replace(/\sw14:(?:paraId|textId)\s*=\s*"[^"]*"/g, ''); if (no.f) { no.f = no.f.filter(function (c) { return c.n !== 'w:bookmarkStart' && c.n !== 'w:bookmarkEnd'; }); no.f.forEach(function (c) { if (c.n) semIds(c); }); } return no; }
  function tiraPara(par) { // uma célula precisa terminar em parágrafo; a quebra de seção mora no parágrafo
    var f = par.pai.f, k = f.indexOf(par.no); if (k < 0) return;
    if (filhos(par.pai, 'w:p').length < 2 || tem(par.no, 'w:sectPr')) { lePara(par); if (par.texto) troca(par, 0, par.texto.length, ''); return; }
    f.splice(k, 1);
  }

  // ── o valor no feitio do lugar
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function dataExtenso(v) { var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v.trim()); return m && +m[2] >= 1 && +m[2] <= 12 ? (+m[1] === 1 ? '1º' : +m[1]) + ' de ' + MESES[+m[2] - 1] + ' de ' + m[3] : v; }
  function reais(v) { var m = /^R?\$?\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?$/.exec(v.trim()); if (!m) return v; var n = m[1].replace(/\./g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); return 'R$ ' + n + ',' + ((m[2] || '') + '00').slice(0, 2); }
  function noFeitio(v, campo, par, alvo) {
    var antes = par.texto.slice(0, alvo.a), depois = par.texto.slice(alvo.b), era = par.texto.slice(alvo.a, alvo.b);
    if (campo.tipo === 'valor') v = reais(v);
    if (campo.tipo === 'extenso' || (campo.tipo === 'data' && /\sde\s/i.test(era))) v = dataExtenso(v);
    if (/R\$\s*$/.test(antes)) v = v.replace(/^R\$\s*/, ''); if (/^\s*%/.test(depois)) v = v.replace(/\s*%$/, '');
    if (campo.forma === 'exemplo' && era.length > 3 && maiuscula(era) && /[A-ZÀ-Ý]{2}/.test(era)) v = v.toUpperCase();
    if (campo.forma === 'exemplo' && campo.tipo === 'texto' && /^[a-zà-ÿ]/.test(era) && /^[A-ZÀ-Ý][a-zà-ÿ]/.test(v)) v = v[0].toLowerCase() + v.slice(1); // «…, auxiliar de cozinha, portadora…»: no meio da frase, como estava
    if (/^\s*[.;,]/.test(depois)) v = v.replace(/[.;,\s]+$/, '');
    if (campo.forma === 'depois' || (campo.forma === 'linha' && /:$/.test(antes))) v = ' ' + v;
    return v;
  }

  function textoDaParte(x) { return typeof x === 'string' ? x : String((x && x.v) || ''); }
  /** Quantas frases o membro põe em cada parágrafo do documento dele: serve quando a IA não diz onde os parágrafos começam. */
  function ritmo(exemplo) {
    var ps = String(exemplo || '').split('\n').filter(function (x) { return x.trim(); }), n = 0; if (ps.length < 2) return 0;
    ps.forEach(function (x) { n += Math.max(1, (x.replace(/\b(?:Srs?|Sras?|Drs?|Dras?|arts?|inc|fls?|ex|obs)\./gi, '').match(/[.!?](?=\s|$)/g) || []).length); }); return Math.max(1, Math.round(n / ps.length));
  }
  function parrafos(partes, cada) { // frases → parágrafos («p» numa frase começa um parágrafo novo)
    if (cada && !partes.some(function (x, i) { return i && x && x.p; })) partes = partes.map(function (x, i) { return { v: textoDaParte(x), p: i % cada === 0 }; });
    var o = []; partes.forEach(function (x, i) { var t = textoDaParte(x).trim(); if (!t) return; if (!o.length || (x && x.p && i)) o.push(t); else o[o.length - 1] += ' ' + t; }); return o.length ? o : [''];
  }

  // Na prévia (op.marca) cada resposta vai entre dois sinais, com o número do campo: a folha da tela é o arquivo de
  // verdade, lido de volta, e ainda sabe o que é de quem. O arquivo entregue é gerado sem eles.
  var M0 = '\uE8F0', M1 = '\uE8F1', MB = 0xE900;
  function sinaliza(k, x) { return M0 + String.fromCharCode(MB + k) + x + M1; }
  function semSinais(x) { return x.replace(/\uE8F0[\uE900-\uF8FF]|\uE8F1/g, ''); }

  /**
   * Preenche uma cópia nova do documento.
   * respostas[id] = { partes: [{v, p}] | [{cel: [..]}], marcas: [índices], vazio: true, deixa: 'texto' }
   * O que não tem resposta fica como estava no formulário; num modelo que veio preenchido, vira uma linha em branco.
   */
  function preenche(doc, campos, respostas, op) {
    op = op || {};
    return abre(doc.bytes).then(function (d) {
      var porPar = [];
      campos.forEach(function (c, nc) {
        var r = respostas[c.id] || { vazio: true }, i, sinal = op.marca ? function (x) { return sinaliza(nc, x); } : function (x) { return x; };
        function moldura(par, a, b) { troca(par, b, b, M1); troca(par, a, a, M0 + String.fromCharCode(MB + nc)); lePara(par); }
        if (c.assinatura || c.uso === 'manter') return;
        if (c.uso === 'apagar') { c.alvos.forEach(function (al) { porPar.push({ par: al.par, a: al.a, f: function () { var p = d.paras[al.par]; if (!p.texto.slice(0, al.a).trim() && !p.texto.slice(al.b).trim()) tiraPara(p); else troca(p, al.a, al.b, ''); } }); }); return; }
        if (c.igualA) r = respostas[c.igualA] || { vazio: true };
        if (c.opcoes) { c.opcoes.forEach(function (o, k) { porPar.push({ par: o.par, a: o.a, f: function () { var par = d.paras[o.par], n = o.b - o.a; if (!r.vazio || o.cheia) n = marcaCaixa(par, o, !r.vazio && (r.marcas || []).indexOf(k) >= 0) || n; if (op.marca) moldura(par, o.a, o.a + n); } }); if (o.extra && (r.marcas || []).indexOf(k) >= 0 && r.extra) porPar.push({ par: o.extra.par, a: o.extra.a, f: function () { troca(d.paras[o.extra.par], o.extra.a, o.extra.b, sinal(r.extra)); } }); }); return; }
        if (c.tabela) { if (!r.vazio) porPar.push({ par: -1, a: 0, f: function () { linhasDaTabela(d, c, r.partes, sinal); } }); else if (op.marca) porPar.push({ par: -1, a: 0, f: function () { var x = d.tabelas[c.tabela.id].linhas[c.tabela.linhas[0]].cels[c.tabela.de]; if (x && x.paras[0]) troca(x.paras[0], 0, 0, sinal('')); } }); return; }
        var partes = r.vazio ? null : r.partes, falta = c.forma === 'exemplo' || c.forma === 'etiqueta' || c.forma === 'realce' || c.forma === 'controle' ? (r.deixa !== undefined ? r.deixa : '____________') : null;
        if (!partes && falta === null) { if (op.marca) c.alvos.forEach(function (al) { porPar.push({ par: al.par, a: al.a, f: function () { var p = d.paras[al.par]; if (al.b > al.a) moldura(p, al.a, al.b); else troca(p, al.a, al.a, sinal('')); } }); }); return; }
        c.alvos.forEach(function (al, k) {
          porPar.push({ par: al.par, a: al.a, f: function () {
            var par = d.paras[al.par], it = !partes ? [falta] : c.tipo === 'lista' || c.tipo === 'longo' ? (c.tipo === 'lista' ? partes.map(textoDaParte).filter(Boolean) : parrafos(partes, ritmo(c.exemplo))) : [partes.map(textoDaParte).filter(Boolean).join('; ')];
            var solto = (c.inteiro || (al.a === 0 && al.b >= par.texto.length)) && !k;
            // resposta longa depois de «Relato:» vai para a linha em branco de baixo, se ela existir
            if (c.forma === 'depois' && partes && c.vazios && c.vazios.length && (c.tipo === 'longo' || c.tipo === 'lista')) { var viz = par; par = d.paras[c.vazios[0]]; al = { par: par.id, a: 0, b: 0 }; solto = true; c.vazios.slice(1, -1).forEach(function (id) { tiraPara(d.paras[id]); }); escreveEm(par, al, it, c, true, viz, sinal); return; }
            escreveEm(par, al, it, c, solto, c.cel ? vizinhaDaCelula(par) : d.paras[par.id - 1], sinal);
            if (!k && c.some) c.some.forEach(function (id) { tiraPara(d.paras[id]); });
          } });
        });
      });
      (op.ajustes || []).forEach(function (x) { porPar.push({ par: x.par, a: x.a, f: function () { var p = d.paras[x.par]; if (p.texto.slice(x.a, x.b) === x.de) troca(p, x.a, x.b, x.para); } }); });
      // dentro de um parágrafo, de trás para a frente: as posições da frente continuam valendo
      porPar.sort(function (x, y) { return y.par - x.par || y.a - x.a; }).forEach(function (x) { x.f(); });
      propriedades(d, op.titulo); // o título, o assunto e as palavras-chave são do cliente antigo: nunca ficam
      return grava(d);
    });
  }
  function vizinhaDaCelula(par) { var c = par.cel; if (!c) return null; var k = c.lin.cels.indexOf(c), v = c.lin.cels[k - 1]; return v && v.paras.length ? v.paras[v.paras.length - 1] : null; }
  function escreveEm(par, al, itens, c, solto, viz, sinal) {
    var lista = c.tipo === 'lista' && itens.length > 0, marca = lista && solto && !par.marca ? '• ' : '';
    if (!solto) { troca(par, al.a, al.b, sinal(noFeitio(itens.join(lista ? '; ' : '\n'), c, par, al)), { depois: c.forma === 'depois', sublinha: c.sublinha, vizinha: viz }); return; }
    var clones = [], i; for (i = 1; i < itens.length; i++) clones.push(null);
    var molde = copia(par.no), pos = par.pai.f.indexOf(par.no);
    troca(par, al.a, al.b, marca + sinal(noFeitio(itens[0], c, par, al)), { sublinha: c.sublinha, vizinha: viz });
    for (i = itens.length - 1; i > 0; i--) { var q = { no: semIds(copia(molde)), pai: par.pai, rels: par.rels, cel: par.cel }; lePara(q); troca(q, al.a, Math.min(al.b, q.texto.length), marca + sinal(noFeitio(itens[i], c, q, al)), { sublinha: c.sublinha, vizinha: viz }); if (al.a > 0) troca(q, 0, al.a, ''); par.pai.f.splice(pos + 1, 0, q.no); }
  }
  function linhasDaTabela(d, c, partes, sinal) {
    var tb = d.tabelas[c.tabela.id], L = c.tabela.linhas.map(function (i) { return tb.linhas[i]; }), molde = copia(L[L.length - 1].no), ult = L[L.length - 1], pai = ult.pai;
    var linhas = partes.filter(function (p) { return p && p.cel && p.cel.some(function (x) { return String(x || '').trim(); }); }); if (!linhas.length) return;
    linhas.forEach(function (p, i) {
      var tr = i < L.length ? L[i].no : null;
      if (!tr) { tr = semIds(copia(molde)); pai.f.splice(pai.f.indexOf(ult.no) + 1, 0, tr); ult = { no: tr }; }
      var tcs = []; (function vai(n) { filhos(n).forEach(function (x) { if (x.n === 'w:tc') tcs.push(x); else if (x.n === 'w:sdt' || x.n === 'w:sdtContent') vai(x); }); })(tr);
      if (c.tabela.de && i >= L.length && tcs[0]) { var p0 = acha(tcs[0], 'w:p')[0], pz = lePara({ no: p0, pai: tcs[0] }), nn = /\d+/.exec(pz.texto); if (nn) troca(pz, nn.index, nn.index + nn[0].length, String(i + 1)); }
      tcs.slice(c.tabela.de).forEach(function (tc, k) { var alvo = acha(tc, 'w:p')[0]; if (!alvo) return; var pp = lePara({ no: alvo, pai: tc }); troca(pp, 0, pp.texto.length, sinal(String(p.cel[k] || '')), { vizinha: c.tabela.de && tcs[0] ? lePara({ no: acha(tcs[0], 'w:p')[0], pai: tcs[0] }) : null }); });
    });
    for (var i = L.length - 1; i >= linhas.length; i--) L[i].pai.f.splice(L[i].pai.f.indexOf(L[i].no), 1);
  }
  function propriedades(d, titulo) {
    var p = 'docProps/core.xml', z = d.mapa[p]; if (!z) return;
    var a = leXml(decodeUtf8(z.bytes)), r = filhos(a)[0], quer = { 'dc:title': titulo || '', 'cp:category': '', 'dc:subject': '', 'dc:description': '', 'cp:keywords': '' };
    filhos(r).forEach(function (n) { if (quer[n.n] !== undefined) { abreNo(n); n.f = quer[n.n] ? [xmlEsc(quer[n.n])] : []; } });
    d.arv[p] = a;
  }
  var COMENT = /(?:^|\/)(?:comments|commentsExtended|commentsIds|commentsExtensible|people)\.xml$/;
  function grava(d) {
    var ct = d.mapa['[Content_Types].xml'], cta = leXml(decodeUtf8(ct.bytes)), tipos = filhos(cta)[0], rp = relsDe(d.principal), rl = d.mapa[rp] ? leXml(decodeUtf8(d.mapa[rp].bytes)) : null;
    tipos.f = tipos.f.filter(function (o) { return !(o.n === 'Override' && COMENT.test(atr(o, 'PartName') || '')); });
    filhos(tipos, 'Override').forEach(function (o) { var t = atr(o, 'ContentType') || ''; if (/wordprocessingml\.template\.main/.test(t)) poeAtr(o, 'ContentType', t.replace('template.main', 'document.main')); });
    if (rl) { var rr = filhos(rl)[0]; rr.f = rr.f.filter(function (o) { return !(o.n === 'Relationship' && /\/(comments|commentsExtended|commentsIds|commentsExtensible|people)$/.test(atr(o, 'Type') || '')); }); d.arv[rp] = rl; }
    d.arv['[Content_Types].xml'] = cta;
    var itens = d.zip.filter(function (z) { return !COMENT.test(z.path); }).map(function (z) { return { path: z.path, bytes: d.arv[z.path] ? encodeUtf8(escreveXml(d.arv[z.path])) : z.bytes }; });
    itens.sort(function (a, b) { return (a.path === '[Content_Types].xml' ? 0 : 1) - (b.path === '[Content_Types].xml' ? 0 : 1); });
    return escreveZip(itens);
  }

  /** Depois de preencher: algum dado do documento antigo ainda está em qualquer canto do arquivo? */
  function restos(bytes, antigos) {
    return leZip(bytes).then(function (zip) {
      var o = [];
      zip.forEach(function (z) {
        if (!/\.(xml|rels|txt)$/i.test(z.path) || /^word\/(theme|fontTable|webSettings|styles|numbering)/.test(z.path)) return;
        var x = decodeUtf8(z.bytes), corrido = xmlTxt(x.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')).toLowerCase(), atributos = xmlTxt((x.match(/(?:descr|title|w:val|w:alias|w:tag|name)="[^"]{3,}"/g) || []).join('\n')).toLowerCase();
        antigos.forEach(function (a) { var t = String(a).trim().toLowerCase(); if (t.length < 4) return; var i = corrido.indexOf(t), noTexto = false; while (i >= 0 && !noTexto) { noTexto = !(letra(t[0]) && letra(corrido[i - 1])) && !(letra(t[t.length - 1]) && letra(corrido[i + t.length])); i = corrido.indexOf(t, i + 1); } if (noTexto || atributos.indexOf(t) >= 0) o.push({ texto: a, onde: z.path, escondido: !noTexto || /docProps|settings|customXml/.test(z.path) }); });
      });
      return o;
    });
  }

  // ───────────────────────── documento novo, do zero (anexo da transcrição, modelo digitado)
  /**
   * blocos = [{ t: 'titulo'|'secao'|'p'|'meta'|'campo'|'fala', x: 'texto', quem, hora }]. Letra Calibri 11, margens de 2,5 cm.
   */
  function novo(blocos, op) {
    op = op || {}; function run(x, pr) { return x ? '<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + xmlEsc(x) + '</w:t></w:r>' : ''; }
    var corpo = blocos.map(function (b) {
      if (b.t === 'titulo') return '<w:p><w:pPr><w:pStyle w:val="Titulo"/></w:pPr>' + run(b.x) + '</w:p>'; if (b.t === 'secao') return '<w:p><w:pPr><w:pStyle w:val="Secao"/></w:pPr>' + run(b.x) + '</w:p>';
      if (b.t === 'meta') return '<w:p><w:pPr><w:pStyle w:val="Meta"/></w:pPr>' + run(b.x) + '</w:p>'; if (b.t === 'campo') return '<w:p><w:pPr><w:spacing w:after="120"/></w:pPr>' + run(b.x + ':', '<w:b/>') + run(' ' + '________________________________') + '</w:p>' + (b.longo ? '<w:p>' + run('________________________________________________________________') + '</w:p>' : '');
      if (b.t === 'fala') return '<w:p><w:pPr><w:pStyle w:val="Fala"/></w:pPr>' + run(b.hora + '  ', '<w:color w:val="6B6B6B"/>') + run(b.quem + ': ', '<w:b/>') + run(b.x) + '</w:p>';
      return '<w:p>' + run(b.x) + '</w:p>';
    }).join('');
    var W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    function est(id, nome, p, r) { return '<w:style w:type="paragraph" w:customStyle="1" w:styleId="' + id + '"><w:name w:val="' + nome + '"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr>' + p + '</w:pPr><w:rPr>' + r + '</w:rPr></w:style>'; }
    var f = {
      '[Content_Types].xml': X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
      '_rels/.rels': X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
      'word/_rels/document.xml.rels': X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
      'word/document.xml': X + '<w:document ' + W + '><w:body>' + corpo + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>',
      'word/styles.xml': X + '<w:styles ' + W + '><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
        est('Titulo', 'Titulo do anexo', '<w:spacing w:after="80"/>', '<w:b/><w:sz w:val="32"/>') + est('Secao', 'Secao do anexo', '<w:keepNext/><w:spacing w:before="280" w:after="100"/>', '<w:b/><w:sz w:val="26"/>') + est('Meta', 'Dados do anexo', '<w:spacing w:after="40"/>', '<w:color w:val="555555"/>') + est('Fala', 'Fala', '<w:spacing w:after="100"/>', '') + '</w:styles>',
      'docProps/core.xml': X + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + xmlEsc(op.titulo || '') + '</dc:title></cp:coreProperties>'
    };
    return escreveZip(Object.keys(f).map(function (p) { return { path: p, bytes: encodeUtf8(f[p]) }; }));
  }

  function textoDoArquivo(bytes) { return abre(bytes).then(function (d) { return d.paras.map(function (p) { return p.texto; }).join('\n'); }); }

  return {
    abre: abre, espacos: espacos, textoComEspacos: textoComEspacos, campoDeExemplo: campoDeExemplo, mapa: mapa, irmaos: irmaos, campoMarcado: campoMarcado, lugares: lugares, dadosFixos: dadosFixos, ocorrencias: ocorrencias,
    preenche: preenche, semSinais: semSinais, SINAIS: { ini: M0, fim: M1, base: MB }, larguraDe: larguraDe, novo: novo, restos: restos, textoDoArquivo: textoDoArquivo, rprDe: rprDe, junta: junta, dataExtenso: dataExtenso, reais: reais, noFeitio: noFeitio, parrafos: parrafos,
    leZip: leZip, escreveZip: escreveZip, leXml: leXml, escreveXml: escreveXml, xmlEsc: xmlEsc, decodeUtf8: decodeUtf8, encodeUtf8: encodeUtf8, semAcento: semAcento
  };
});
