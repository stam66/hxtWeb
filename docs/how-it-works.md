# How hxtWeb works

A plain-language tour of the pieces: what each one is, where it runs and
what it does. The README has the reference detail (settings, what is drawn,
measured limits).

## The pieces

| Piece | What it is | Where it runs |
|---|---|---|
| Your stack | The app, unmodified | Loaded by the engine |
| The engine | The ordinary HyperXTalk Linux standalone engine, started with `-ui` so it opens no windows | On the server |
| `hxtweb.hyperxtalkscript` | An xTalk library: the web server and the go-between | Inside the engine |
| `hxtweb.js` | A fixed script that draws the page and reports what the visitor does | In the visitor's browser |
| Docker | Packaging and isolation for the engine | On the server |
| Caddy | The web front door: HTTPS and routing | On the server |

No "Linux app" is built from your stack. The engine is the same for every
app; it just loads your stack file.

One click travels like this, and the changes come back the same way:

browser (`hxtweb.js`) → Caddy → that app's container → engine → hxtWeb
library → your stack

## What generates the HTML

The visitor's browser does, using `hxtweb.js`. Neither the server nor your
stack writes HTML.

1. The browser asks for the page. The library answers with a nearly empty
   page that loads `hxtweb.js`.
2. The library makes an invisible copy of your stack for that visitor and
   sends it the messages it would get on the desktop.
3. The library walks the card's controls and sends a description of them:
   kind, position, size, text, colours. That description is data, not HTML.
4. `hxtweb.js` turns each control into a page element.
5. When the visitor clicks or types, `hxtweb.js` posts the event. The
   library sends the matching message (`mouseUp`, `textChanged`...) to the
   visitor's copy of the stack, so your handlers run in the real engine.
6. The library compares the controls with what it last sent and pushes only
   the differences. `hxtweb.js` updates those elements.

Your scripts never know they are on the web. They change controls as usual;
the library notices and the browser redraws.

## Docker: images and containers

Docker plays no part in generating pages. It packages the engine and keeps
apps apart.

**An image** is like a `.dmg`: a sealed, read-only bundle of files that
gives identical contents on any machine. It differs in three ways:

- It holds a whole small system, not one app: a minimal Ubuntu, the engine,
  the X11 libraries and fonts the engine needs even headless, the data grid
  and database libraries, and the two hxtWeb files. So the server needs
  nothing installed except Docker.
- It is built from a recipe, `deploy/image/Dockerfile`. Docker runs the
  steps once and keeps the result. That is the "Building the server image"
  line on a first deploy: minutes the first time, seconds afterwards.
- It says what to run: the engine, headless, with hxtWeb's serve script.

**A container** is a running program started from an image, fenced off from
the rest of the server. The closest Mac comparison is a sandboxed app
launched from a read-only disk image:

- It sees the image's files as its whole disk, and none of the server's
  other files.
- It cannot see or disturb processes in other containers, and only the
  ports that are opened can be reached.
- Anything it writes inside itself is lost when the container is removed.
  What an app saves goes to a separate volume, which is the piece most like
  an external disk.

It is not a virtual machine: a container shares the server's Linux kernel
and starts in about a second.

**What runs on a server.** Two kinds of container:

- One per app, each a running copy of the same engine image. The app's
  folder (its stack and libraries) is attached from outside, read-only.
- One for Caddy, from Caddy's own image.

Six apps means seven containers sharing one engine image, so the engine and
Ubuntu are stored once. Stop, Start and Restart in the deploy window are
Docker stopping and starting an app's container; Restart always gives a
fresh engine from the unchanged image. Docker also brings an app back after
a crash or a server reboot.

Only Caddy uses the server's ports 80 and 443. The app containers listen on
an internal port (8765) that only Caddy can reach.

Without Docker, `run-linux.sh` runs the engine directly on a Linux machine.
You then install the libraries, manage the processes and set up HTTPS
yourself.

## Caddy, and why not nginx

Caddy owns ports 80 and 443, obtains the HTTPS certificates and passes each
web address to the right app's container. It also serves the "not running"
page when an app's container does not answer.

It was chosen over nginx because deployment should need no setup:

