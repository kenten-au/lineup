// Shot styles: what to show, what to say and what the live coach should check.
// coach.target: face | person | people | pet | object | none
// coach.size: wanted height of the target as a share of the frame [min, max]
// coach.top: how bright the whole picture may get before it is turned down (0 to 1, normally .5), when there is no subject to go by
// coach.look: false = a turned face needs no extra space, because in a selfie the eyes stay on the lens
// coach.place: thirds | centre | either | side      coach.pitch: 'down' = from straight above. 'level' and strictLevel only matter for the feedback after the shot and the level line.
export const GROUPS = [{ id: 'food', name: 'Food and drinks' }, { id: 'people', name: 'People' }, { id: 'places', name: 'Places' }, { id: 'things', name: 'Things and animals' }];
// shots: guide → example photo that was framed that way (assets/ref). The first one is the style's cover.
const S = (id, name, group, o) => ({ id, name, group, overlays: Object.keys(o.shots), ref: Object.values(o.shots)[0], ...o });
export const photoFor = (style, overlay) => style.shots[overlay] || style.ref;
const PEOPLE = { target: 'people', size: [.07, .34], place: 'centre', inside: true, pitch: 'any', light: 'face' };
/** Before anyone has picked a kind. The camera works out what it sees (camera/guess.js) and goes on as that kind. Until then: straight and bright, and once a face shows up, that face. Not in the list, because it teaches nothing. */
export const ANY = { ...S('any', 'Auto detect', 'any', {
  shots: { thirds: 'foreground', centre: 'negative-space', phi: 'golden-spiral' }, principles: ['thirds', 'light', 'level'], zoom: 1,
  steps: ['Follow the arrow.', 'Shoes mean step closer or back.', 'Shoot when the picture gets a green edge.'], flash: 'avoid', flashTip: 'Flash only reaches a few steps. A lamp or a window looks better.',
  coach: { target: 'none', pitch: 'any', light: 'scene' } }), any: true,
  scenes: { one: { target: 'face', size: [.08, .6], place: 'either', pitch: 'any', light: 'face' }, many: PEOPLE } };
