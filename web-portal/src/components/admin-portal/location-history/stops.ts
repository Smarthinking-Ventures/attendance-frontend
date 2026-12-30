import type { RoutePointDto } from "@/lib/api";
import { distanceM } from "@/lib/geo";

/** Readings this close together are the same place: GPS moves by that much while someone sits still. */
const SAME_PLACE_M = 40;
/** Lines on one time tag. */
const MAX_LINES = 4;

/**
 * The time tags of the map. Someone at their desk all day has 30 dots on top of each other, so each place gets one tag with
 * the times they were there ("9:30 AM – 1:00 PM"), on its last dot. A dot away from the others gets its own time.
 * Answers: number of the reading -> lines of its tag.
 */
export function dayStops(readings: RoutePointDto[], timeOf: (p: RoutePointDto) => string): Map<number, string[]> {
  type Place = { lat: number; lng: number; last: number; visits: { from: number; to: number }[] };
  const places: Place[] = [];
  let here: Place | null = null;
  readings.forEach((p, i) => {
    if (p.latitude == null || p.longitude == null) return;
    const at = { lat: p.latitude, lng: p.longitude };
    const place = places.find((x) => distanceM(x, at) <= SAME_PLACE_M);
    if (place && place === here) place.visits[place.visits.length - 1].to = i;
    else if (place) place.visits.push({ from: i, to: i });
    else places.push({ ...at, last: i, visits: [{ from: i, to: i }] });
    here = place ?? places[places.length - 1];
    here.last = i;
  });
  return new Map(
    places.map((place) => {
      const lines = place.visits.map(({ from, to }) => {
        const [a, b] = [timeOf(readings[from]), timeOf(readings[to])];
        return a === b ? a : `${a} – ${b}`;
      });
      return [place.last, lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES - 1), `+${lines.length - MAX_LINES + 1} more`] : lines];
    }),
  );
}

/** Readings that came much later than the one before: at least one in between is missing. */
export function gapsOf(readings: RoutePointDto[], intervalMin: number): Set<number> {
  return new Set(readings.flatMap((p, i) => (i > 0 && Date.parse(p.at) - Date.parse(readings[i - 1].at) > 2 * intervalMin * 60_000 ? [i] : [])));
}
