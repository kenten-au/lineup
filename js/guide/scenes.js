// Simple drawn pictures, used only when a reference photo is missing. Each is 300 x 400.
const C = { sky: '#9CC3D5', sky2: '#D8E6E8', land: '#4E7466', land2: '#7D9C82', dark: '#22353F', wall: '#D6CFC1', skin: '#C98E6B', cloth: '#B6483A', floor: '#A9A08F', white: '#F4F1EA' };
const R = (x, y, w, h, f) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"/>`, P = (d, f) => `<path d="${d}" fill="${f}"/>`, O = (x, y, r, f, ry = r) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}" fill="${f}"/>`;
const person = (x, y, s, coat = C.cloth, skin = C.skin, hair = C.dark) => `<g transform="translate(${x} ${y}) scale(${s})">${P('M-30 300L-24 150H24L30 300H6L0 190L-6 300Z', hair)}${P('M-34 60Q-30 38 0 38T34 60L40 165H-40Z', coat)}${R(-8, 26, 16, 20, skin)}${O(0, 10, 19, skin, 24)}${P('M-21 10Q-24 -20 0 -20T21 10Q14 -6 0 -5T-21 10Z', hair)}</g>`;
const hills = P('M0 190L70 120L130 175L205 95L300 180V400H0Z', C.land2) + P('M0 250Q90 200 170 245T300 235V400H0Z', C.land);
const S = {
  portrait: [[.38, .34], R(0, 0, 300, 400, C.wall) + R(190, 0, 110, 260, C.sky2) + person(114, 125, 2.3)],
  'full-body': [[.5, .5], R(0, 0, 300, 340, C.wall) + R(0, 340, 300, 60, C.floor) + person(150, 75, .97)],
  landmark: [[.34, .4], R(0, 0, 300, 400, C.sky) + P('M210 60L226 250H194ZM170 340Q210 200 250 340Z', C.dark) + R(0, 300, 300, 100, C.land2) + person(100, 150, 1.7)],
  group: [[.5, .42], R(0, 0, 300, 400, C.sky2) + R(0, 280, 300, 120, C.land) + person(82, 160, .95, '#2F6270') + person(218, 166, .95, '#C99A2E') + person(150, 140, 1.05)],
  landscape: [[.68, .3], R(0, 0, 300, 400, C.sky) + hills + O(60, 390, 70, C.dark, 46) + O(150, 405, 60, '#35505A', 40)],
  closeup: [[.71, .29], R(0, 0, 300, 400, C.land) + P('M206 118Q190 290 214 400H224Q204 290 216 118Z', C.land2) + [0, 45, 90, 135].map(a => `<ellipse cx="212" cy="116" rx="80" ry="26" fill="${C.white}" transform="rotate(${a} 212 116)"/>`).join('') + O(212, 116, 24, '#D39A2B')],
  architecture: [[.5, .4], R(0, 0, 300, 400, C.sky2) + P('M50 130L150 60L250 130Z', C.floor) + R(50, 130, 200, 220, C.wall) + [70, 112, 172, 214].map(x => R(x, 150, 16, 200, C.floor)).join('') + R(134, 240, 32, 110, C.dark) + R(0, 350, 300, 50, C.floor)],
  street: [[.5, .36], R(0, 0, 300, 400, C.sky2) + P('M0 40L128 120V150L0 400Z', C.wall) + P('M300 20L172 118V150L300 400Z', C.floor) + P('M0 400L130 140H170L300 400Z', '#5B6C74') + person(150, 128, .28)],
  food: [[.5, .5], R(0, 0, 300, 400, C.floor) + O(150, 200, 122, C.white) + O(150, 200, 88, '#D39A2B') + O(120, 180, 24, C.cloth) + O(180, 218, 26, C.cloth) + O(172, 160, 18, C.land) + O(126, 236, 16, C.land)],
  product: [[.5, .55], R(0, 0, 300, 270, C.white) + R(0, 270, 300, 130, C.wall) + P('M100 130H200L190 310H110Z', '#2F6270') + `<path d="M198 165Q250 165 240 215T192 262" fill="none" stroke="#2F6270" stroke-width="13"/>`],
  pet: [[.45, .42], R(0, 0, 300, 400, C.wall) + P('M70 400Q60 250 135 230T215 400Z', '#9A6A43') + O(135, 180, 66, '#B98254', 62) + P('M74 170L78 90L124 126ZM196 170L192 90L146 126Z', '#9A6A43') + O(112, 172, 8, C.dark) + O(158, 172, 8, C.dark) + O(135, 200, 10, C.dark, 7)],
  night: [[.66, .4], R(0, 0, 300, 400, '#13212B') + [20, 70, 130, 200, 250].map((x, i) => R(x, 120 + i % 3 * 40, 46, 300, '#22353F') + R(x + 10, 150 + i % 3 * 40, 8, 10, '#E9BF55') + R(x + 26, 190 + i % 2 * 40, 8, 10, '#E9BF55')).join('') + O(198, 160, 15, '#F6D98A')],
  silhouette: [[.34, .5], R(0, 0, 300, 400, '#E3A067') + O(190, 210, 40, '#F7DCA0') + R(0, 300, 300, 100, '#2B2226') + person(102, 140, .6, '#2B2226', '#2B2226', '#2B2226')],
  framing: [[.5, .55], R(0, 0, 300, 400, C.dark) + P('M55 400V140Q55 50 150 50T245 140V400Z', C.sky2) + R(55, 330, 190, 70, C.land2) + person(150, 180, .56)],
  'negative-space': [[.67, .67], R(0, 0, 300, 400, C.sky2) + person(200, 250, .24)],
};
S['golden-spiral'] = S.closeup; S['leading-lines'] = S.street; S.foreground = S.landscape;
/** A stand-in with the same fields as an entry in refs.json. */
export function scene(id) {
  const [focus, art] = S[id] || S.landscape;
  return { src: 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 300 400">${art}</svg>`), w: 900, h: 1200, focus, alt: 'A simple drawing of this kind of photo', drawn: true };
}
