import { ProviderRateLimitTracker, executeRateLimited } from "places-shared/services";
import type { Feature, FeatureCollection, LineString } from "geojson";
import { type Coordinate, PlacesBoundingBox, isGeoJsonFeature } from "places-shared/geo";
import { arrayOf, isFiniteNumber, isRecord, isText, optional, parseCountryCodes, shape } from "places-shared/utils";
import type { Place } from "places-shared/place";
import { km, meters, type Meters } from "places-shared/units";
import {
  isRouteLine, responseJson, buildRouteConditionFeatures, roadConditionSpan, getLineDistance, approximateCoordinateDistance, getCoordinateAtDistance,
  aggregateTraceEdges, alignToInputPoints, appendDirectionsRouteFeatures, buildDirectionsRouteFeature,
  buildRouteLegMetrics, decorateIsochroneFeatureProperties, ElevationServiceBase, formatIsochroneFeatureName,
  formatProviderApiError, getIsochroneStyleColor, lookupPlaceWithNearOrInQuery, mapTravelMode, toMatchedGeometry,
  type DirectionsOverlayRequest, type IPlacesService, type ISnapService, type IsochroneOverlayRequest,
  type ITrackMatchService, type RouteHttpClient, type RouteOverlayService, type SnapRequest,
  type SnapResult, type TrackMatchOptions, type RouteLegMetricInput
} from "places-shared/services";

const modes = { drive: "car", walk: "foot", bike: "bike" };
const profiles = { auto: "car", pedestrian: "foot", bicycle: "bike" };

type ExtractResult<G> = G extends (value: unknown) => value is infer T ? T : never;
const isResult = shape({
  display_name: isText, lat: isText, lon: isText, boundingbox: optional(arrayOf(isText)),
  address: optional((value): value is Record<string, string> => isRecord(value) && Object.values(value).every(isText))
});
const isSurface = shape({ from: isFiniteNumber, to: isFiniteNumber, surface: optional(isText), highway: optional(isText) });

function place(item: ExtractResult<typeof isResult>): Place {
  const address = item.address;
  const latitude = parseFloat(item.lat);
  const longitude = parseFloat(item.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !item.display_name) throw new Error("Invalid Maptoolkit search result.");
  return {
    name: item.display_name.split(",")[0], latitude, longitude, address: item.display_name,
    city: address?.city || address?.town || address?.village || "", state: address?.state || "",
    postalCode: address?.postcode || "", country: address?.country || "", website: "", tags: [], source: "maptoolkit",
    attribution: "© Maptoolkit © OpenStreetMap contributors"
  };
}

const metrics = { distance: isFiniteNumber, time: isFiniteNumber };
const isPath = shape({
  ...metrics, points: isRouteLine, snapped_waypoints: optional(isRouteLine),
  instructions: optional(arrayOf(shape({ ...metrics, sign: isFiniteNumber, name: optional(isText), interval: arrayOf(isFiniteNumber) })))
});

function legs(path: ExtractResult<typeof isPath>, count: number): RouteLegMetricInput[] {
  if (count === 2) return [{ distanceMeters: path.distance, durationSeconds: path.time / 1000 }];
  const result: RouteLegMetricInput[] = [];
  let distanceMeters = 0;
  let durationSeconds = 0;
  for (const step of path.instructions ?? []) {
    distanceMeters += step.distance;
    durationSeconds += step.time / 1000;
    if (step.sign === 5 || step.sign === 4) {
      result.push({ distanceMeters, durationSeconds });
      distanceMeters = durationSeconds = 0;
    }
  }
  return result.length === count - 1 ? result : [];
}

function point(p: Coordinate): string {
  return `${p.latitude},${p.longitude}`;
}

const limits = new ProviderRateLimitTracker(0, "maptoolkit");

export class MaptoolkitApi extends ElevationServiceBase implements IPlacesService, RouteOverlayService, ISnapService, ITrackMatchService {
  readonly providerId = "maptoolkit";
  readonly displayName = "Maptoolkit";

  constructor(key: string, private readonly http: RouteHttpClient, country = "", private readonly language = "en") {
    super({ apiKey: key.trim(), country });
  }

  isAvailable() { return Boolean(this.extensionSettings.apiKey); }
  getProviderName() { return this.providerId; }
  getCapabilities() { return { routeOptimization: false, distanceIsochrones: false, polygonIsochrones: true, isochroneTolerance: true, routeConditions: ['surface', 'waytype'] as const }; }
  getOptionSupport() { return { wayDetails: true }; }

