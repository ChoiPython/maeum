import * as THREE from 'three';
import { settings } from '../../../shared/runtime.js';
import { disposeObjectResources } from './blender-models.js';

const jointNames = ['ShoulderL', 'ShoulderR', 'ElbowL', 'ElbowR', 'HipL', 'HipR', 'KneeL', 'KneeR'] as const;
type Joint = typeof jointNames[number];
type Rig = Record<Joint, THREE.Object3D>;

function material(color: string) {
  return new THREE.MeshStandardMaterial({ color, roughness: .9 });
}

function fallbackVisitor(color: string) {
  const model = new THREE.Group();
  const coat = material(color), skin = material('#e3c3a1'), boots = material('#6a655a');
  function sphere(parent: THREE.Object3D, mat: THREE.Material, y: number, xScale: number, yScale: number, zScale: number) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), mat);
    mesh.scale.set(xScale, yScale, zScale); mesh.position.y = y; parent.add(mesh);
  }
  function joint(parent: THREE.Object3D, name: Joint, x: number, y: number) {
    const hinge = new THREE.Group(); hinge.name = 'Visitor' + name;
    hinge.position.set(x, y, 0); parent.add(hinge); return hinge;
  }
  sphere(model, coat, .70, .29, .36, .20);
  sphere(model, skin, 1.20, .23, .25, .22);
  for (const side of ['L', 'R'] as const) {
    const sign = side === 'L' ? 1 : -1;
    const shoulder = joint(model, `Shoulder${side}`, sign * .27, .91);
    sphere(shoulder, coat, -.10, .075, .14, .075);
    const elbow = joint(shoulder, `Elbow${side}`, sign * .03, -.19);
    sphere(elbow, skin, -.12, .065, .14, .07);
    const hip = joint(model, `Hip${side}`, sign * .13, .49);
    sphere(hip, boots, -.11, .09, .14, .09);
    const knee = joint(hip, `Knee${side}`, 0, -.20);
    sphere(knee, boots, -.10, .075, .13, .075);
    sphere(knee, boots, -.20, .095, .085, .13);
  }
  return model;
}

function findJoints(model: THREE.Group): Rig | undefined {
  const joints = {} as Rig;
  for (const name of jointNames) {
    const joint = model.getObjectByName('Visitor' + name);
    if (!joint) return;
    joints[name] = joint;
  }
  return joints;
}

/** Only animate the visual child. Network position, first-person camera and ground shadow stay on the root. */
export class GardenVisitor extends THREE.Group {
  private model: THREE.Group;
  private joints: Rig;
  private shadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private coatTint?: THREE.MeshStandardMaterial;
  private hasBlenderModel = false;
  private phase = 0;
  private speed = 0;
  private forward = 1;
  private sideways = 0;

  constructor(private coatColor: string) {
    super();
    this.model = fallbackVisitor(coatColor);
    this.joints = findJoints(this.model)!;
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(.45, 20),
      new THREE.MeshBasicMaterial({ color: '#344e36', opacity: .24, transparent: true }));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = .045;
    this.add(this.model, this.shadow);
  }

  setModel(model: THREE.Group | null) {
    if (!model || this.hasBlenderModel) return;
    const joints = findJoints(model);
    if (!joints) return;
    const tint = (mat: THREE.Material) => {
      if (mat.name !== 'Visitor_Coat' || !(mat instanceof THREE.MeshStandardMaterial)) return mat;
      if (!this.coatTint) { this.coatTint = mat.clone(); this.coatTint.color.set(this.coatColor); }
      return this.coatTint;
    };
    model.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = false;
      object.material = Array.isArray(object.material) ? object.material.map(tint) : tint(object.material);
    });
    this.remove(this.model); disposeObjectResources(this.model);
    this.model = model; this.joints = joints; this.hasBlenderModel = true;
    this.add(model);
  }

  animateStep(delta: number, dx: number, dz: number, reducedMotion: boolean) {
    if (delta <= 0) return;
    const { walkSpeedMps, runSpeedMps } = settings.world;
    const distance = Math.hypot(dx, dz);
    const travelled = Math.min(runSpeedMps, distance / delta);
    const blend = 1 - Math.exp(-12 * delta);
    this.speed += (travelled - this.speed) * blend;
    if (distance > .0001) {
      const sin = Math.sin(this.rotation.y), cos = Math.cos(this.rotation.y);
      this.forward += ((dx * sin + dz * cos) / distance - this.forward) * blend;
      this.sideways += ((dx * cos - dz * sin) / distance - this.sideways) * blend;
    }
    const strength = Math.min(this.speed / walkSpeedMps, 1) * (reducedMotion ? .62 : 1);
    const run = THREE.MathUtils.smoothstep(this.speed, walkSpeedMps, runSpeedMps);
    this.phase = (this.phase + delta * Math.PI * 2 * (1.35 + .57 * run) * Math.min(this.speed / walkSpeedMps, 1)) % (Math.PI * 2);
    const swing = Math.sin(this.phase), lift = Math.cos(this.phase);
    for (const side of ['L', 'R'] as const) {
      const sign = side === 'L' ? 1 : -1;
      this.joints[`Hip${side}`].rotation.x = -sign * swing * strength * (.53 + .37 * run) * this.forward;
      this.joints[`Hip${side}`].rotation.z = sign * swing * strength * .37 * this.sideways;
      this.joints[`Knee${side}`].rotation.x = strength * (.08 + (.44 + .67 * run) * Math.max(0, sign * lift));
      this.joints[`Shoulder${side}`].rotation.x = sign * swing * strength * (.42 + .36 * run) * this.forward;
      this.joints[`Elbow${side}`].rotation.x = -strength * (.24 + .72 * run + .12 * sign * swing);
    }
    this.model.rotation.x = reducedMotion ? 0 : strength * (.025 + .11 * run) * this.forward;
    this.model.rotation.z = reducedMotion ? 0 : .026 * swing * strength;
    this.model.position.y = reducedMotion ? 0 : strength * (.022 + .036 * run) * Math.abs(lift);
  }

  dispose() {
    if (this.hasBlenderModel) this.coatTint?.dispose();
    else disposeObjectResources(this.model);
    this.shadow.geometry.dispose(); this.shadow.material.dispose();
    this.clear();
  }
}
