/**
 * BYOK API Key Manager — a chave do membro fica só no localStorage deste navegador.
 * Só há um serviço (Google): a conversa com o cliente passa por uma empresa só, sob um contrato só. Por isso
 * também não há escolha de modelo; os modelos usados estão em escriba-ia.js, um para cada parte do trabalho.
 */
const ApiKeyManager = (function () {
  const STORAGE_PREFIX = 'escriba-ia_apikey_';
  const AI_SERVICES = { gemini: { name: 'Chave do Google (Gemini)', placeholder: 'AIza...', helpUrl: 'https://aistudio.google.com/apikey', prefix: 'AIza', required: true } };
  const ENABLED_SERVICES = ['gemini'];

  function getKey(s) { try { return localStorage.getItem(STORAGE_PREFIX + s) || ''; } catch (e) { return ''; } }
  function setKey(s, k) { try { if (k) localStorage.setItem(STORAGE_PREFIX + s, k.trim()); else localStorage.removeItem(STORAGE_PREFIX + s); } catch (e) { /* sem armazenamento */ } document.dispatchEvent(new CustomEvent('escriba:chave')); }
  function clearAllKeys() { ENABLED_SERVICES.forEach(function (s) { setKey(s, ''); }); document.querySelectorAll('input[data-service]').forEach(function (i) { i.value = ''; }); } // COR-144
  function hasRequiredKeys() { return ENABLED_SERVICES.every(function (s) { return !!getKey(s); }); }
  function getActiveKey() { const k = getKey('gemini'); return k ? { service: 'gemini', key: k, config: AI_SERVICES.gemini } : null; }

  // Colar com espaço, aspas ou quebra de linha é o engano mais comum.
  const limpa = function (v) { return v.replace(/[\s"'“”]+/g, ''); };
  function diz(el, k) { const outra = k && /^(sk-|sk_|hf_|gsk_)/.test(k); el.className = 'key-status' + (outra ? ' ruim' : k ? ' saved' : ''); el.textContent = outra ? 'Esta chave é de outro serviço. Aqui vai a do Google.' : k ? 'Chave guardada neste navegador.' : 'Nenhuma chave guardada.'; }

  /** Chave colada errado aparece aqui, e não só na primeira conversa. A pergunta ao Google não gasta nada; sem resposta, fica só «guardada». */
  let tConfere = 0;
  function confere(st, k) {
    clearTimeout(tConfere); if (!/^[\w.-]{20,}$/.test(k) || st.classList.contains('ruim')) return;
    tConfere = setTimeout(function () {
      if (window.Escriba) window.Escriba.ia.reconhece(k).then(function (r) { if (getKey('gemini') !== k || !st.isConnected || (!r.sim && !r.erro)) return; st.className = 'key-status ' + (r.sim ? 'saved' : 'ruim'); st.textContent = r.sim ? 'O Google reconheceu a chave. Ela fica guardada só neste navegador.' : r.erro; });
    }, 500);
  }

  function renderInputs(containerId) {
    const cx = document.getElementById(containerId || 'key-inputs'); if (!cx) return; cx.textContent = '';
    ENABLED_SERVICES.forEach(function (s) {
      const c = AI_SERVICES[s], id = (containerId || 'key') + '-' + s, g = document.createElement('div'), l = document.createElement('label'), w = document.createElement('div'), i = document.createElement('input'), b = document.createElement('button'), st = document.createElement('p');
      g.className = 'key-input-group'; l.htmlFor = id; l.textContent = c.name; w.className = 'key-input-wrapper';
      i.type = 'password'; i.id = id; i.placeholder = c.placeholder; i.autocomplete = 'off'; i.spellcheck = false; i.value = getKey(s); i.setAttribute('data-service', s);
      b.type = 'button'; b.className = 'key-toggle'; b.textContent = 'Mostrar'; b.addEventListener('click', function () { const m = i.type === 'password'; i.type = m ? 'text' : 'password'; b.textContent = m ? 'Ocultar' : 'Mostrar'; });
      st.setAttribute('role', 'status'); diz(st, getKey(s)); i.addEventListener('input', function () { const v = limpa(i.value); setKey(s, v); diz(st, v); confere(st, v); updateContinueButton(); });
      w.append(i, b); g.append(l, w, st); cx.appendChild(g);
    });
    setupKeyScreenButtons(); updateContinueButton();
  }
  function updateContinueButton() { const b = document.getElementById('key-continue'); if (b) b.disabled = !hasRequiredKeys(); }
  function setupKeyScreenButtons() { ['key-continue', 'key-skip'].forEach(function (id) { const b = document.getElementById(id); if (b) b.onclick = function () { MembershipGate.showScreen('app-screen'); }; }); }

  function setupModal() {
    const abre = document.getElementById('manage-keys-btn'), m = document.getElementById('key-modal'); if (!abre || !m) return; let volta = null;
    const fecha = function () { if (m.hidden) return; m.hidden = true; if (volta && volta.isConnected) volta.focus(); };
    abre.addEventListener('click', function () { volta = document.activeElement; renderInputs('modal-key-inputs'); m.hidden = false; const i = m.querySelector('input'); if (i) i.focus(); });
    ['modal-close', 'modal-save'].forEach(function (id) { document.getElementById(id).addEventListener('click', fecha); }); m.querySelector('.modal-overlay').addEventListener('click', fecha);
    document.getElementById('modal-clear').addEventListener('click', function () { clearAllKeys(); renderInputs('modal-key-inputs'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fecha(); });
  }
  function init() { renderInputs('key-inputs'); setupModal(); }
  return { init: init, getKey: getKey, setKey: setKey, clearAllKeys: clearAllKeys, hasRequiredKeys: hasRequiredKeys, getActiveKey: getActiveKey, renderInputs: renderInputs, ENABLED_SERVICES: ENABLED_SERVICES, AI_SERVICES: AI_SERVICES };
})();

window.ApiKeyManager = ApiKeyManager;

document.addEventListener('DOMContentLoaded', function () { ApiKeyManager.init(); });
