// Trim overlay logic.
// IMPORTANT: This MUST be an external file referenced via <script src="overlay.js">.
// IINA's overlay WebView blocks INLINE <script> (CSP), so an inline script would
// silently never execute — the panel would render but every button would be dead.
(function () {
  var dur = 0;
  var curSec = 0;
  var startSec = null;
  var endSec = null;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function fmt(s) {
    if (s == null || !isFinite(s)) return 'Not set';
    var sign = s < 0 ? '-' : '';
    s = Math.max(0, Math.abs(s));
    var m = Math.floor(s / 60);
    var rem = (s % 60).toFixed(1);
    if (parseFloat(rem) < 10) rem = '0' + rem;
    return sign + m + ':' + rem;
  }

  function hasValidRange() {
    return startSec != null && endSec != null && endSec > startSec;
  }

  function render() {
    document.getElementById('t-current').textContent = fmt(curSec);
    document.getElementById('t-start').textContent = fmt(startSec);
    document.getElementById('t-end').textContent = fmt(endSec);
    document.getElementById('t-duration').textContent = hasValidRange() ? fmt(endSec - startSec) : '--:--.-';
    document.getElementById('btn-save').disabled = !hasValidRange();
  }

  function publishSelection() {
    if (hasValidRange()) {
      iina.postMessage('loop', { start: startSec, end: endSec, seekTo: null });
    } else {
      iina.postMessage('clearLoop', {});
    }
  }

  function markStart(value) {
    if (dur <= 0) return;
    startSec = clamp(value != null ? value : curSec, 0, dur);
    render();
    publishSelection();
  }

  function markEnd(value) {
    if (dur <= 0) return;
    endSec = clamp(value != null ? value : curSec, 0, dur);
    render();
    publishSelection();
  }

  function saveSelection() {
    if (!hasValidRange()) return;
    iina.postMessage('save', { start: startSec, end: endSec });
  }

  var buttonActions = {
    'btn-start': function () { markStart(); },
    'btn-end': function () { markEnd(); },
    'btn-save': saveSelection,
    'btn-cancel': function () { iina.postMessage('cancel', {}); }
  };
  var ignoreNextClick = {};

  function eventButton(e) {
    var node = e.target;
    while (node && node !== document) {
      if (node.tagName === 'BUTTON') return node;
      node = node.parentNode;
    }
    return null;
  }

  function runButton(btn) {
    if (!btn || btn.disabled) return;
    var action = buttonActions[btn.id];
    if (action) action.call(btn);
  }

  function handleButtonMouseDown(e) {
    var btn = eventButton(e);
    if (!btn) return;
    ignoreNextClick[btn.id] = true;
    e.preventDefault();
    e.stopPropagation();
    runButton(btn);
    setTimeout(function () { ignoreNextClick[btn.id] = false; }, 250);
  }

  function handleButtonClick(e) {
    var btn = eventButton(e);
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    if (ignoreNextClick[btn.id]) {
      ignoreNextClick[btn.id] = false;
      return;
    }
    runButton(btn);
  }

  function handleButtonMouseUp(e) {
    var btn = eventButton(e);
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    if (ignoreNextClick[btn.id]) return;
    ignoreNextClick[btn.id] = true;
    runButton(btn);
    setTimeout(function () { ignoreNextClick[btn.id] = false; }, 250);
  }

  var trimPanel = document.getElementById('trim-panel');
  trimPanel.addEventListener('mousedown', handleButtonMouseDown, true);
  trimPanel.addEventListener('mouseup', handleButtonMouseUp, true);
  trimPanel.addEventListener('click', handleButtonClick, true);
  document.addEventListener('mousedown', handleButtonMouseDown, true);
  document.addEventListener('mouseup', handleButtonMouseUp, true);
  document.addEventListener('click', handleButtonClick, true);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      iina.postMessage('cancel', {});
      return;
    }
    if (e.key === 'Enter' || e.key === 'Return') {
      saveSelection();
    }
  });

  // All IINA-bridge usage is guarded: if the `iina` global isn't present, the
  // button DOM listeners above still work and the diagnostic marker still shows.
  try {
    iina.onMessage('triggerSave', saveSelection);

    iina.onMessage('init', function (data) {
      dur = data.duration || 0;
      curSec = clamp(data.currentPos || 0, 0, dur);
      startSec = null;
      endSec = null;
      render();
      publishSelection();
    });

    iina.onMessage('time', function (data) {
      if (dur <= 0) return;
      curSec = clamp(data.pos || 0, 0, dur);
      render();
    });

    iina.onMessage('setStart', function (data) {
      if (dur <= 0) return;
      markStart((data.frac || 0) * dur);
    });

    iina.onMessage('setEnd', function (data) {
      if (dur <= 0) return;
      markEnd((data.frac || 0) * dur);
    });

    // Announce readiness LAST, after all handlers are registered, so the host's
    // init payload is never missed.
    iina.postMessage('ready', {});
  } catch (_) {
    // If the IINA bridge is unavailable, the button DOM listeners above still
    // function; messaging-dependent features simply no-op.
  }
}());
