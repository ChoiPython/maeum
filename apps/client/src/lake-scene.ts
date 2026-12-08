import * as THREE from 'three';
import { settings } from '../../../shared/runtime.js';
import type { LakeSceneApi } from '../../../shared/contracts.js';
import { LakeActivity } from './lake-activity.js';
import { disposeObjectResources } from './blender-models.js';

const waterLevel = .075;
const radius = 5.6;
const tau = Math.PI * 2;

function waterSurface() {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      deep: { value: new THREE.Color('#367778') },
      inlet: { value: new THREE.Color('#599999') },
      shore: { value: new THREE.Color('#b4cba5') },
      reflection: { value: new THREE.Color('#f8d998') },
    },
    vertexShader: `
      varying vec2 water;
      void main() {
        water = vec2(position.x, -position.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 water;
      uniform float time;
      uniform vec3 deep, inlet, shore, reflection;
      void main() {
        vec2 p = water;
        float r = length(p);
        float wind = sin(p.x * 2.8 + p.y * 1.7 - time * .42)
          + .6 * sin(p.x * 5.1 - p.y * 3.7 + time * .58);
        float current = sin(p.y * 2.1 + sin(p.x * .85) + wind * .24);
        vec3 color = mix(deep, inlet, .48 + .26 * current);
        color = mix(color, shore, smoothstep(3.45, 5.68, r + .075 * wind) * .85);
        float glint = smoothstep(.78, 1., sin(p.y * 24. + wind * 2. + time * .68));
        float breaks = smoothstep(.25, .91, sin(p.x * 3.2 + p.y * 2.3 + wind));
        float path = exp(-.22 * pow(p.x - 1.55 + p.y * .28, 2.));
        color = mix(color, reflection, path * glint * breaks * .59);
        float lip = smoothstep(.81, 1., sin(r * 34. + wind * .55 - time * .5));
        color += vec3(.073,.078,.060) * lip * smoothstep(4.6, 5.53, r);
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const water = new THREE.Mesh(new THREE.CircleGeometry(radius, 96), material);
  water.rotation.x = -Math.PI / 2;
  water.position.y = waterLevel;
  return water;
}

function fallbackLeaf() {
  const blade = new THREE.Shape();
  blade.moveTo(0, -.53);
  blade.bezierCurveTo(-.40, -.22, -.27, .24, 0, .53);
  blade.bezierCurveTo(.24, .27, .36, -.27, 0, -.53);
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(blade, 20), new THREE.MeshStandardMaterial({
    color: '#e7a749', side: THREE.DoubleSide, roughness: .72, transparent: true,
  }));
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

export class LakeScene implements LakeSceneApi {
  readonly root = new THREE.Group();
  readonly camera = new THREE.PerspectiveCamera(43, 1, .08, 155);
  private water = waterSurface();
  private leaf = new THREE.Group();
  private blade: THREE.Object3D = fallbackLeaf();
  private leafMaterials: THREE.Material[] = [];
  private rings: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = [];
  private pointer = new THREE.Vector2();
  private ray = new THREE.Raycaster();
  private motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private clock = new LakeActivity();
  private complete: (() => void) | null = null;
  private time = 0;
  private focused = false;
  private placed = true;
  private origin = new THREE.Vector3(-.72, 0, .68);
  private path = new THREE.CatmullRomCurve3([
    this.origin, new THREE.Vector3(-.40,0,.35), new THREE.Vector3(.26,0,-.36),
    new THREE.Vector3(.78,0,-1.55), new THREE.Vector3(.58,0,-2.93),
  ]);

  constructor() {
    const center = settings.world.zones.find(zone => zone.id === 'lake')!.center;
    this.root.name = '비움의 호수'; this.root.position.set(center.x, 0, center.z);
    this.root.add(this.water, this.leaf);
    this.leaf.add(this.blade);
    this.leafMaterials.push((this.blade as THREE.Mesh<THREE.ShapeGeometry, THREE.MeshStandardMaterial>).material);
    this.addVeins(); this.addBanks();
    const ringGeometry = new THREE.RingGeometry(.97, 1, 96);
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({
        color: '#fff0c8', side: THREE.DoubleSide, transparent: true, depthWrite: false, opacity: 0,
      }));
      ring.rotation.x = -Math.PI / 2; ring.visible = false;
      this.rings.push(ring); this.root.add(ring);
    }
    this.setFocused(false);
  }

  private addVeins() {
    // These side veins follow the curved Blender leaf and stay legible at water level.
    const vertices: number[] = [];
    for (const side of [-1,1]) for (let i = 0; i < 6; i++) {
      const z = -.35 + i * .127, t = (z + .475) / .95;
      const width = Math.sin(t * Math.PI) * .185;
      const y = .046 + .035 * Math.sin(t * Math.PI);
      vertices.push(0,y-.018,z, side * width,y+.006,z+.087, 0,y-.018,z+.014);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    const mat = new THREE.MeshBasicMaterial({color:'#f6d887',side:THREE.DoubleSide,transparent:true});
    this.leafMaterials.push(mat); this.leaf.add(new THREE.Mesh(geo,mat));
  }

  setLeafModel(model: THREE.Group) {
    this.leaf.remove(this.blade);
    this.leafMaterials = this.leafMaterials.filter(m => m !== (this.blade as THREE.Mesh).material);
    disposeObjectResources(this.blade);
    model.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = child.receiveShadow = false;
      const tint = (material: THREE.Material) => {
        const copy = material.clone();
        if (copy instanceof THREE.MeshStandardMaterial) {
          copy.color.set(material.name.toLowerCase().includes('yellow') ? '#ffda79' : '#e5a444');
          copy.roughness = .7;
        }
        copy.transparent = true; this.leafMaterials.push(copy); return copy;
      };
      child.material = Array.isArray(child.material) ? child.material.map(tint) : tint(child.material);
    });
    this.blade = model; this.leaf.add(model);
  }

  private addBanks() {
    // Seedless, fixed placement keeps the shore identical after every restart.
    const blades: number[] = [], colors: number[] = [];
    const base = new THREE.Color('#395e4a'), tip = new THREE.Color('#95aa62');
    const cattails: THREE.Vector3[] = [];
    for (let i = 0; i < 21; i++) {
      const a = (.16 + i / 21) * tau, r = 5.12 + .18 * Math.cos(i * 3.7);
      const x = r * Math.cos(a), z = r * Math.sin(a);
      for (let j = 0; j < 15; j++) {
        const b = j * 2.4 + i, offset = .07 + .22 * (j % 5) / 4;
        const px = x + offset * Math.cos(b), pz = z + offset * Math.sin(b);
        const h = .34 + .41 * (1 + Math.sin(i * 6.3 + j * 9.7)) / 2;
        const dx = .035 * Math.cos(b), dz = .035 * Math.sin(b);
        blades.push(px-dz,.06,pz+dx, px+dz,.06,pz-dx, px+.22*Math.cos(b),h,pz+.22*Math.sin(b));
        colors.push(base.r,base.g,base.b, base.r,base.g,base.b, tip.r,tip.g,tip.b);
      }
      if (i % 3 === 0) cattails.push(new THREE.Vector3(x, .75 + .13*Math.sin(i), z), new THREE.Vector3(x+.12,.63,z-.14));
    }
    const grass = new THREE.BufferGeometry();
    grass.setAttribute('position',new THREE.Float32BufferAttribute(blades,3));
    grass.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    this.root.add(new THREE.Mesh(grass,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide})));
    const stalks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.012,.018,1,5),new THREE.MeshStandardMaterial({color:'#627b4d'}),cattails.length);
    const heads = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.036,.15,3,7),new THREE.MeshStandardMaterial({color:'#98683f'}),cattails.length);
    const part = new THREE.Object3D();
    cattails.forEach((v,i) => {
      part.position.set(v.x,v.y/2,v.z); part.scale.set(1,v.y,1); part.updateMatrix(); stalks.setMatrixAt(i,part.matrix);
      part.position.copy(v); part.scale.setScalar(1); part.updateMatrix(); heads.setMatrixAt(i,part.matrix);
    });
    this.root.add(stalks,heads);
    const pad = new THREE.Shape();
    pad.moveTo(0,0); pad.lineTo(.38,0); pad.absarc(0,0,.38,0,tau-.51,false); pad.lineTo(0,0);
    const pads = new THREE.InstancedMesh(new THREE.ShapeGeometry(pad,24), new THREE.MeshStandardMaterial({color:'#88a764',side:THREE.DoubleSide}),24);
    const petals = new THREE.InstancedMesh(new THREE.SphereGeometry(1,8,6), new THREE.MeshStandardMaterial({color:'#ffe8d5',emissive:'#834f53',emissiveIntensity:.12}),32);
    let petalIndex = 0;
    for (let i = 0; i < pads.count; i++) {
      const a = (i % 4) * Math.PI / 2 + .59 + .14 * Math.sin(i * 4);
      const r = 3.45 + .91 * (1 + Math.sin(i * 9.25)) / 2;
      const x = Math.sin(a)*r, z = Math.cos(a)*r;
      part.rotation.order = 'YXZ'; part.rotation.set(-Math.PI/2,i*2.4,0);
      part.position.set(x,.102 + .002 * (i % 6),z); part.scale.setScalar(.61 + .24 * (1 + Math.sin(i*8)));
      part.updateMatrix(); pads.setMatrixAt(i,part.matrix);
      if (i < 4) for (let j = 0; j < 8; j++) {
        const angle = j * tau / 8;
        part.position.set(x + .09*Math.sin(angle),.155,z+.09*Math.cos(angle));
        part.rotation.set(-.37,angle,0); part.scale.set(.063,.035,.14);
        part.updateMatrix(); petals.setMatrixAt(petalIndex++,part.matrix);
      }
    }
    this.root.add(pads,petals);
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    const distance = aspect < .8 ? 1.18 : 1;
    this.camera.position.copy(this.root.position).add(new THREE.Vector3(.35,4.65*distance,5.5*distance));
    this.camera.lookAt(this.root.position.x, .03, this.root.position.z + 1.24);
    this.camera.updateProjectionMatrix();
  }

  setFocused(focused: boolean) {
    this.focused = focused;
    this.leaf.visible = focused && this.placed;
    if (!focused) this.cancelRelease();
  }

  showLeaf(placed: boolean) { this.placed = placed; this.leaf.visible = this.focused && placed; }

  hitLeaf(clientX: number, clientY: number, bounds: DOMRect) {
    if (!this.focused || !this.leaf.visible || bounds.width <= 0 || bounds.height <= 0) return false;
    this.pointer.set((clientX - bounds.left) / bounds.width * 2 - 1, 1 - (clientY - bounds.top) / bounds.height * 2);
    this.ray.setFromCamera(this.pointer,this.camera);
    return this.ray.intersectObject(this.leaf,true).length > 0;
  }

  playRelease(onComplete: () => void) {
    if (!this.focused || !this.placed || !this.clock.start(performance.now())) return false;
    this.complete = onComplete; return true;
  }
  pause() { this.clock.pause(performance.now()); }
  resume() { this.clock.resume(performance.now()); }
  cancelRelease() { this.clock.reset(); this.complete = null; this.rings.forEach(r => { r.visible = false; }); }

  update(now: number, delta: number) {
    const reduced = this.motion.matches;
    if (!reduced) this.time += delta;
    this.water.material.uniforms.time.value = this.time;
    if (!this.focused) return;
    this.clock.advance(now);
    const p = this.clock.progress;
    const travel = THREE.MathUtils.smoothstep(p, .13, .97);
    this.path.getPoint(travel,this.leaf.position);
    const hover = 1 - THREE.MathUtils.smoothstep(p, 0, .13);
    this.leaf.position.y = .109 + hover * (reduced ? .06 : .44);
    this.leaf.scale.setScalar(1.56 - .35 * travel);
    this.leaf.rotation.order = 'YXZ';
    this.leaf.rotation.set(.06*hover, -.78 + .9*travel + (reduced ? 0 : .085*Math.sin(tau*p)), -.16*hover);
    const opacity = 1 - THREE.MathUtils.smoothstep(p, .76, 1);
    this.leafMaterials.forEach(mat => { mat.opacity = opacity; });
    this.rings.forEach((ring,i) => {
      const age = (p - (.12 + .16 * i)) / .40;
      ring.visible = this.clock.phase === 'drifting' && age > 0 && age < 1;
      if (!ring.visible) return;
      const start = THREE.MathUtils.smoothstep(.12+.16*i,.13,.97);
      this.path.getPoint(start,ring.position); ring.position.y = .097;
      ring.scale.setScalar(.14 + (reduced ? .28 : 1.02 * age));
      ring.material.opacity = .72 * Math.sin(age*Math.PI);
    });
    if (this.clock.phase === 'arrived' && this.complete) {
      const notify = this.complete; this.complete = null; this.showLeaf(false); notify();
    }
  }

  dispose() { this.cancelRelease(); }
}
