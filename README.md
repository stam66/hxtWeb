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
- `HXTWEB_DEMO`: `controls` serves a second built-in stack showing lists, styled text, shapes and dialogs
- `HXTWEB_LIBS`: library stacks to load first, separated by colons
- `HXTWEB_BENCH`: clone the stack this many times, print the cost, and quit
- `HXTWEB_IDLE`: seconds a session is kept after its browser has gone (default 30)
- `HXTWEB_BACKGROUND`: milliseconds per sweep for re-checking quiet sessions (default 5, 0 for off)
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
| Locked field | styled text: bold, italic, colours, sizes, fonts | `linkClicked` for a link in it |
| List field | list with a highlighted line | `selectionChanged`, then `mouseUp` |
| Data grid (table style) | table with a highlighted row | `selectionChanged` |
| Scrollbar, scale | slider | `scrollbarDrag` |
| Progress scrollbar | progress bar | none |
| Rectangle, round rectangle, oval | box | none |
| Line, polygon, curve, regular polygon | drawn from its points | none |
| Image | image | none |
| Group | clips its contents | none |

Only colours the stack's author set are sent. Colours that come from the
server's own system theme (dark mode, for one) are left out.

Not drawn: widgets. Form-style data grids, and editing in a data grid, are
not supported; curves are drawn with straight segments.

A data grid needs the data grid library in memory. A standalone built by the
IDE carries it; when running a stack file directly, name the library in
`HXTWEB_LIBS`.

## How changes reach the browser

A session's controls are compared with what its browser last saw, and the
differences sent, only when something has happened in that session:

- a browser event, straight after its handler has run;
- a message sent `in time` to one of the session's objects, once it has run;
- a call to `hxtWebChanged`.

As a safety net, quiet sessions are also re-checked in turn, within a fixed
allowance of 5 ms in every 100 ms (`HXTWEB_BACKGROUND`; 0 turns it off). So
idle users cost about 5% of a processor core in total, however many there
are: measured with a 135-control stack, 20 and 100 idle users both used
about 5%, where comparing every session five times a second used 59% for 20.

## One code base for desktop and web

**Dialogs.** The built-in `answer` and `ask` cannot reach a browser (on a
headless engine they return at once without asking). Use `webAnswer` and
`webAsk` everywhere instead. In a web session they show a dialog in the
browser; anywhere else they show the ordinary desktop dialog. Either way the
reply comes back in `the result`, and the handler waits for it:

    webAnswer "Delete this record?", "Cancel,Delete"
    if the result is "Delete" then ...

    webAsk "Your name?", "Stam"
    put the result into tName      -- empty if cancelled

On the desktop `webAnswer` passes up to four buttons to `answer`.

**Anything else that differs.** Every session's stack has a custom property,
`isWebApp`, set to true, so a script can branch without needing this library
on the desktop:

    if the isWebApp of this stack is true then
       -- web only
    else
       launch url tLink
    end if

With the library loaded, the function `isWebApp()` gives the same answer.

## Known limits

- File dialogs (`answer file`, `answer folder`, `ask file`) have no web
  equivalent.
- Changes made from a socket or other callback, or by one session's script
  to another session's stack, are not noticed at once; they wait for the
  background check, which can take seconds with many sessions. Call
  `hxtWebChanged` after such a change to send it immediately.
- A session is deleted 30 seconds after its browser has gone.
- The server engine (`server-community`) accepts connections but never
  delivers the socket messages, so a `-ui` standalone engine is required.

## To do

- Widgets. A picture of each widget was tried as a fallback, but widgets
  draw blank in a headless engine.
