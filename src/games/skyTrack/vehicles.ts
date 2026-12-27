import * as THREE from 'three';
import { VehiclePBRTextures } from './textures';

export type VehicleType = 'car' | 'bike';

export interface VehicleRig {
  root: THREE.Group;
  body: THREE.Group;
  wheels: THREE.Object3D[];
  frontSteerPivots: THREE.Object3D[];
  flames: THREE.Mesh[];
  groundOffsetY: number;
  halfWidth: number;
  halfLength: number;
}

function enableShadows(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

/**
 * Builds a hyper-detailed alloy wheel with grooved rain tire, forged rim barrel,
 * 5 split-Y spokes, drilled steel brake disc, and painted 6-piston caliper.
 */
function buildHyperWheel(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  alloyMat: THREE.Material,
  discMat: THREE.Material,
  caliperMat: THREE.Material,
  nutMat: THREE.Material,
  isLeft: boolean
): THREE.Group {
  const wheel = new THREE.Group();

  // Outer rubber tire with chevron rain-groove normal map
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  wheel.add(tire);

  // Inner forged dark metallic barrel
  const barrelGeo = new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, width + 0.012, 20);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(
    barrelGeo,
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.85 })
  );
  wheel.add(barrel);

  // Outer polished lip ring
  const lipGeo = new THREE.TorusGeometry(radius * 0.72, width * 0.08, 10, 24);
  lipGeo.rotateY(Math.PI / 2);
  const lipOut = new THREE.Mesh(lipGeo, alloyMat);
  lipOut.position.x = (isLeft ? -1 : 1) * (width * 0.45);
  wheel.add(lipOut);

  // Cross-drilled & slotted steel brake rotor inside wheel
  const discGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width * 0.14, 22);
  discGeo.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.x = (isLeft ? -1 : 1) * (width * 0.12);
  wheel.add(disc);

  // 5 Split-Y forged spokes
  const spokeGeo = new THREE.BoxGeometry(0.032, radius * 0.68, 0.042);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    for (const spread of [-0.14, 0.14]) {
      const spoke = new THREE.Mesh(spokeGeo, alloyMat);
      const rMid = radius * 0.38;
      spoke.position.set(
        (isLeft ? -1 : 1) * (width * 0.38),
        Math.sin(a + spread) * rMid,
        Math.cos(a + spread) * rMid
      );
      spoke.rotation.x = -(a + spread) + Math.PI / 2;
      wheel.add(spoke);
    }
  }

  // Center-lock racing nut
  const hubGeo = new THREE.CylinderGeometry(radius * 0.14, radius * 0.16, width + 0.055, 8);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, nutMat);
  wheel.add(hub);

  // Subtle caliper accent inside rim
  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.28, radius * 0.34, radius * 0.2),
    caliperMat
  );
  caliper.position.set((isLeft ? -1 : 1) * (width * 0.16), radius * 0.38, -radius * 0.28);
  wheel.add(caliper);

  return wheel;
}

/**
 * Dual-layer additive nitro afterburner plume (hot white core + electric cyan sheath).
 */
function buildLayeredNitroFlame(scale = 1): THREE.Mesh {
  const outerGeo = new THREE.ConeGeometry(0.14 * scale, 1.15 * scale, 10);
  outerGeo.rotateX(Math.PI / 2);
  outerGeo.translate(0, 0, 0.54 * scale);
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flame = new THREE.Mesh(outerGeo, outerMat);

  const innerGeo = new THREE.ConeGeometry(0.068 * scale, 0.65 * scale, 8);
  innerGeo.rotateX(Math.PI / 2);
  innerGeo.translate(0, 0, 0.3 * scale);
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0xfefce8,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  flame.add(new THREE.Mesh(innerGeo, innerMat));
  flame.visible = false;
  return flame;
}

/**
 * Builds a HYPER-REAL GT Supercar using extruded sculpted curves, clearcoat automotive paint,
 * woven carbon fiber aero, honeycomb grilles, drilled brake discs & burnt titanium exhausts.
 * Forward direction is -Z.
 */