  private async request<T>(endpoint: "enhance" | "search" | "reverse" | "route" | "match" | "isochrone" | "elevation", params: URLSearchParams, valid: (value: unknown) => value is T): Promise<T> {
    this.assertApiKeyConfigured();
    const host = endpoint === "search" || endpoint === "reverse" ? "geocoder" : endpoint === "elevation" ? "elevation" : "routing";
    const url = new URL(endpoint === "enhance" ? "https://enhance.maptoolkit.net/route" : `https://${host}.maptoolkit.net/${endpoint === "elevation" ? "" : endpoint}`);
    const post = endpoint === "enhance" || endpoint === "route" || endpoint === "match";
    if (!post) url.search = params.toString();
    url.searchParams.set("api_key", this.extensionSettings.apiKey);
    const response = await executeRateLimited(limits, endpoint, () => this.http(post
      ? { url: url.href, method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: params.toString() }
      : { url: url.href }));
    if (response.status >= 400 || (typeof response.json === "object" && response.json && "error" in response.json)) {
      throw new Error(formatProviderApiError({ provider: this.displayName, operation: endpoint, status: response.status, json: response.json, text: response.text }));
    }
    if (!response.json) throw new Error(`Maptoolkit returned no ${endpoint} data.`);
    return responseJson(response, valid);
  }

  private search(q: string, extra: Record<string, string> = {}) {
    const params = new URLSearchParams({ q, language: this.language || "en", ...extra });
    const codes = parseCountryCodes(this.extensionSettings.country, "lower");
    if (codes.length) params.set("countrycodes", codes.join(","));
    return this.request("search", params, arrayOf(isResult));
  }

  lookupPlace(query: string) {
    return lookupPlaceWithNearOrInQuery(query, {
      search: async q => (await this.search(q)).map(place),
      geocodeLocation: async (location, mode) => {
        const box = (await this.search(location, { limit: "1" }))[0]?.boundingbox;
        if (box?.length !== 4) return null;
        const [south, north, west, east] = box.map(Number);
        const bounds = new PlacesBoundingBox(south, west, north, east);
        if (mode === "near") bounds.applyPaddingKm(km(0.5));
        return { bounds };
      },
      searchInBounds: (q, bounds) => this.lookupPlaceInBounds(q, bounds),
      combineFallbackQuery: (poi, location) => `${poi}, ${location}`,
      filterBoundedResults: true
    });
  }

  async lookupPlaceInBounds(q: string, bounds: PlacesBoundingBox) {
    const viewbox = [bounds.minLng, bounds.minLat, bounds.maxLng, bounds.maxLat].join(",");
    return (await this.search(q, { bounded: "1", viewbox })).map(place);
  }

  async lookupPlaceByCoordinates(p: Coordinate) {
    const params = new URLSearchParams({ lat: String(p.latitude), lon: String(p.longitude), language: this.language || "en" });
    const result = await this.request("reverse", params, isRecord);
    return isResult(result) && result.display_name ? [place(result)] : [];
  }

  protected async getElevationForPoints(points: Coordinate[]): Promise<Meters[]> {
    const elevations: Meters[] = [];
    for (let offset = 0; offset < points.length; offset += 100) {
      const params = new URLSearchParams();
      for (const p of points.slice(offset, offset + 100)) params.append("loc", point(p));
      const values = await this.request("elevation", params, arrayOf(isFiniteNumber));
      if (values.length !== params.getAll("loc").length) throw new Error("Incomplete Maptoolkit elevation response.");
      elevations.push(...values.map(value => meters(value)));
    }
    return elevations;
  }

  private async path(endpoint: "match" | "route", points: Coordinate[], routeType: string) {
    const params = new URLSearchParams({ routeType, points_encoded: "false", language: this.language || "en" });
    for (const p of points) params.append("point", point(p));
    const data = await this.request(endpoint, params, shape({ paths: arrayOf(isPath) }));
    const path = data.paths?.[0];
    if (!path?.points.coordinates.length) throw new Error(`Maptoolkit returned no ${endpoint} geometry.`);
    return path;
  }

