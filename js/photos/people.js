// Who is in a photo, and how to point the outline model at a whole person. Pure rules, so tests/people.test.mjs can check them.
// One tap on a shirt outlines only the shirt. A line from the hair through the face to the chest outlines the person.
const inside = (b, [x, y]) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h, clamp = v => Math.min(.985, Math.max(.015, v));
/**
 * found: from detect() → [{ at: a point on them, line: points through them, deeper: one more point further down or null, head: box of face and hair or null, body: rough box, size: how big they are, as a face height }], biggest first
 */
export function peopleFrom({ faces = [], objects = [] }) {
  const bodies = objects.filter(o => o.label === 'person' && o.score > .45), used = new Set();
  const list = faces.filter(f => f.score > .6).map(f => {
    const x = f.x + f.w / 2, y = f.y + f.h / 2, own = bodies.filter(b => inside(b, [x, y]) && y < b.y + b.h * .6 && f.h > b.h * .06).sort((a, b) => a.w * a.h - b.w * b.h)[0]; if (own) used.add(own);
    const chest = y + f.h * 1.2, belly = y + f.h * 1.8, line = [[x, y - f.h * .7], [x, y], ...(chest < .99 && (!own || inside(own, [x, chest])) ? [[x, chest]] : [])].map(p => p.map(clamp));
    return { at: [x, y], line, deeper: own && line.length > 2 && belly < .97 && inside(own, [x, belly]) ? [x, belly] : null, head: { x: f.x - f.w * .25, y: f.y - f.h * .6, w: f.w * 1.5, h: f.h * 1.7 }, body: own || { x: x - f.w * 1.9, y: f.y - f.h * .6, w: f.w * 3.8, h: f.h * 9 }, size: f.h };
  });
  // Someone seen from behind or from the side has no face to find.
  for (const b of bodies) {
    if (used.has(b) || list.some(p => inside(b, p.at) && p.body !== b && p.size > b.h * .3)) continue;
    const x = b.x + b.w / 2; if (b.h < b.w * .9) continue;   // sitting or lying: the middle of the box may well be background
    list.push({ at: [x, b.y + b.h * .3], line: [.12, .3, .5].map(t => [clamp(x), clamp(b.y + b.h * t)]), deeper: null, head: null, body: b, size: b.h / 7.5 });
  }
  return list.sort((a, b) => b.size - a.size);
}
/** The people a photo is about: the biggest, and everyone near that size. Not the strangers far behind them. */
export const mainPeople = people => people.filter(p => p.size > people[0].size * .5).slice(0, 6);
/** The person at a tapped point, or null. sure: it was their face or hair, so nothing else can be meant. */
export function wholePerson(people, point) {
  const near = p => Math.hypot(p.at[0] - point[0], p.at[1] - point[1]);
  const sure = people.filter(p => near(p) < .004 || (p.head && inside(p.head, point))).sort((a, b) => near(a) - near(b))[0]; if (sure) return { person: sure, sure: true };
  const maybe = people.filter(p => inside(p.body, point)).sort((a, b) => near(a) - near(b))[0]; return maybe ? { person: maybe, sure: false } : null;
}
