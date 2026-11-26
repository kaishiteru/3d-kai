# 3d-kai

A voxel portrait that rotates as you scroll. The skull lifts away to show a
brain, and pixel tooltips point at one region per skill.

No build step. Serve the folder with any static server:

```sh
python3 -m http.server 8000
```

then open http://localhost:8000. (Opening `index.html` straight from disk will
not work, because browsers block ES modules on `file://`.)

## Editing

- `js/skills.js` holds the copy, colours and the angle the head turns to for each skill.
- `js/voxels.js` builds the model: head, hair, face, shirt and brain regions.
- `js/main.js` handles rendering, the scroll timeline and the leader lines.
- `css/style.css` styles the tooltips and page chrome.

three.js and the Silkscreen / Pixelify Sans fonts are vendored in `vendor/`
and `assets/fonts/`.
