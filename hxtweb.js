// hxtWeb browser client. The same file for every app: it draws the controls
// the server describes, reports clicks and edits, and applies the changes
// the server pushes back. No application logic lives here.
(function () {
  'use strict';

  var session = window.HXT_SESSION;
  var stage = document.getElementById('hxt-stage');
  var controls = {};   // id -> { kind, style, el, input }
  var dirty = {};      // parameters waiting to go with the next event
  var queue = Promise.resolve();

  var style = document.createElement('style');
  style.textContent =
    'body{margin:24px;background:#f3f3f3;font:13px -apple-system,"Segoe UI",system-ui,sans-serif}' +
    '#hxt-stage{position:relative;background:#fff;border:1px solid #c8c8c8;border-radius:6px;overflow:hidden}' +
    '#hxt-stage>*{position:absolute;box-sizing:border-box;margin:0;font:inherit}' +
    '#hxt-stage .hxt-label{padding:4px 6px;white-space:pre-wrap;overflow:auto}' +
    '#hxt-stage .hxt-check{display:flex;align-items:center;gap:6px}' +
    '#hxt-stage textarea{resize:none}';
  document.head.appendChild(style);

  // Events go one at a time, in order, each carrying the edits made since
  // the last one, so the server sees the field text the user sees.
  function send(id, message) {
    var body = new URLSearchParams();
    body.set('s', session);
    body.set('id', id);
    body.set('msg', message);
    Object.keys(dirty).forEach(function (key) { body.set(key, dirty[key]); });
    dirty = {};
    queue = queue.then(function () {
      return fetch('/event', { method: 'POST', body: body });
    }).catch(function () {});
  }

  function build(c) {
    var entry = { kind: c.kind, style: c.style };
    var el;
    if (c.kind === 'button' && c.style === 'checkbox') {
      el = document.createElement('label');
      el.className = 'hxt-check';
      entry.input = document.createElement('input');
      entry.input.type = 'checkbox';
      entry.text = document.createElement('span');
      el.appendChild(entry.input);
      el.appendChild(entry.text);
      entry.input.addEventListener('change', function () {
        dirty['h_' + c.id] = entry.input.checked;
        send(c.id, 'mouseUp');
      });
    } else if (c.kind === 'button') {
      el = document.createElement('button');
      entry.input = el;
      entry.text = el;
      el.addEventListener('click', function () { send(c.id, 'mouseUp'); });
    } else if (c.kind === 'field' && c.locked !== 'true') {
      var rect = c.rect.split(',');
      el = document.createElement(rect[3] - rect[1] > 36 ? 'textarea' : 'input');
      entry.input = el;
      el.addEventListener('input', function () { dirty['f_' + c.id] = el.value; });
      el.addEventListener('change', function () { send(c.id, 'closeField'); });
    } else if (c.kind === 'field') {
      el = document.createElement('div');
      el.className = 'hxt-label';
    } else {
      return null;   // control types this slice does not draw
    }
    entry.el = el;
    return entry;
  }

  function apply(entry, c) {
    if (c.rect !== undefined) {
      var r = c.rect.split(',').map(Number);
      entry.el.style.left = r[0] + 'px';
      entry.el.style.top = r[1] + 'px';
      entry.el.style.width = (r[2] - r[0]) + 'px';
      entry.el.style.height = (r[3] - r[1]) + 'px';
    }
    if (c.visible !== undefined) {
      entry.el.style.visibility = c.visible === 'true' ? '' : 'hidden';
    }
    if (c.enabled !== undefined && entry.input) {
      entry.input.disabled = c.enabled !== 'true';
    }
    if (c.label !== undefined && entry.text) {
      entry.text.textContent = c.label;
    }
    if (c.hilite !== undefined && entry.input && entry.input.type === 'checkbox') {
      entry.input.checked = c.hilite === 'true';
    }
    if (c.text !== undefined) {
      if (entry.input) {
        if (entry.input.value !== c.text) entry.input.value = c.text;
      } else {
        entry.el.textContent = c.text;
      }
    }
  }

  var stream = new EventSource('/events?s=' + encodeURIComponent(session));
  stream.onmessage = function (event) {
    var message = JSON.parse(event.data);
    if (message.t === 'init') {
      stage.textContent = '';
      controls = {};
      stage.style.width = message.w + 'px';
      stage.style.height = message.h + 'px';
      message.c.forEach(function (c) {
        var entry = build(c);
        if (!entry) return;
        controls[c.id] = entry;
        apply(entry, c);
        stage.appendChild(entry.el);
      });
    } else if (message.t === 'set') {
      message.c.forEach(function (c) {
        if (controls[c.id]) apply(controls[c.id], c);
      });
    }
  };
})();