export function buildSportsCar(pbr: VehiclePBRTextures): VehicleRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Hyper-real metallic candy-red clearcoat paint catching real sky/sun reflections!
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: 0xd91f26,
    roughness: 0.18,
    metalness: 0.72,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    normalMap: pbr.paintFlakeNormal,
    normalScale: new THREE.Vector2(0.12, 0.12),
    envMapIntensity: 1.55,
  });

  const pearlStripeMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.16,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.35,
  });

  // Woven 2x2 twill carbon fiber
  const carbonMat = new THREE.MeshPhysicalMaterial({
    map: pbr.carbonAlbedo,
    normalMap: pbr.carbonNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: pbr.carbonRoughness,
    roughness: 0.42,
    metalness: 0.35,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.15,
  });

  // Tinted hyper-gloss wraparound glass
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    roughness: 0.04,
    metalness: 0.88,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.9,
    envMapIntensity: 1.85,
  });

  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.14,
    metalness: 0.94,
    envMapIntensity: 1.4,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    roughness: 0.18,
    metalness: 0.95,
    envMapIntensity: 1.5,
  });

  const discMat = new THREE.MeshStandardMaterial({
    map: pbr.brakeDiscAlbedo,
    normalMap: pbr.brakeDiscNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.28,
    metalness: 0.88,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    map: pbr.tireAlbedo,
    normalMap: pbr.tireNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.88,
    metalness: 0.04,
  });

  const grilleMat = new THREE.MeshStandardMaterial({
    map: pbr.grilleAlbedo,
    normalMap: pbr.grilleNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.62,
    metalness: 0.55,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.22,
    metalness: 0.55,
  });

  const nutMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.22,
    metalness: 0.82,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfffbeb,
    emissiveIntensity: 2.6,
    roughness: 0.08,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff2a2a,
    emissive: 0xff1616,
    emissiveIntensity: 2.8,
    roughness: 0.1,
  });

  // Sculpted side-profile supercar silhouette via beveled ExtrudeGeometry!
  const sideProfile = new THREE.Shape();
  sideProfile.moveTo(-2.05, 0.28); // Front lip bottom
  sideProfile.lineTo(-2.08, 0.48); // Front nose vertical
  sideProfile.quadraticCurveTo(-1.82, 0.72, -1.18, 0.78); // Swept low hood
  sideProfile.lineTo(-0.52, 1.14); // Steep windshield rake
  sideProfile.quadraticCurveTo(0.08, 1.24, 0.78, 1.1); // Fastback roofline
  sideProfile.lineTo(1.78, 0.86); // Rear deck taper
  sideProfile.lineTo(1.98, 0.72); // Rear tail edge
  sideProfile.lineTo(1.92, 0.3); // Rear bumper bottom
  sideProfile.closePath();

  const mainBodyGeo = new THREE.ExtrudeGeometry(sideProfile, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.08,
    bevelSegments: 4,
    curveSegments: 14,
  });
  // Orient so X=-profile goes along -Z (forward)
  mainBodyGeo.rotateY(Math.PI / 2);
  mainBodyGeo.translate(-0.78, 0, -0.02);
  const mainBody = new THREE.Mesh(mainBodyGeo, paintMat);
  body.add(mainBody);

  // Dual sculpted racing stripes hugging the hood & roof
  const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 1.05), pearlStripeMat);
  hoodStripe.position.set(0, 0.82, 1.26);
  hoodStripe.rotation.x = 0.2;
  const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 1.12), pearlStripeMat);
  roofStripe.position.set(0, 1.26, -0.08);
  roofStripe.rotation.x = -0.04;
  body.add(hoodStripe, roofStripe);

  // Sculpted flared front & rear wheel arch haunches
  const haunchGeo = new THREE.BoxGeometry(0.26, 0.42, 0.98);
  for (const sx of [-0.94, 0.94]) {
    const fHaunch = new THREE.Mesh(haunchGeo, paintMat);
    fHaunch.position.set(sx, 0.56, -1.16);
    const rHaunch = new THREE.Mesh(haunchGeo, paintMat);
    rHaunch.position.set(sx, 0.62, 1.14);
    body.add(fHaunch, rHaunch);
  }

  // Deep-set curved tinted cockpit canopy
  const canopyGeo = new THREE.BoxGeometry(1.42, 0.38, 1.48);
  const canopy = new THREE.Mesh(canopyGeo, glassMat);
  canopy.position.set(0, 1.03, 0.02);
  body.add(canopy);

  // Recessed dark windshield frame & subtle interior racing headrests
  const headrestGeo = new THREE.BoxGeometry(0.24, 0.24, 0.14);
  const hMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 });
  const hL = new THREE.Mesh(headrestGeo, hMat);
  hL.position.set(-0.34, 0.98, 0.22);
  const hR = new THREE.Mesh(headrestGeo, hMat);
  hR.position.set(0.34, 0.98, 0.22);
  body.add(hL, hR);

  // Woven Carbon Fiber Front Splitter + Dive-Plane Canards
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.075, 0.54), carbonMat);
  splitter.position.set(0, 0.24, -1.86);
  body.add(splitter);
  const canardGeo = new THREE.BoxGeometry(0.16, 0.04, 0.32);
  for (const sx of [-0.98, 0.98]) {
    const canard = new THREE.Mesh(canardGeo, carbonMat);
    canard.position.set(sx, 0.44, -1.82);
    canard.rotation.z = sx < 0 ? 0.22 : -0.22;
    body.add(canard);
  }

  // Honeycomb Front Air Intake Grille
  const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.24, 0.08), grilleMat);
  frontGrille.position.set(0, 0.42, -2.06);
  body.add(frontGrille);

  // Carbon Side Skirts & Recessed Side Intake Scoops
  const skirtGeo = new THREE.BoxGeometry(0.16, 0.11, 2.26);
  const intakeGeo = new THREE.BoxGeometry(0.08, 0.26, 0.62);
  for (const sx of [-0.95, 0.95]) {
    const sk = new THREE.Mesh(skirtGeo, carbonMat);
    sk.position.set(sx, 0.27, 0);
    const intake = new THREE.Mesh(intakeGeo, grilleMat);
    intake.position.set(sx > 0 ? sx - 0.04 : sx + 0.04, 0.58, 0.42);
    body.add(sk, intake);
  }

  // Carbon Venturi Rear Diffuser with vertical aero strakes
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.22, 0.36), carbonMat);
  diffuser.position.set(0, 0.3, 1.82);
  body.add(diffuser);
  for (const fx of [-0.62, -0.32, 0.32, 0.62]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.34), carbonMat);
    fin.position.set(fx, 0.28, 1.88);
    body.add(fin);
  }

  // Swan-Neck Carbon GT Rear Wing + Painted Endplates
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.065, 0.44), carbonMat);
  wing.position.set(0, 1.24, 1.68);
  wing.rotation.x = 0.14;
  body.add(wing);
  for (const sx of [-0.46, 0.46]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.5, 0.18), carbonMat);
    strut.position.set(sx, 1.0, 1.62);
    strut.rotation.x = -0.18;
    body.add(strut);
  }
  for (const sx of [-0.99, 0.99]) {
    const endp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 0.52), paintMat);
    endp.position.set(sx, 1.21, 1.68);
    body.add(endp);
  }

  // Aerodynamic Wing Mirrors
  for (const sx of [-0.88, 0.88]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.08), carbonMat);
    stalk.position.set(sx, 0.88, -0.58);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.16), paintMat);
    cap.position.set(sx + (sx > 0 ? 0.08 : -0.08), 0.92, -0.56);
    body.add(stalk, cap);
  }

  // Aggressive Razor LED Headlight Blades
  for (const sx of [-0.58, 0.58]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.12), headlightMat);
    hl.position.set(sx, 0.58, -1.99);
    hl.rotation.y = sx > 0 ? -0.22 : 0.22;
    body.add(hl);
  }

  // Full-Width 3D LED Tail-Light Bar + Rear Honeycomb Vents
  const rearVent = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.26, 0.08), grilleMat);
  rearVent.position.set(0, 0.62, 1.93);
  body.add(rearVent);
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.085, 0.09), taillightMat);
  tailBar.position.set(0, 0.72, 1.94);
  body.add(tailBar);

  // Quad Heat-Tinted Titanium Exhausts + Layered Nitro Flames
  const exGeo = new THREE.CylinderGeometry(0.072, 0.078, 0.24, 14);
  exGeo.rotateX(Math.PI / 2);
  const flames: THREE.Mesh[] = [];
  for (const exX of [-0.46, -0.26, 0.26, 0.46]) {
    const tip = new THREE.Mesh(exGeo, titaniumMat);
    tip.position.set(exX, 0.34, 1.96);
    body.add(tip);
    if (Math.abs(exX) > 0.3) {
      const flame = buildLayeredNitroFlame(1.0);
      flame.position.set(exX, 0.34, 2.02);
      body.add(flame);
      flames.push(flame);
    }
  }

  // 4 Hyper-Detailed Wheels (wider rear slicks!)
  const wheelDefs: Array<[number, number, number, number, number, boolean]> = [
    [-0.98, 0.37, -1.16, 0.37, 0.28, true],
    [0.98, 0.37, -1.16, 0.37, 0.28, true],
    [-1.0, 0.39, 1.14, 0.39, 0.36, false],
    [1.0, 0.39, 1.14, 0.39, 0.36, false],
  ];
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  for (const [wx, wy, wz, wr, ww, isFront] of wheelDefs) {
    const wheel = buildHyperWheel(wr, ww, tireMat, alloyMat, discMat, caliperMat, nutMat, wx < 0);
    if (isFront) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, wy, wz);
      pivot.add(wheel);
      root.add(pivot);
      frontSteerPivots.push(pivot);
    } else {
      wheel.position.set(wx, wy, wz);
      root.add(wheel);
    }
    wheels.push(wheel);
  }

  enableShadows(root);
  for (const f of flames) f.traverse((c) => { c.castShadow = false; });

  return {
    root,
    body,
    wheels,
    frontSteerPivots,
    flames,
    groundOffsetY: 0,
    halfWidth: 1.0,
    halfLength: 1.98,
  };
}

