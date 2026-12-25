import type { BasemapStyle } from "places-shared/map";
export { MaptoolkitApi } from "./MaptoolkitApi";
export * from './MaptoolkitTilesets';

export const STYLES: BasemapStyle[] = ["Summer", "Light", "Hiking", "Cycling", "Winter", "Dark", "Street"]
  .map(name => ({ name, value: name.toLowerCase() }));

export function styleUrl(style: string): string {
  if (!STYLES.some(item => item.value === style)) throw new Error(`Unknown Maptoolkit style "${style}".`);
  return `https://styles.maptoolkit.org/${style}.json`;
}
