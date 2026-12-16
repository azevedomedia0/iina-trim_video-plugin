// Trim panel UI — runs inside the sidebar webview.
// The host (index.js) owns all real state; this script only renders state and
// posts button intents. Buttons therefore need nothing but a click → postMessage.
(function () {
  window.__trimPanelLoaded = true;

  function fmt(s) {
    if (s == null || !isFinite(s)) return '––:––';
    s = Math.max(0, s);
    var m = Math.floor(s / 60);
    var r = (s % 60).toFixed(1);
    if (parseFloat(r) < 10) r = '0' + r;
    return m + ':' + r;
  }

  function send(name) {
    try { iina.postMessage(name, {}); } catch (_) {}
  }

  var intents = {
    'btn-start': 'setStart',
    'btn-end': 'setEnd',
    'btn-save': 'save',
    'btn-cancel': 'cancel',
    'btn-confirm-wm': 'confirmWatermark',
    'btn-cancel-wm': 'cancelWatermark'
  };

  Object.keys(intents).forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', function () {
      if (el.disabled) return;
      send(intents[id]);
    });
  });

  function render(d) {
    var wmMode = d.watermarkMode;
    document.getElementById('marks').style.display = wmMode ? 'none' : 'grid';
    document.getElementById('actions').style.display = wmMode ? 'none' : 'grid';
    document.getElementById('wm-actions').style.display = wmMode ? 'grid' : 'none';
    var hint = document.getElementById('wm-hint');
    if (hint) hint.style.display = wmMode ? 'block' : 'none';
    document.getElementById('v-current').textContent = fmt(d.current);
    document.getElementById('v-start').textContent = d.start == null ? 'Not set' : fmt(d.start);
    document.getElementById('v-end').textContent = d.end == null ? 'Not set' : fmt(d.end);
    var valid = d.start != null && d.end != null && d.end > d.start;
    document.getElementById('v-dur').textContent = valid ? fmt(d.end - d.start) : '––:––';
    document.getElementById('btn-save').disabled = !valid;
  }

  try {
    iina.onMessage('state', render);
    // Tell the host the panel is ready to receive state.
    iina.postMessage('ready', {});
  } catch (_) {}
}());
