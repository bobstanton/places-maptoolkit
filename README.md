# Places - Maptoolkit

Map provider for [Places](https://community.obsidian.md/plugins/places) using [Maptoolkit](https://www.maptoolkit.org/), with vector maps and outdoor overlays.

This is not a stand-alone plugin, to use, install along side [Places](https://community.obsidian.md/plugins/places).

See the [sandbox](https://sandbox.places.md/) for interactive examples, configuration options, and usage details.

## Network requests

| Area                        | Request                                       |
| --------------------------- | --------------------------------------------- |
| Maps and overlays           | Loads styles, fonts, sprites and tiles        |
| POI search                  | Sends search text, map bounds or coordinates  |
| Elevation                   | Sends sample coordinates                      |
| Terrain                     | Requests visible terrain tiles                |
| Directions                  | Sends waypoints and travel mode               |
| Route details               | Sends route geometry                          |
| Isochrones                  | Sends the origin, travel mode and travel time |
| Track snapping and matching | Sends track coordinates and travel mode       |

Maps and overlays use `maptoolkit.org` without a key. Other requests use `maptoolkit.net` and include the configured [API key](https://docs.maptoolkit.com/first-steps/).

## Background tasks

None.

## Dependencies

| Library                                                      | Purpose                                     |
| ------------------------------------------------------------ | ------------------------------------------- |
| [maplibre-gl](https://github.com/maplibre/maplibre-gl-js)    | Vector maps and image alignment             |
| [places-shared](https://github.com/bobstanton/places-shared) | Map rendering, overlays, search and routing |
