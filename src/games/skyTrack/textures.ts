import * as THREE from 'three';

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2D(x0, y0);
  const b = hash2D(x1, y0);
  const c = hash2D(x0, y1);
  const d = hash2D(x1, y1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function configureTexture(
  tex: THREE.DataTexture,
  repeatX = 1,
  repeatY = 1,
  srgb = false
): THREE.DataTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function heightToNormal(height: Float32Array, size: number, strength = 2.0): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      const len = Math.sqrt(dx * dx + dy * dy + 1);
      const idx = (y * size + x) * 4;
      out[idx] = Math.floor(((-dx / len) * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.floor(((-dy / len) * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.floor(((1 / len) * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  return out;
}

export interface VehiclePBRTextures {
  carbonAlbedo: THREE.DataTexture;
  carbonNormal: THREE.DataTexture;
  carbonRoughness: THREE.DataTexture;
  tireAlbedo: THREE.DataTexture;
  tireNormal: THREE.DataTexture;
  brakeDiscAlbedo: THREE.DataTexture;
  brakeDiscNormal: THREE.DataTexture;
  leatherAlbedo: THREE.DataTexture;
  leatherNormal: THREE.DataTexture;
  grilleAlbedo: THREE.DataTexture;
  grilleNormal: THREE.DataTexture;
  paintFlakeNormal: THREE.DataTexture;
  dispose: () => void;
}

export interface SkyTrackTextures {
  asphaltAlbedo: THREE.DataTexture;
  asphaltNormal: THREE.DataTexture;
  asphaltRoughness: THREE.DataTexture;
  rampChevron: THREE.DataTexture;
  boostPad: THREE.DataTexture;
  concreteBarrier: THREE.DataTexture;
  finishChecker: THREE.DataTexture;
  sunGlow: THREE.DataTexture;
  contactShadow: THREE.DataTexture;
  envMapEquirect: THREE.DataTexture;
  vehiclePBR: VehiclePBRTextures;
  dispose: () => void;
}

/**
 * Generates hyper-detailed procedural PBR textures specifically for the GT Car & Stunt Superbike:
 * 2x2 woven carbon fiber, chevron rain-grooved tires, drilled steel brake discs,
 * perforated racing leather, honeycomb grilles, and metallic paint micro-flake normals.
 */
function createVehiclePBRTextures(): VehiclePBRTextures {
  // 1. 2x2 Twill Carbon Fiber (64x64)
  const cfSize = 64;
  const cfAlb = new Uint8Array(cfSize * cfSize * 4);
  const cfRough = new Uint8Array(cfSize * cfSize * 4);
  const cfH = new Float32Array(cfSize * cfSize);
  for (let y = 0; y < cfSize; y++) {
    for (let x = 0; x < cfSize; x++) {
      const idx = (y * cfSize + x) * 4;
      const tx = Math.floor(x / 4);
      const ty = Math.floor(y / 4);
      const phase = (tx + ty) % 4;
      const isWarp = phase < 2;
      const lx = (x % 4) / 4;
      const ly = (y % 4) / 4;
      const fiberShade = isWarp
        ? Math.sin(ly * Math.PI) * 0.65 + 0.35
        : Math.sin(lx * Math.PI) * 0.55 + 0.25;
      const base = isWarp ? 18 + fiberShade * 34 : 10 + fiberShade * 24;
      cfAlb[idx] = base;
      cfAlb[idx + 1] = base + 2;
      cfAlb[idx + 2] = base + 5;
      cfAlb[idx + 3] = 255;

      const rVal = isWarp ? 68 + (1 - fiberShade) * 55 : 105 + (1 - fiberShade) * 55;
      cfRough[idx] = rVal;
      cfRough[idx + 1] = rVal;
      cfRough[idx + 2] = rVal;
      cfRough[idx + 3] = 255;
      cfH[y * cfSize + x] = fiberShade * (isWarp ? 1.0 : 0.72);
    }
  }
  const carbonAlbedo = configureTexture(new THREE.DataTexture(cfAlb, cfSize, cfSize, THREE.RGBAFormat), 3, 3, true);
  const carbonNormal = configureTexture(new THREE.DataTexture(heightToNormal(cfH, cfSize, 2.8), cfSize, cfSize, THREE.RGBAFormat), 3, 3, false);
  const carbonRoughness = configureTexture(new THREE.DataTexture(cfRough, cfSize, cfSize, THREE.RGBAFormat), 3, 3, false);

  // 2. Sculpted Sport Tire Tread (64x64) with angled rain siping grooves & compound grain
  const tSize = 64;
  const tAlb = new Uint8Array(tSize * tSize * 4);
  const tH = new Float32Array(tSize * tSize);
  for (let y = 0; y < tSize; y++) {
    const v = y / tSize;
    for (let x = 0; x < tSize; x++) {
      const u = x / tSize;
      const idx = (y * tSize + x) * 4;
      const distC = Math.abs(u - 0.5);
      const chevron = ((v * 6 - distC * 3.8) % 1 + 1) % 1;
      const centerGroove = distC < 0.035;
      const diagGroove = distC > 0.08 && distC < 0.42 && chevron < 0.14;
      const isGroove = centerGroove || diagGroove;
      const grit = (hash2D(x * 1.9, y * 1.9) - 0.5) * 10;
      const col = (isGroove ? 14 : 30) + grit;
      tAlb[idx] = Math.max(0, col);
      tAlb[idx + 1] = Math.max(0, col);
      tAlb[idx + 2] = Math.max(0, col + 2);
      tAlb[idx + 3] = 255;
      tH[y * tSize + x] = isGroove ? 0.1 : 0.9 + grit * 0.008;
    }
  }
  const tireAlbedo = configureTexture(new THREE.DataTexture(tAlb, tSize, tSize, THREE.RGBAFormat), 1, 5, true);
  const tireNormal = configureTexture(new THREE.DataTexture(heightToNormal(tH, tSize, 3.2), tSize, tSize, THREE.RGBAFormat), 1, 5, false);

  // 3. Drilled & Slotted Steel Brake Rotor (64x64)
  const dSize = 64;
  const dAlb = new Uint8Array(dSize * dSize * 4);
  const dH = new Float32Array(dSize * dSize);
  for (let y = 0; y < dSize; y++) {
    const dy = (y / (dSize - 1)) * 2 - 1;
    for (let x = 0; x < dSize; x++) {
      const dx = (x / (dSize - 1)) * 2 - 1;
      const idx = (y * dSize + x) * 4;
      const r = Math.sqrt(dx * dx + dy * dy);
      const ang = Math.atan2(dy, dx);
      // Concentric brushed steel rings
      const brushed = Math.sin(r * 95) * 12;
      let val = 175 + brushed;
      let h = 0.85;
      if (r < 0.42) {
        // Dark anodized inner hat
        val = 48;
        h = 0.95;
      } else if (r < 0.92) {
        // Cross-drilled cooling holes
        const sector = ((ang / (Math.PI * 2)) * 12 + 12) % 1;
        const hole1 = Math.hypot(r - 0.56, (sector - 0.5) * 0.35) < 0.05;
        const hole2 = Math.hypot(r - 0.72, (sector - 0.28) * 0.44) < 0.05;
        const hole3 = Math.hypot(r - 0.84, (sector - 0.72) * 0.52) < 0.045;
        if (hole1 || hole2 || hole3) {
          val = 18;
          h = 0.05;
        }
      }
      dAlb[idx] = Math.max(0, Math.min(255, val));
      dAlb[idx + 1] = Math.max(0, Math.min(255, val));
      dAlb[idx + 2] = Math.max(0, Math.min(255, val + 6));
      dAlb[idx + 3] = 255;
      dH[y * dSize + x] = h;
    }
  }
  const brakeDiscAlbedo = configureTexture(new THREE.DataTexture(dAlb, dSize, dSize, THREE.RGBAFormat), 1, 1, true);
  const brakeDiscNormal = configureTexture(new THREE.DataTexture(heightToNormal(dH, dSize, 2.4), dSize, dSize, THREE.RGBAFormat), 1, 1, false);

  // 4. Perforated Racing Suit Leather (64x64)
  const lSize = 64;
  const lAlb = new Uint8Array(lSize * lSize * 4);
  const lH = new Float32Array(lSize * lSize);
  for (let y = 0; y < lSize; y++) {
    for (let x = 0; x < lSize; x++) {
      const idx = (y * lSize + x) * 4;
      const grain = smoothNoise((x / lSize) * 24, (y / lSize) * 24, 24);
      const px = ((x % 6) - 2.5) / 2.5;
      const py = ((y % 6) - 2.5) / 2.5;
      const perf = px * px + py * py < 0.22;
      const base = perf ? 14 : 26 + grain * 18;
      lAlb[idx] = base;
      lAlb[idx + 1] = base + 3;
      lAlb[idx + 2] = base + 8;
      lAlb[idx + 3] = 255;
      lH[y * lSize + x] = perf ? 0.15 : 0.65 + grain * 0.35;
    }
  }
  const leatherAlbedo = configureTexture(new THREE.DataTexture(lAlb, lSize, lSize, THREE.RGBAFormat), 3, 3, true);
  const leatherNormal = configureTexture(new THREE.DataTexture(heightToNormal(lH, lSize, 2.1), lSize, lSize, THREE.RGBAFormat), 3, 3, false);

  // 5. Honeycomb Air Intake Grille (64x64)
  const gSize = 64;
  const gAlb = new Uint8Array(gSize * gSize * 4);
  const gH = new Float32Array(gSize * gSize);
  for (let y = 0; y < gSize; y++) {
    for (let x = 0; x < gSize; x++) {
      const idx = (y * gSize + x) * 4;
      const row = Math.floor(y / 8);
      const ox = (x + (row % 2) * 4) % 8;
      const oy = y % 8;
      const dist = Math.hypot((ox - 3.5) / 3.5, (oy - 3.5) / 3.5);
      const mesh = dist > 0.72;
      const val = mesh ? 52 : 10;
      gAlb[idx] = val;
      gAlb[idx + 1] = val + 2;
      gAlb[idx + 2] = val + 5;
      gAlb[idx + 3] = 255;
      gH[y * gSize + x] = mesh ? 0.92 : 0.08;
    }
  }
  const grilleAlbedo = configureTexture(new THREE.DataTexture(gAlb, gSize, gSize, THREE.RGBAFormat), 4, 2, true);
  const grilleNormal = configureTexture(new THREE.DataTexture(heightToNormal(gH, gSize, 3.0), gSize, gSize, THREE.RGBAFormat), 4, 2, false);

  // 6. Metallic Automotive Paint Micro-Flake Normal Map (64x64)
  const pfSize = 64;
  const pfH = new Float32Array(pfSize * pfSize);
  for (let y = 0; y < pfSize; y++) {
    for (let x = 0; x < pfSize; x++) {
      pfH[y * pfSize + x] = hash2D(x * 3.1, y * 3.1) * 0.6 + 0.2;
    }
  }
  const paintFlakeNormal = configureTexture(
    new THREE.DataTexture(heightToNormal(pfH, pfSize, 0.35), pfSize, pfSize, THREE.RGBAFormat),
    8,
    8,
    false
  );

  return {
    carbonAlbedo,
    carbonNormal,
    carbonRoughness,
    tireAlbedo,
    tireNormal,
    brakeDiscAlbedo,
    brakeDiscNormal,
    leatherAlbedo,
    leatherNormal,
    grilleAlbedo,
    grilleNormal,
    paintFlakeNormal,
    dispose: () => {
      carbonAlbedo.dispose();
      carbonNormal.dispose();
      carbonRoughness.dispose();
      tireAlbedo.dispose();
      tireNormal.dispose();
      brakeDiscAlbedo.dispose();
      brakeDiscNormal.dispose();
      leatherAlbedo.dispose();
      leatherNormal.dispose();
      grilleAlbedo.dispose();
      grilleNormal.dispose();
      paintFlakeNormal.dispose();
    },
  };
}

/**
 * Generates a procedural sunlit sky/sun/cloud/ground equirectangular reflection texture
 * so PMREMGenerator gives car clearcoat, chrome, glass & helmet visor hyper-real reflections!
 */
function createSunlitEnvTexture(): THREE.DataTexture {
  const w = 128;
  const h = 64;
  const data = new Uint8Array(w * h * 4);
  const sunDir = new THREE.Vector3(0.45, 0.55, -0.7).normalize();
  const dir = new THREE.Vector3();

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const phi = v * Math.PI; // 0 = zenith, PI = nadir
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const theta = u * Math.PI * 2;
      dir.set(
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta)
      );

      let r = 0;
      let g = 0;
      let b = 0;
      if (dir.y >= 0) {
        const t = Math.pow(dir.y, 0.65);
        r = 250 * (1 - t) + 28 * t;
        g = 242 * (1 - t) + 128 * t;
        b = 218 * (1 - t) + 235 * t;
        // Bright reflection cloud bands for realistic showroom car streaks
        const cloud = smoothNoise(u * 10, v * 8, 10);
        if (cloud > 0.58 && dir.y < 0.72) {
          const ct = (cloud - 0.58) * 2.2;
          r += (255 - r) * ct * 0.6;
          g += (255 - g) * ct * 0.6;
          b += (255 - b) * ct * 0.6;
        }
      } else {
        // Warm asphalt/horizon bounce below
        const tg = Math.min(1, -dir.y * 2.2);
        r = 225 * (1 - tg) + 68 * tg;
        g = 214 * (1 - tg) + 74 * tg;
        b = 198 * (1 - tg) + 86 * tg;
      }

      // Crisp bright specular sun hotspot for gleaming clearcoat glints
      const sunDot = Math.max(0, dir.dot(sunDir));
      const sunSpec = Math.pow(sunDot, 22) * 140 + Math.pow(sunDot, 160) * 255;
      r = Math.min(255, r + sunSpec);
      g = Math.min(255, g + sunSpec * 0.96);
      b = Math.min(255, b + sunSpec * 0.86);

      const idx = (y * w + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a full suite of procedural PBR DataTextures for Sky Track 3D.
 * Using DataTexture guarantees identical visuals on Android (expo-gl), iOS, and Web.
 */
export function createSkyTrackTextures(): SkyTrackTextures {
  // 1. Asphalt Road PBR (128x128) with red/white racing curbs, lane markings & subtle tire wear
  const aSize = 128;
  const aAlbedo = new Uint8Array(aSize * aSize * 4);
  const aRough = new Uint8Array(aSize * aSize * 4);
  const aHeight = new Float32Array(aSize * aSize);

  for (let y = 0; y < aSize; y++) {
    const v = y / aSize;
    for (let x = 0; x < aSize; x++) {
      const u = x / aSize;
      const idx = (y * aSize + x) * 4;

      const grit = hash2D(x * 1.7, y * 1.7);
      const med = smoothNoise(u * 16, v * 16, 16);
      const fine = smoothNoise(u * 48, v * 48, 48);
      const grain = grit * 0.25 + fine * 0.4 + med * 0.35;

      const laneCenters = [0.22, 0.5, 0.78];
      let tireWear = 0;
      for (const lc of laneCenters) {
        const d1 = Math.abs(u - (lc - 0.045));
        const d2 = Math.abs(u - (lc + 0.045));
        tireWear = Math.max(
          tireWear,
          Math.exp(-d1 * d1 * 1800) * 0.22,
          Math.exp(-d2 * d2 * 1800) * 0.22
        );
      }

      let r = 46 + grain * 26 - tireWear * 18;
      let g = 52 + grain * 27 - tireWear * 18;
      let b = 62 + grain * 30 - tireWear * 16;
      let rough = 212 + (grain - 0.5) * 45 - tireWear * 42;
      let height = grain * 0.7 + (1 - tireWear) * 0.2;

      if (y === 0 || y === 1 || y === 64) {
        r *= 0.72;
        g *= 0.72;
        b *= 0.72;
        height *= 0.3;
        rough = 240;
      }

      if (u < 0.065 || u > 0.935) {
        const stripe = Math.floor(v * 8) % 2 === 0;
        if (stripe) {
          r = 225 + grain * 18;
          g = 46 + grain * 14;
          b = 46 + grain * 14;
        } else {
          r = 238 + grain * 14;
          g = 242 + grain * 12;
          b = 246 + grain * 10;
        }
        rough = 155 + (grain - 0.5) * 30;
        height = 0.85 + grain * 0.15;
      } else if ((u > 0.068 && u < 0.088) || (u > 0.912 && u < 0.932)) {
        r = 240;
        g = 244;
        b = 248;
        rough = 148;
      } else if (
        (Math.abs(u - 0.36) < 0.01 || Math.abs(u - 0.64) < 0.01) &&
        ((v * 4) % 1) < 0.52
      ) {
        r = 248;
        g = 250;
        b = 252;
        rough = 145;
      } else if (Math.abs(u - 0.5) < 0.008 && ((v * 8) % 1) < 0.65) {
        r = 250;
        g = 204;
        b = 21;
        rough = 140;
      }

      aHeight[y * aSize + x] = height;
      aAlbedo[idx] = Math.max(0, Math.min(255, r));
      aAlbedo[idx + 1] = Math.max(0, Math.min(255, g));
      aAlbedo[idx + 2] = Math.max(0, Math.min(255, b));
      aAlbedo[idx + 3] = 255;

      const rv = Math.max(70, Math.min(250, rough));
      aRough[idx] = rv;
      aRough[idx + 1] = rv;
      aRough[idx + 2] = rv;
      aRough[idx + 3] = 255;
    }
  }

  const asphaltAlbedo = configureTexture(
    new THREE.DataTexture(aAlbedo, aSize, aSize, THREE.RGBAFormat),
    1,
    3,
    true
  );
  const asphaltNormal = configureTexture(
    new THREE.DataTexture(heightToNormal(aHeight, aSize, 2.2), aSize, aSize, THREE.RGBAFormat),
    1,
    3,
    false
  );
  const asphaltRoughness = configureTexture(
    new THREE.DataTexture(aRough, aSize, aSize, THREE.RGBAFormat),
    1,
    3,
    false
  );

  // 2. Stunt Ramp Chevron Grip Texture (64x64)
  const rSize = 64;
  const rData = new Uint8Array(rSize * rSize * 4);
  for (let y = 0; y < rSize; y++) {
    const v = y / rSize;
    for (let x = 0; x < rSize; x++) {
      const u = x / rSize;
      const idx = (y * rSize + x) * 4;
      const chevron = (v * 3.5 - Math.abs(u - 0.5) * 2.2 + 4) % 1;
      const grit = (hash2D(x * 2.1, y * 2.1) - 0.5) * 18;
      let r = 28;
      let g = 34;
      let b = 46;
      if (chevron < 0.42) {
        r = 251;
        g = 146;
        b = 60;
      } else if (chevron < 0.52) {
        r = 254;
        g = 240;
        b = 138;
      }
      if (u < 0.08 || u > 0.92) {
        r = 248;
        g = 250;
        b = 252;
      }
      rData[idx] = Math.max(0, Math.min(255, r + grit));
      rData[idx + 1] = Math.max(0, Math.min(255, g + grit));
      rData[idx + 2] = Math.max(0, Math.min(255, b + grit));
      rData[idx + 3] = 255;
    }
  }
  const rampChevron = configureTexture(
    new THREE.DataTexture(rData, rSize, rSize, THREE.RGBAFormat),
    1,
    1,
    true
  );

  // 3. Electric Boost Pad Texture (64x64)
  const bSize = 64;
  const bData = new Uint8Array(bSize * bSize * 4);
  for (let y = 0; y < bSize; y++) {
    const v = y / bSize;
    for (let x = 0; x < bSize; x++) {
      const u = x / bSize;
      const idx = (y * bSize + x) * 4;
      const dist = Math.abs(u - 0.5);
      const chevron = (v * 3 - dist * 2.6 + 4) % 1;
      let r = 6;
      let g = 46;
      let b = 78;
      if (chevron < 0.34) {
        r = 56;
        g = 232;
        b = 255;
      } else if (chevron < 0.48) {
        r = 224;
        g = 252;
        b = 255;
      }
      if (dist > 0.42) {
        r = 14;
        g = 165;
        b = 233;
      }
      bData[idx] = r;
      bData[idx + 1] = g;
      bData[idx + 2] = b;
      bData[idx + 3] = 255;
    }
  }
  const boostPad = configureTexture(
    new THREE.DataTexture(bData, bSize, bSize, THREE.RGBAFormat),
    1,
    1,
    true
  );

  // 4. Hazard Concrete Barrier Texture (64x64)
  const cSize = 64;
  const cData = new Uint8Array(cSize * cSize * 4);
  for (let y = 0; y < cSize; y++) {
    const v = y / cSize;
    for (let x = 0; x < cSize; x++) {
      const u = x / cSize;
      const idx = (y * cSize + x) * 4;
      const n = smoothNoise(u * 12, v * 12, 12) * 24;
      let r = 205 + n;
      let g = 212 + n;
      let b = 220 + n;
      if (v > 0.42 && v < 0.86) {
        const stripe = Math.floor((u + v * 0.9) * 8) % 2 === 0;
        if (stripe) {
          r = 239;
          g = 68;
          b = 68;
        } else {
          r = 250;
          g = 250;
          b = 252;
        }
      }
      cData[idx] = Math.max(0, Math.min(255, r));
      cData[idx + 1] = Math.max(0, Math.min(255, g));
      cData[idx + 2] = Math.max(0, Math.min(255, b));
      cData[idx + 3] = 255;
    }
  }
  const concreteBarrier = configureTexture(
    new THREE.DataTexture(cData, cSize, cSize, THREE.RGBAFormat),
    1,
    1,
    true
  );

  // 5. Checkered Finish Banner Texture (64x32)
  const fW = 64;
  const fH = 32;
  const fData = new Uint8Array(fW * fH * 4);
  for (let y = 0; y < fH; y++) {
    for (let x = 0; x < fW; x++) {
      const idx = (y * fW + x) * 4;
      const white = (Math.floor(x / 8) + Math.floor(y / 8)) % 2 === 0;
      const val = white ? 248 : 22;
      fData[idx] = val;
      fData[idx + 1] = val;
      fData[idx + 2] = white ? 250 : 30;
      fData[idx + 3] = 255;
    }
  }
  const finishChecker = configureTexture(
    new THREE.DataTexture(fData, fW, fH, THREE.RGBAFormat),
    2,
    1,
    true
  );

  // 6. Volumetric Sun Corona Glow Texture (64x64)
  const sSize = 64;
  const sData = new Uint8Array(sSize * sSize * 4);
  for (let y = 0; y < sSize; y++) {
    for (let x = 0; x < sSize; x++) {
      const dx = (x / (sSize - 1)) * 2 - 1;
      const dy = (y / (sSize - 1)) * 2 - 1;
      const d = Math.sqrt(dx * dx + dy * dy);
      const core = Math.exp(-d * d * 18);
      const halo = Math.pow(Math.max(0, 1 - d), 2.4) * 0.65;
      const alpha = Math.max(0, Math.min(1, core + halo));
      const idx = (y * sSize + x) * 4;
      sData[idx] = 255;
      sData[idx + 1] = Math.floor(240 - d * 42);
      sData[idx + 2] = Math.floor(Math.max(115, 228 - d * 125));
      sData[idx + 3] = Math.floor(alpha * 255);
    }
  }
  const sunGlow = new THREE.DataTexture(sData, sSize, sSize, THREE.RGBAFormat);
  sunGlow.magFilter = THREE.LinearFilter;
  sunGlow.minFilter = THREE.LinearFilter;
  sunGlow.colorSpace = THREE.SRGBColorSpace;
  sunGlow.needsUpdate = true;

  // 7. Soft Radial Contact Shadow Blob Texture (64x64)
  const shSize = 64;
  const shData = new Uint8Array(shSize * shSize * 4);
  for (let y = 0; y < shSize; y++) {
    for (let x = 0; x < shSize; x++) {
      const dx = (x / (shSize - 1)) * 2 - 1;
      const dy = (y / (shSize - 1)) * 2 - 1;
      const d = Math.sqrt(dx * dx + dy * dy);
      const alpha = Math.pow(Math.max(0, 1 - d), 2.0) * 0.58;
      const idx = (y * shSize + x) * 4;
      shData[idx] = 10;
      shData[idx + 1] = 18;
      shData[idx + 2] = 32;
      shData[idx + 3] = Math.floor(alpha * 255);
    }
  }
  const contactShadow = new THREE.DataTexture(shData, shSize, shSize, THREE.RGBAFormat);
  contactShadow.magFilter = THREE.LinearFilter;
  contactShadow.minFilter = THREE.LinearFilter;
  contactShadow.needsUpdate = true;

  const envMapEquirect = createSunlitEnvTexture();
  const vehiclePBR = createVehiclePBRTextures();

  return {
    asphaltAlbedo,
    asphaltNormal,
    asphaltRoughness,
    rampChevron,
    boostPad,
    concreteBarrier,
    finishChecker,
    sunGlow,
    contactShadow,
    envMapEquirect,
    vehiclePBR,
    dispose: () => {
      asphaltAlbedo.dispose();
      asphaltNormal.dispose();
      asphaltRoughness.dispose();
      rampChevron.dispose();
      boostPad.dispose();
      concreteBarrier.dispose();
      finishChecker.dispose();
      sunGlow.dispose();
      contactShadow.dispose();
      envMapEquirect.dispose();
      vehiclePBR.dispose();
    },
  };
}

/**
 * Creates a sunlit atmospheric sky dome with Rayleigh gradient and Mie sun halo.
 */
export function createSunlitSkyDome(sunDirection: THREE.Vector3): THREE.Mesh {
  const skyGeo = new THREE.SphereGeometry(280, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDirection.clone().normalize() },
      uZenithColor: { value: new THREE.Color(0x0c4a9e) },
      uMidColor: { value: new THREE.Color(0x38bdf8) },
      uHorizonColor: { value: new THREE.Color(0xfef3c7) },
      uGroundColor: { value: new THREE.Color(0x7dd3fc) },
      uSunColor: { value: new THREE.Color(0xfffbeb) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunColor;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = dir.y;
        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.28, h);
          float t2 = smoothstep(0.22, 0.92, h);
          col = mix(uHorizonColor, uMidColor, t1);
          col = mix(col, uZenithColor, t2);
        } else {
          float tg = smoothstep(0.0, -0.45, h);
          col = mix(uHorizonColor, uGroundColor, tg);
        }
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 10.0) * 0.34;
        col += vec3(1.0, 0.94, 0.78) * pow(sunAmt, 64.0) * 0.55;
        col += vec3(1.0, 1.0, 0.95) * pow(sunAmt, 520.0) * 1.15;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(skyGeo, skyMat);
}
