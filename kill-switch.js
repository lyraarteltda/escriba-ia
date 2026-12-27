/**
 * Kill Switch — reads the tools_enabled flag from the n8n verify-membership
 * webhook (which the backend returns on every call). If disabled, shows a
 * branded maintenance message and blocks the app. Load BEFORE membership-gate.js.
 *
 * The flag lives server-side; only n8n ever reads it — the browser sees only
 * the webhook response.
 */
const KillSwitch = (function() {
  const CHECK_INTERVAL = 5 * 60 * 1000; // re-check every 5 minutes
  let _isEnabled = true;
  let _checkTimer = null;

  async function checkStatus() {
    try {
      const base = (window.APP_CONFIG && window.APP_CONFIG.n8nWebhookBase) || '';
      const resp = await fetch(base + '/verify-membership', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      });
      const data = await resp.json();

      _isEnabled = data.tools_enabled !== false;

      if (!_isEnabled) {
        showMaintenancePage();
      }

      return _isEnabled;
    } catch {
      return true;
    }
  }

  function showMaintenancePage() {
    document.querySelectorAll('.screen').forEach(function(s) {
      s.classList.remove('active');
      s.style.display = 'none';
    });

    let overlay = document.getElementById('killswitch-overlay');
    if (overlay) {
      overlay.hidden = false;
      return;
    }

    // Direção #31: a folha de fuligem sem risco nenhum. Só classes do styles.css (CSP sem estilo inline).
    overlay = document.createElement('div');
    overlay.id = 'killswitch-overlay';
    overlay.className = 'manutencao';
    overlay.setAttribute('role', 'alert');
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), uso = document.createElementNS(NS, 'use');
    svg.setAttribute('aria-hidden', 'true'); uso.setAttribute('href', '#i-marca'); svg.appendChild(uso); overlay.appendChild(svg);
    [['h1', 'Em manutenção'], ['p', 'Estamos ajustando a Escriba IA. Ela volta ao ar em breve. As suas gravações e os seus documentos continuam guardados neste navegador.'], ['p', 'Maestros da IA']].forEach(function(l) {
      const n = document.createElement(l[0]);
      n.textContent = l[1];
      overlay.appendChild(n);
    });
    document.body.appendChild(overlay);
  }

  function startPeriodicCheck() {
    if (_checkTimer) clearInterval(_checkTimer);
    _checkTimer = setInterval(checkStatus, CHECK_INTERVAL);
  }

  async function init() {
    const enabled = await checkStatus();
    if (enabled) {
      startPeriodicCheck();
    }
    return enabled;
  }

  return {
    init: init,
    checkStatus: checkStatus,
    isEnabled: function() { return _isEnabled; }
  };
})();

window.KillSwitch = KillSwitch;
