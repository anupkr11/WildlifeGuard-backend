const week = 7 * 86400000;
type Observation = { location?: { coordinates: number[] }; observedAt: Date };

// Public cells cover one degree. Never return a report, its centroid or an exact time.
export function forecast(rows: Observation[], now = Date.now()) {
  const cells = new Map<string, { lat: number; lng: number; weeks: number[] }>();
  for (const row of rows) {
    const age = Math.floor((now - row.observedAt.getTime()) / week);
    if (!row.location || age < 0 || age >= 12) continue;
    const [lng, lat] = row.location.coordinates.map(Math.floor);
    const key = lat + "," + lng;
    const cell = cells.get(key) ?? { lat, lng, weeks: Array(12).fill(0) };
    cell.weeks[age]++;
    cells.set(key, cell);
  }

  return [...cells.values()].flatMap(({lat, lng, weeks}) => {
    const total = weeks.reduce((a,b) => a+b, 0);
    if (total < 3) return [];
    const recent = weeks.slice(0,4).reduce((a,b) => a+b, 0);
    // Double weight for each of the latest four weeks vs the previous eight.
    const estimate = total >= 6 && weeks.filter(Boolean).length >= 3
      ? (total + recent) / 16 : null;
    const level = estimate === null ? "Limited data" : estimate >= 1 ? "High" : estimate >= 0.5 ? "Elevated" : "Lower";
    return [{ lat, lng, total, recent, estimate, level }];
  }).sort((a,b) => (b.estimate ?? -1) - (a.estimate ?? -1));
}