  private async conditions(feature: Feature, line: LineString, kind: 'surface' | 'waytype') {
    const params = new URLSearchParams({ geometry: JSON.stringify(line), surface: '1' });
    const result = await this.request('enhance', params, shape({ surface: optional(arrayOf(arrayOf(isSurface))) }));
    const ranges = result.surface?.[0] ?? [];
    const points = line.coordinates;
    const length = getLineDistance(points);
    const segments: number[][] = [points[0]];
    let index = 1;
    let traveled = 0;

    const split = (fraction: number) => {
      const target = fraction * length;

      while (index < points.length) {
        const pair = [points[index - 1], points[index]];
        const end = traveled + approximateCoordinateDistance(pair[0], pair[1]);

        if (end > target) {
          if (target > traveled) segments.push(getCoordinateAtDistance(pair, target - traveled)!);
          break;
        }
        segments.push(points[index++]);
        traveled = end;
      }
      return segments.length - 1;
    };
    let previous = 0;
    const spans = ranges.map(range => {
      const from = range.from === previous ? segments.length - 1 : split(range.from);
      const to = split(range.to);

      previous = range.to;
      return roadConditionSpan(kind, from, to, kind === 'surface' ? range.surface : range.highway);
    });

    return buildRouteConditionFeatures({ ...feature, geometry: { type: 'LineString', coordinates: segments } }, kind, spans);
  }

  async getDirectionsOverlay(request: DirectionsOverlayRequest): Promise<FeatureCollection> {
    if (request.optimize) throw new Error("Maptoolkit does not support waypoint optimization.");
    const features: Feature[] = [];
    for (const [routeIndex, route] of request.routes.entries()) {
      if (route.length < 2) continue;
      const path = await this.path("route", route, mapTravelMode(request.mode, modes));
      const feature = buildDirectionsRouteFeature({
        request, route, routeIndex, provider: this.providerId, geometry: path.points, optimized: false,
        distanceMeters: path.distance, durationSeconds: path.time / 1000,
        legs: buildRouteLegMetrics(route, legs(path, route.length), request.units)
      });
      const kind = request.colorBy;
      const conditions = kind === 'surface' || kind === 'waytype' ? await this.conditions(feature, path.points, kind) : [];

      await appendDirectionsRouteFeatures(features, feature, request, conditions);
    }
    return { type: "FeatureCollection", features };
  }

  async getIsochroneOverlay(request: IsochroneOverlayRequest): Promise<FeatureCollection> {
    const { tolerance } = request;
    if (tolerance !== undefined && !(tolerance >= 0 && tolerance <= 180000)) throw new Error("Isochrone tolerance must be between 0 and 180000 meters.");
    if (request.rangeType !== "time" || request.ranges.some(t => !(t >= 1 && t <= 60))) throw new Error("Maptoolkit requires travel times from 1 to 60 minutes.");
    const features: Feature[] = [];
    for (const center of request.centers) {
      for (const [index, time] of request.ranges.entries()) {
        const params = new URLSearchParams({ point: point(center), time: String(time), format: "geojson", routeType: mapTravelMode(request.mode, modes) });
        if (tolerance !== undefined) params.set("tolerance", String(tolerance));
        const feature = await this.request("isochrone", params, isGeoJsonFeature);
        if (feature.geometry?.type !== "Polygon") throw new Error("Maptoolkit returned no isochrone polygon.");
        feature.properties = decorateIsochroneFeatureProperties({
          name: formatIsochroneFeatureName(request.name ?? center.name, request.mode, `${time} min`),
          provider: this.providerId, metric: "time", contour: time
        }, getIsochroneStyleColor(index, request.style), request.style);
        features.push(feature);
      }
    }
    return { type: "FeatureCollection", features };
  }

  private async match(points: Coordinate[], mode: string) {
    const path = await this.path("match", points, mode);
    const geometry = toMatchedGeometry(path.points.coordinates);
    if (!geometry) throw new Error("Invalid Maptoolkit match geometry.");
    const edges = (path.instructions ?? []).map(step => ({
      names: step.name ? [step.name] : [], lengthKm: step.distance / 1000,
      beginShapeIndex: step.interval[0], endShapeIndex: step.interval[1]
    }));
    return { geometry, edges, waypoints: toMatchedGeometry(path.snapped_waypoints?.coordinates) ?? [] };
  }

  async snapPoints(request: SnapRequest): Promise<SnapResult> {
    const { geometry, edges, waypoints } = await this.match(request.points, mapTravelMode(request.mode, modes));
    return { geometry, points: alignToInputPoints(request.points, waypoints, geometry), edges: request.wayDetails ? edges : undefined };
  }

  async matchTrack(points: Coordinate[], options: TrackMatchOptions) {
    const { geometry, edges } = await this.match(points, profiles[options.costing]);
    return aggregateTraceEdges(edges, this.providerId, geometry.length, geometry);
  }
}
