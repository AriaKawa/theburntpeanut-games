// Four transparent pages, one camera-facing rectangle per active fighter.
// Page order and the common foot anchor are defined in tools/pack-paper.mjs.
import * as THREE from 'three';

const pages = {};
const ids = ['peanut','hutch','ninja','tpain'];
const version = new URL(import.meta.url).search;
const cols = 8, rows = 7;
const pivot = 174 / 192;
const cycle = Math.PI * 2;
const opposite = {left:'right',right:'left',up:'down',down:'up'};
const up = new THREE.Vector3();
const toLens = new THREE.Vector3();
export const paperHeight = 1.24;

export async function loadPaper() {
  const loader = new THREE.TextureLoader();
  await Promise.all(ids.map(async id => {
    const url = new URL('../assets/'+id+'-paper.webp'+version, import.meta.url);
    const map = await loader.loadAsync(url.href);
    map.colorSpace = THREE.SRGBColorSpace;
    map.name = id+' cutouts';
    pages[id] = map;
  }));
}

// These are the original arcade walk, look, place and celebration sequences,
// remapped to the compact page. Lateral poses are printed once, then flipped.
function frame(dir, state, time, reduced, celebrate, alive) {
  if (celebrate) return 39;
  if (alive && state.plant > 0) return [36,37,38,37,36][Math.min(4,Math.floor((.34-state.plant)*5/.34))];
  const lateral = dir==='left' || dir==='right';
  if (alive && state.still < .12 && !reduced) {
    const stride = Math.floor(state.walk % cycle / cycle * 12);
    return (dir==='up' ? 24 : lateral ? 12 : 0) + stride;
  }
  const tick = reduced || !alive ? 0 : Math.floor(time*2) % 4;
  const idle = tick < 3 ? tick : 4-tick;
  if (dir==='up') return 49+idle;
  if (lateral) return 46+idle;
  return 40+(reduced || !alive ? 0 : Math.floor(time*3)%6);
}

export class PaperFighter extends THREE.Mesh {
  constructor() {
    const geometry = new THREE.PlaneGeometry().translate(0,pivot-.5,0);
    super(geometry, new THREE.MeshBasicMaterial({
      map: pages.peanut, fog: false, transparent: true, alphaTest: .24,
      depthWrite: true, side: THREE.FrontSide
    }));
    // Keep the ink sharp during play and still filter distant figures.
    this.material.onBeforeCompile = shader => {
      const map = THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )',
        'texture2D( map, vMapUv, -.82 )');
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',map);
    };
    this.name = 'Paper fighter';
    this.castShadow = true;
    this.material.shadowSide = THREE.DoubleSide;
    this.lastFrame = -1;
    this.renderOrder = 2;
  }
  setFrame(index, flip) {
    const key = index*2 + Number(flip);
    if (key===this.lastFrame) return;
    this.lastFrame = key;
    const uv = this.geometry.attributes.uv;
    const x = index % cols, y = Math.floor(index / cols);
    const u0 = (x+Number(flip))/cols, u1 = (x+Number(!flip))/cols;
    const v0 = 1-y/rows, v1 = 1-(y+1)/rows;
    uv.setXY(0,u0,v0); uv.setXY(1,u1,v0);
    uv.setXY(2,u0,v1); uv.setXY(3,u1,v1);
    uv.needsUpdate = true;
  }
  show(camera, entity, state, x, z, time, dt, reduced, celebrate, opacity) {
    const {character,alive} = entity;
    // A rigid sheet pivots through its edge when reversing. Swap the print
    // halfway, and limit the edge-on angle so the player never disappears.
    const duration = .15;
    if (state.facing !== entity.dir) {
      state.turn = state.facing === opposite[entity.dir] ? duration : 0;
      state.facing = entity.dir;
    }
    state.turn = reduced || !alive ? 0 : Math.max(0,state.turn-dt);
    const opening = state.turn <= duration/2;
    const dir = opening ? entity.dir : opposite[entity.dir];
    const arc = Math.sin(Math.PI*state.turn/duration);
    this.visible = true;
    this.material.map = pages[character];
    this.material.opacity = opacity;
    this.material.color.setScalar(state.hit>0 && !reduced ? 1+state.hit*2 : 1.12);
    this.setFrame(frame(dir,state,time,reduced,celebrate,alive), dir==='left');
    // Move the print slightly toward the lens, keeping the same projected size
    // and pivot. This clears the lip of adjacent tiles on steep camera angles.
    this.position.set(x,.08,z);
    this.position.addScaledVector(up.setFromMatrixColumn(camera.matrixWorld,1),state.perch);
    const lift = 1.15 / this.position.distanceTo(camera.position);
    this.position.lerp(camera.position, lift);
    this.scale.setScalar((1-lift)*paperHeight*192/146);
    this.quaternion.copy(camera.quaternion);
    if (state.turn>0) {
      // Perspective also changes the viewing angle at the sides of the
      // viewport. Measure it locally before deciding how far to turn.
      toLens.copy(this.position).applyMatrix4(camera.matrixWorldInverse);
      const yaw = Math.atan2(-toLens.x,-toLens.z);
      const sign = (opening ? 1 : -1)*(entity.dir==='left' ? 1 : -1);
      this.rotateY((yaw+sign*1.35)*arc);
      this.material.color.multiplyScalar(1+arc*.36);
    }
  }
}
