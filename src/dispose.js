// Relic Bonk 3D v2.5.0 — Recursive Three.js r187 GPU Resource Disposal Utility

const TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
  'envMap',
];

function disposeMaterial(mat, sharedResources) {
  if (!mat || (sharedResources && sharedResources.has(mat))) return;
  for (const key of TEXTURE_KEYS) {
    const tex = mat[key];
    if (tex && typeof tex.dispose === 'function' && (!sharedResources || !sharedResources.has(tex))) {
      tex.dispose();
    }
  }
  if (typeof mat.dispose === 'function') {
    mat.dispose();
  }
}

/**
 * Recursively disposes geometries, materials, textures, skeletons, and InstancedMeshes
 * while preserving cached shared GLB template resources.
 */
export function disposeObject(root, sharedResources = null) {
  if (!root) return;
  root.traverse(node => {
    if (node.geometry && typeof node.geometry.dispose === 'function') {
      if (!sharedResources || !sharedResources.has(node.geometry)) {
        node.geometry.dispose();
      }
    }
    if (node.material) {
      if (Array.isArray(node.material)) {
        for (const mat of node.material) {
          disposeMaterial(mat, sharedResources);
        }
      } else {
        disposeMaterial(node.material, sharedResources);
      }
    }
    if (node.skeleton && typeof node.skeleton.dispose === 'function') {
      node.skeleton.dispose();
    }
    if (node !== root && typeof node.dispose === 'function') {
      if (!sharedResources || !sharedResources.has(node)) {
        node.dispose();
      }
    }
  });
}
