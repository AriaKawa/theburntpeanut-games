// A small GPU stage composites all moving paper pieces in one ordered draw.
// Each player gets one cell. The match camera samples that cell on a flat card.
import * as THREE from 'three';
import { pieces } from './parts.js?v=20261214-cutouts';

const columns = 3, rows = 2, span = 512, base = 64;
const maxParts = 32 * columns * rows;
export const unit = 1.22 / 360;
export const paperHeight = 360*unit;
let stage, page, atlas, batch, geometry, camera;
let count=0, cellX=0, cellY=0, handed=1;
const vertices = new Float32Array(maxParts*12);
const indices = new Uint16Array(maxParts*6);
const coords = new Float32Array(maxParts*8);
const clear = new THREE.Color();

export async function loadPaper() {
  const url = new URL('../assets/art/cutouts.webp',import.meta.url);
  url.search = new URL(import.meta.url).search;
  atlas = await new THREE.TextureLoader().loadAsync(url.href);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.name = 'Cutout layers';
  stage = new THREE.Scene();
  camera = new THREE.Camera();
  page = new THREE.WebGLRenderTarget(320*columns,320*rows,{
    depthBuffer:false, minFilter:THREE.LinearMipmapLinearFilter, generateMipmaps:true
  });
  page.texture.name = 'Assembled cutouts';
  for(let i=0;i<maxParts;i++){
    const n=i*4;
    indices.set([n,n+1,n+2,n,n+2,n+3],6*i);
  }
  geometry = new THREE.BufferGeometry();
  geometry.setIndex(new THREE.BufferAttribute(indices,1));
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices,3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('uv', new THREE.BufferAttribute(coords,2).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.ShaderMaterial({
    uniforms:{ art:{value:atlas} },
    depthTest:false, depthWrite:false, transparent:true,
    side:THREE.DoubleSide, forceSinglePass:true, toneMapped:false,
    vertexShader:`
      varying vec2 tex;
      varying float light;
      void main(){
        tex=uv;
        light=position.z;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D art;
      varying vec2 tex;
      varying float light;
      void main(){
        vec4 c=texture2D(art,tex,-.55);
        gl_FragColor=vec4(c.rgb*light,c.a);
      }`
  });
  batch = new THREE.Mesh(geometry,material);
  batch.frustumCulled = false;
  stage.add(batch);
}

// Artwork is measured from the foot pivot, Y up. A rotation is around
// the pivot of the individual drawing, never the bounds of the whole cast.
export function beginPrint(slot, mirror){
  cellX=(slot%columns)*span+span*.5;
  cellY=Math.floor(slot/columns)*span+base;
  handed=mirror ? -1 : 1;
}
export function place(name,x,y,angle=0,sx=1,sy=1,light=1){
  const [u,v,w,h,px,py]=pieces[name];
  const c=Math.cos(angle),s=Math.sin(angle);
  const ax=c*sx, ay=s*sx, bx=-s*sy, by=c*sy;
  const left=x-ax*px+bx*py, top=y-ay*px+by*py;
  const a0=u/atlas.image.width,a1=(u+w)/atlas.image.width;
  const b0=1-v/atlas.image.height,b1=1-(v+h)/atlas.image.height;
  const j=count*8;
  coords[j]=a0;   coords[j+1]=b0; coords[j+2]=a1; coords[j+3]=b0;
  coords[j+4]=a1; coords[j+5]=b1; coords[j+6]=a0; coords[j+7]=b1;
  for(let n=0;n<4;n++){
    const k=count*12+n*3;
    const dx=n===1||n===2?w:0, dy=n>1?-h:0;
    vertices[k]=(cellX+handed*(left+dx*ax+dy*bx))*(2/(columns*span))-1;
    vertices[k+1]=(cellY+top+dx*ay+dy*by)*(2/(rows*span))-1;
    vertices[k+2]=light;
  }
  count++;
}

export function printCast(renderer){
  if(count>maxParts) throw Error('Cutout batch overflow');
  geometry.setDrawRange(0,count*6);
  geometry.attributes.position.needsUpdate=true;
  geometry.attributes.uv.needsUpdate=true;
  const old=renderer.getRenderTarget();
  const alpha=renderer.getClearAlpha();
  renderer.getClearColor(clear);
  renderer.setClearColor(0x000000,0);
  renderer.setRenderTarget(page);
  renderer.render(stage,camera);
  renderer.setRenderTarget(old);
  renderer.setClearColor(clear,alpha);
  count=0;
}

// Keep the world-space geometry at the player's feet for the shadow pass.
// The display pass advances only depth so a foreground tile cannot cut a
// fighter in half. There is no screen-space drift as the camera moves.
export function depthBias(shader,amount) {
  shader.uniforms.paperBias=amount;
  shader.vertexShader='uniform float paperBias;\n'+shader.vertexShader.replace('#include <project_vertex>',`
    #include <project_vertex>
    vec4 nearer=projectionMatrix*(mvPosition+vec4(0.,0.,paperBias,0.));
    gl_Position.z=nearer.z*gl_Position.w/nearer.w;
  `);
}

// Alpha union of each fully assembled pose. One cut edge wraps the entire
// silhouette, so the shoulders, elbows and wrists have no internal paper seams.
function ink(shader){
  depthBias(shader,{value:1.08});
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
    vec4 paint=texture2D(map,vMapUv,-.48);
    vec2 h=vec2(9./(512.*3.),0.);
    vec2 v=vec2(0.,9./(512.*2.));
    float edge=paint.a;
    edge=max(edge,texture2D(map,vMapUv-h).a);
    edge=max(edge,texture2D(map,vMapUv+h).a);
    edge=max(edge,texture2D(map,vMapUv-v).a);
    edge=max(edge,texture2D(map,vMapUv+v).a);
    edge=max(edge,texture2D(map,vMapUv+(h+v)*.707).a);
    edge=max(edge,texture2D(map,vMapUv+(h-v)*.707).a);
    edge=max(edge,texture2D(map,vMapUv-(h+v)*.707).a);
    edge=max(edge,texture2D(map,vMapUv-(h-v)*.707).a);
    float lip=texture2D(map,vMapUv+v*1.32).a;
    // The intermediate target holds premultiplied linear colour.
    vec3 stock=mix(vec3(.54,.29,.14),vec3(1.12,1.06,.82),smoothstep(.04,.59,edge));
    diffuseColor.rgb *= paint.rgb+stock*(1.-paint.a);
    diffuseColor.a *= smoothstep(.12,.64,max(edge,lip));
  `);
}
const toLens=new THREE.Vector3(),up=new THREE.Vector3();
export const paperTone={garden:0xfff9ef,foundry:0xffeadb,neon:0xebeaff};

export class PaperFighter extends THREE.Mesh {
  constructor(slot){
    const geo=new THREE.PlaneGeometry().translate(0,.5-base/span,0);
    const uv=geo.attributes.uv;
    for(let i=0;i<4;i++) uv.setXY(i,(slot%columns+uv.getX(i))/columns,
      (Math.floor(slot/columns)+uv.getY(i))/rows);
    const material=new THREE.MeshBasicMaterial({
      map:page.texture, fog:false, transparent:true, alphaTest:.21, depthWrite:true
    });
    material.onBeforeCompile=ink;
    material.shadowSide=THREE.DoubleSide;
    super(geo,material);
    this.name='Paper fighter';
    this.castShadow=true;
    this.renderOrder=2;
  }
  face(camera,id,theme,x,z,pose){
    this.visible=true;
    this.userData.character=id;
    this.userData.stride=pose.cycle;
    this.userData.plant=pose.plant;
    this.position.set(x,.045,z);
    this.position.addScaledVector(up.setFromMatrixColumn(camera.matrixWorld,1),unit*pose.lift);
    this.quaternion.copy(camera.quaternion);
    this.scale.setScalar(span*unit);
    if(pose.turnAngle!==0){
      toLens.copy(this.position).applyMatrix4(camera.matrixWorldInverse);
      const yaw=Math.atan2(-toLens.x,-toLens.z);
      this.rotateY(pose.turnAngle+yaw*Math.abs(pose.turnAngle)/1.25);
    }
    this.rotateZ(pose.tilt);
    this.material.opacity=pose.alpha;
    this.material.color.set(paperTone[theme]).multiplyScalar(1.15+pose.flash);
  }
}