export const STYLES = [
  S('selfie', 'Selfie', 'people', {
    blurb: 'You, or you and your friends, with the front camera.', facing: 'user',
    shots: { face: 'selfie', group: 'selfie-group' }, principles: ['light', 'headroom', 'negative-space'], zoom: 1,
    why: 'The light comes from the front, so the face is brighter than everything behind it. The eyes look into the lens, and the camera is far enough away to keep the face in its natural shape.',
    steps: ['Turn until the window, lamp or open sky is in front of you.', 'Stretch your arm. Close to the lens, noses look bigger.', 'Hold the phone a little above your eyes.', 'Look at the lens, not at yourself on the screen.', 'Turn on Auto, so you don\'t shake the phone by tapping.'],
    mistakes: ['Standing with a bright window behind you.', 'Holding the phone too close or below your chin.', 'Friends at the edge of the picture, where the lens stretches them.'],
    flash: 'avoid', flashTip: 'There is no flash on this side. Turn toward a lamp or a bright screen.',
    coach: { target: 'face', size: [.2, .5], place: 'either', look: false, eyeLine: .36, pitch: 'any', light: 'face' }, scenes: { many: { ...PEOPLE, size: [.1, .42] } } }),
  S('portrait', 'Portrait', 'people', {
    ofMe: true, blurb: 'One person, chest up, with the eyes doing the work.',
    shots: { bust: 'portrait', thirds: 'portrait-thirds', centre: 'portrait-centre', frame: 'portrait-frame', spiral: 'portrait-spiral' }, principles: ['headroom', 'thirds', 'light', 'negative-space'], zoom: 2,
    why: 'The eyes sit about a third of the way down, and there is more space on the side the person faces. Stepping back and zooming to 2x keeps the face looking natural.',
    steps: ['Turn them toward a window or open shade, so the light falls on their face.', 'Stand about two big steps away and use 2x zoom.', 'Hold the phone at their eye level or slightly above.', 'Put their eyes on the upper line and leave a small gap above the head.', 'Tap to shoot, then take two more. Blinks happen.'],
    mistakes: ['Standing too close with the 1x lens, which makes noses look bigger.', 'A bright window behind them, which turns the face dark.', 'A pole or branch that seems to grow out of the head.'],
    flash: 'avoid', flashTip: 'Flash up close flattens faces. Move them nearer to a window or lamp first.',
    coach: { target: 'face', size: [.18, .42], place: 'thirds', eyeLine: 1 / 3, pitch: 'level', light: 'face' } }),
  S('full-body', 'Full body', 'people', {
    ofMe: true, blurb: 'Head to toe, for outfits and standing poses.',
    shots: { fullbody: 'full-body', centre: 'full-body-centre', thirds: 'full-body-thirds' }, principles: ['level', 'negative-space', 'symmetry'], zoom: 1,
    why: 'Head and feet are both inside the frame with a little floor below the shoes. The phone is at waist height, so legs keep their real length.',
    steps: ['Stand about four big steps back.', 'Lower the phone to their waist and point it straight ahead.', 'Leave a gap above the head and under the shoes.', 'Pick a plain background.', 'Ask them to put their weight on one leg.'],
    mistakes: ['Cutting off the feet, or cropping at the ankles or knees.', 'Shooting down from eye level, which shortens legs.', 'Tilting the phone, which stretches the body near the edges.'],
    flash: 'avoid', flashTip: 'Flash barely reaches four steps away. Find brighter light.',
    coach: { target: 'person', size: [.62, .86], place: 'centre', inside: true, pitch: 'level', light: 'scene' } }),
  S('landmark', 'Me and the view', 'people', {
    ofMe: true, blurb: 'A person and a famous place, both easy to see.',
    shots: { beside: 'landmark', layers: 'landmark-layers', phi: 'landmark-phi', frame: 'landmark-frame' }, principles: ['thirds', 'layers', 'level'], zoom: 1,
    why: 'The people sit close to the camera and to one side, and the bridge fills the space behind them. You can see both clearly.',
    steps: ['Frame the landmark first, with its top inside the picture.', 'Bring the person close to you, from the waist up. Don\'t send them to stand by the landmark.', 'Put them on the left or right line, not in front of the landmark.', 'Check the sun is on their face, not behind them.', 'Keep the horizon level.'],
    mistakes: ['A tiny person standing next to a huge building.', 'The person covering the landmark.', 'Cutting off the top of the landmark.'],
    flash: 'helps', flashTip: 'If the sky is bright behind them, flash can lift a dark face from two steps away.',
    coach: { target: 'person', size: [.4, .82], place: 'side', pitch: 'level', light: 'face' } }),
  S('group', 'Group', 'people', {
    ofMe: true, blurb: 'Everyone in, everyone visible.',
    shots: { group: 'group', thirds: 'group-thirds', centre: 'group-centre' }, principles: ['symmetry', 'light', 'level'], zoom: 1,
    why: 'Faces stay away from the edges, where phone lenses stretch them, and heads are at different heights so the group feels relaxed.',
    steps: ['Step back until there is space on both sides.', 'Put taller people in the middle or at the back.', 'Ask everyone to lean in, with shoulders overlapping.', 'Stand in even shade so nobody squints.', 'Count down out loud and take at least five.'],
    mistakes: ['Faces right at the edge of the frame.', 'Half the group in sun and half in shade.', 'Taking only one, so someone always blinks.'],
    flash: 'avoid', flashTip: 'Flash lights the front row and leaves the back row dark.',
    coach: { target: 'people', size: [.08, .3], place: 'centre', inside: true, pitch: 'level', light: 'face' } }),
  S('landscape', 'Landscape', 'places', {
    blurb: 'Wide views with depth, not just a far-away line.',
    shots: { horizon: 'landscape', layers: 'landscape-layers', leading: 'landscape-leading', symmetry: 'landscape-symmetry', spiral: 'landscape-spiral', phi: 'landscape-phi' }, principles: ['level', 'foreground', 'layers', 'thirds'], zoom: 1,
    why: 'The horizon is level and sits on a third line, not across the middle. Something in front gives your eye a place to start.',
    steps: ['Find something for the front: a rock, flowers or a path.', 'Crouch so it fills the lower third.', 'Put the horizon on the upper line if the ground is interesting, or on the lower line if the sky is.', 'Keep the level line straight.', 'Go near sunrise or sunset if you can.'],
    mistakes: ['A tilted horizon.', 'Nothing in front, so the picture feels flat.', 'Zooming in with your fingers. Walk closer instead.'],
    flash: 'avoid', flashTip: 'Flash only reaches a few steps, so it can\'t light a view.',
    coach: { target: 'none', pitch: 'level', light: 'scene', strictLevel: true } }),
  S('closeup', 'Close-up nature', 'places', {
    blurb: 'A flower, leaf or insect, filling the frame.',
    shots: { loupe: 'closeup', thirds: 'closeup-thirds', phi: 'closeup-phi' }, principles: ['fill-frame', 'light', 'negative-space'], zoom: 2,
    why: 'One subject fills most of the frame, seen from its own height, against a simple background far behind it.',
    steps: ['Get down to the same height as your subject.', 'Move closer until it fills about half the frame, and stop when it goes blurry.', 'Move sideways until the background is plain.', 'Shade it with your body if the sun is harsh.', 'Wait for the wind to stop, then shoot.'],
    mistakes: ['Shooting straight down from standing height.', 'Getting so close that the phone can\'t focus.', 'A busy background right behind it.'],
    flash: 'avoid', flashTip: 'Flash makes petals and leaves shiny. Soft daylight is better.',
    coach: { target: 'object', size: [.4, .85], place: 'either', pitch: 'any', light: 'scene', top: .45 } }),
  S('architecture', 'Buildings', 'places', {
    blurb: 'Straight lines, symmetry and strong shapes.',
    shots: { symmetry: 'architecture', leading: 'architecture-leading', spiral: 'architecture-spiral', thirds: 'architecture-thirds' }, principles: ['symmetry', 'leading-lines', 'framing'], zoom: 1,
    why: 'The camera is exactly in the middle and points straight ahead, so both halves match and the walls stay straight.',
    steps: ['Stand on the centre line of the building.', 'Point the phone straight ahead. Step back instead of pointing up.', 'Match the left and right edges.', 'Wait for people to clear, or keep one person for scale.', 'Try again when the sun comes from the side.'],
    mistakes: ['Tilting up, so the building seems to fall backward.', 'Being almost centred. Go exactly to the middle or clearly off it.', 'Cutting off the roof.'],
    flash: 'avoid', flashTip: 'Flash can\'t reach a building.',
    coach: { target: 'none', pitch: 'level', light: 'scene', strictLevel: true } }),
  S('street', 'Street and city', 'places', {
    blurb: 'Everyday life, led by lines and light.',
    shots: { passers: 'street', leading: 'street-leading', frame: 'framing' }, principles: ['leading-lines', 'diagonals', 'framing', 'silhouette'], zoom: 1,
    why: 'Two people share a moment in front of a plain wall. They sit near the side lines, and nothing behind them competes. In busier places, kerbs and rails can point the eye to them.',
    steps: ['Look for lines first: a road, a fence, a row of lights.', 'Stand where the lines point into the picture.', 'Wait for someone to walk into the open space.', 'Shoot when they reach a line crossing.', 'Be polite: if someone minds, delete it.'],
    mistakes: ['Lots going on, but no main subject.', 'Lines that lead out of the picture.', 'Shooting the instant you arrive, without waiting for a moment.'],
    flash: 'avoid', flashTip: 'Flash surprises strangers and flattens the light.',
    coach: { target: 'none', pitch: 'level', light: 'scene', top: .47 } }),
  S('food', 'Food', 'food', {
    blurb: 'Plates that look as good as they taste.',
    shots: { plate: 'food', layers: 'food-layers', thirds: 'food-thirds', triangle: 'food-triangle' }, principles: ['light', 'fill-frame', 'negative-space'], zoom: 1,
    why: 'Window light comes from the side, so the food has shape. The angle suits the dish: overhead for flat plates, lower for tall ones.',
    steps: ['Sit by a window and turn off the ceiling light if you can.', 'Flat food like pizza or bowls: hold the phone flat above it. Burgers and cakes: shoot from the side.', 'Fill most of the frame with the plate.', 'Clear away napkins, phones and receipts.', 'Shoot in the first minute, while it looks fresh.'],
    mistakes: ['Yellow ceiling light mixed with daylight.', 'Your own shadow over the plate.', 'An in-between angle that shows neither the top nor the side.'],
    flash: 'avoid', flashTip: 'Flash makes food look greasy. Move toward a window.',
    coach: { target: 'object', things: 'food', size: [.45, .92], place: 'centre', pitch: 'any', light: 'scene' } }),
  S('table', 'The whole table', 'food', {
    blurb: 'Every plate at once, seen from straight above.',
    shots: { plates: 'table', thirds: 'table-thirds', triangle: 'table-triangle' }, principles: ['fill-frame', 'light', 'diagonals'], zoom: 1,
    why: 'From straight above, plates become simple circles and the table becomes the background. Plates that run over the edge make it feel like there is more of everything.',
    steps: ['Stand up, and hold the phone flat above the middle of the table.', 'Move plates closer together than feels normal.', 'Let one or two plates run over the edge.', 'Leave in a hand, a glass or a fork, so it looks like a real meal.', 'Lean aside if your shadow falls on the food.'],
    mistakes: ['Holding the phone at a slant, so the plates look like ovals.', 'Big empty gaps between plates.', 'Your own shadow in the middle.'],
    flash: 'avoid', flashTip: 'Flash puts one white spot in the middle of the table. Ask for a seat by a window or under a lamp.',
    coach: { target: 'none', pitch: 'down', light: 'scene' } }),
  S('drinks', 'Drinks', 'food', {
    blurb: 'Glasses that glow, with light coming through.',
    shots: { glass: 'drinks', thirds: 'drinks-thirds' }, principles: ['light', 'negative-space', 'fill-frame'], zoom: 2,
    why: 'The glass stands against a plain dark background, so its color and the ice are the brightest things in the picture.',
    steps: ['Put the glass so a lamp or window is beside or behind it.', 'Get down to the height of the glass.', 'Move until the background is plain and dark.', 'Take it quickly, while the ice and foam still look fresh.'],
    mistakes: ['Shooting from above, so you only see the rim.', 'Bottles, phones and receipts behind the glass.', 'Your own reflection in the glass.'],
    flash: 'avoid', flashTip: 'Flash bounces off glass as a white spot. Turn the glass toward a lamp.',
    coach: { target: 'object', things: 'drink', size: [.35, .85], place: 'either', pitch: 'any', light: 'drama', top: .45 } }),
  S('dinner', 'Dinner with friends', 'food', {
    blurb: 'The people around the table, not just the plates.',
    shots: { dining: 'dinner', thirds: 'dinner-thirds', centre: 'dinner-centre' }, principles: ['light', 'layers', 'symmetry'], zoom: 1,
    why: 'People are busy with each other, not posing. The table in front leads your eye to them.',
    steps: ['Stand at the end of the table, so you see everyone\'s face.', 'Keep a little of the table in the front.', 'Ask them to lean in, or to raise their glasses.', 'Use the lamp above the table, not flash.', 'Take a few while they laugh. Those are the good ones.'],
    mistakes: ['Shooting across the table, so half of them have their backs to you.', 'Flash, which turns the room black and the faces white.', 'Waiting until the plates are empty and messy.'],
    flash: 'avoid', flashTip: 'Flash lights the nearest person and leaves the rest dark. Move closer to the lamp.',
    coach: { target: 'people', size: [.07, .32], place: 'centre', inside: true, pitch: 'any', light: 'scene', top: .47 } }),
  S('cooking', 'Cooking', 'food', {
    blurb: 'Hands, steam and ingredients, halfway through.',
    shots: { hands: 'cooking', centre: 'cooking-centre' }, principles: ['light', 'fill-frame', 'layers'], zoom: 1,
    why: 'Hands doing something tell a story that a finished plate can\'t. Your eye goes to where the hands meet the food.',
    steps: ['Wait for a moment with movement: pouring, stirring, cutting.', 'Get close, so hands and food fill the picture.', 'Stand on the window side, so the light falls across the food.', 'Wipe the steam off the lens.', 'Take several. Hands blur easily.'],
    mistakes: ['The whole messy kitchen in the background.', 'Faces cut in half. Show the hands, or show the whole person.', 'Holding the phone over hot oil or steam.'],
    flash: 'avoid', flashTip: 'Flash makes steam look like fog. Turn on the light above the counter.',
    coach: { target: 'none', pitch: 'any', light: 'scene' } }),
  S('product', 'Product', 'things', {
    blurb: 'Clean pictures of something you made or want to sell.',
    shots: { item: 'product', thirds: 'product-thirds', symmetry: 'product-symmetry' }, principles: ['negative-space', 'fill-frame', 'light'], zoom: 2,
    why: 'One object, one plain background and soft light from the side. Nothing competes with it.',
    steps: ['Put it on plain paper or a clean table near a window.', 'Wipe it. Phones show every fingerprint.', 'Step back and use 2x zoom so its shape stays true.', 'Hold the phone level with the object.', 'Take the front, one angle and one close detail.'],
    mistakes: ['Clutter in the background.', 'Flash reflections on shiny parts.', 'Too close with the 1x lens, which bends straight edges.'],
    flash: 'avoid', flashTip: 'Flash leaves a white glare spot. White paper opposite the window fills shadows instead.',
    coach: { target: 'object', size: [.45, .8], place: 'centre', inside: true, pitch: 'level', light: 'scene' } }),
  S('pet', 'Pets', 'things', {
    blurb: 'Down at their level, eyes sharp.',
    shots: { ears: 'pet-portrait', thirds: 'pet-thirds', centre: 'pet-centre', frame: 'pet-frame' }, principles: ['fill-frame', 'headroom', 'light'], zoom: 2,
    why: 'The camera is at the pet\'s eye height, so you meet them face to face and don\'t look down on them.',
    steps: ['Sit or lie on the floor.', 'Put a treat or toy right next to the camera.', 'Leave space on the side they are looking toward.', 'Take lots quickly. Pets don\'t pose.', 'Use window light.'],
    mistakes: ['Shooting from standing height.', 'Flash, which makes eyes glow and can scare them.', 'Calling their name so often that they stop caring.'],
    flash: 'avoid', flashTip: 'Flash makes pets\' eyes glow and can frighten them.',
    coach: { target: 'pet', size: [.35, .85], place: 'either', pitch: 'level', light: 'scene' } }),
  S('night', 'Night', 'places', {
    blurb: 'City lights and dark skies, held steady.',
    shots: { leading: 'night', thirds: 'night-thirds', symmetry: 'night-symmetry' }, principles: ['light', 'silhouette', 'leading-lines'], zoom: 1,
    why: 'The lights are the subject and the dark areas are simple shapes around them. The phone was held completely still.',
    steps: ['Find a light source to build the photo around.', 'Lean on a wall or rest the phone on something.', 'Use the 3-second timer so your tap doesn\'t shake it.', 'Stay on 1x, which has the best lens for the dark.', 'For very dark scenes, use Night mode in your phone\'s own camera and import the photo here.'],
    mistakes: ['Zooming in, which adds noise.', 'Shooting while walking.', 'Flash at a far-away view. It only lights the dust.'],
    flash: 'close-only', flashTip: 'Flash only helps for a person within two steps. It can\'t light a street or a skyline.',
    coach: { target: 'none', pitch: 'level', light: 'night', top: .28, steady: true } }),
  S('drama', 'Light and shadow', 'places', {
    blurb: 'One strong light on your subject, and quiet dark around it.',
    shots: { triangle: 'drama-triangle', thirds: 'drama-thirds', centre: 'drama-centre', frame: 'drama-frame' }, principles: ['light', 'silhouette', 'framing', 'negative-space'], zoom: 1,
    why: 'Your eye goes to the brightest part first, so light can point at the subject better than any line. The dark parts stay simple but still show a little detail.',
    steps: ['Find one strong light: a window, a doorway, a street lamp or sun through trees.', 'Turn off or move away from other lights, so the rest goes dark.', 'Put your subject in the light, with the dark part behind them.', 'Tap the subject, then slide your finger down until the bright part shows detail again.', 'Afterwards, open Light and color and try the Light beam look.'],
    mistakes: ['Light everywhere, so nothing stands out.', 'Bright parts that turn plain white. Slide the brightness down.', 'Shadows so black that the whole picture looks empty.'],
    flash: 'avoid', flashTip: 'Flash fills the shadows and flattens the picture.',
    coach: { target: 'none', pitch: 'any', light: 'drama', top: .34 } }),
];
export const styleById = id => id === 'any' ? ANY : STYLES.find(s => s.id === id);
