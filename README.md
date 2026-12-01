# hxtWeb

A proof of concept: serve a HyperXTalk stack to web browsers from one
long-running engine, in the way Xojo web apps work.

- The app's xTalk scripts all run on the server.
- Every page load gets its own invisible clone of the stack (a session).
- A click or edit in the browser is dispatched to the matching control in
  that session's clone.
- Whatever the script changed is pushed back to that browser over
  Server-Sent Events, with no page reload.

This is a throwaway slice to test the idea, not a framework. It has no TLS,
no authentication and no request limits, and it listens on every network
interface. Do not expose it to the internet.

## Files

| File | Purpose |
|---|---|
| `hxtweb.hyperxtalkscript` | The server library: HTTP, sessions, event dispatch, change detection |
| `hxtweb.js` | The browser client, the same for every app |
| `demo.hyperxtalkscript` | Builds a small demo stack and serves it |
| `run-linux.sh` | Fetches a Linux engine and runs the demo on a server with no display |
| `loadtest.js` | Simulates users clicking a button and reports response times (needs Node) |

## Running

macOS, with any HyperXTalk engine:

    /path/to/HyperXTalk.app/Contents/MacOS/HyperXTalk -ui demo.hyperxtalkscript

Linux x86_64:

    ./run-linux.sh

Then open http://localhost:8765/ in two browser tabs.

Environment variables:

- `HXTWEB_PORT`: port to listen on (default 8765)
- `HXTWEB_STACK`: path of a stack file to serve instead of the demo
- `HXTWEB_BENCH`: clone the stack this many times, print the cost, and quit
- `HXTWEB_IDLE`: seconds a session is kept after its browser has gone (default 30)
- `HXTWEB_LOG`: print a status line (sessions, stacks, memory) every this many seconds

On a Linux server the engine needs the X11 client libraries and at least one
font, even with `-ui`:

    apt install libx11-6 libxi6 libxext6 libxfixes3 libxinerama1 libxrender1 \
        libxcb-render0 libxcb-shm0 fontconfig-config fonts-dejavu-core

## What is drawn

| Control | In the browser | Event sent to its script |
|---|---|---|
| Push button | button | `mouseUp` |
| Checkbox, radio button | checkbox, radio | `mouseUp` (radio buttons in a group clear each other) |
| Option or pulldown menu | select | `menuPick` |
| Editable field | input or textarea | `closeField` |
| Locked field | text, with its colours, size, style and alignment | none |
| Scale scrollbar | slider | `scrollbarDrag` |
| Progress scrollbar | progress bar | none |
| Rectangle, round rectangle, oval, straight line | box or rule | none |
| Image | image | none |
| Group | clips its contents | none |

Not drawn: widgets, plain scrollbars, polygons and curves. A data grid shows
its rows as static text only. Styled text inside a field (links, mixed
fonts) comes through as plain text, and list fields cannot be clicked.

## Known limits

- Script that opens a dialog (`answer`, `ask`, `answer folder`) has no web
  equivalent yet. What it does to a headless server is untested; it may
  block every session.
- Changes are found by comparing snapshots of each session's controls every
  200 ms, and after each browser event. This is the main scaling limit: a
  snapshot of a 135-control card takes about 9 ms, so each connected session
  costs about 4% of a processor core even when nobody is doing anything.
- A session is deleted 30 seconds after its browser has gone.
- The server engine (`server-community`) accepts connections but never
  delivers the socket messages, so a `-ui` standalone engine is required.

## To do

- Return to the controls that do not work yet, once the load and session
  tests are done: data grids, styled text in fields, clickable list fields,
  widgets, plain scrollbars, polygons and curves, and a web form of the
  `answer` and `ask` dialogs.
