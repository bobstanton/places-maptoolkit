import { featureDetails, routeDetails, vectorTilePresets, createTileJsonResolver, type OverlayPreset } from 'places-shared/overlay';

export const MAPTOOLKIT_ATTRIBUTION = '<a class="places-maptoolkit-terrain" href="https://www.maptoolkit.com/" target="_blank" rel="noopener" aria-label="Maptoolkit"></a><a href="https://www.maptoolkit.com/copyright/">© Maptoolkit</a> <a href="https://www.openstreetmap.org/copyright">© OSM</a>';

export function createMaptoolkitOverlayPresets(fetchText: (url: string) => Promise<string>): OverlayPreset[] {
  const resolve = createTileJsonResolver(fetchText);

  const vector = vectorTilePresets({
    provider: 'maptoolkit',
    attribution: MAPTOOLKIT_ATTRIBUTION,
    tileJson: () => 'https://tiles.maptoolkit.org/mtk-contours.json',
  }, [{
    id: 'contours-maptoolkit', description: 'Elevation contours in meters from zoom 11',
    layers: [{ ...featureDetails('Contour', 'ele'), sourceLayer: 'contours', layerType: 'line', zoom: { minZoom: 11 }, style: { color: '#a06a3a', width: 1, opacity: 0.8 } }],
  }, {
    id: 'hiking-maptoolkit', description: 'Walking networks and graded hiking trails',
    layers: [{ ...routeDetails('Hiking trail', 'walking_network', 'sac_scale'), sourceLayer: 'road', layerType: 'line', filter: ['any', ['has', 'walking_network'], ['has', 'sac_scale']], style: { color: '#c54617', width: 2.5 } }],
  }, {
    id: 'cycling-maptoolkit', description: 'Cycling networks',
    layers: [{ ...routeDetails('Cycling route', 'cycling_network'), sourceLayer: 'road', layerType: 'line', filter: ['has', 'cycling_network'], style: { color: '#1565c0', width: 2.5 } }],
  }, {
    id: 'mtb-maptoolkit', description: 'Trails with a mountain biking difficulty rating',
    layers: [{
      ...routeDetails('Mountain bike trail', 'mtb_scale'), sourceLayer: 'road', layerType: 'line', filter: ['has', 'mtb_scale'], style: { width: 2.5 },
      colorExpression: ['match', ['get', 'mtb_scale'], '0', '#22863a', '1', '#1565c0', '2', '#ed8b16', '3', '#cb251d', ['4', '5', '6'], '#242424', '#7b3294'],
    }],
  },
    { id: 'ski-maptoolkit', description: 'Ski runs', layers: [{ ...routeDetails('Ski run', 'subtype'), sourceLayer: 'road', layerType: 'line', filter: ['==', 'type', 'piste'], style: { color: '#1565c0', width: 2 } }] },
    { id: 'lifts-maptoolkit', description: 'Ski lifts and cable cars', layers: [{ ...routeDetails('Lift', 'subtype'), sourceLayer: 'road', layerType: 'line', filter: ['==', 'type', 'aerialway'], style: { color: '#b55428', width: 2 } }] },
    { id: 'via-ferrata-maptoolkit', description: 'Via ferrata climbing routes', layers: [{ ...routeDetails('Via ferrata', 'subtype'), sourceLayer: 'road', layerType: 'line', filter: ['==', 'type', 'via_ferrata'], style: { color: '#b53676', width: 2 } }] },
    { id: 'ferries-maptoolkit', description: 'Ferry routes', layers: [{ ...routeDetails('Ferry', 'subtype'), sourceLayer: 'road', layerType: 'line', filter: ['==', 'type', 'ferry'], style: { color: '#225cb4', width: 2 } }] },
    { id: 'surface-maptoolkit', description: 'Road and trail surfaces', layers: [{ sourceLayer: 'road', layerType: 'line', filter: ['has', 'surface'], ...routeDetails('Surface', 'surface'), colorExpression: ['match', ['get', 'surface'], ['paved', 'asphalt', 'concrete'], '#556476', ['gravel', 'fine_gravel'], '#cc8324', '#a3482a'], style: { color: '#b55428', width: 2 } }] },
    { id: 'buildings-maptoolkit', description: 'Building footprints', layers: [{ ...featureDetails('Building'), sourceLayer: 'building', layerType: 'fill', style: { fillColor: '#a5583c', fillOpacity: 0.38 } }] },
    { id: 'water-maptoolkit', description: 'Waterways and water bodies', layers: [{ sourceLayer: 'water', layerType: 'line', style: { color: '#308bd1', width: 2 } }, { sourceLayer: 'water', layerType: 'fill', style: { fillColor: '#308bd1', fillOpacity: 0.38 } }] },
    { id: 'landuse-maptoolkit', description: 'Land use', layers: [{ sourceLayer: 'landuse', layerType: 'fill', style: { fillColor: '#399555', fillOpacity: 0.38 } }] },
    { id: 'boundaries-maptoolkit', description: 'Administrative boundaries', layers: [{ sourceLayer: 'admin', layerType: 'line', style: { color: '#8548a4', width: 2 } }] },
    { id: 'pois-maptoolkit', description: 'Points of interest', layers: [{ sourceLayer: 'poi_label', layerType: 'circle', ...featureDetails('Point of interest'), hoverStyle: { circleRadius: 7 }, style: { color: '#7a3ca3', circleRadius: 4, strokeColor: '#fff', strokeWidth: 1 } }] },
    { id: 'parks-maptoolkit', description: 'Parks', layers: [{ ...featureDetails('Park'), sourceLayer: 'landuse', layerType: 'fill', filter: ['==', 'type', 'park'], style: { fillColor: '#399555', fillOpacity: 0.38 } }] },
    { id: 'peaks-maptoolkit', description: 'Mountain peaks', layers: [{ sourceLayer: 'poi_label', layerType: 'symbol', filter: ['==', 'type', 'peak'], ...featureDetails('Peak', 'ele'), hoverStyle: { textSize: 15 }, symbolPlacement: 'point', textField: 'name', style: { textColor: '#433738', textHaloColor: '#fff', textHaloWidth: 1.5, textSize: 12 } }] },
  ]);

  const raster = (id: string, description: string, source: string): OverlayPreset => ({
    id, provider: 'maptoolkit', kind: 'managed',
    description,
    create: ({ cachePolicy }) => ({
      initial: [],
      async load({ forceRefresh }) {
        const { tiles, minzoom, maxzoom } = await resolve(`https://tiles.maptoolkit.org/${source}.json`, forceRefresh);

        return { outputs: [{
          id, boundsPolicy: 'exclude',
          content: {
            type: 'raster-tile', source: id, tiles, tileSize: 512,
            tileZoom: { minZoom: minzoom, maxZoom: maxzoom }, revision: tiles[0], tileProvider: 'maptoolkit',
            cacheMode: cachePolicy.enabled ? 'default' : 'bypass', renderBand: 'background',
            ...(source === 'naturalearth' ? { attribution: MAPTOOLKIT_ATTRIBUTION + ' · Natural Earth' } : {
              attribution: `${MAPTOOLKIT_ATTRIBUTION} <a href="https://www.gebco.net/">GEBCO</a>`,
              colorRelief: { encoding: 'terrarium', stops: [
                { elevation: -12000, color: '#248aab' },
                { elevation: -1000, color: '#50c4d5' },
                { elevation: -100, color: '#71d9de' },
                { elevation: -0.1, color: '#c0f0f2' },
                { elevation: 0, color: 'rgba(192,240,242,0)' },
              ] },
            }),
          },
        }] };
      },
    }),
  });

  return [...vector, raster('bathymetry-maptoolkit', 'Ocean depth shading', 'raster_bathymetry'),
    raster('natural-earth-maptoolkit', 'Natural Earth backdrop', 'naturalearth')];
}
