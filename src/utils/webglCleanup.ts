import * as THREE from 'three';

const MATERIAL_TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'bumpMap',
  'alphaMap',
  'envMap',
  'lightMap',
  'displacementMap',
  'gradientMap',
] as const;

function disposeMaterial(mat: THREE.Material, disposedTextures: Set<THREE.Texture>) {
  const anyMat = mat as unknown as Record<string, unknown>;
  for (const key of MATERIAL_TEXTURE_KEYS) {
    const tex = anyMat[key];
    if (tex && tex instanceof THREE.Texture && !disposedTextures.has(tex)) {
      disposedTextures.add(tex);
      try {
        tex.dispose();
      } catch {
        // Ignore already-disposed textures
      }
    }
  }
  try {
    mat.dispose();
  } catch {
    // Ignore already-disposed materials
  }
}

/**
 * Fully releases all Three.js geometries, materials, textures, render lists,
 * environment maps, and the underlying WebGL/EGL context.
 * Essential on Android (expo-gl) so switching between 3D games never exhausts
 * GPU memory or EGL context slots (POCO/MediaTek/Snapdragon drivers).
 */
export function disposeThreeResources(
  scene: THREE.Scene | null,
  renderer: THREE.WebGLRenderer | null,
  gl: WebGLRenderingContext | null
): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();

  if (scene) {
    try {
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && mesh.geometry instanceof THREE.BufferGeometry && !disposedGeos.has(mesh.geometry)) {
          disposedGeos.add(mesh.geometry);
          try {
            mesh.geometry.dispose();
          } catch {
            // Non-fatal
          }
        }
        const mat = (obj as { material?: THREE.Material | THREE.Material[] }).material;
        if (Array.isArray(mat)) {
          for (const m of mat) {
            if (m && !disposedMats.has(m)) {
              disposedMats.add(m);
              disposeMaterial(m, disposedTextures);
            }
          }
        } else if (mat && !disposedMats.has(mat)) {
          disposedMats.add(mat);
          disposeMaterial(mat, disposedTextures);
        }
      });

      if (scene.environment && scene.environment instanceof THREE.Texture && !disposedTextures.has(scene.environment)) {
        disposedTextures.add(scene.environment);
        try {
          scene.environment.dispose();
        } catch {
          // Non-fatal
        }
        scene.environment = null;
      }

      if (scene.background && scene.background instanceof THREE.Texture && !disposedTextures.has(scene.background)) {
        disposedTextures.add(scene.background);
        try {
          scene.background.dispose();
        } catch {
          // Non-fatal
        }
        scene.background = null;
      }

      scene.clear();
    } catch {
      // Non-fatal cleanup guard
    }
  }

  if (renderer) {
    try {
      renderer.renderLists?.dispose();
    } catch {
      // Non-fatal
    }
    try {
      renderer.dispose();
    } catch {
      // Non-fatal
    }
  }

  if (gl) {
    try {
      const loseCtx = gl.getExtension?.('WEBGL_lose_context');
      loseCtx?.loseContext?.();
    } catch {
      // Not all expo-gl builds expose WEBGL_lose_context
    }
  }
}

/**
 * Safely presents the current expo-gl frame without throwing on a lost context.
 */
export function safeEndFrame(gl: { endFrameEXP?: () => void } | null): boolean {
  if (!gl || typeof gl.endFrameEXP !== 'function') return false;
  try {
    gl.endFrameEXP();
    return true;
  } catch {
    return false;
  }
}
