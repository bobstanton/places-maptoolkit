import { routeDetails, vectorTilePresets, createTileJsonResolver, type OverlayPreset } from 'places-shared/overlay';

export const MAPTOOLKIT_ATTRIBUTION = '<a class="places-maptoolkit-terrain" href="https://www.maptoolkit.com/" target="_blank" rel="noopener" aria-label="Maptoolkit"></a><a href="https://www.maptoolkit.com/copyright/">© Maptoolkit</a> <a href="https://www.openstreetmap.org/copyright">© OSM</a>';

export function createMaptoolkitOverlayPresets(fetchText: (url: string) => Promise<string>): OverlayPreset[] {
  const resolve = createTileJsonResolver(fetchText);

  const vector = vectorTilePresets({
    provider: 'maptoolkit', bypassCache: true,
    attribution: MAPTOOLKIT_ATTRIBUTION,
    tileJson: () => 'https://tiles.maptoolkit.org/mtk-contours.json',
  }, [{
    id: 'maptoolkit-contours', description: 'Elevation contours in meters from zoom 11',
    layers: [{ sourceLayer: 'contours', layerType: 'line', zoom: { minZoom: 11 }, style: { color: '#a06a3a', width: 1, opacity: 0.8 } }],
  }, {
    id: 'maptoolkit-hiking', description: 'Walking networks and graded hiking trails',
    layers: [{ ...routeDetails('Hiking trail', 'walking_network', 'sac_scale'), sourceLayer: 'road', layerType: 'line', filter: ['any', ['has', 'walking_network'], ['has', 'sac_scale']], style: { color: '#c54617', width: 2.5 } }],
  }, {
    id: 'maptoolkit-cycling', description: 'Cycling networks',
    layers: [{ ...routeDetails('Cycling route', 'cycling_network'), sourceLayer: 'road', layerType: 'line', filter: ['has', 'cycling_network'], style: { color: '#1565c0', width: 2.5 } }],
  }, {
    id: 'maptoolkit-mtb', description: 'Trails with a mountain biking difficulty rating',
    layers: [{
      ...routeDetails('Mountain bike trail', 'mtb_scale'), sourceLayer: 'road', layerType: 'line', filter: ['has', 'mtb_scale'], style: { width: 2.5 },
      colorExpression: ['match', ['get', 'mtb_scale'], '0', '#22863a', '1', '#1565c0', '2', '#ed8b16', '3', '#cb251d', ['4', '5', '6'], '#242424', '#7b3294'],
    }],
  }]);

  return [...vector, {
    id: 'maptoolkit-bathymetry', provider: 'maptoolkit', kind: 'managed',
    description: 'Ocean depth shading',
    create: () => ({
      initial: [],
      async load({ forceRefresh }) {
        const { tiles, maxzoom } = await resolve('https://tiles.maptoolkit.org/raster_bathymetry.json', forceRefresh);

        return { outputs: [{
          id: 'depth', boundsPolicy: 'exclude',
          content: {
            type: 'raster-tile', source: 'maptoolkit-bathymetry', tiles, tileSize: 512,
            tileZoom: { maxZoom: maxzoom }, revision: tiles[0], tileProvider: 'maptoolkit',
            cacheMode: 'bypass', renderBand: 'background',
            attribution: `${MAPTOOLKIT_ATTRIBUTION} <a href="https://www.gebco.net/">GEBCO</a>`,
            colorRelief: { encoding: 'terrarium', stops: [
              { elevation: -12000, color: '#248aab' },
              { elevation: -1000, color: '#50c4d5' },
              { elevation: -100, color: '#71d9de' },
              { elevation: -0.1, color: '#c0f0f2' },
              { elevation: 0, color: 'rgba(192,240,242,0)' },
            ] },
          },
        }] };
      },
    }),
  }];
}
