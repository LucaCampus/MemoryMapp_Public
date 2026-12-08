# MemoryMapp

MemoryMapp is an interactive map for photo and video memories, with zoom-based
clustering and local storage. Built with React, TypeScript, MapLibre GL, and IndexedDB.

This portfolio edition preserves the screens, components, styles, and animations
of the original app. It includes two fictional profiles and four sample memories
with generated images.

## Getting started

Requires Node.js 22.12 or later and npm 10 or later.

```sh
npm ci
npm run dev
```

Choose a profile and explore the photo stacks, or select **Aggiungi** (Add) to
import a photo and place it on the map. Files and edits are saved in IndexedDB
in your browser.

## How it works

- React and TypeScript power the interface. MapLibre GL renders the CARTO
  Positron basemap, which uses OpenStreetMap data.
- Clusters change as you zoom. A spatial grid limits distance comparisons, and
  a union-find data structure groups nearby memories.
- The importer can read coordinates from photo metadata. You can also place a
  memory manually. Place search uses Nominatim.
- The demo builds as a static site. Cloud sync, location sharing, events,
  date planning, and notifications are disabled in this edition.

## Build and deploy

```sh
npm test
npm run build
npm run preview
```

Deploy the contents of `dist/` to a static hosting service. The sample photos,
profiles, and places are bundled with the demo.
