// Little pixel-art extras outside the Neighborhood board: a rat family and a pile of empty Voodoo Rangers.
// Drawn from hand-made grids (one character per pixel) so they sit with the pixel ghosts.
import * as THREE from '../vendor/three.module.js?v=20261212a';

const PAL = {
  k: '#2a1f26', // outline
  g: '#8d8696', // fur
  d: '#6c6576', // fur shade
  l: '#c4bccb', // belly
  p: '#ef9fae', // ears, nose, paws, tail
  e: '#111018', // eye
  w: '#ffffff', // eye shine / skull
  r: '#e2384f', // mum's bow
  G: '#2fa44a', // bottle glass
  H: '#7fe28e', // glass highlight
  D: '#1d6e31', // glass shade
  y: '#f6c33a', // label and cap
  o: '#c98b12', // label shade
  B: '#a9c4dc', // portrait backdrop
  h: '#141218', // hair
  s: '#f2c9a2', // skin
  S: '#d9a27a', // skin shade
  m: '#9a4848', // mouth
  u: '#2c2c34', // suit
  U: '#454552', // suit seam
  F: '#d9a63c', // frame
  f: '#8f6420', // frame shade
};

// Facing right. The tail curls off the back.
const RAT = [
  '..............kk..........',
  '.............kppk.........',
  '.......kkkkkkkppk.........',
  '.....kkgggggggkkkk........',
  '....kgggggggggggggk.......',
  '...kggggggggggggwegk......',
  '...kgggggggggggggeggkk....',
  '..kgglllllllggggggggggpk..',
  '..kgllllllllllgggggggkk...',
  '.kdgllllllllllggggkkk.....',
  'pkddgggggggggggdkk........',
  'p.kkdkkkkkkkdkkk..........',
  'p..kpk.....kpk............',
  '.pp.......................',
];
const RAT_MUM = RAT.map((row, i) => [
  '..........kk..kk..........',
  '..........krkkrkpk........',
  '.......kkkkkrrkppk........'][i] ?? row);
const RAT_BABY = [
  '.........kk.....',
  '....kkkkkppk....',
  '...kgggggkk.....',
  '..kgggggggwek...',
  '..kgllllgggggpk.',
  '.kdgllllggggkk..',
  'pkdgggggggk.....',
  'p.kkkkdkkkk.....',
  'p..kpk..kpk.....',
  '.p..............',
];

// The framed portrait propped up behind the rats (a pixel caricature, just for fun).
const PORTRAIT_INNER = [
  'BBBBBBBBBBBBBBBBBBBB',
  'BBBBBkkkkkkkkkkBBBBB',
  'BBBBkhhhhhhhhhhkBBBB',
  'BBBBkhhhhhhhhhhkBBBB',
  'BBBBkhhhhhhhhhhkBBBB',
  'BBBkSShhhhhhhhSSkBBB',
  'BBBkSSShhhhhhSSSkBBB',
  'BBBksssssssssssskBBB',
  'BBkssseesssseessskBB',
  'BBksssssssssssssskBB',
  'BBkSsssssSSsssssSkBB',
  'BBkSssssssssssssSkBB',
  'BBkSsssmmmmmmsssSkBB',
  'BBBkSssssssssssSkBBB',
  'BBBBkSSssssssSSkBBBB',
  'BBBBBkkSSSSSSkkBBBBB',
  'BBBkkkuuSSSSuukkkBBB',
  'BBkuuuuuUUUUuuuuukBB',
  'BkuuuuuuuUUuuuuuuukB',
  'kuuuuuuuuyuuuuuuuuuk',
  'kuuuuuuuuUuuuuuuuuuk',
  'kuuuuuuuuyuuuuuuuuuk',
  'kuuuuuuuuUuuuuuuuuuk',
  'kuuuuuuuuuuuuuuuuuuk',
];
const PORTRAIT = ['k'.repeat(26), 'k' + 'F'.repeat(24) + 'k', 'kF' + 'f'.repeat(22) + 'Fk',
  ...PORTRAIT_INNER.map(r => 'kFf' + r + 'fFk'), 'kF' + 'f'.repeat(22) + 'Fk', 'k' + 'F'.repeat(24) + 'k', 'k'.repeat(26)];

const BOTTLE = [
  '...kkkk...',
  '...kyyk...',
  '...kkkk...',
  '...kGHk...',
  '...kGHk...',
  '...kGHk...',
  '..kGGGHk..',
  '.kGGGGGHk.',
  'kDGGGGGGHk',
  'kDGGGGGGHk',
  'kyyyyyyyyk',
  'kyowwwwoyk',
  'kywkwwkwyk',
  'kywwwwwwyk',
  'kyowkwkoyk',
  'kyyyyyyyyk',
  'kDGGGGGGHk',
  'kDGGGGGGHk',
  'kDGGGGGGHk',
  'kDGGGGGGHk',
  '.kkkkkkkk.',
];

function pixelTexture(grid, { flip = false, turn = 0 } = {}) {
  const h = grid.length, w = Math.max(...grid.map(r => r.length));
  const c = document.createElement('canvas');
  const turned = turn % 2 !== 0;
  c.width = turned ? h : w; c.height = turned ? w : h;
  const x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2); x.rotate(turn * Math.PI / 2); if (flip) x.scale(-1, 1); x.translate(-w / 2, -h / 2);
  grid.forEach((row, j) => [...row].forEach((ch, i) => { if (PAL[ch]) { x.fillStyle = PAL[ch]; x.fillRect(i, j, 1, 1); } }));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  return { t, w: c.width, h: c.height };
}

// px: world units per grid pixel. Sprites stand on the ground (y), billboarded like the ghosts.
function stand(group, art, x, y, z, px) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: art.t, alphaTest: .5, fog: true }));
  s.center.set(.5, 0);
  s.scale.set(art.w * px, art.h * px, 1);
  s.position.set(x, y, z);
  group.add(s);
  return s;
}

// Spots on the ground just past the board's far edge: that edge is in view of the Arcade camera and of Follow
// whenever Peanut is near the top of the maze.
export const EGG_SPOTS = { rats: [-6.5, -17.6], bottles: [7.5, -17.4] };

export function addNeighborhoodEggs(group, ground) {
  const [rx, rz] = EGG_SPOTS.rats, [bx, bz] = EGG_SPOTS.bottles;
  stand(group, pixelTexture(PORTRAIT), rx + .1, ground, rz + .4, .072); // board side of the family
  stand(group, pixelTexture(RAT), rx - 1.3, ground, rz, .095);
  stand(group, pixelTexture(RAT_MUM, { flip: true }), rx + 1.4, ground, rz - .2, .088);
  stand(group, pixelTexture(RAT_BABY), rx + .1, ground, rz + .6, .08);
  // Empties: a couple still standing, most knocked over.
  const up = pixelTexture(BOTTLE), left = pixelTexture(BOTTLE, { turn: 1 }), right = pixelTexture(BOTTLE, { turn: 3 });
  [[up, -1.4, 0], [left, -.3, .5], [right, .9, -.2], [up, 1.8, .35], [left, 2.6, .9], [right, .2, 1.2], [left, -1.9, 1.1]]
    .forEach(([art, dx, dz]) => stand(group, art, bx + dx * 1.15, ground, bz + dz, .09));
  return [rx, rz, bx, bz];
}

export const _grids = { RAT, RAT_MUM, RAT_BABY, BOTTLE, PORTRAIT, PAL };