- **Certificates.** Naming a web address in Caddy's configuration is enough:
  it requests a Let's Encrypt certificate and renews it. nginx needs
  certbot or a companion container, a renewal job and a first-run step.
- **Configuration size.** Each app is a few lines in the generated
  Caddyfile. nginx needs proxy headers, certificate paths and a redirect
  spelled out per app.
- **Streaming.** Changes are pushed to the browser over a long-lived
  connection. Caddy passes them through with one setting. nginx buffers
  proxied responses by default; getting that wrong shows up as a laggy app.

nginx would offer familiarity and a little more throughput. Neither matters
much here: nobody edits the configuration by hand, and the engine, not the
front end, limits how many visitors an app handles. Someone who already
runs nginx could point it at the app containers, writing those blocks
themselves; the deploy script only generates Caddy's.

## What a server needs

Any Linux machine where you can install Docker and log in over SSH: a VPS,
a cloud instance, a spare PC.

- **Docker and SSH access.** Shared web hosting of the PHP-and-FTP kind will
  not do.
- **An x86-64 processor, ideally.** The Linux engine is built for x86-64
  only. On ARM it runs under emulation if that is set up, but slower.
- **Ports 80 and 443 free**, for Caddy.
- **A web address pointing at it.** Certificates need a name: your own
  domain or a free one such as an `sslip.io` address. A bare IP address
  gets no certificate.
- **Enough memory.** See "What limits the number of visitors".

Managed container platforms that run a container without giving you a
server could run the image, but the deploy window and script assume SSH and
Docker Compose on a machine you control. That route has not been tried.

Windows and Mac are fine as the computer you deploy from. The server has to
be Linux.

## The browser script, `hxtweb.js`

About a thousand lines of plain JavaScript, the same file for every app,
with no application logic in it.

**Starting a session.** On loading, it opens one long-lived connection to
the server (an event stream). The server creates the visitor's copy of the
stack at that moment and sends back a session name. If the connection
drops, the script retries a few times asking for the same session, which
the server keeps for a short while.

**Messages from the server.** Small JSON messages on that stream:

- `hello`: the session's name.
- `init`: the whole card, with the stack's size and colour and every
  control. Sent on first load and when the card changes.
- `set`: only what changed, as control ids with the properties that differ.
- `stage`: the stack's size or background changed.
- `dialog`: the stack asked the visitor a question.

**Drawing.** Each control becomes a matching page element:

- buttons, checkboxes, radio buttons and menus: the browser's own;
- editable fields: an input or text area;
- locked fields: styled text, rebuilt tag by tag;
- lists and table-style data grids: rows in an HTML table;
- graphics and icon widgets: SVG shapes;
- header bars, navigation bars and segmented controls: rows of buttons;
- line graphs, clocks, spinners and colour swatches: SVG, drawn from the
  widget's properties as the widget draws itself on the desktop;
