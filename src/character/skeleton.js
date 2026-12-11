// Bone lookup for the main skater. The rig built in tools/blender/prep_skater.py uses
// Mixamo-style names; the finder also accepts "mixamorig:"/"mixamorig" prefixes so a
// Mixamo- or Blender-made replacement rig with the same names plugs straight in.
export const BONES = {
  hips: 'Hips',
  spine: 'Spine',
  chest: 'Spine1',
  neck: 'Neck',
  head: 'Head',
  pony: 'Ponytail',
  pony1: 'Ponytail1',
  lShoulder: 'LeftShoulder',
  lArm: 'LeftArm',
  lFore: 'LeftForeArm',
  lHand: 'LeftHand',
  rShoulder: 'RightShoulder',
  rArm: 'RightArm',
  rFore: 'RightForeArm',
  rHand: 'RightHand',
  lThigh: 'LeftUpLeg',
  lShin: 'LeftLeg',
  lFoot: 'LeftFoot',
  rThigh: 'RightUpLeg',
  rShin: 'RightLeg',
  rFoot: 'RightFoot',
};

const clean = (name) => name.replace(/^mixamorig[:_]?/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();

/** Map of BONES keys -> THREE.Bone found under root. Missing bones are left out. */
export function findBones(root) {
  const byName = new Map();
  root.traverse((o) => {
    if (o.isBone) byName.set(clean(o.name), o);
  });
  const out = {};
  for (const [key, name] of Object.entries(BONES)) {
    const b = byName.get(clean(name));
    if (b) out[key] = b;
  }
  return out;
}

/** Swap left/right keys: lArm <-> rArm, etc. */
export function mirrorKey(key) {
  if (key[0] === 'l' && key[1] === key[1].toUpperCase() && BONES['r' + key.slice(1)]) return 'r' + key.slice(1);
  if (key[0] === 'r' && key[1] === key[1].toUpperCase() && BONES['l' + key.slice(1)]) return 'l' + key.slice(1);
  return key;
}
