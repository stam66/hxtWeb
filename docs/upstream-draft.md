# Draft: hxtWeb, web apps from HyperXTalk stacks

A draft for an upstream issue. Not posted anywhere yet.

## What it is

hxtWeb serves an ordinary stack to web browsers, the way Xojo's web target
does. One headless engine runs on a Linux server. Every visitor gets a
private copy of the stack; their clicks and typing are sent to it as the
usual messages (`mouseUp`, `closeField`, `menuPick`...), and whatever the
handlers change on the card is sent back and drawn as web controls. There
is no engine in the browser and nothing to compile: the stack file is
deployed as it is.

It is a script library (about 1,700 lines of xTalk) plus one JavaScript
file, and needs no engine changes. Stacks tried so far: a colour tool with
a script library behind it, a regular expression builder with data grids
and the geometry manager, a stack of widgets, and an SQLite notes app.

What works: buttons, fields, menus, lists, scrollbars, graphics, images,
groups, data grids (table and form), several widgets as real controls and
the rest as pictures, `go to card`, `answer` and `ask` (translated to web
dialogs when the stack is loaded), resizing, `send in time`, databases.
Deployment is one command or one window in the IDE: Docker on the server,
one container per app, HTTPS by itself.

Measured on a $6 a month server: hundreds of connected visitors, tens of
active ones per app.

## What the engine could do to help

None of these block it; each is worked around today. In rough order of
value:

1. **A headless start that needs no X11 libraries or fonts.** With `-ui`
   the Linux engine still will not start without the X11 client libraries
   and one font installed. The server image carries them only for that.
2. **Sockets serviced without a pending message.** A `-ui` engine only
   looks at its sockets when a message is due, so a request waited about
   370 ms until hxtWeb added a timer that fires every 5 ms.
3. **Opening messages for an invisible stack.** `go invisible stack`
   headless sends no `preOpenStack`, `openStack`, `preOpenCard` or
   `openCard`; hxtWeb dispatches them itself.
4. **Large socket writes.** `write ... to socket` without `with message`
   stalls above a few hundred KB.
5. **Snapshots at a scale on Linux.** `export snapshot ... at size`
   squashes text on Linux, so widget pictures are sharp on a Mac only.
6. **`click at` without a window.** It is refused headless, which rules out
   passing a click to a widget's own handling. (Done on the fork branch
   `feat/vector-snapshot`, with `drag`, `the mouseLoc` and `the mouse`
   following the scripted mouse, `export snapshot ... as SVG` and a
   widget's `redrawCount`. Not yet offered upstream.)
7. **A notification when an object changes.** hxtWeb compares a snapshot of
   the card after every event. An engine message such as "this control's
   property changed" would replace that comparison, which is most of the
   cost of an event.
8. **Socket messages in the server engine.** `server-community` accepts
   connections but never delivers `socketData` and friends, so the desktop
   standalone engine is used instead. A server engine that did would be
   smaller and need none of item 1.

9. **A forced appearance when headless.** With `-ui`,
   `the systemAppearance` is always `light` and setting
   `the preferredAppearance` changes nothing, so a script cannot be asked
   to draw in dark. hxtWeb passes each visitor's mode in a custom property
   of their copy of the stack instead, which a library has to look for.

10. **A locale that can be set.** Date formats and the first weekday come
    from the server's own settings, the same for every visitor. hxtWeb
    passes each visitor's in custom properties of their copy of the stack,
    which again a library has to look for.
11. **A widget's native look.** `getNativeThemeName` answers for the
    computer the engine runs on, so header bars are Android on a Linux
    server whatever the visitor uses. The browser decides for the widgets
    it draws; a widget drawn by the engine cannot be told.

## What differs from the desktop

- Global variables are shared by every visitor; script locals and custom
  properties are per visitor.
- File dialogs have no web equivalent.
- A session gets no closing messages; it is deleted 30 seconds after the
  browser goes.
- One app handles one event at a time.
- `the systemAppearance` is always `light`; the visitor's light or dark is
  in `the webAppearance` of their copy of the stack.
- Hovering is not passed on.
- Date order and the first weekday are the server's unless a script reads
  `the webDateOrder` and `the webFirstWeekday` of its stack.