- tree views: rows that fold and unfold;
- browser widgets: a frame showing the same address;
- a widget with a `web.js` in its folder: whatever that script draws (the
  README's "A web version for a widget of your own" has the details);
- any other widget: a picture of it made on the server. Where the engine
  can, the picture is SVG (`export snapshot ... as SVG` records what the
  widget draws instead of rendering it), a click is replayed on the
  server with `click at` so the widget's own code handles it, and
  `the redrawCount` of the widget tells the server when to offer a new
  picture. Otherwise it is a PNG, redrawn when a property changes;
- groups: a box that holds and clips its children.

Every control sits at the exact pixel position it has in the stack, so the
page looks like the card and does not reflow like an ordinary web page.

**Reporting.** Clicks, typing, selections and key presses are posted to the
server as the control's id and a message name. Two details keep the page
and the server in agreement:

- Events go one at a time, in order.
- Text typed since the last event rides along with the next one, so a
  handler reading a field sees what the visitor sees.

If the server refuses an event, a short notice appears across the top of
the page.

**Also:** dialogs (shows the question, returns the answer to the waiting
handler), resizing (asks the server for a size; the real stack is resized
and sent `resizeStack`) and the mouse wheel over scrolling groups.

**Safety.** Nothing from the server is inserted into the page as raw HTML.
Text goes in as text, and styled text is rebuilt from a fixed list of
allowed tags. HTML or script that one visitor types and your stack shows to
others appears as typed and does not run.

## The library, `hxtweb.hyperxtalkscript`

About 1,700 lines of xTalk, loaded with `start using`. Seven parts:

1. **The web server.** The engine has none built in, so the library reads
   HTTP requests from a socket and routes them: the page, `hxtweb.js`, the
   event stream, posted events and images.
2. **Sessions.** One per visitor. When a browser opens the stream, the
   library clones the stack invisibly, sends the clone the opening messages
   a headless engine would not send by itself, asks data grids to draw, and
   sends the whole card. A session whose browser has gone is kept for 30
   seconds, then its clone is deleted. No closing messages are sent, since
   `closeStack` handlers written for the desktop often quit. Database
   connections the session opened are closed, unless held in a global.
3. **Snapshots and differences.** A snapshot records what the browser needs
   to draw every control on the card. After each event a new one is taken
   and compared with the last; only the differences are sent.
4. **Browser events.** For a posted event the library finds the session and
   control, writes typed text into the real fields, sends the message to
   the control, takes one snapshot and sends the differences. Handlers run
   as on the desktop, with `the target` and `me` the real control.
5. **Changes nobody clicked for.** Timers, `send ... in`, socket callbacks.
   A loop ten times a second re-checks sessions in which something is known
   to have happened, and a small time budget re-checks the rest in turn.
   `hxtWebChanged` lets a script flag a change the library cannot foresee.
6. **Dialogs.** `answer` and `ask` are rewritten, in memory only, into
   versions that put the question in the right visitor's browser and wait
   for the reply.
7. **Limits and settings.** Visitors at once, events a second, request
   size; resizing mode, idle time, data grids as tables; loading widgets
   and the database, XML and zip externals.

The library has no HTTPS and no logins. HTTPS comes from Caddy; a login is
up to the stack.

## What limits the number of visitors

1. **The cap.** New visitors beyond a set number (200 by default) get a
   "busy" page. It is a safety setting, changed with "max visitors".
2. **Memory.** Every visitor has a copy of the stack in memory. On a 1 GB
   server: Docker and Caddy about 120 MB, an idle app under 20 MB, each
   visitor roughly 0.6 MB for a stack of 135 controls.
3. **One event at a time.** The engine runs scripts on a single thread, so
   an app works through visitors' events in a queue. This is the real
   ceiling. It depends on how many visitors are active at once and how long
   each event takes, not on how many are connected. Idle visitors are
   nearly free.

The README's "What a small server holds" has the measured figures.

What follows:

- A slow handler slows everyone for as long as it runs.
- More memory holds more sessions, but more processors do not speed up one
  app. They do let several different apps run at full speed side by side,
  since each has its own engine.
- Running several copies of one app to share the load is not built. It
  would need each visitor pinned to one copy, and globals or files shared
  between visitors would no longer be shared across copies.

## Where an event's time goes

Measured on a Mac; the README's "What an event costs" has the table.

- hxtWeb's own work after a handler is about 1 to 4 ms for the stacks
  tried. Nearly all of it is reading the controls' properties. Comparing
  them is about a tenth, and writing the JSON is too small to matter.
- For those apps the handler takes longer than hxtWeb does. One app spends
  about 22 ms an event, of which hxtWeb's part is about 2 ms.
- A table-style data grid is read as one control, so it is cheap.
- hxtWeb writes its own JSON. A general JSON library (PhotonJSON was
  tried) is also xTalk and was slower, 7 times on the usual small message.

## Would a cut-down engine help?

Not much. It would trim image size, start-up time, some of an idle app's
memory and the X11 dependency. It would not change the time per event (the
handler, plus reading and comparing the card's controls, all in xTalk; with
`-ui` nothing is drawn already), the memory per visitor (the stack copy) or
the single thread.

Adding to the engine would help a little. The engine knows when a property
is set. If it could report which controls changed since last asked, the
library would read only those. But that reading is a few milliseconds an
event at most, and less than the handlers of the apps measured, so the
gain would be small for apps like them. It has not been tried.

The larger gains are in how stacks are written: fast handlers, heavy work
kept out of event handlers, and fewer controls on a card.
