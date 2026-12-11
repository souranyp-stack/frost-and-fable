// The secondary skaters. Each one is a clone of the main skater's rig and geometry with
// its own colour texture (baked once by tools/outfits/bake.html from the main texture)
// plus a few small glossy accessories parented to her bones.
//
// Recolour rules are keyed "region.class":
//   region: which body part a texel belongs to, from the bone that drives it
//           head, neck, pony, torso, arm, hand, leg, foot (or * for any)
//   class:  what the original texel is: red (suit), orange (suit panels), blue (helmet,
//           gloves, leggings), slate (boots), brown (hair, eyebrows)
// The texel's own shading is kept: only its hue and base brightness change.

export const OUTFIT_DIR = import.meta.env.BASE_URL + 'assets/characters/outfits/';

export const BONE_REGIONS = {
  Head: 'head',
  Neck: 'neck',
  Ponytail: 'pony',
  Ponytail1: 'pony',
  Hips: 'torso',
  Spine: 'torso',
  Spine1: 'torso',
  LeftShoulder: 'torso',
  RightShoulder: 'torso',
  LeftArm: 'arm',
  RightArm: 'arm',
  LeftForeArm: 'arm',
  RightForeArm: 'arm',
  LeftHand: 'hand',
  RightHand: 'hand',
  LeftUpLeg: 'leg',
  RightUpLeg: 'leg',
  LeftLeg: 'leg',
  RightLeg: 'leg',
  LeftFoot: 'foot',
  RightFoot: 'foot',
};

export const VARIANTS = [
  {
    id: 'winter-girl',
    name: 'Winter Girl',
    texture: 'winter-girl.webp',
    recolor: {
      'torso.red': '#f1edfb',
      'arm.red': '#f1edfb',
      'neck.red': '#f1edfb',
      'leg.red': '#b49de8',
      '*.orange': '#b49de8',
      'leg.blue': '#a088dc',
      'torso.blue': '#a088dc',
      'head.blue': '#d49c62', // the helmet becomes light brown hair
      'neck.blue': '#e9b48f', // chin straps blend into the neck
      'head.brown': '#a8784a',
      'pony.brown': '#d49c62',
      'pony.blue': '#d49c62',
      'arm.blue': '#f5f5fa',
      'hand.blue': '#f5f5fa',
      'leg.slate': '#f1f1f7',
      'foot.slate': '#f1f1f7',
      'foot.blue': '#f1f1f7',
    },
    hidePonytail: false,
    // arms a little out for balance, weight on her left leg, head tilted
    idle: { period: 3.4, flex: 11, hipShift: 0.012, lean: 2, armY: -2, armZ: -16, fore: -22, headTilt: 7, headTurn: 6, weight: 0.6 },
    accessories: { earmuffs: { color: '#fbfbff', band: '#e9e6f5' } },
  },
  {
    id: 'christmas-boy',
    name: 'Christmas Boy',
    texture: 'christmas-boy.webp',
    recolor: {
      'torso.red': '#1e6b40',
      'arm.red': '#1e6b40',
      'neck.red': '#1e6b40',
      'neck.blue': '#e9b48f',
      '*.orange': '#efe2c4',
      'leg.red': '#2d3242',
      'leg.blue': '#2d3242',
      'torso.blue': '#2d3242',
      'head.blue': '#7a4524',
      'head.brown': '#4f2c16',
      'arm.blue': '#c3372f',
      'hand.blue': '#c3372f',
      'leg.slate': '#2a2420',
      'foot.slate': '#2a2420',
      'foot.blue': '#2a2420',
    },
    hidePonytail: true,
    // relaxed: straighter knees, arms hanging a little back, weight on his right leg
    idle: { period: 4.6, flex: 7, hipShift: -0.01, lean: 5, armY: 10, armZ: -36, fore: -6, headTilt: -3, headTurn: -9, weight: -0.7 },
    accessories: { scarf: { color: '#36b060', stripe: '#f4ecd8' } },
  },
  {
    id: 'pink-skater',
    name: 'Pink Skater',
    texture: 'pink-skater.webp',
    recolor: {
      'torso.red': '#f8a2c6',
      'arm.red': '#f8a2c6',
      'neck.red': '#f8a2c6',
      'leg.red': '#f8a2c6',
      '*.orange': '#fff0f6',
      'leg.blue': '#e86ba3',
      'torso.blue': '#e86ba3',
      'head.blue': '#80492a',
      'neck.blue': '#e9b48f',
      'head.brown': '#5a321b',
      'arm.blue': '#ef6fa1',
      'hand.blue': '#ef6fa1',
      'leg.slate': '#f7bdd4',
      'foot.slate': '#f7bdd4',
      'foot.blue': '#f7bdd4',
    },
    hidePonytail: true,
    // bouncy: deeper knees, mittens held together in front, head tipped the other way
    idle: { period: 3.0, flex: 13, hipShift: 0, lean: 1, armY: -30, armZ: -26, fore: -42, headTilt: -7, headTurn: 4, weight: 0.3 },
    accessories: {
      beanie: { color: '#f27fab', rib: '#fbd3e3', pompom: '#fff4f9' },
      pigtails: { color: '#80492a', tie: '#f27fab' },
    },
  },
];
