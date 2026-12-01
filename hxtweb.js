// hxtWeb browser client. The same file for every app: it draws the controls
// the server describes, reports clicks and edits, and applies the changes
// the server pushes back. No application logic lives here.
(function () {
  'use strict';

  var session = window.HXT_SESSION;
  var stage = document.getElementById('hxt-stage');
  var controls = {};   // id -> { kind, style, el, input, text }
  var dirty = {};      // parameters waiting to go with the next event
  var queue = Promise.resolve();

  var style = document.createElement('style');
  style.textContent =
    'body{margin:24px;background:#f3f3f3;font:13px -apple-system,"Segoe UI",system-ui,sans-serif}' +
    '#hxt-stage{position:relative;background:#fff;border:1px solid #c8c8c8;border-radius:6px;overflow:hidden}' +
    '#hxt-stage .hxt-c{position:absolute;box-sizing:border-box;margin:0;font-family:inherit;font-size:13px}' +
    '#hxt-stage .hxt-group{overflow:hidden;pointer-events:none}' +
    '#hxt-stage .hxt-group>.hxt-c{pointer-events:auto}' +
    '#hxt-stage .hxt-group>.hxt-graphic,#hxt-stage .hxt-group>.hxt-group{pointer-events:none}' +
    '#hxt-stage .hxt-label{padding:4px 6px;white-space:pre-wrap;overflow:hidden}' +
    '#hxt-stage .hxt-check{display:flex;align-items:center;gap:6px}' +
    '#hxt-stage .hxt-check input{margin:0 0 0 2px}' +
    '#hxt-stage .hxt-graphic{pointer-events:none}' +
    '#hxt-stage .hxt-flat{background:none;border:none}' +
    '#hxt-stage textarea{resize:none}';
  document.head.appendChild(style);

  // Engine colours are "r,g,b" or a name. Names the browser does not know
  // are dropped, leaving the default.
  function colour(value) {
    if (!value) return '';
    if (/^\d+,\d+,\d+$/.test(value)) return 'rgb(' + value + ')';
    return CSS.supports('color', value) ? value : '';
  }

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
    var kindStyle = (c.style || '').toLowerCase();
    var entry = { kind: c.kind, style: kindStyle, parent: c.parent || '' };
    var el;
    if (c.kind === 'group') {
      el = document.createElement('div');
      el.className = 'hxt-group';
    } else if (c.kind === 'scrollbar' && kindStyle === 'progress') {
      el = document.createElement('progress');
    } else if (c.kind === 'scrollbar' && kindStyle === 'scale') {
      el = document.createElement('input');
      el.type = 'range';
      entry.input = el;
      el.addEventListener('change', function () {
        dirty['v_' + c.id] = el.value;
        send(c.id, 'scrollbarDrag');
      });
    } else if (c.kind === 'button' && (kindStyle === 'checkbox' || kindStyle === 'radiobutton')) {
      el = document.createElement('label');
      el.className = 'hxt-check';
      entry.input = document.createElement('input');
      entry.input.type = kindStyle === 'checkbox' ? 'checkbox' : 'radio';
      entry.text = document.createElement('span');
      el.appendChild(entry.input);
      el.appendChild(entry.text);
      entry.input.addEventListener('change', function () {
        dirty['h_' + c.id] = entry.input.checked;
        send(c.id, 'mouseUp');
      });
    } else if (c.kind === 'button' && kindStyle === 'menu') {
      el = document.createElement('select');
      entry.input = el;
      el.addEventListener('change', function () {
        dirty['m_' + c.id] = el.value;
        send(c.id, 'menuPick');
      });
    } else if (c.kind === 'button') {
      el = document.createElement('button');
      if (kindStyle === 'transparent') el.className = 'hxt-flat';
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
    } else if (c.kind === 'graphic' &&
               ['rectangle', 'roundrect', 'oval', 'line'].indexOf(kindStyle) >= 0) {
      el = document.createElement('div');
      el.className = 'hxt-graphic';
    } else if (c.kind === 'image') {
      el = document.createElement('img');
      el.className = 'hxt-graphic';
      el.alt = '';
      el.src = '/img?s=' + encodeURIComponent(session) + '&id=' + c.id;
    } else {
      return null;   // control types this slice does not draw
    }
    el.classList.add('hxt-c');
    entry.el = el;
    return entry;
  }

  // Controls inside a group are children of the group's element, so the
  // group clips them; their position is relative to the group's corner.
  function place(id) {
    var entry = controls[id];
    var r = entry.rect;
    var origin = controls[entry.parent] ? controls[entry.parent].rect : [0, 0];
    entry.el.style.left = (r[0] - origin[0]) + 'px';
    entry.el.style.top = (r[1] - origin[1]) + 'px';
    entry.el.style.width = (r[2] - r[0]) + 'px';
    entry.el.style.height = (r[3] - r[1]) + 'px';
    entry.wide = (r[2] - r[0]) >= (r[3] - r[1]);
    if (entry.kind === 'group') {
      Object.keys(controls).forEach(function (other) {
        if (controls[other].parent === String(id)) place(other);
      });
    }
  }

  function apply(entry, c) {
    var el = entry.el;
    if (c.rect !== undefined) {
      entry.rect = c.rect.split(',').map(Number);
      place(c.id);
    }
    if (entry.kind === 'scrollbar') {
      if (c.min !== undefined) el.min = c.min;
      if (c.max !== undefined) el.max = c.max;
      if (c.value !== undefined) {
        // a progress element counts from zero
        if (el.tagName === 'PROGRESS') {
          entry.value = Number(c.value);
          el.max = Number(el.max) || 100;
        }
        el.value = c.value;
      }
    }
    if (c.visible !== undefined) {
      el.style.visibility = c.visible === 'true' ? '' : 'hidden';
    }
    if (c.enabled !== undefined && entry.input) {
      entry.input.disabled = c.enabled !== 'true';
    }
    if (c.label !== undefined) {
      if (entry.text) entry.text.textContent = c.label;
      entry.label = c.label;
    }
    if (c.menu !== undefined && el.tagName === 'SELECT') {
      el.textContent = '';
      c.menu.split('\n').forEach(function (line) {
        var option = document.createElement('option');
        option.textContent = line;
        el.appendChild(option);
      });
    }
    if ((c.menu !== undefined || c.label !== undefined) && el.tagName === 'SELECT') {
      // a pulldown shows its own title, which is not one of its choices
      var known = Array.prototype.some.call(el.options, function (o) {
        return !o.hidden && o.value === entry.label;
      });
      var title = el.querySelector('option[hidden]');
      if (title) title.remove();
      if (!known) {
        title = document.createElement('option');
        title.hidden = true;
        title.textContent = entry.label;
        el.insertBefore(title, el.firstChild);
      }
      el.value = entry.label;
    }
    if (c.hilite !== undefined && entry.input && entry.input.type !== undefined &&
        (entry.input.type === 'checkbox' || entry.input.type === 'radio')) {
      entry.input.checked = c.hilite === 'true';
    }
    if (c.text !== undefined) {
      if (entry.input) {
        if (entry.input.value !== c.text) entry.input.value = c.text;
      } else {
        el.textContent = c.text;
      }
    }

    // Appearance
    if (c.size !== undefined && c.size) el.style.fontSize = c.size + 'px';
    if (c.align !== undefined) el.style.textAlign = c.align || '';
    if (c.textstyle !== undefined) {
      el.style.fontWeight = /bold/.test(c.textstyle) ? 'bold' : '';
      el.style.fontStyle = /italic/.test(c.textstyle) ? 'italic' : '';
      el.style.textDecoration = /underline/.test(c.textstyle) ? 'underline' : '';
    }
    if (entry.kind === 'field' || entry.kind === 'button') {
      if (c.color !== undefined) el.style.color = colour(c.color);
    }
    if (entry.kind === 'field' && !entry.input) {
      if (c.opaque !== undefined) entry.opaque = c.opaque === 'true';
      if (c.bg !== undefined) entry.bg = c.bg;
      if (c.opaque !== undefined || c.bg !== undefined) {
        el.style.background = entry.opaque ? (colour(entry.bg) || '#fff') : '';
      }
      if (c.border !== undefined) {
        el.style.border = c.border === 'true' ? '1px solid #b4b4b4' : '';
      }
    }
    if (entry.kind === 'graphic') {
      if (c.line !== undefined) entry.line = Number(c.line);
      if (c.color !== undefined) entry.color = c.color;
      if (c.opaque !== undefined) entry.opaque = c.opaque === 'true';
      if (c.bg !== undefined) entry.bg = c.bg;
      var stroke = entry.line + 'px solid ' + (colour(entry.color) || '#000');
      if (entry.style === 'line') {
        el.style.border = '';
        el.style[entry.wide ? 'borderTop' : 'borderLeft'] = stroke;
      } else {
        el.style.border = entry.line > 0 ? stroke : '';
        el.style.background = entry.opaque ? (colour(entry.bg) || '#fff') : '';
        el.style.borderRadius =
          entry.style === 'oval' ? '50%' : entry.style === 'roundrect' ? '8px' : '';
      }
    }
  }

  var stream = new EventSource('/events?s=' + encodeURIComponent(session));
  var failures = 0;
  stream.onopen = function () { failures = 0; };
  stream.onerror = function () {
    // The browser retries by itself. If the session has gone for good
    // (server restarted, or it expired) stop, and say so.
    failures += 1;
    if (failures < 3) return;
    stream.close();
    var notice = document.createElement('p');
    notice.textContent = 'This session has ended. Reload the page to start a new one.';
    document.body.insertBefore(notice, stage);
  };
  stream.onmessage = function (event) {
    var message = JSON.parse(event.data);
    if (message.t === 'init') {
      stage.textContent = '';
      controls = {};
      stage.style.width = message.w + 'px';
      stage.style.height = message.h + 'px';
      stage.style.background = colour(message.bg);
      message.c.forEach(function (c) {
        var entry = build(c);
        if (!entry) return;
        controls[c.id] = entry;
        (controls[entry.parent] ? controls[entry.parent].el : stage).appendChild(entry.el);
        apply(entry, c);
      });
    } else if (message.t === 'set') {
      message.c.forEach(function (c) {
        if (controls[c.id]) apply(controls[c.id], c);
      });
    }
  };
})();
