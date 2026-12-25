# Vendored map styles

`liberty.json` and `dark.json` are the OpenFreeMap styles as published at
<https://tiles.openfreemap.org/styles/liberty> and <https://tiles.openfreemap.org/styles/dark>,
fetched on 2026-12-23. Keep them unedited: our changes (language, contrast, the East Sea) are made
in `../base-style.ts` and `../sovereignty.ts`. After replacing a file, run `test/map/`.

Licences (<https://github.com/hyperknot/openfreemap-styles>):

- OpenFreeMap styles: MIT, © 2023 Zsolt Ero.
- Liberty is a fork of [OSM Liberty](https://github.com/maputnik/osm-liberty), itself from OSM Bright.
  Code BSD 3-Clause, design CC BY 4.0.
- Dark follows [Dark Matter](https://github.com/openmaptiles/dark-matter-gl-style) (OpenFreeMap names no separate licence). Code BSD
  3-Clause, design CC BY 4.0, after CartoDB Basemaps (CC BY 3.0).
- Tiles: schema © OpenMapTiles, data © OpenStreetMap contributors (ODbL).
- Fonts: Noto Sans, SIL Open Font License 1.1. The glyph server has Regular, Bold and Italic only.
