import { App, Plugin } from "obsidian";
import * as gl from "maplibre-gl";
import worker from "maplibre-worker-bundle";
import { styleIds } from "places-shared/map";
import { loggedRouteHttpClient } from "places-shared/services";
import type { IPlaceExtensionSettings, IPlacesExtensionHostSettings } from "places-shared/settings";
import { MapLibreProviderBase, buildImageAlignment, installMaplibreWorker, setGlRuntime } from "places-shared/obsidian/maplibre";
import { type IPlacePluginExtension, type IPlacePluginExtensionExports, registerPlaceExtensionLifecycle, PLACES_EXTENSION_API_VERSION } from "places-shared/obsidian/services";
import { apiKeySettingItem, styleDropdownItem } from "places-shared/obsidian/ui";
import { createElement, configureRequestLogging, loggedRequestUrl } from "places-shared/utils";
import { MAPTOOLKIT_ATTRIBUTION, createMaptoolkitOverlayPresets, MaptoolkitApi, STYLES, styleUrl } from "places-maptoolkit/core";
import "maplibre-gl/dist/maplibre-gl.css";
import "places-shared/error-styles.css";
import "places-shared/maplibre-styles.css";
import "./attribution.css";

const icon = '<path fill="none" stroke="currentColor" stroke-width="7" stroke-linejoin="round" d="M6 83V22l29-11 30 11 29-11v61L65 83 35 72zM35 11v61M65 22v61"/>';
const styles = styleIds(STYLES);

function createMap(options: gl.MapOptions) {
  const map = new gl.Map({ ...options, attributionControl: { compact: false } });
  const link = map.getContainer().ownerDocument.adoptNode(createElement(null, "a"));
  map.addControl({
    onAdd() {
      link.className = "maplibregl-ctrl places-maptoolkit-logo";
      link.href = "https://www.maptoolkit.com/";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("aria-label", "Maptoolkit");
      return link;
    },
    onRemove() { link.remove(); }
  }, "bottom-left");
  return map;
}

class MaptoolkitMap extends MapLibreProviderBase {
  protected override getCacheableResourceUrl(url: string): string | undefined {
    return /^https?:\/\/(?:[\w-]+\.)*maptoolkit\.org\//i.test(url) ? undefined : url;
  }

  protected override constructMap(options: gl.MapOptions) { return createMap(options); }
  protected getProviderClassName() { return "maptoolkit"; }
  protected getStyleUrl(style: string) { return styleUrl(style); }
  protected override getSupportedStyles() { return styles; }
}

export default class MaptoolkitPlugin extends Plugin implements IPlacePluginExtension {
  readonly settingsDefaults = { defaultStyle: "summer" };

  override onload() {
    registerPlaceExtensionLifecycle(this, icon);
  }

  getPlaceExports(app: App, settings: IPlaceExtensionSettings, main: IPlacesExtensionHostSettings): IPlacePluginExtensionExports {
    configureRequestLogging(main.developerMode);
    installMaplibreWorker(gl, worker);
    setGlRuntime(gl);
    const defaultStyle = settings.defaultStyle || this.settingsDefaults.defaultStyle;
    const api = settings.apiKey?.trim() ? new MaptoolkitApi(settings.apiKey, loggedRouteHttpClient) : undefined;
    return {
      apiVersion: PLACES_EXTENSION_API_VERSION,
      overlayPresets: createMaptoolkitOverlayPresets(async url => (await loggedRequestUrl({ url })).text),
      providers: [{
        name: "maptoolkit", styles, mapDefaults: { style: defaultStyle },
        features: { poiDiscovery: true, vector: true, tileCache: false },
        map: new MaptoolkitMap(app, settings, main.units, main.developerMode),
        imageAlignment: buildImageAlignment(app, "Maptoolkit", style => styleUrl(style || defaultStyle), createMap),
        ...(api && {
          geocoding: { service: api, icon }, elevation: api, routeOverlay: api, snap: api, trackMatch: api,
          terrain: { getDemSource: () => ({
            tiles: [`https://tiles.maptoolkit.net/terrain/{z}/{x}/{y}.webp?api_key=${encodeURIComponent(settings.apiKey.trim())}`],
            encoding: "terrarium", tileSize: 512, maxzoom: 16, attribution: MAPTOOLKIT_ATTRIBUTION
          }) }
        })
      }],
      settingsGroup: {
        heading: "Maptoolkit", icon: "map", reloadOn: ["defaultStyle", "apiKey"],
        items: [
          styleDropdownItem({ styles: STYLES, fallbackStyle: this.settingsDefaults.defaultStyle }),
          apiKeySettingItem("Maptoolkit", "Optional. Enables search, elevation, terrain, directions, travel times and track matching. Community maps work without a key.")
        ]
      }
    };
  }
}
