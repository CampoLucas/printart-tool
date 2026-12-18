const K = 300 / 25.4;
const APP = { name: 'PrintArt', id: 'printart', exts: ['.printart', '.pa'] };

const FONTS = [
    'Bebas Neue', 'Anton', 'Oswald', 'Archivo Black', 'Righteous', 'Bangers',
    'Permanent Marker', 'Press Start 2P', 'Orbitron', 'Russo One', 'Staatliches', 'Chakra Petch',
    'Bungee', 'Rubik Mono One', 'Fredoka', 'Pacifico', 'Lobster', 'Caveat'
];

const SHIRTS = [
    ['White', '#f4f4f1'],
    ['Black', '#17181b'],
    ['Heather', '#9aa0a8'],
    ['Navy', '#1d2a4a'],
    ['Red', '#b52a2a'],
    ['Forest', '#2c5a40'],
    ['Sand', '#d8c7a4']
];
const SHIRT_FRONT = 'M30 4Q38 13 46 4L64 10L76 26L66 33L61 28L61 74L15 74L15 28L10 33L0 26L12 10Z';
const SHIRT_BACK = 'M30 4Q38 7.5 46 4L64 10L76 26L66 33L61 28L61 74L15 74L15 28L10 33L0 26L12 10Z';

const UNIT_IDS = ['mm', 'cm', 'in', 'pt', 'px'];
const TRIM_LIMITS = [5, 1000];
const MAX_SIDES = 8;

const EXTRA_PROPS = [
    'name', 'imgId', 'outline', 'imageSmoothing', 'isMask', 'maskId', 'gid', 'masks', 'linkId',
    'locked', 'selectable', 'evented',
    'lockMovementX', 'lockMovementY', 'lockRotation', 'lockScalingX', 'lockScalingY',
    'fillSpec', 'strokeSpec', 'lockTransform', 'customName', 'maskOp',
    'shapeKind', 'sides', 'starPoints', 'starInner',
    'baseR', 'branches', 'arcStart', 'arcEnd', 'stemBend', 'leaves',
    'leafSize', 'leafWidth', 'leafGrowth', 'leafAngle', 'stemWidth',
    'rays', 'rayThin', 'rayCurve', 'rayShort', 'metal', 'metalStrength', 'metalLight',
    'glowSize', 'glowCore', 'glowSoft', 'glowStrength', 'glowRays', 'glowRayLen', 'glowRayWidth', 'glowRayAngle'
];
