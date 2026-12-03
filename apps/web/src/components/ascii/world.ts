/**
 * The targeting map: land as dots, the chosen regions lit, a slow ping over each.
 *
 * Region ids and labels are the campaign builder's own (`REGION_GROUPS` in
 * services/api/src/regions.ts), so a region picked on the advertiser page is a region the
 * builder knows. The boxes only decide which dots light up; the countries a campaign
 * actually targets are the builder's lists, never these rectangles.
 */
import { Grid, type Frame } from "./grid";
import { WORLD_BOUNDS, WORLD_MASK } from "./worldMask";

export interface MapRegion {
  id: string;
  label: string;
  /** [west, east, south, north] in degrees. */
  box: readonly [number, number, number, number];
  /** Where the ping sits. */
  at: readonly [lon: number, lat: number];
}

export const MAP_REGIONS: readonly MapRegion[] = [
  { id: "na", label: "North America", box: [-168, -52, 24, 75], at: [-98, 42] },
  { id: "eu", label: "European Union", box: [-10, 32, 35, 70], at: [14, 49] },
  { id: "uk", label: "UK and Ireland", box: [-11, 2, 49, 61], at: [-3, 54] },
  { id: "dach", label: "Germany, Austria, Switzerland", box: [5.5, 17.5, 45.5, 55], at: [10, 50] },
  { id: "nordics", label: "Nordics", box: [-25, 32, 55, 72], at: [17, 63] },
  { id: "latam", label: "Latin America", box: [-118, -34, -56, 32], at: [-58, -12] },
  { id: "india", label: "India and South Asia", box: [60, 93, 5, 37], at: [79, 22] },
  { id: "sea", label: "Southeast Asia", box: [92, 141, -11, 21], at: [108, 6] },
  { id: "eastasia", label: "East Asia", box: [120, 146, 21, 46], at: [134, 36] },
  { id: "anz", label: "Australia and New Zealand", box: [112, 179, -48, -10], at: [138, -27] },
  { id: "mena", label: "Middle East and North Africa", box: [-17, 63, 12, 42], at: [36, 28] },
  { id: "africa", label: "Sub-Saharan Africa", box: [-18, 52, -35, 15], at: [22, -4] },
];

const { top, bottom, left, right, width: W, height: H } = WORLD_BOUNDS;

function cellOf(lon: number, lat: number): [number, number] {
  const east = lon < left ? lon + 360 : lon;
  return [Math.floor(((east - left) / (right - left)) * W), Math.floor(((top - lat) / (top - bottom)) * H)];
}

function lonLatOf(column: number, row: number): [number, number] {
  let lon = left + ((column + 0.5) / W) * (right - left);
  if (lon > 180) lon -= 360;
  return [lon, top - ((row + 0.5) / H) * (top - bottom)];
}

const inside = (region: MapRegion, lon: number, lat: number) =>
  lon >= region.box[0] && lon <= region.box[1] && lat >= region.box[2] && lat <= region.box[3];

const PING = ["·", "+", "*", "■", "*", "+"] as const;
const PING_MS = 2600;

export const WORLD = { width: W, height: H } as const;

/** The map at `elapsed` ms. With nothing selected the whole world is lit: that is "worldwide". */
export function worldFrame(elapsed: number, selected: readonly string[]): Frame {
  const grid = new Grid(W, H);
  const lit = MAP_REGIONS.filter((region) => selected.includes(region.id));
  const worldwide = lit.length === 0;
  for (let row = 0; row < H; row++) {
    const mask = WORLD_MASK[row] ?? "";
    for (let column = 0; column < W; column++) {
      if (mask[column] !== "#") continue;
      const [lon, lat] = lonLatOf(column, row);
      const on = worldwide || lit.some((region) => inside(region, lon, lat));
      grid.put(column, row, on ? ":" : "·", on ? (worldwide ? "a-mut" : "a-money") : "a-dim");
    }
  }
  const pinged = worldwide ? MAP_REGIONS : lit;
  pinged.forEach((region, index) => {
    const [column, row] = cellOf(region.at[0], region.at[1]);
    const phase = ((elapsed + index * 410) % PING_MS) / PING_MS;
    const glyph = PING[Math.floor(phase * PING.length)] ?? "·";
    grid.put(column, row, glyph, "a-money");
    if (phase > 0.35 && phase < 0.75) {
      grid.put(column - 2, row, "(", "a-money");
      grid.put(column + 2, row, ")", "a-money");
    }
  });
  return grid.frame();
}
