// hxtWeb browser client. The same file for every app: it draws the controls
// the server describes, reports clicks and edits, and applies the changes
// the server pushes back. No application logic lives here.
(function () {
  'use strict';

  var SVG = 'http://www.w3.org/2000/svg';
  var session = null;   // named by the server when the stream opens
  var stage = document.getElementById('hxt-stage');
  var controls = {};   // id -> { kind, style, el, input, text, ... }
  var dirty = {};      // parameters waiting to go with the next event
  var queue = Promise.resolve();

  var style = document.createElement('style');
  style.textContent =
    // The stack sits in the middle of the browser window. Auto margins do
    // the centring, so a stack bigger than the window can still be scrolled
    // to its top-left corner.
    'html,body{height:100%}' +
    'body{margin:0;padding:24px;box-sizing:border-box;display:flex;flex-direction:column;' +
      'background:#f3f3f3;font:13px -apple-system,"Segoe UI",system-ui,sans-serif}' +
    'body>p{margin:0 auto 12px}' +
    '#hxt-stage{margin:auto;flex:none;position:relative;background:#ececec;border:1px solid #c8c8c8;border-radius:6px;overflow:hidden}' +
    '#hxt-stage .hxt-c{position:absolute;box-sizing:border-box;margin:0;font-family:inherit;font-size:13px}' +
    '#hxt-stage .hxt-group{overflow:hidden;pointer-events:none}' +
    '#hxt-stage .hxt-group>.hxt-c{pointer-events:auto}' +
    '#hxt-stage .hxt-group>.hxt-graphic,#hxt-stage .hxt-group>.hxt-group{pointer-events:none}' +
    '#hxt-stage .hxt-label{padding:4px 6px;white-space:pre-wrap;overflow:hidden}' +
    '#hxt-stage .hxt-label a{color:#06c;text-decoration:underline;cursor:pointer}' +
    '#hxt-stage .hxt-check{display:flex;align-items:center;gap:6px}' +
    '#hxt-stage .hxt-check input{margin:0 0 0 2px}' +
    '#hxt-stage .hxt-graphic{pointer-events:none}' +
    '#hxt-stage img.hxt-graphic{pointer-events:auto}' +
    '#hxt-stage svg.hxt-graphic{overflow:visible}' +
    '#hxt-stage .hxt-flat{background:none;border:none}' +
    '#hxt-stage svg.hxt-icon{overflow:visible;cursor:default}' +
    '#hxt-stage img.hxt-picture{cursor:default}' +
    '#hxt-stage .hxt-seg{display:flex;overflow:hidden;border:1px solid #9a9a9a;background:#fff}' +
    '#hxt-stage .hxt-seg button{flex:1;min-width:0;border:0;border-left:1px solid #c4c4c4;background:none;' +
      'font:inherit;color:inherit;padding:0 6px;cursor:pointer;display:flex;align-items:center;justify-content:center}' +
    '#hxt-stage .hxt-seg button:first-child{border-left:0}' +
    '#hxt-stage .hxt-seg button svg{height:60%;max-width:80%}' +
    '#hxt-stage .hxt-seg .hxt-on{background:#2f6fdf;color:#fff}' +
    '#hxt-stage .hxt-bar{display:flex;align-items:center;border:0 solid #c8c8c8;border-bottom-width:1px;overflow:hidden}' +
    '#hxt-stage .hxt-bar>div{display:flex;align-items:center;flex:1;min-width:0}' +
    '#hxt-stage .hxt-bar>div:last-child{justify-content:flex-end}' +
    '#hxt-stage .hxt-bar .hxt-title{flex:2;justify-content:center;font-size:15px;font-weight:600;white-space:nowrap}' +
    '#hxt-stage .hxt-bar.hxt-android .hxt-title{justify-content:flex-start;font-weight:500}' +
    '#hxt-stage .hxt-bar button{border:0;background:none;font:inherit;font-size:14px;color:#0a60ff;cursor:pointer;' +
      'display:flex;align-items:center;gap:5px;padding:0 12px;height:100%}' +
    '#hxt-stage .hxt-bar button svg{height:20px;width:20px;overflow:visible}' +
    '#hxt-stage .hxt-nav{border-bottom-width:0;border-top-width:1px}' +
    '#hxt-stage .hxt-nav button{flex:1;flex-direction:column;justify-content:center;gap:2px;font-size:10px;color:#8a8a8e;padding:0 4px}' +
    '#hxt-stage .hxt-nav button svg{height:22px;width:22px}' +
    '#hxt-stage .hxt-nav .hxt-on{color:#0a60ff}' +
    '#hxt-stage .hxt-switch{display:block}' +
    '#hxt-stage .hxt-switch input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer}' +
    '#hxt-stage .hxt-switch span{position:absolute;inset:0;border-radius:999px;background:#c9c9c9;transition:background .15s}' +
    '#hxt-stage .hxt-switch span::after{content:"";position:absolute;top:2px;bottom:2px;left:2px;aspect-ratio:1;' +
      'border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.3);transition:transform .15s}' +
    '#hxt-stage .hxt-switch input:checked+span{background:#34c759}' +
    '#hxt-stage .hxt-switch input:checked+span::after{transform:translateX(calc(var(--hxt-travel,20px)))}' +
    '#hxt-stage textarea{resize:none}' +
    '#hxt-stage .hxt-list{overflow:auto;background:#fff;border:1px solid #b4b4b4;cursor:default;user-select:none}' +
    '#hxt-stage .hxt-list .hxt-row{padding:1px 6px;white-space:pre;min-height:1.2em}' +
    '#hxt-stage .hxt-list .hxt-on{background:var(--hxt-hilite,#2f6fdf) !important;color:#fff}' +
    '#hxt-stage .hxt-list table{border-collapse:collapse;width:100%}' +
    '#hxt-stage .hxt-list th{position:sticky;top:0;background:#ececec;text-align:left;font-weight:600;' +
      'padding:2px 6px;border-bottom:1px solid #b4b4b4}' +
    '#hxt-stage .hxt-list table{table-layout:fixed}' +
    '#hxt-stage .hxt-list td{padding:2px 6px;white-space:pre;overflow:hidden;text-overflow:ellipsis}' +
    '#hxt-notice{display:none;position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:10;' +
      'max-width:min(560px,90vw);padding:10px 16px;border-radius:8px;background:#3a2f1f;color:#fff;' +
      'font:13px -apple-system,"Segoe UI",system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.25)}' +
    'dialog.hxt-dialog{border:1px solid #b4b4b4;border-radius:8px;padding:18px 20px;min-width:260px;max-width:440px;' +
      'font:13px -apple-system,"Segoe UI",system-ui,sans-serif}' +
    'dialog.hxt-dialog p{margin:0 0 14px;white-space:pre-wrap}' +
    'dialog.hxt-dialog input{width:100%;box-sizing:border-box;margin:0 0 14px;font:inherit}' +
    'dialog.hxt-dialog div{display:flex;justify-content:flex-end;gap:8px}';
  document.head.appendChild(style);

  // Engine colours are "r,g,b" or a name. Names the browser does not know
  // are dropped, leaving the default.
  function colour(value) {
    if (!value) return '';
    if (/^\d+,\d+,\d+$/.test(value)) return 'rgb(' + value + ')';
    return CSS.supports('color', value) ? value : '';
  }

  // A short message across the top of the page, for things the visitor needs
  // to know that the stack itself cannot tell them.
  var noticeTimer = null;
  function tell(text) {
    var bar = document.getElementById('hxt-notice');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'hxt-notice';
      document.body.appendChild(bar);
    }
    bar.textContent = text;
    bar.style.display = 'block';
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(function () { bar.style.display = 'none'; }, 8000);
  }

  // Sends one event. If the server refuses it, the page and the server no
  // longer agree about what has happened, so the visitor is told.
  function post(body) {
    return fetch('/event', { method: 'POST', body: body }).then(function (response) {
      if (response.status === 413) {
        tell('That was too much text to send at once, so the app did not receive it. Try a smaller amount.');
      } else if (response.status === 429) {
        tell('Too many actions at once: some were not received. Please wait a moment and try again.');
      } else if (response.status === 410) {
        tell('This session has ended. Reload the page to start a new one.');
      }
      return response;
    });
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
    queue = queue.then(function () { return post(body); }).catch(function () {});
  }

  // Rebuilds a field's styled text from the engine's htmlText. Nothing from
  // the server is inserted as markup: only these tags are recreated, and
  // text goes in as text.
  function styled(html, id) {
    var source = new DOMParser().parseFromString(html, 'text/html');
    var out = document.createDocumentFragment();
    Array.prototype.forEach.call(source.body.childNodes, function (node) {
      if (node.nodeType === 1) copyNode(node, out, id);   // skip the newlines between paragraphs
    });
    return out;
  }

  function copyNode(node, to, id) {
    if (node.nodeType === 3) {
      to.appendChild(document.createTextNode(node.nodeValue));
      return;
    }
    if (node.nodeType !== 1) return;
    var tag = node.tagName.toLowerCase();
    var el;
    if (tag === 'p') {
      el = document.createElement('div');
      if (node.getAttribute('align')) el.style.textAlign = node.getAttribute('align');
      if (!node.childNodes.length) el.appendChild(document.createElement('br'));
    } else if (['b', 'i', 'u', 'sub', 'sup'].indexOf(tag) >= 0) {
      el = document.createElement(tag);
    } else if (tag === 'strike' || tag === 's') {
      el = document.createElement('s');
    } else if (tag === 'br') {
      to.appendChild(document.createElement('br'));
      return;
    } else if (tag === 'font') {
      el = document.createElement('span');
      el.style.color = colour(node.getAttribute('color'));
      el.style.backgroundColor = colour(node.getAttribute('bgcolor'));
      if (Number(node.getAttribute('size')) > 0) el.style.fontSize = Number(node.getAttribute('size')) + 'px';
      if (node.getAttribute('face')) el.style.fontFamily = JSON.stringify(node.getAttribute('face'));
    } else if (tag === 'a') {
      el = document.createElement('a');
      var target = node.getAttribute('href') || node.getAttribute('name') || node.textContent;
      el.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        dirty['k_' + id] = target;
        send(id, 'linkClicked');
      });
    } else {
      el = document.createElement('span');
    }
    Array.prototype.forEach.call(node.childNodes, function (child) { copyNode(child, el, id); });
    to.appendChild(el);
  }

  function build(c) {
    var kindStyle = (c.style || '').toLowerCase();
    var entry = { id: c.id, kind: c.kind, style: kindStyle, parent: c.parent || '' };
    var el;
    if (c.kind === 'group') {
      el = document.createElement('div');
      el.className = 'hxt-group';
    } else if (c.kind === 'datagrid') {
      el = document.createElement('div');
      el.className = 'hxt-list';
      entry.table = document.createElement('table');
      el.appendChild(entry.table);
    } else if (c.kind === 'widget' && kindStyle === 'com.livecode.widget.svgpath') {
      el = document.createElementNS(SVG, 'svg');
      el.setAttribute('class', 'hxt-icon');
      entry.icon = true;
    } else if (c.kind === 'widget' && kindStyle === 'com.livecode.widget.segmented') {
      el = document.createElement('div');
      el.className = 'hxt-seg';
      entry.own = true;
    } else if (c.kind === 'widget' && kindStyle === 'com.livecode.widget.headerbar') {
      el = document.createElement('div');
      el.className = 'hxt-bar';
      entry.own = true;
      entry.bar = 'header';
    } else if (c.kind === 'widget' && kindStyle === 'com.livecode.widget.navbar') {
      el = document.createElement('div');
      el.className = 'hxt-bar hxt-nav';
      entry.own = true;
      entry.bar = 'nav';
    } else if (c.kind === 'widget' && kindStyle === 'com.livecode.widget.switchbutton') {
      el = document.createElement('label');
      el.className = 'hxt-switch';
      entry.input = document.createElement('input');
      entry.input.type = 'checkbox';
      el.appendChild(entry.input);
      el.appendChild(document.createElement('span'));
      entry.input.addEventListener('change', function () {
        dirty['w_' + c.id] = entry.input.checked;
        send(c.id, 'hiliteChanged');
      });
    } else if (c.kind === 'widget') {
      // any other widget: a picture of it, drawn by the server
      el = document.createElement('img');
      el.className = 'hxt-picture';
      el.alt = '';
      entry.picture = true;
    } else if (c.kind === 'scrollbar' && kindStyle === 'progress') {
      el = document.createElement('progress');
    } else if (c.kind === 'scrollbar') {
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
        // a pulldown goes back to showing its title, as on the desktop
        if (entry.menumode !== 'option' && entry.menumode !== 'combobox') el.value = entry.label;
      });
    } else if (c.kind === 'button') {
      el = document.createElement('button');
      if (kindStyle === 'transparent') el.className = 'hxt-flat';
      entry.input = el;
      entry.text = el;
      el.addEventListener('click', function () { send(c.id, 'mouseUp'); });
    } else if (c.kind === 'field' && c.list === 'true') {
      el = document.createElement('div');
      el.className = 'hxt-list';
      entry.list = true;
    } else if (c.kind === 'field' && c.locked !== 'true') {
      var rect = c.rect.split(',');
      el = document.createElement(rect[3] - rect[1] > 36 ? 'textarea' : 'input');
      entry.input = el;
      // textChanged goes once typing pauses, not on every keystroke
      el.addEventListener('input', function () {
        dirty['f_' + c.id] = el.value;
        clearTimeout(entry.typing);
        entry.typing = setTimeout(function () { send(c.id, 'textChanged'); }, 200);
      });
      el.addEventListener('change', function () { send(c.id, 'closeField'); });
      el.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter' || event.shiftKey) return;
        // in a many-line field Return is the field's own business unless
        // its script handles returnInField
        if (el.tagName === 'TEXTAREA' && !entry.onreturn) return;
        event.preventDefault();
        clearTimeout(entry.typing);
        send(c.id, 'returnInField');
      });
    } else if (c.kind === 'field') {
      el = document.createElement('div');
      el.className = 'hxt-label';
    } else if (c.kind === 'graphic' && c.points !== undefined) {
      el = document.createElementNS(SVG, 'svg');
      el.setAttribute('class', 'hxt-graphic');
      entry.svg = true;
    } else if (c.kind === 'graphic' && ['rectangle', 'roundrect', 'oval'].indexOf(kindStyle) >= 0) {
      el = document.createElement('div');
      el.className = 'hxt-graphic';
    } else if (c.kind === 'image') {
      el = document.createElement('img');
      el.className = 'hxt-graphic';
      el.alt = '';
      el.src = '/img?s=' + encodeURIComponent(session) + '&id=' + c.id;
    } else {
      return null;   // control types this client does not draw
    }
    el.classList.add('hxt-c');
    entry.el = el;
    // On the desktop any control can be clicked, not just buttons: a locked
    // field, an image, a filled shape. Their scripts get the click too.
    if (!entry.input && !entry.own && !entry.list && c.kind !== 'group' && c.kind !== 'datagrid') {
      el.addEventListener('click', function (event) {
        event.stopPropagation();
        send(c.id, 'mouseUp');
      });
    }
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
    if (entry.svg) {
      // the points are in card coordinates, so the drawing area is too
      entry.el.setAttribute('viewBox', r[0] + ' ' + r[1] + ' ' + (r[2] - r[0]) + ' ' + (r[3] - r[1]));
    }
    if (entry.kind === 'scrollbar' && entry.input) {
      entry.el.style.writingMode = entry.wide ? '' : 'vertical-lr';
    }
    if (entry.el.classList.contains('hxt-switch')) {
      // how far the knob slides: the track's width less the knob's
      entry.el.style.setProperty('--hxt-travel', Math.max(0, (r[2] - r[0]) - (r[3] - r[1])) + 'px');
    }
    if (entry.kind === 'group') {
      Object.keys(controls).forEach(function (other) {
        if (controls[other].parent === String(id)) place(other);
      });
    }
  }

  function rows(entry, lines) {
    var el = entry.el;
    el.textContent = '';
    lines.forEach(function (line, index) {
      var row = document.createElement('div');
      row.className = 'hxt-row';
      row.textContent = line;
      row.addEventListener('click', function () {
        mark(entry, String(index + 1));
        dirty['l_' + entry.id] = index + 1;
        send(entry.id, 'listClick');
      });
      el.appendChild(row);
    });
  }

  function grid(entry) {
    var table = entry.table;
    table.textContent = '';
    var widths = (entry.widths || '').split('\t');
    if (entry.header !== 'false') {
      var head = table.createTHead().insertRow();
      (entry.labels || '').split('\t').forEach(function (label, at) {
        var th = document.createElement('th');
        th.textContent = label;
        if (Number(widths[at]) > 0) th.style.width = widths[at] + 'px';
        head.appendChild(th);
      });
    }
    var body = table.createTBody();
    if (!entry.data) return;
    entry.data.split('\n').forEach(function (line, index) {
      var row = body.insertRow();
      row.className = 'hxt-row';
      if (Number(entry.rowheight) > 0) row.style.height = entry.rowheight + 'px';
      var shade = entry.alternate !== 'false' && index % 2 ? entry.altcolor : entry.rowcolor;
      row.style.background = colour(shade);
      line.split('\t').forEach(function (cell, at) {
        var td = row.insertCell();
        td.textContent = cell.replace(/\u2028/g, '\n');
        if (Number(widths[at]) > 0) {
          td.style.width = td.style.maxWidth = widths[at] + 'px';
        }
      });
      row.addEventListener('click', function () {
        mark(entry, String(index + 1));
        dirty['g_' + entry.id] = index + 1;
        send(entry.id, 'gridClick');
      });
    });
  }

  // Highlights the chosen rows of a list or grid ("2" or "2,5").
  function mark(entry, hilited) {
    var chosen = (hilited || '').split(',');
    var all = entry.el.querySelectorAll('.hxt-row');
    Array.prototype.forEach.call(all, function (row, index) {
      row.classList.toggle('hxt-on', chosen.indexOf(String(index + 1)) >= 0);
    });
    entry.hilited = hilited;
  }

  // An icon widget: its path, scaled to fill the control.
  function icon(entry) {
    var el = entry.el;
    el.textContent = '';
    if (!entry.path) return;
    var shape = document.createElementNS(SVG, 'path');
    shape.setAttribute('d', entry.path);
    shape.setAttribute('fill', colour(entry.color) || 'currentColor');
    shape.setAttribute('fill-rule', entry.fillrule === 'even odd' || entry.fillrule === 'even-odd' ? 'evenodd' : 'nonzero');
    el.appendChild(shape);
    // the path is in its own units; fit the drawing area to it
    var box = shape.getBBox();
    if (box.width > 0 && box.height > 0) {
      el.setAttribute('viewBox', box.x + ' ' + box.y + ' ' + box.width + ' ' + box.height);
    }
    el.setAttribute('preserveAspectRatio', entry.aspect === 'false' ? 'none' : 'xMidYMid meet');
    var turn = Number(entry.angle) ? 'rotate(' + Number(entry.angle) + 'deg)' : '';
    el.style.transform = (entry.flipped === 'true' ? 'scaleY(-1) ' : '') + turn;
  }

  // A segmented control: one button per item, the chosen ones highlighted.
  function segments(entry) {
    var el = entry.el;
    el.textContent = '';
    var labels = (entry.labels || '').split(',');
    var icons = (entry.icons || '').split('\n');
    var chosen = (entry.hilited || '').split(',').filter(Boolean);
    el.style.borderRadius = (Number(entry.radius) || 6) + 'px';
    labels.forEach(function (label, index) {
      var number = String(index + 1);
      var button = document.createElement('button');
      button.type = 'button';
      if (entry.itemstyle === 'icons' && icons[index]) {
        var art = document.createElementNS(SVG, 'svg');
        var shape = document.createElementNS(SVG, 'path');
        shape.setAttribute('d', icons[index]);
        shape.setAttribute('fill', 'currentColor');
        art.appendChild(shape);
        button.appendChild(art);
        entry.fit = (entry.fit || []).concat([[art, shape]]);
      } else {
        button.textContent = label;
      }
      if (chosen.indexOf(number) >= 0) button.className = 'hxt-on';
      button.addEventListener('click', function () {
        var now = (entry.hilited || '').split(',').filter(Boolean);
        var at = now.indexOf(number);
        if (entry.multiple === 'true') {
          if (at >= 0) now.splice(at, 1); else now.push(number);
        } else if (at >= 0) {
          if (entry.toggle === 'true') now = [];
        } else {
          now = [number];
        }
        now.sort(function (a, b) { return a - b; });
        entry.hilited = now.join(',');
        segments(entry);
        dirty['w_' + entry.id] = entry.hilited;
        send(entry.id, 'hiliteChanged');
      });
      el.appendChild(button);
    });
    (entry.fit || []).forEach(function (pair) {
      var box = pair[1].getBBox();
      if (box.width > 0) pair[0].setAttribute('viewBox', box.x + ' ' + box.y + ' ' + box.width + ' ' + box.height);
    });
    entry.fit = [];
  }

  // One item of a header or navigation bar: its icon, its label, or both.
  function barItem(entry, index, withIcon, withLabel, iconPaths) {
    var names = (entry.names || '').split(',');
    var labels = (entry.labels || '').split(',');
    var button = document.createElement('button');
    button.type = 'button';
    button.title = labels[index] || names[index] || '';
    if (withIcon && iconPaths[index]) {
      var art = document.createElementNS(SVG, 'svg');
      var shape = document.createElementNS(SVG, 'path');
      shape.setAttribute('d', iconPaths[index]);
      shape.setAttribute('fill', 'currentColor');
      art.appendChild(shape);
      button.appendChild(art);
      entry.fit.push([art, shape]);
    }
    if (withLabel || !button.firstChild) {
      var text = document.createElement('span');
      text.textContent = labels[index] || names[index] || '';
      button.appendChild(text);
    }
    return button;
  }

  // A header bar (a title with actions either side) or a navigation bar (a
  // row of places to go, one of them current).
  function bar(entry) {
    var el = entry.el;
    el.textContent = '';
    entry.fit = [];
    var names = (entry.names || '').split(',').filter(Boolean);
    var icons = (entry.icons || '').split('\n');
    el.style.background = entry.opaque === 'false' ? '' : (colour(entry.bg) || '#f7f7f7');
    el.style.color = colour(entry.color) || '';
    el.style.borderWidth = entry.border === 'true' ? '1px' : '0';
    if (entry.bar === 'nav') {
      var chosenIcons = (entry.hiliteicons || '').split('\n');
      var style = entry.itemstyle || 'both';
      names.forEach(function (name, index) {
        var on = String(index + 1) === String(entry.hilited);
        var button = barItem(entry, index, style !== 'text', style !== 'icons', on && chosenIcons[index] ? chosenIcons : icons);
        if (on) button.className = 'hxt-on';
        button.addEventListener('click', function () {
          entry.hilited = String(index + 1);
          bar(entry);
          dirty['w_' + entry.id] = index + 1;
          send(entry.id, 'hiliteChanged');
        });
        el.appendChild(button);
      });
    } else {
      var left = document.createElement('div');
      var title = document.createElement('div');
      var right = document.createElement('div');
      title.className = 'hxt-title';
      if (entry.showlabel !== 'false') title.textContent = entry.label || '';
      if (entry.theme === 'Android') el.classList.add('hxt-android'); else el.classList.remove('hxt-android');
      names.forEach(function (name, index) {
        var asIcon = entry.itemstyle !== 'text';
        var button = barItem(entry, index, asIcon, !asIcon, icons);
        button.addEventListener('click', function () {
          dirty['w_' + entry.id] = name;
          send(entry.id, 'mouseUp');
        });
        (index === 0 && entry.firstleft !== 'false' ? left : right).appendChild(button);
      });
      el.appendChild(left);
      el.appendChild(title);
      el.appendChild(right);
    }
    entry.fit.forEach(function (pair) {
      var box = pair[1].getBBox();
      if (box.width > 0) pair[0].setAttribute('viewBox', box.x + ' ' + box.y + ' ' + box.width + ' ' + box.height);
    });
    entry.fit = [];
  }

  function draw(entry) {
    var el = entry.el;
    el.textContent = '';
    var filled = entry.opaque && entry.style !== 'line';
    (entry.points || '').split('\n\n').forEach(function (part) {
      var points = part.trim().replace(/\n/g, ' ');
      if (!points) return;
      var shape = document.createElementNS(SVG, 'polyline');
      shape.setAttribute('points', points);
      shape.setAttribute('fill', filled ? (colour(entry.bg) || '#fff') : 'none');
      shape.setAttribute('stroke', entry.line > 0 ? (colour(entry.color) || '#000') : 'none');
      shape.setAttribute('stroke-width', entry.line || 1);
      shape.setAttribute('stroke-linejoin', 'round');
      el.appendChild(shape);
    });
  }

  function apply(entry, c) {
    var el = entry.el;
    if (c.rect !== undefined) {
      entry.rect = c.rect.split(',').map(Number);
      place(c.id);
    }
    if (entry.kind === 'widget') {
      if (entry.icon) {
        ['path', 'color', 'fillrule', 'angle', 'flipped', 'aspect'].forEach(function (key) {
          if (c[key] !== undefined) { entry[key] = c[key]; entry.redraw = true; }
        });
        if (entry.redraw) { entry.redraw = false; icon(entry); }
      } else if (entry.bar) {
        ['names', 'labels', 'icons', 'hiliteicons', 'itemstyle', 'hilited', 'label', 'showlabel', 'firstleft',
          'theme', 'opaque', 'border', 'color', 'bg'].forEach(function (key) {
          if (c[key] !== undefined) { entry[key] = c[key]; entry.redraw = true; }
        });
        if (entry.redraw) { entry.redraw = false; bar(entry); }
      } else if (entry.own) {
        ['labels', 'icons', 'itemstyle', 'hilited', 'multiple', 'toggle', 'radius'].forEach(function (key) {
          if (c[key] !== undefined) { entry[key] = c[key]; entry.redraw = true; }
        });
        if (entry.redraw) { entry.redraw = false; segments(entry); }
      } else if (entry.picture && (c.sig !== undefined || c.rect !== undefined)) {
        if (c.sig !== undefined) entry.sig = c.sig;
        el.src = '/img?s=' + encodeURIComponent(session) + '&id=' + entry.id + '&v=' + entry.sig + '-' + entry.rect.join('-');
      }
    }
    if (entry.kind === 'scrollbar') {
      if (c.min !== undefined) el.min = c.min;
      if (c.max !== undefined) el.max = c.max;
      if (c.value !== undefined) {
        if (el.tagName === 'PROGRESS') el.max = Number(el.max) || 100;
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
    if (c.menumode !== undefined) entry.menumode = c.menumode;
    if (c.onreturn !== undefined) entry.onreturn = c.onreturn === 'true';
    if (c.menu !== undefined && el.tagName === 'SELECT') {
      el.textContent = '';
      // The engine's menu text has its own markup: "-" is a divider, a
      // leading "(" disables an item, "\(" is a real bracket, "!c" and
      // friends are tick marks, and tabs indent a submenu. What a script
      // gets in menuPick is the plain item text.
      c.menu.split('\n').forEach(function (line) {
        var option = document.createElement('option');
        var depth = line.match(/^\t*/)[0].length;
        var text = line.slice(depth);
        var ticked = /^!c/.test(text);
        text = text.replace(/^![cnru]/, '');
        if (text === '-') {
          option.disabled = true;
          option.textContent = '──────────';
        } else {
          if (text.charAt(0) === '(') {
            option.disabled = true;
            text = text.slice(1);
          } else if (text.slice(0, 2) === '\\(') {
            text = text.slice(1);
          }
          option.value = text;
          option.textContent = (ticked ? '✓ ' : '') + new Array(depth + 1).join('\u2003') + text;
        }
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
    if (c.hilite !== undefined && entry.input &&
        (entry.input.type === 'checkbox' || entry.input.type === 'radio')) {
      entry.input.checked = c.hilite === 'true';
    }

    // Text
    if (entry.list) {
      if (c.text !== undefined) {
        rows(entry, c.text === '' ? [] : c.text.split('\n'));
        mark(entry, entry.hilited);
      }
      if (c.hilited !== undefined) mark(entry, c.hilited);
    } else if (entry.kind === 'datagrid') {
      ['labels', 'data', 'widths', 'header', 'rowheight', 'rowcolor', 'altcolor', 'alternate'].forEach(function (key) {
        if (c[key] !== undefined) { entry[key] = c[key]; entry.redraw = true; }
      });
      if (c.hilitecolor !== undefined) el.style.setProperty('--hxt-hilite', colour(c.hilitecolor) || '');
      if (c.color !== undefined) el.style.color = colour(c.color);
      if (entry.redraw) {
        entry.redraw = false;
        grid(entry);
        mark(entry, entry.hilited);
      }
      if (c.hilited !== undefined) mark(entry, c.hilited);
    } else if (c.html !== undefined) {
      el.textContent = '';
      el.appendChild(styled(c.html, entry.id));
    } else if (c.text !== undefined) {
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
    if (c.font !== undefined) {
      el.style.fontFamily = c.font && c.font.charAt(0) !== '(' ? JSON.stringify(c.font) + ',inherit' : '';
    }
    if (c.nowrap !== undefined && entry.kind === 'field' && !entry.input && !entry.list) {
      el.style.whiteSpace = c.nowrap === 'true' ? 'pre' : '';
    }
    if (c.tabs !== undefined) el.style.tabSize = Number(c.tabs) > 0 ? c.tabs + 'px' : '';
    if (entry.kind === 'button' && c.bg !== undefined && el.tagName === 'SELECT') {
      el.style.background = colour(c.bg);
    }
    if (entry.kind === 'button' && c.bg !== undefined && el.tagName === 'BUTTON') {
      // a button its author coloured loses the browser's own button look
      el.style.background = colour(c.bg);
      el.style.border = colour(c.bg) ? '1px solid rgba(0,0,0,.35)' : '';
      el.style.borderRadius = colour(c.bg) ? '4px' : '';
    }
    if (entry.kind === 'group') {
      if (c.opaque !== undefined) entry.opaque = c.opaque === 'true';
      if (c.bg !== undefined) entry.bg = c.bg;
      el.style.background = entry.opaque ? colour(entry.bg) : '';
      if (c.border !== undefined) el.style.border = c.border === 'true' ? '1px solid #b4b4b4' : '';
    }
    if (entry.kind === 'field' && entry.input) {
      if (c.bg !== undefined) el.style.background = colour(c.bg);
    }
    if (entry.kind === 'field' && !entry.input && !entry.list) {
      if (c.opaque !== undefined) entry.opaque = c.opaque === 'true';
      if (c.bg !== undefined) entry.bg = c.bg;
      if (c.opaque !== undefined || c.bg !== undefined) {
        el.style.background = entry.opaque ? (colour(entry.bg) || '#fff') : '';
      }
      if (c.border !== undefined) {
        el.style.border = c.border === 'true' ? '1px solid #b4b4b4' : '';
      }
      if (c.scroll !== undefined) el.style.overflow = c.scroll === 'true' ? 'auto' : '';
    }
    if (entry.kind === 'graphic') {
      if (c.line !== undefined) entry.line = Number(c.line);
      if (c.color !== undefined) entry.color = c.color;
      if (c.opaque !== undefined) entry.opaque = c.opaque === 'true';
      if (c.bg !== undefined) entry.bg = c.bg;
      if (c.points !== undefined) entry.points = c.points;
      // an unfilled shape lets clicks through to whatever is under it
      el.style.pointerEvents = entry.opaque ? 'auto' : '';
      if (entry.svg) {
        draw(entry);
      } else {
        el.style.border = entry.line > 0 ? entry.line + 'px solid ' + (colour(entry.color) || '#000') : '';
        el.style.background = entry.opaque ? (colour(entry.bg) || '#fff') : '';
        el.style.borderRadius =
          entry.style === 'oval' ? '50%' : entry.style === 'roundrect' ? '8px' : '';
      }
    }
  }

  // webAnswer and webAsk on the server: the handler waits for this reply.
  // It goes straight to the server, not through the queue, because the click
  // that started the handler is still waiting for its own answer.
  function dialog(message) {
    var box = document.createElement('dialog');
    box.className = 'hxt-dialog';
    var text = document.createElement('p');
    text.textContent = message.text;
    box.appendChild(text);
    var input = null;
    if (message.kind === 'ask') {
      input = document.createElement('input');
      input.value = message.value || '';
      box.appendChild(input);
    } else if (message.kind === 'color') {
      // the engine speaks "red,green,blue"; the browser's picker, #rrggbb
      input = document.createElement('input');
      input.type = 'color';
      var parts = (message.value || '').split(',').map(Number);
      if (parts.length === 3 && parts.every(function (n) { return n >= 0 && n <= 255; })) {
        input.value = '#' + parts.map(function (n) { return ('0' + n.toString(16)).slice(-2); }).join('');
      }
      box.appendChild(input);
    }
    function typed() {
      if (message.kind !== 'color') return input.value;
      var hex = input.value;
      return [1, 3, 5].map(function (at) { return parseInt(hex.substr(at, 2), 16); }).join(',');
    }
    var buttons = document.createElement('div');
    box.appendChild(buttons);

    function reply(value, cancelled) {
      var body = new URLSearchParams({
        s: session, msg: 'dialog', n: message.n, reply: value, c: cancelled ? 1 : 0
      });
      post(body).catch(function () {});
      box.close();
      box.remove();
    }
    message.buttons.forEach(function (label, index) {
      var button = document.createElement('button');
      button.textContent = label;
      var last = index === message.buttons.length - 1;
      button.addEventListener('click', function () {
        if (input) reply(last ? typed() : '', !last);
        else reply(label, false);
      });
      buttons.appendChild(button);
      if (last) box.dialogDefault = button;
    });
    // Escape must still send a reply, or the handler would wait for ever
    box.addEventListener('cancel', function (event) {
      event.preventDefault();
      reply(input ? '' : message.buttons[0], !!input);
    });
    if (input && message.kind === 'ask') {
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') reply(input.value, false);
      });
    }
    document.body.appendChild(box);
    box.showModal();
    (input || box.dialogDefault).focus();
  }

  // Resizing. The stack is the size the server says it is; the browser only
  // asks. In "grip" mode the stack has a corner to drag, like a window. In
  // "window" mode it follows the browser window. Either way the server sets
  // the stack's size and sends it resizeStack, and the result comes back.
  //
  // Sizes are sent while the corner is dragged, so the contents follow it.
  // Only one is on its way at a time: the next goes when the server has
  // answered, and it is always the newest. A slow server therefore means
  // fewer steps, never a backlog.
  var known = { w: 0, h: 0 };
  var resizeMode = 'none';
  var wanted = null;
  var asking = false;
  var dragging = false;
  var settleTimer = null;
  var sizeTimer = null;
  var lastSize = 0;

  function sized(w, h) {
    known = { w: Number(w), h: Number(h) };
    // while the corner is held, the pointer decides the frame's size; the
    // server's answer is on its way to being out of date
    if (dragging) return;
    stage.style.width = known.w + 'px';
    stage.style.height = known.h + 'px';
  }

  function ask(w, h) {
    if (resizeMode === 'none') return;
    wanted = { w: Math.round(w), h: Math.round(h) };
    sendSize();
  }

  function sendSize() {
    if (asking) return;
    if (!wanted || (wanted.w === known.w && wanted.h === known.h)) {
      wanted = null;
      // settled: the server has the last word (it may have a size limit).
      // Its answer can arrive a moment after the request returns.
      clearTimeout(settleTimer);
      settleTimer = setTimeout(function () {
        if (!dragging && !asking && !wanted && known.w) sized(known.w, known.h);
      }, 250);
      return;
    }
    // no more than 25 a second, well inside what the server accepts
    var wait = 40 - (Date.now() - lastSize);
    if (wait > 0) {
      clearTimeout(sizeTimer);
      sizeTimer = setTimeout(sendSize, wait);
      return;
    }
    lastSize = Date.now();
    var body = new URLSearchParams({ s: session, msg: 'resize', w: wanted.w, h: wanted.h });
    wanted = null;
    asking = true;
    queue = queue.then(function () { return post(body); }).catch(function () {}).then(function () {
      asking = false;
      sendSize();
    });
  }

  stage.addEventListener('pointerdown', function (event) {
    if (event.target === stage && resizeMode === 'grip') dragging = true;
  });
  window.addEventListener('pointerup', function () {
    if (!dragging) return;
    dragging = false;
    ask(stage.clientWidth, stage.clientHeight);
    sendSize();
  });

  function fill() {
    if (resizeMode === 'window') ask(window.innerWidth - 50, window.innerHeight - 50);
  }

  function resizing(mode, limits) {
    resizeMode = mode || 'none';
    var parts = (limits || '').split(',').map(Number);
    stage.style.resize = resizeMode === 'grip' ? 'both' : '';
    stage.style.minWidth = resizeMode === 'grip' && parts[0] > 0 ? parts[0] + 'px' : '';
    stage.style.minHeight = resizeMode === 'grip' && parts[1] > 0 ? parts[1] + 'px' : '';
    stage.style.maxWidth = resizeMode === 'grip' && parts[2] > 0 && parts[2] < 30000 ? parts[2] + 'px' : '';
    stage.style.maxHeight = resizeMode === 'grip' && parts[3] > 0 && parts[3] < 30000 ? parts[3] + 'px' : '';
    fill();
  }

  window.addEventListener('resize', fill);
  if (window.ResizeObserver) {
    new ResizeObserver(function () {
      // dragging the corner changes the element; the server has the last word
      if (resizeMode === 'grip') ask(stage.clientWidth, stage.clientHeight);
    }).observe(stage);
  }

  // The mouse wheel over a group that has its own scrollbar (a data grid,
  // a scrolling group) moves that scrollbar, as it would on the desktop.
  var wheelTimer = null;
  stage.addEventListener('wheel', function (event) {
    var group = event.target.closest ? event.target.closest('.hxt-group') : null;
    while (group) {
      var bar = null;
      Array.prototype.forEach.call(group.children, function (child) {
        if (child.type === 'range' && child.style.writingMode && child.style.visibility !== 'hidden') bar = child;
      });
      if (bar) {
        var value = Math.max(Number(bar.min), Math.min(Number(bar.max), Number(bar.value) + event.deltaY));
        if (value === Number(bar.value)) return;
        event.preventDefault();
        bar.value = value;
        clearTimeout(wheelTimer);
        wheelTimer = setTimeout(function () { bar.dispatchEvent(new Event('change')); }, 60);
        return;
      }
      group = group.parentElement.closest('.hxt-group');
    }
  }, { passive: false });

  // The stream is what makes a session: the server creates one when it opens
  // and names it in its first message. If the connection drops, the same
  // session is asked for again; the server keeps it for a short while.
  var stream = null;
  var failures = 0;

  function connect() {
    stream = new EventSource('/events' + (session ? '?s=' + encodeURIComponent(session) : ''));
    stream.onopen = function () { failures = 0; };
    stream.onerror = function () {
      stream.close();
      failures += 1;
      if (failures < 4) {
        setTimeout(connect, 700 * failures);
        return;
      }
      var notice = document.createElement('p');
      notice.textContent = session
        ? 'This session has ended. Reload the page to start a new one.'
        : 'This app cannot take another visitor just now. Please try again in a minute.';
      document.body.insertBefore(notice, stage);
    };
    stream.onmessage = receive;
  }

  function receive(event) {
    var message = JSON.parse(event.data);
    if (message.t === 'hello') {
      session = message.s;
    } else if (message.t === 'stage') {
      sized(message.w, message.h);
      stage.style.background = colour(message.bg);
    } else if (message.t === 'init') {
      stage.textContent = '';
      controls = {};
      sized(message.w, message.h);
      stage.style.background = colour(message.bg);
      resizing(message.resize, message.limits);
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
    } else if (message.t === 'dialog') {
      dialog(message);
    }
  }

  connect();
})();
