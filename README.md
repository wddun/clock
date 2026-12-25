# Clock

A full-screen clock you can read from across the room. Plain HTML, CSS animations and
`requestAnimationFrame`; no build step and no dependencies.

Live at https://clocked.willstechsupport.com. (The GitHub repo is `wddun/clock`; the local
folder is still called `time`.)

## Pages

| File | What it is |
| --- | --- |
| `index.html` | Clock with on-screen controls |
| `noui/index.html` | The same clock with no controls, for kiosks and TVs |

## Running locally

Open `index.html` in a browser, or serve the folder:

```bash
python -m http.server 8000
```

## Tests

`node --test` (Node 22, no packages to install).
