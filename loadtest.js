#!/usr/bin/env node
// Load generator for an hxtWeb server. Each simulated user loads the page,
// keeps its event stream open, and clicks one button again and again with a
// pause in between. Reports how long each click took to be answered.
//
//   node loadtest.js --users 50 --seconds 20 --think 2000 --button Greet
//
// --url      server address            (default http://localhost:8765)
// --users    simulated users           (default 10)
// --seconds  how long to keep clicking (default 15)
// --think    average pause between one user's clicks, in ms (default 2000)
// --button   start of the label of the button to click (default Greet);
//            "-" clicks nothing and only stays connected
//
// For an app with no suitable button, name the control and the event
// instead (ids are in the page's first message, or the IDE's inspector):
// --id       the id of the control to send the event to
// --msg      the event (default mouseUp): returnInField, textChanged...
// --params   extra values sent with it, such as "f_1037=#00aa55" for the
//            text of field 1037
'use strict';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) {
  args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
}
const url = args.url || 'http://localhost:8765';
const users = Number(args.users || 10);
const seconds = Number(args.seconds || 15);
const think = Number(args.think || 2000);
const button = args.button || 'Greet';
const fixedId = args.id || null;
const eventName = args.msg || 'mouseUp';
const extra = args.params ? Object.fromEntries(new URLSearchParams(args.params)) : {};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const times = [];
let errors = 0;
let pushes = 0;

async function user(stopAt) {
  await (await fetch(url + '/')).text();

  // Open the event stream, as a browser would: that is what creates the
  // session, which the server names in its first message.
  const stream = await fetch(url + '/events');
  if (stream.status !== 200) throw new Error('stream refused: ' + stream.status);
  let session = null;
  const reader = stream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let controlId = null;
  const ready = new Promise((resolve) => {
    (async () => {
      for (;;) {
        const { done, value } = await reader.read().catch(() => ({ done: true }));
        if (done) return;
        buffer += decoder.decode(value, { stream: true });
        let end;
        while ((end = buffer.indexOf('\n\n')) >= 0) {
          const message = JSON.parse(buffer.slice(6, end));
          buffer = buffer.slice(end + 2);
          pushes += 1;
          if (message.t === 'hello') session = message.s;
          if (message.t === 'init' && controlId === null) {
            const found = fixedId ? { id: fixedId } : message.c.find((c) => (c.label || '').startsWith(button));
            controlId = found ? found.id : -1;
            resolve();
          }
        }
      }
    })();
  });
  await ready;
  if (button === '-') {
    // just sit there connected, like a user reading the page
    await sleep(Math.max(0, stopAt - Date.now()));
    reader.cancel().catch(() => {});
    return;
  }
  if (controlId < 0) throw new Error('no button labelled ' + button);

  await sleep(Math.min(Math.random() * think, Math.max(0, stopAt - Date.now())));
  while (Date.now() < stopAt) {
    const body = new URLSearchParams(Object.assign({ s: session, id: controlId, msg: eventName }, extra));
    const start = performance.now();
    try {
      const response = await fetch(url + '/event', { method: 'POST', body });
      if (response.status !== 204) errors += 1;
      times.push(performance.now() - start);
    } catch (e) {
      errors += 1;
    }
    await sleep(Math.min(think * (0.5 + Math.random()), Math.max(0, stopAt - Date.now())));
  }
  reader.cancel().catch(() => {});
}

(async () => {
  const started = Date.now();
  const stopAt = started + seconds * 1000;
  const results = await Promise.allSettled(
    Array.from({ length: users }, () => user(stopAt)));
  const failed = results.filter((r) => r.status === 'rejected');
  const elapsed = (Date.now() - started) / 1000;

  times.sort((a, b) => a - b);
  const at = (q) => times.length ? Math.round(times[Math.min(times.length - 1, Math.floor(q * times.length))]) : '-';
  const mean = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : '-';
  console.log(
    `${users} users, ${fixedId ? eventName + ' on ' + fixedId : '"' + button + '"'}, think ${think} ms: ` +
    `${times.length} clicks in ${elapsed.toFixed(1)} s (${(times.length / elapsed).toFixed(1)}/s), ` +
    `answered in mean ${mean} ms, median ${at(0.5)} ms, 95% under ${at(0.95)} ms, worst ${at(1)} ms; ` +
    `${errors} errors, ${failed.length} users failed` +
    (failed.length ? ` (${failed[0].reason.message})` : ''));
  process.exit(0);
})();