/**
 * Builds a HYPER-REAL MotoGP-inspired Stunt Superbike with sculpted aerodynamic fairing,
 * carbon wings, gold inverted forks, trellis frame, drilled brake discs, burnt titanium exhaust,
 * and an articulated rider in perforated leather suit with mirrored sky-reflecting helmet visor!
 * Forward direction is -Z.
 */
export function buildStuntBike(pbr: VehiclePBRTextures): VehicleRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const fairingMat = new THREE.MeshPhysicalMaterial({
    color: 0x0284c7,
    roughness: 0.16,
    metalness: 0.72,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    normalMap: pbr.paintFlakeNormal,
    normalScale: new THREE.Vector2(0.12, 0.12),
    envMapIntensity: 1.6,
  });

  const neonAccentMat = new THREE.MeshPhysicalMaterial({
    color: 0xfacc15,
    roughness: 0.18,
    metalness: 0.35,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
  });

  const carbonMat = new THREE.MeshPhysicalMaterial({
    map: pbr.carbonAlbedo,
    normalMap: pbr.carbonNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: pbr.carbonRoughness,
    roughness: 0.42,
    metalness: 0.35,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.15,
  });

  const goldForkMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.16,
    metalness: 0.94,
    envMapIntensity: 1.5,
  });

  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.15,
    metalness: 0.92,
    envMapIntensity: 1.4,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.42,
    metalness: 0.8,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    roughness: 0.18,
    metalness: 0.94,
    envMapIntensity: 1.5,
  });

  const discMat = new THREE.MeshStandardMaterial({
    map: pbr.brakeDiscAlbedo,
    normalMap: pbr.brakeDiscNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.28,
    metalness: 0.88,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    map: pbr.tireAlbedo,
    normalMap: pbr.tireNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.88,
    metalness: 0.04,
  });

  const leatherMat = new THREE.MeshStandardMaterial({
    map: pbr.leatherAlbedo,
    normalMap: pbr.leatherNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.62,
    metalness: 0.12,
  });

  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.1,
    metalness: 0.45,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.75,
  });

  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x0ea5e9,
    roughness: 0.03,
    metalness: 0.96,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.0,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfffbeb,
    emissiveIntensity: 2.8,
    roughness: 0.08,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff2a2a,
    emissive: 0xff1e1e,
    emissiveIntensity: 2.8,
    roughness: 0.1,
  });

  // Sculpted aerodynamic superbike profile via beveled ExtrudeGeometry
  const bikeProfile = new THREE.Shape();
  bikeProfile.moveTo(-0.88, 0.56); // Nose cone tip
  bikeProfile.quadraticCurveTo(-0.62, 1.12, -0.18, 1.18); // Tall fairing & bubble nose
  bikeProfile.quadraticCurveTo(0.18, 1.12, 0.42, 0.92); // Tank drop into seat
  bikeProfile.lineTo(1.24, 1.12); // Aggressive raised MotoGP tail cowl
  bikeProfile.lineTo(1.28, 0.96);
  bikeProfile.lineTo(0.64, 0.72);
  bikeProfile.lineTo(0.28, 0.34); // Lower belly pan
  bikeProfile.lineTo(-0.62, 0.34);
  bikeProfile.closePath();

  const fairingGeo = new THREE.ExtrudeGeometry(bikeProfile, {
    depth: 0.36,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 12,
  });
  fairingGeo.rotateY(Math.PI / 2);
  fairingGeo.translate(-0.18, 0, 0);
  const fairingMesh = new THREE.Mesh(fairingGeo, fairingMat);
  body.add(fairingMesh);

  // MotoGP Carbon Fiber Aerodynamic Side Winglets
  for (const sx of [-0.32, 0.32]) {
    const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.28), carbonMat);
    winglet.position.set(sx, 0.86, -0.78);
    winglet.rotation.z = sx > 0 ? -0.18 : 0.18;
    winglet.rotation.x = 0.15;
    body.add(winglet);
  }

  // Iridescent double-bubble windscreen
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.46), visorMat);
  screen.position.set(0, 1.24, -0.66);
  screen.rotation.x = -0.58;
  body.add(screen);

  // Racing yellow tank stripe & carbon knee grips
  const tankStripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.68), neonAccentMat);
  tankStripe.position.set(0, 1.16, -0.14);
  body.add(tankStripe);
  for (const sx of [-0.25, 0.25]) {
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.42), carbonMat);
    grip.position.set(sx, 0.94, 0.04);
    body.add(grip);
  }

  // Brushed aluminum trellis frame rails & rear braced swingarm
  for (const sx of [-0.22, 0.22]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.88), alloyMat);
    rail.position.set(sx, 0.72, 0.18);
    rail.rotation.x = -0.14;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.94), alloyMat);
    arm.position.set(sx, 0.44, 0.64);
    body.add(rail, arm);
  }

  // Upside-Down Gold Anodized Front Forks + Carbon Fender
  const forkGeo = new THREE.CylinderGeometry(0.042, 0.036, 0.9, 12);
  for (const sx of [-0.17, 0.17]) {
    const fork = new THREE.Mesh(forkGeo, goldForkMat);
    fork.position.set(sx, 0.76, -0.84);
    fork.rotation.x = -0.36;
    body.add(fork);
  }
  const fFender = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.56), carbonMat);
  fFender.position.set(0, 0.82, -1.04);
  fFender.rotation.x = 0.22;
  body.add(fFender);

  // Clip-on handlebars + glowing TFT cockpit dash
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.82, 10), frameMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 1.18, -0.54);
  const dash = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.1, 0.04),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.4 })
  );
  dash.position.set(0, 1.22, -0.62);
  dash.rotation.x = -0.4;
  body.add(bar, dash);

  // Dual LED projector headlights + razor tail LED
  for (const sx of [-0.12, 0.12]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.08), headlightMat);
    hl.position.set(sx, 0.88, -0.98);
    body.add(hl);
  }
  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.09), taillightMat);
  tl.position.set(0, 1.08, 1.26);
  body.add(tl);

  // Burnt Titanium MotoGP Exhaust + Carbon Heat Shield + Layered Nitro Flame
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.78, 14), titaniumMat);
  exhaust.rotation.x = Math.PI / 2 + 0.2;
  exhaust.position.set(0.28, 0.62, 0.82);
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.42), carbonMat);
  shield.position.set(0.32, 0.62, 0.62);
  shield.rotation.x = 0.2;
  const flame = buildLayeredNitroFlame(1.15);
  flame.position.set(0.28, 0.69, 1.18);
  body.add(exhaust, shield, flame);

  // Articulated Hyper-Detailed Rider (perforated leather suit + speed hump + glossy helmet)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.66, 0.34), leatherMat);
  torso.position.set(0, 1.42, 0.14);
  torso.rotation.x = 0.74;
  const hump = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.2), fairingMat);
  hump.position.set(0, 1.56, 0.28);
  hump.rotation.x = 0.74;
  const riderStripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.56, 0.36), neonAccentMat);
  riderStripe.position.set(0, 1.44, 0.15);
  riderStripe.rotation.x = 0.74;
  body.add(torso, hump, riderStripe);

  // Arms gripping clip-on handlebars
  const armGeo = new THREE.CylinderGeometry(0.075, 0.062, 0.56, 10);
  for (const sx of [-0.28, 0.28]) {
    const arm = new THREE.Mesh(armGeo, leatherMat);
    arm.position.set(sx, 1.32, -0.26);
    arm.rotation.x = 1.05;
    arm.rotation.z = sx > 0 ? 0.22 : -0.22;
    body.add(arm);
  }

  // Legs hugging fuel tank + racing knee sliders
  const legGeo = new THREE.BoxGeometry(0.16, 0.48, 0.22);
  for (const sx of [-0.28, 0.28]) {
    const leg = new THREE.Mesh(legGeo, leatherMat);
    leg.position.set(sx, 0.94, 0.18);
    leg.rotation.x = -0.38;
    const knee = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.14), neonAccentMat);
    knee.position.set(sx + (sx > 0 ? 0.08 : -0.08), 0.92, 0.0);
    body.add(leg, knee);
  }

  // Glossy Aero Racing Helmet + Mirrored Sun-Reflecting Visor
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.225, 20, 16), helmetMat);
  helmet.scale.set(0.96, 0.98, 1.12);
  helmet.position.set(0, 1.7, -0.18);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.15, 0.18), visorMat);
  visor.position.set(0, 1.7, -0.36);
  const hSpoiler = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.22), carbonMat);
  hSpoiler.position.set(0, 1.76, 0.06);
  hSpoiler.rotation.x = -0.25;
  body.add(helmet, visor, hSpoiler);

  // Thick Hyper-Detailed Sportbike Wheels with drilled brake discs & gold calipers
  const fWheel = buildHyperWheel(0.41, 0.22, tireMat, alloyMat, discMat, goldForkMat, alloyMat, true);
  const fPivot = new THREE.Group();
  fPivot.position.set(0, 0.41, -1.04);
  fPivot.add(fWheel);
  body.add(fPivot);

  const rWheel = buildHyperWheel(0.43, 0.3, tireMat, alloyMat, discMat, goldForkMat, alloyMat, false);
  rWheel.position.set(0, 0.43, 0.98);
  body.add(rWheel);

  enableShadows(root);
  flame.traverse((c) => { c.castShadow = false; });

  return {
    root,
    body,
    wheels: [fWheel, rWheel],
    frontSteerPivots: [fPivot],
    flames: [flame],
    groundOffsetY: 0,
    halfWidth: 0.56,
    halfLength: 1.5,
  };
}
