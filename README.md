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

## Running

macOS, with any HyperXTalk engine:

    /path/to/HyperXTalk.app/Contents/MacOS/HyperXTalk -ui demo.hyperxtalkscript

Linux x86_64:

    ./run-linux.sh

Then open http://localhost:8765/ in two browser tabs.

Environment variables:

- `HXTWEB_PORT`: port to listen on (default 8765)
- `HXTWEB_STACK`: path of a stack file to serve instead of the demo (untried)
- `HXTWEB_BENCH`: clone the stack this many times, print the cost, and quit

On a Linux server the engine needs the X11 client libraries and at least one
font, even with `-ui`:

    apt install libx11-6 libxi6 libxext6 libxfixes3 libxinerama1 libxrender1 \
        libxcb-render0 libxcb-shm0 fontconfig-config fonts-dejavu-core

## What is drawn

Push buttons, checkboxes, and fields (editable or locked). Other control
types are skipped. The events sent to scripts are `mouseUp` and `closeField`.

## Known limits

- Changes are found by comparing snapshots of each session's controls every
  200 ms, and after each browser event.
- Idle sessions are meant to be deleted after 30 seconds; this is unverified.
- The server engine (`server-community`) accepts connections but never
  delivers the socket messages, so a `-ui` standalone engine is required.
