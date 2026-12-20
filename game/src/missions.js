// missions.js — the three mail sorties over the archipelago: ring routes,
// weather, fuel, scoring and medals. Each sortie asks something different
// of the pilot: a gentle dawn circuit, a low gusty canyon run, and a
// lamplit dusk delivery where the landing is the hard part.

function ring(x, y, z, label) { return { x, y, z, label, taken: false, clipped: false }; }

export const MISSIONS = [
  {
    id: 'first-light',
    name: 'First Light Run',
    brief: 'Dawn over the bay. Thread six golden rings, then put her down on the home strip.',
    light: 'dawn', wind: 0.7, fuel: 100, fuelBurn: 0.8, parTime: 210,
    rings: [
      ring(0, 150, -950, 'over the harbour mouth'),
      ring(-780, 190, -1650, 'past the lighthouse point'),
      ring(-1650, 240, -1150, 'along the west shore'),
      ring(-1750, 210, 150, 'over the pine shoulder'),
      ring(-900, 170, 1050, 'across the south bay'),
      ring(60, 160, 140, 'lined up for home'),
    ],
  },
  {
    id: 'canyon-mail',
    name: 'Canyon Mail',
    brief: 'Eight low rings through the island pass. Gusts shove you sideways and the tank is tight — mind the throttle.',
    light: 'noon', wind: 4.6, fuel: 72, fuelBurn: 1.05, parTime: 260,
    rings: [
      ring(650, 130, -800, 'out over the east water'),
      ring(1500, 150, -1400, 'into the pass'),
      ring(2050, 190, -2050, 'under the high shoulder'),
      ring(1450, 160, -2700, 'the narrow gut'),
      ring(500, 200, -3050, 'below the north peak'),
      ring(-650, 170, -2750, 'across the top bay'),
      ring(-1500, 150, -1900, 'down the west wall'),
      ring(-750, 140, -950, 'home past the lighthouse'),
    ],
  },
  {
    id: 'dusk-delivery',
    name: 'Dusk Delivery',
    brief: 'The last post of the day. Eight rings in the fading light, then a precision landing on the lamplit strip.',
    light: 'dusk', wind: 2.0, fuel: 84, fuelBurn: 0.95, parTime: 280,
    rings: [
      ring(-520, 160, -1050, 'into the sunset lane'),
      ring(-1400, 220, -1700, 'round the west isle'),
      ring(-2300, 260, -900, 'over the dark water'),
      ring(-2450, 210, 500, 'the far shore lights'),
      ring(-1500, 180, 1400, 'across the evening bay'),
      ring(-350, 160, 1750, 'village windows below'),
      ring(850, 150, 1300, 'the east turn'),
      ring(420, 140, 350, 'final approach gate'),
    ],
  },
];

export const RING_RADIUS = 34;

export function freshSortie(mission) {
  return {
    mission,
    rings: mission.rings.map((r) => ({ ...r, taken: false, clipped: false })),
    nextRing: 0, time: 0, score: 0, messages: [],
    finished: false, medal: null, breakdown: null,
  };
}

// Check the plane against the active ring. A clean pass scores; a near
// miss that grazes the rim costs a little paint and damage, once.
export function checkRing(sortie, p) {
  const target = sortie.rings[sortie.nextRing];
  if (!target) return null;
  const d = Math.hypot(p.x - target.x, p.y - target.y, p.z - target.z);
  if (d < RING_RADIUS) {
    target.taken = true;
    sortie.nextRing += 1;
    sortie.score += 400;
    return { kind: 'ring', label: target.label, left: sortie.rings.length - sortie.nextRing };
  }
  if (d < RING_RADIUS + 13 && !target.clipped && p.speed > 20) {
    target.clipped = true;
    p.damage = Math.min(100, p.damage + 6);
    return { kind: 'clip', label: target.label };
  }
  return null;
}

export function objectiveLine(sortie, p) {
  const m = sortie.mission;
  if (!p.airborneOnce) return 'Throttle up with W — rotate at 65 kt, gear up with G';
  const target = sortie.rings[sortie.nextRing];
  if (target) {
    const d = Math.hypot(p.x - target.x, p.z - target.z);
    return `Ring ${sortie.nextRing + 1} of ${sortie.rings.length} · ${target.label} · ${Math.round(d)} m`;
  }
  if (!p.onGround) return 'All mail delivered — land on the home strip, gentle and slow';
  return 'Roll out and brake with B to finish the sortie';
}

// Final scoring: rings, time against par, landing grade, fuel in hand,
// damage taken. Medals reward a clean, quick, thrifty sortie.
export function scoreSortie(sortie, p) {
  const m = sortie.mission;
  const rings = sortie.rings.filter((r) => r.taken).length;
  const ringPoints = rings * 400;
  const timeBonus = Math.max(0, Math.round((m.parTime - sortie.time) * 4));
  const gradePoints = { smooth: 600, firm: 380, hard: 150 }[p.touchdown?.grade] ?? 0;
  const stripBonus = p.touchdown?.onStrip ? 300 : 0;
  const fuelPoints = Math.round(p.fuel * 4);
  const damagePenalty = Math.round(p.damage * 7);
  const total = Math.max(0, ringPoints + timeBonus + gradePoints + stripBonus + fuelPoints - damagePenalty);
  const complete = rings === sortie.rings.length && p.touchdown?.onStrip;
  let medal = null;
  if (complete && total >= 3400) medal = 'gold';
  else if (complete && total >= 2750) medal = 'silver';
  else if (complete && total >= 2000) medal = 'bronze';
  return {
    rings, ringPoints, timeBonus, gradePoints, stripBonus,
    fuelPoints, damagePenalty, total, complete, medal,
    grade: p.touchdown?.grade ?? null,
  };
}

export function debriefTitle(sortie, p, breakdown) {
  if (p.outcome === 'ditched') return 'Down in the bay';
  if (p.outcome === 'crashed') return 'Bent aeroplane';
  if (breakdown.complete) return 'Mail delivered';
  if (p.fuel <= 0) return 'Out of fuel';
  return 'Sortie over';
}

export function debriefLine(sortie, p, breakdown) {
  if (p.outcome === 'ditched') return 'She floats a while, mail sacks and all. The harbour launch is already on its way.';
  if (p.outcome === 'crashed') return 'A bent prop, a crumpled wing, and a pilot who walks away wiser. The post can wait a day.';
  if (breakdown.complete && breakdown.medal === 'gold') return 'Every ring threaded, a greaser of a landing, fuel to spare. The island postmistress approves.';
  if (breakdown.complete) return 'Every parcel through its ring and the little plane home safe before the light went.';
  if (p.fuel <= 0) return 'The tank ran dry and the field you chose was the one you got. Throttle discipline is mail discipline.';
  return 'Not every ring, but the plane is whole and the route will still be there tomorrow.';
}
