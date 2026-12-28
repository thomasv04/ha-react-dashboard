import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react';
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  Box3,
  CanvasTexture,
  DirectionalLight,
  HemisphereLight,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  BufferGeometry,
  BoxGeometry,
  Color,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PointLight,
  Raycaster,
  SRGBColorSpace,
  Scene,
  Shape,
  ShapeGeometry,
  Sphere,
  Spherical,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
  type ColorRepresentation,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
  type Texture,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { acceleratedRaycast, computeBoundsTree } from 'three-mesh-bvh';
import {
  backSides,
  compassHeading,
  CUTAWAY_FADE,
  CUTAWAY_HEIGHT,
  cutLimit,
  DRAFT_COLOR,
  flowDuration,
  isCutAway,
  MODEL_SIZE,
  partFrame,
  shortestTurn,
  sunLighting,
  unitsPerMeter,
  type Cutaway,
  type FloorplanCable,
  type FloorplanSolar,
  type FloorplanPart,
  type FloorplanRoom,
  type Sides,
  type Vec3,
} from '@/lib/floorplan';
import {
  createModelUniforms,
  depthMaterial,
  materialsOf,
  patchModel,
  setCuts,
  setCutawaySides,
  setRoomMasks,
  type ModelUniforms,
} from './modelPatch';
import {
  detectOpenings,
  furnitureNodes,
  modelNode,
  motionAt,
  openingMotion,
  levelOf,
  structureOf,
  wallBounds,
  type ModelNode,
  type ModelOpenings,
  type Motion,
  type OpeningKind,
} from '@/lib/floorplan-openings';
import { buildCable, type CableObject } from './cables3d';
import { buildPart, type PartObject } from './parts3d';
import { buildSolar, type SolarObject } from './solar3d';

/**
 * La maquette 3D d'une page plan : un `.glb`/`.gltf` exporté de Sweet Home 3D,
 * Blender ou Sketchfab, qu'on fait tourner, éclairé par le soleil (`sun.sun`)
 * et par les lampes posées dessus.
 *
 * Rien de React ici hors du canevas : les pastilles restent les composants du
 * plan, posés par-dessus aux coordonnées que `project` leur donne. Elles
 * gardent ainsi tout ce qu'elles savent faire, sans passer par un moteur de
 * rendu React pour three.js.
 *
 * Chargé à la demande : three.js ne pèse rien pour qui n'a pas de maquette.
 */

export interface FloorplanView3D {
  position: Vec3;
  target: Vec3;
}

/** Une lampe posée sur la maquette. `color` nulle : éteinte. */
export interface Lamp {
  id: string;
  anchor: Vec3;
  color: [number, number, number] | null;
  /** 0 à 1 */
  brightness: number;
  /** Portée, en unités de maquette */
  range: number;
  /** Contour (x, z) de sa pièce, dans les coordonnées de la maquette : elle n'éclaire qu'elle. */
  room?: [number, number][];
  /** Sa pastille est cachée par la maquette : sa lueur aussi. */
  hidden?: boolean;
}

/** Tracé au sol de la maquette : une pièce, ou celle qu'on dessine. */
export interface FloorOverlay {
  /** Hauteur du sol, et contour (x, z), dans les coordonnées de la maquette. */
  y: number;
  points: [number, number][];
  color: string;
  /** Opacité du remplissage ; 0 : le contour seul. */
  fill: number;
  /** Fermé : une pièce. Ouvert : un tracé en cours. */
  closed: boolean;
  /** Le remplissage s'ajoute à ce qu'il couvre : une lueur, plutôt qu'un voile. */
  glow?: boolean;
  /** `false` : sans contour. */
  edge?: boolean;
  /** Écrit à plat au centre du sol : une valeur, et une plus petite dessous. */
  label?: { text: string; sub?: string };
}

/** Porte, fenêtre ou volet, et son ouverture de l'instant (0 à 1). */
export type PartProp = FloorplanPart & { open: number };

/**
 * Ouverture de la maquette elle-même (export ExportToHASS), désignée par le
 * nœud de son premier composant : son type, ses corrections, et son ouverture
 * de l'instant (0 à 1).
 */
export interface OpeningProp {
  id: string;
  kind: OpeningKind;
  flip?: boolean;
  hinge?: boolean;
  open: number;
}

/** Câble d'énergie, et ce qui y circule : le sens (0 : rien), la puissance si elle est connue. */
export type CableProp = FloorplanCable & { direction: -1 | 0 | 1; watts: number | null };

/** Champ de panneaux solaires, et son éclat de l'instant (0 à 1), d'après sa production. */
export type SolarProp = FloorplanSolar & { glow: number };

/** Point de la maquette → position à l'écran, en % du canevas ; `null` s'il est derrière la caméra. */
export type Project = (anchor: Vec3) => { x: number; y: number } | null;

export interface Floorplan3DHandle {
  /** Point de la maquette sous ce point de l'écran, ou `null` s'il n'y a que du vide. */
  pick(clientX: number, clientY: number): Vec3 | null;
  /** Point (x, z) du sol à la hauteur `y` sous ce point de l'écran, comme si meubles et murs étaient transparents. */
  floorAt(clientX: number, clientY: number, y: number): [number, number] | null;
  /** Vue courante — `null` tant que rien n'est affiché. */
  view(): FloorplanView3D | null;
  resetView(): void;
  /** Couleur de la maquette en ce point, vu de la caméra : de quoi habiller un élément généré. */
  colorAt(point: Vec3): string | null;
  /** Côté du rectangle (a, b) tourné vers la caméra — celui qu'on voit en le dessinant. */
  facing(a: Vec3, b: Vec3): 1 | -1;
}

interface Floorplan3DProps {
  ref?: Ref<Floorplan3DHandle>;
  model: string;
  camera?: FloorplanView3D;
  sunElevation?: number;
  sunAzimuth?: number;
  north: number;
  /** Couverture nuageuse, de 0 à 1 : soleil voilé, ombres adoucies. */
  cloudiness: number;
  /** Clarté de la maison la nuit, de 0 (les lampes seules) à 1 — absente : `DEFAULT_NIGHT_LIGHT`. */
  nightLight?: number;
  shadows: boolean;
  /** Murs en coupe, façon Les Sims : seuls les murs du fond restent debout. */
  cutaway: boolean;
  /** Tourner lentement après une minute sans geste. */
  idleRotate: boolean;
  /** Part de la largeur, à gauche, que couvre une colonne de widgets : la maison se centre dans le reste. */
  inset?: number;
  /** Une lueur autour de chaque lampe allumée, de sa couleur. */
  lampGlow: boolean;
  /** Boussole : la maison tourne avec le téléphone — ce qui est en haut de l'écran est devant soi. */
  compass?: boolean;
  lamps: Lamp[];
  parts: PartProp[];
  /** Portes, fenêtres et baies de la maquette, liées à une entité. */
  openings: OpeningProp[];
  /** Après chaque image où la caméra ou la scène a bougé : de quoi recaler les pastilles. */
  onFrame: (project: Project) => void;
  /**
   * Clic — pas un glisser, qui fait tourner — sur la maquette, ou à côté
   * (`null`) ; et l'objet de la maquette touché, par son nom.
   */
  onPick?: (anchor: Vec3 | null, clientX: number, clientY: number, node: string | null, normal: Vec3 | null) => void;
  /** Champs de panneaux solaires posés sur la maquette. */
  solar: SolarProp[];
  /** Point de la maquette sous le pointeur, quand il bouge — pour dessiner —, et l'objet qu'il survole. */
  onHover?: (anchor: Vec3 | null, node: string | null) => void;
  /** Ouverture de la maquette cernée, par-dessus tout : celle qu'on survole, celle qu'on lie. */
  highlight?: string | null;
  /** Vue sécurité : les ouvertures restées ouvertes, chacune par deux coins opposés, cernées de rouge. */
  alerts: [Vec3, Vec3][];
  /** Maison à étages : le niveau montré, ceux du dessus cachés — `null` : toute la maison. */
  level?: string | null;
  /** La maison tournée à la main. */
  onOrbit?: () => void;
  /** Rectangle en cours de dessin : deux coins opposés, dans les coordonnées de la maquette. */
  outline?: [Vec3, Vec3] | null;
  /** Tracés au sol : pièces, pièce en cours de dessin. */
  floors: FloorOverlay[];
  /** Câbles d'énergie posés sur la maquette. */
  cables: CableProp[];
  /** L'énergie peut circuler en mouvement : ni mouvement réduit, ni animations coupées. */
  flowing?: boolean;
  /** Pièce vers laquelle la caméra vole ; `null` : retour à la vue d'où elle est partie. */
  focus?: Pick<FloorplanRoom, 'y' | 'points'> | null;
  /** Points d'accroche à vérifier, par identifiant : la maquette les cache-t-elle ? */
  anchors?: Record<string, Vec3>;
  /** Scène posée, vérification faite : les points d'accroche que la maquette cache. */
  onOcclusion?: (hidden: Set<string>) => void;
  /** Maquette chargée : ses objets et leurs familles — `null` si elle n'en a pas de séparés (maquette « fondue »). */
  onLoad: (openings: ModelOpenings | null) => void;
  onError: (kind: 'webgl' | 'model') => void;
}

/** Direction de la vue d'accueil : en surplomb, depuis un angle — la lecture d'un plan, avec le relief. */
const DEFAULT_DIRECTION = new Vector3(11, 17, 15).normalize();
/** Champ de vision vertical, en degrés : assez fermé pour que la maquette ne se déforme pas sur les bords. */
const FOV = 35;
/** Hauteur d'une lampe au-dessus de son point d'accroche (≈ 1 m pour une maison de 13 m de diagonale). */
const LAMP_LIFT = 1.5;
/** Intensité d'une lampe à pleine luminosité (candela, éclairage physique de three.js). */
const LAMP_POWER = 30;
/** Diamètre de la lueur d'une lampe, en unités de scène : assez pour déborder de sa pastille, qui la recouvre. */
const GLOW_SIZE = MODEL_SIZE * 0.16;
/** En deçà (px), un appui relâché est un clic ; au-delà, c'était une rotation. */
const CLICK_TOLERANCE = 5;
/**
 * Inclinaison maximale de la caméra. Sans coupe, toujours en surplomb : plus
 * bas, on ne voit plus que des murs, et les pastilles — jamais masquées —
 * flottent devant eux. Avec la coupe, les murs du premier plan s'abaissent :
 * la caméra peut descendre.
 */
const MAX_POLAR = { plain: Math.PI * 0.35, cutaway: Math.PI * 0.45 };
/** Sans geste pendant ce temps, la maison se met à tourner (option de la page). */
const IDLE_MS = 60_000;
/** Toujours personne après ce temps de rotation : elle s'arrête, jusqu'au prochain geste. */
const SPIN_MS = 10 * 60_000;
/**
 * Rythme des animations continues : 30 battements par seconde. Une maison qui
 * tourne lentement n'a pas besoin de plus, et la tablette chauffe moins.
 */
const BEAT_MS = 1000 / 30;
/**
 * Densité de pixels du canevas, au plus : au-delà, une tablette dessinerait
 * deux fois plus de pixels pour une image que l'œil ne distingue pas. Pendant
 * la rotation au repos, 1 : l'image bouge, sa finesse ne se voit pas.
 */
const PIXEL_RATIO = 1.5;
/** Murs en coupe : épaisseur gardée le long des murs du fond — le mur, l'appui de ses fenêtres. */
const BACK_WALL_MARGIN = MODEL_SIZE * 0.025;
/** Lumière du ciel, au-delà de l'éclairage réaliste : un intérieur vu d'en haut resterait sinon dans la pénombre. */
const AMBIENT_BOOST = 1.5;
/** Tranche peinte sous la coupe d'un matériau à double face : de quoi remplir l'épaisseur d'un mur vue d'en haut. */
const CAP_DEPTH = MODEL_SIZE * 0.02;
/** Une porte qui s'ouvre, un volet qui descend : durée du mouvement, en ms. */
const SWING_MS = 900;
/** Un mur qui monte ou descend glisse : constante de temps, en ms (posé aux trois quarts en 150 ms). */
const WALL_SLIDE_MS = 110;
/** Vol de la caméra vers une pièce, ou retour : durée, en ms. */
const FLY_MS = 1000;
/** Une pièce n'est jamais vue plus à plat que la maison depuis la vue d'accueil : on y plonge. */
const FOCUS_MAX_POLAR = Math.acos(DEFAULT_DIRECTION.y);

/** Sans nouvelle image depuis ce temps (ms), la scène est posée : on vérifie ce que la maquette cache. */
const SETTLE_MS = 250;
/** Une scène qui ne se pose pas — la maison qui tourne au repos — est revérifiée à cet intervalle (ms). */
const RECHECK_MS = 1000;
/**
 * Lancers de rayon de la vérification, par image : pas plus de ce temps (ms).
 * Un rayon traverse toute la maquette — plusieurs ms sur une tablette, pour
 * chaque pastille : tous d'un coup, l'écran se figerait.
 */
const OCCLUSION_BUDGET_MS = 4;
/** Un obstacle plus près que ça d'un point d'accroche n'en est pas un : c'est la surface où il est posé. */
const OCCLUSION_MARGIN = MODEL_SIZE * 0.01;

/** Boussole : le cap est suivi en douceur — constante de temps, en ms. */
const COMPASS_SMOOTH_MS = 250;
/** Boussole : en deçà (radians, ≈ 1°), le cap ne bouge pas — le capteur tremble, la maison reste immobile. */
const COMPASS_DEADBAND = 0.0175;

/** Départ et arrivée en douceur. */
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Murs en coupe, à l'instant : les hauteurs glissent vers celles que demande la caméra. */
interface CutState extends Cutaway {
  /** Haut de la maquette — un mur debout y monte, sans rien y couper. */
  top: number;
  /** Hauteur des murs abaissés. */
  low: number;
  /** Sol et haut des murs de toute la maison : la coupe, quand aucun étage n'est choisi. */
  ground: number;
  ceiling: number;
  /** Côtés du fond, d'après la caméra. */
  back: Sides<boolean>;
  sliding: boolean;
}

interface CableEntry {
  obj: CableObject;
  /** Forme et sorte du câble : reconstruit quand elles changent, pas quand le courant varie. */
  key: string;
  direction: -1 | 0 | 1;
  watts: number | null;
}

/** Une ouverture de la maquette mise en mouvement : ses pivots, qui portent les maillages mobiles. */
interface OpeningEntry {
  /** Type et corrections : remontée quand ils changent, pas quand elle s'ouvre. */
  key: string;
  parts: { pivot: Group; motion: Motion }[];
  value: number;
  target: number;
}

/** Les objets de la maquette chargée : de quoi retrouver et mouvoir ses ouvertures. */
interface ModelObjects {
  nodes: Map<string, ModelNode>;
  objects: Map<string, Object3D>;
  detected: ModelOpenings;
}

interface SolarEntry {
  obj: SolarObject;
  /** Ses coins et sa pente : reconstruit quand ils changent, pas quand la production varie. */
  key: string;
}

interface PartEntry {
  obj: PartObject;
  /** Forme de l'élément : reconstruit quand elle change, pas quand il s'ouvre. */
  key: string;
  /** Ouverture de l'instant, et celle vers laquelle il va. */
  value: number;
  target: number;
}

interface Stage {
  renderer: WebGLRenderer;
  /** Le conteneur du canevas : ce que la scène a d'utile à dire, les tests le lisent sur lui. */
  host: HTMLElement;
  scene: Scene;
  camera: PerspectiveCamera;
  controls: OrbitControls;
  sun: DirectionalLight;
  hemi: HemisphereLight;
  root: Object3D | null;
  /** Matériaux des ombres, retouchés comme ce qui les porte : la maquette, les éléments générés. */
  depth: { model: Material; generated: Material };
  lamps: Map<string, PointLight>;
  lampGlow: boolean;
  /** Tache douce de la lueur des lampes, partagée par toutes — créée au premier besoin. */
  glowMap: CanvasTexture | null;
  parts: Map<string, PartEntry>;
  /** Objets séparés de la maquette — `null` : une maquette « fondue », ou pas encore chargée. */
  model: ModelObjects | null;
  openings: Map<string, OpeningEntry>;
  cables: Map<string, CableEntry>;
  solar: Map<string, SolarEntry>;
  /** Un mètre, en unités de la maquette : les panneaux gardent leur vraie taille. */
  meter: number;
  /** L'énergie peut circuler en mouvement, et circule. */
  flowAllowed: boolean;
  flowRunning: boolean;
  /** Rectangle en cours de dessin, créé au premier besoin. */
  outline: Group | null;
  /** Contour de l'ouverture cernée, créé au premier besoin. */
  highlight: LineSegments | null;
  /** Contours rouges de la vue sécurité. */
  alerts: Group;
  /** Étage montré — `null` : toute la maison —, et la hauteur dont la caméra l'a suivi. */
  level: string | null;
  levelShift: number;
  /** Tracés au sol. */
  floors: Group;
  /** Retouches des matériaux de la maquette (coupe, découpes), partagées par tous. */
  uniforms: ModelUniforms;
  cutaway: boolean;
  /** Part de la largeur couverte à gauche (`inset`). */
  inset: number;
  /** Recadre la caméra sur la taille du canevas et la place laissée à droite. */
  resize: () => void;
  /** Géométrie de la coupe — `null` tant qu'aucune maquette n'est chargée. */
  cut: CutState | null;
  /** Vue d'avant le vol vers une pièce : le retour y ramène. */
  home: FloorplanView3D | null;
  /** Numéro du vol en cours : un vol plus récent, un geste ou un recentrage l'interrompt. */
  flight: number;
  /**
   * Redessine. Ce qui a changé : tout (par défaut) ; la vue seule — les ombres
   * ne dépendent pas de la caméra ; les ombres seules — le soleil, une porte
   * qui tourne : rien ne bouge à l'écran, rien ne se cache ; ou l'image seule
   * — lampes, tracés, courant dans les câbles.
   */
  render: (what?: 'all' | 'view' | 'shadows' | 'draw') => void;
  /** Une image par frame tant que `step` rend `true` — le temps d'une animation. */
  animate: (step: (now: number) => boolean) => void;
  /**
   * Le temps, en battements de `BEAT_MS`, et s'il vient d'en commencer un.
   * Les animations continues — rotation au repos, courant — s'y calent :
   * elles dessinent ensemble, au même rythme sur tous les écrans. Chacune
   * comptant ses frames, un écran à 120 Hz les accélérait, et deux « une
   * image sur deux » décalées d'une frame les dessinaient toutes.
   */
  beat: number;
  onBeat: boolean;
}

// Les lancers de rayon — occlusion, clics, survol — passent par une BVH, que
// chaque maquette calcule à son chargement : ils ne testent que les triangles
// près du rayon, au lieu de toute la maquette.
BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
Mesh.prototype.raycast = acceleratedRaycast;

const raycaster = new Raycaster();
const pointer = new Vector2();

/** Objet dessiné : ni lui ni ses parents cachés — les étages du dessus le sont. */
function isShown(object: Object3D) {
  for (let o: Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/**
 * Le rayon à travers la maquette, sans traverser les étages cachés : le lancer
 * de rayon ignore `visible`. Ce que porte un pivot d'ouverture peut l'être
 * encore — `isShown` le dit.
 */
const intersect = (root: Object3D) =>
  raycaster.intersectObjects(
    root.children.filter(o => o.visible),
    true
  );

/** Point de la scène retiré par la coupe des murs — invisible, donc ni cliquable ni support de pastille. */
function isCut(s: Stage, point: Vector3) {
  return !!s.cut && isCutAway(point.toArray() as Vec3, s.cut);
}

/** Dans la découpe d'un élément animé : l'original qu'il remplace, que la maquette ne dessine plus (cf. `modelPatch`). */
function inPartCut(s: Stage, p: Vector3) {
  return [...s.parts.values()].some(({ obj: { cut: c } }) => {
    if (!c) return false;
    const dx = p.x - c.center[0];
    const dz = p.z - c.center[2];
    return (
      Math.abs(dx * c.u[0] + dz * c.u[1]) < c.half[0] &&
      Math.abs(p.y - c.center[1]) < c.half[1] &&
      Math.abs(dz * c.u[0] - dx * c.u[1]) < c.half[2]
    );
  });
}

/** Point d'accroche, dans la scène. En haut d'un mur coupé : posé sur ce qu'il en reste, plutôt que de flotter dans le vide. */
function anchorPoint(s: Stage, root: Object3D, local: Vec3) {
  const point = root.localToWorld(new Vector3(...local));
  if (s.cut && isCut(s, point)) point.y = cutLimit(point.toArray() as Vec3, s.cut);
  return point;
}

function project(s: Stage, anchor: Vec3) {
  if (!s.root) return null;
  const v = anchorPoint(s, s.root, anchor).project(s.camera);
  return v.z < -1 || v.z > 1 ? null : { x: (v.x + 1) * 50, y: (1 - v.y) * 50 };
}

/** Point d'accroche caché par ce que la maquette dessine — ni les murs abaissés, ni les originaux découpés. */
function occluded(s: Stage, root: Object3D, local: Vec3) {
  const toward = anchorPoint(s, root, local).sub(s.camera.position);
  raycaster.set(s.camera.position, toward.clone().normalize());
  raycaster.far = toward.length() - OCCLUSION_MARGIN;
  const hidden = intersect(root).some(h => isShown(h.object) && !isCut(s, h.point) && !inPartCut(s, h.point));
  raycaster.far = Infinity;
  return hidden;
}

/** Le rayon de la caméra vers ce point de l'écran. */
function aim(s: Stage, clientX: number, clientY: number) {
  const rect = s.renderer.domElement.getBoundingClientRect();
  pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, s.camera);
}

/**
 * Ce que touche le rayon de ce point de l'écran : le point, et l'objet de la
 * maquette dont il fait partie — un enfant de la maquette, ou d'un pivot
 * d'ouverture qui l'emporte.
 */
function hitAt(s: Stage, clientX: number, clientY: number): { point: Vec3; node: string | null; normal: Vec3 | null } | null {
  const root = s.root;
  if (!root) return null;
  aim(s, clientX, clientY);
  // Le lancer de rayon ignore la coupe, faite dans les shaders : sans ce tri,
  // un clic tomberait sur un mur qu'on ne voit plus.
  const hit = intersect(root).find(h => isShown(h.object) && !isCut(s, h.point));
  if (!hit) return null;
  let object: Object3D = hit.object;
  while (object.parent && object.parent !== root && !object.parent.userData.fpPivot) object = object.parent;
  // Coordonnées de la maquette elle-même, pas de la scène : elles survivent à
  // un changement de taille ou de centrage au prochain chargement.
  // La normale de la surface touchée : la maquette n'est ni tournée ni déformée, c'est aussi la sienne.
  const normal = hit.face ? (hit.face.normal.clone().transformDirection(hit.object.matrixWorld).toArray() as Vec3) : null;
  return { point: root.worldToLocal(hit.point.clone()).toArray() as Vec3, node: object.parent ? object.name : null, normal };
}

function floorAt(s: Stage, clientX: number, clientY: number, y: number): [number, number] | null {
  if (!s.root) return null;
  aim(s, clientX, clientY);
  // Le rayon dans les coordonnées de la maquette, jusqu'au plan de ce sol.
  const from = s.root.worldToLocal(raycaster.ray.origin.clone());
  const to = s.root.worldToLocal(raycaster.ray.at(1, new Vector3()));
  const t = (y - from.y) / (to.y - from.y);
  return t > 0 && Number.isFinite(t) ? [from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t] : null;
}

/**
 * Distance à laquelle une sphère de ce rayon tient dans le cadre : dans le plus
 * étroit des deux angles de vue — le vertical sur un écran large,
 * l'horizontal sur une tablette en portrait.
 */
function fitDistance(s: Stage, radius: number) {
  const vertical = (FOV * Math.PI) / 180;
  const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * s.camera.aspect * (1 - s.inset));
  return radius / Math.sin(Math.min(vertical, horizontal) / 2);
}

/** Vue d'accueil par défaut : la maquette entière dans le cadre. */
function defaultView(s: Stage): FloorplanView3D {
  const box = s.root ? new Box3().setFromObject(s.root) : null;
  const radius = box ? box.getBoundingSphere(new Sphere()).radius : MODEL_SIZE / 2;
  const target = box ? box.getCenter(new Vector3()).setY(0) : new Vector3();
  // 0,85 : la sphère déborde largement d'une maison, plus plate que haute.
  const distance = fitDistance(s, radius * 0.85);
  return {
    position: target.clone().addScaledVector(DEFAULT_DIRECTION, distance).toArray() as Vec3,
    target: target.toArray() as Vec3,
  };
}

function currentView(s: Stage): FloorplanView3D {
  return { position: s.camera.position.toArray() as Vec3, target: s.controls.target.toArray() as Vec3 };
}

/** Vue rapprochée d'une pièce : cadrée sur elle, sous le même angle — en plongée, pour voir dedans. */
function roomView(s: Stage, root: Object3D, room: Pick<FloorplanRoom, 'y' | 'points'>): FloorplanView3D {
  const box = new Box3().setFromPoints(room.points.map(([x, z]) => root.localToWorld(new Vector3(x, room.y, z))));
  const target = box.getCenter(new Vector3());
  const angle = new Spherical().setFromVector3(s.camera.position.clone().sub(s.controls.target));
  angle.phi = Math.min(angle.phi, FOCUS_MAX_POLAR);
  angle.radius = fitDistance(s, box.getBoundingSphere(new Sphere()).radius);
  return {
    position: target.clone().add(new Vector3().setFromSpherical(angle)).toArray() as Vec3,
    target: target.toArray() as Vec3,
  };
}

/**
 * La caméra vole vers une vue : la cible glisse, et la caméra tourne autour
 * d'elle en s'approchant — sans couper au travers de la maison.
 */
function fly(s: Stage, to: FloorplanView3D) {
  const flight = ++s.flight;
  const target = { from: s.controls.target.clone(), to: new Vector3(...to.target) };
  const from = new Spherical().setFromVector3(s.camera.position.clone().sub(target.from));
  const goal = new Spherical().setFromVector3(new Vector3(...to.position).sub(target.to));
  const turn = shortestTurn(from.theta, goal.theta);
  const at = new Spherical();
  let start = 0;
  s.animate(now => {
    if (s.flight !== flight) return false;
    start ||= now;
    // Animations réduites : la vue change d'un coup.
    const t = s.flowAllowed ? Math.min(1, (now - start) / FLY_MS) : 1;
    const k = easeInOut(t);
    s.controls.target.lerpVectors(target.from, target.to, k);
    at.set(from.radius + (goal.radius - from.radius) * k, from.phi + (goal.phi - from.phi) * k, from.theta + turn * k);
    s.camera.position.setFromSpherical(at).add(s.controls.target);
    s.controls.update();
    return t < 1;
  });
}

function applyView(s: Stage, view: FloorplanView3D | undefined) {
  const { position, target } = view ?? defaultView(s);
  s.camera.position.set(...position);
  s.controls.target.set(...target);
  s.controls.update(); // émet `change`, donc un rendu
}

/** Une tache blanche, douce ; chaque lueur la teinte de sa lampe. */
function glowMap(s: Stage) {
  if (!s.glowMap) {
    const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
    const context = canvas.getContext('2d');
    if (context) {
      const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
      // Le cœur est sous la pastille : c'est l'anneau autour qui se voit.
      gradient.addColorStop(0, 'rgba(255,255,255,1)');
      gradient.addColorStop(0.35, 'rgba(255,255,255,0.6)');
      gradient.addColorStop(0.7, 'rgba(255,255,255,0.18)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 64, 64);
    }
    s.glowMap = new CanvasTexture(canvas);
    s.glowMap.colorSpace = SRGBColorSpace;
  }
  return s.glowMap;
}

function placeLamps(s: Stage, lamps: Lamp[]) {
  const seen = new Set<string>();
  for (const lamp of lamps) {
    seen.add(lamp.id);
    let light = s.lamps.get(lamp.id);
    if (!light) {
      // Créée une fois, éteinte ensuite par son intensité : ajouter ou retirer
      // une lumière fait recompiler tous les matériaux de la scène.
      light = new PointLight(0xffffff, 0, 0, 2);
      // Sa lueur, là où est posée sa pastille : elle déborde tout autour.
      // Additive, elle éclaire ce qu'elle recouvre et se voit surtout la nuit,
      // comme une vraie ; hors du rendu tonal, qui l'éteindrait. Sans test de
      // profondeur : posée sur une surface, elle y serait coupée en deux.
      const glow = new Sprite(
        new SpriteMaterial({ map: glowMap(s), blending: AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false })
      );
      glow.position.y = -LAMP_LIFT;
      glow.scale.setScalar(GLOW_SIZE);
      light.add(glow);
      s.scene.add(light);
      s.lamps.set(lamp.id, light);
    }
    if (lamp.color) light.color.setRGB(lamp.color[0] / 255, lamp.color[1] / 255, lamp.color[2] / 255, SRGBColorSpace);
    light.intensity = lamp.color ? LAMP_POWER * Math.max(0.15, lamp.brightness) : 0;
    const glow = light.children[0] as Sprite;
    glow.visible = s.lampGlow && !!lamp.color && !lamp.hidden;
    glow.material.color.copy(light.color);
    glow.material.opacity = 0.4 + 0.6 * lamp.brightness;
    const at = new Vector3(...lamp.anchor);
    if (s.root) s.root.localToWorld(at);
    light.position.set(at.x, at.y + LAMP_LIFT, at.z);
    // Tenue à sa pièce, une lampe peut l'éclairer jusqu'au coin le plus loin :
    // sa lumière ne passera pas les murs.
    const corners = (s.root && lamp.room?.map(([x, z]) => s.root!.localToWorld(new Vector3(x, 0, z)))) ?? [];
    light.distance = Math.max(lamp.range, ...corners.map(c => Math.hypot(c.x - at.x, c.z - at.z) * 1.2));
  }
  for (const [id, light] of s.lamps) {
    if (seen.has(id)) continue;
    s.scene.remove(light);
    (light.children[0] as Sprite).material.dispose();
    light.dispose();
    s.lamps.delete(id);
  }
  // Chaque lampe tenue à sa pièce, dans l'ordre où la scène les donne au
  // shader : celui de leur ajout, que garde aussi `s.lamps`.
  const root = s.root;
  setRoomMasks(
    s.uniforms,
    [...s.lamps.keys()].map(id => {
      const room = lamps.find(l => l.id === id)?.room;
      if (!room || !root) return null;
      return room.map(([x, z]) => {
        const p = root.localToWorld(new Vector3(x, 0, z));
        return [p.x, p.z] as [number, number];
      });
    })
  );
}

function cutawaySides(s: Stage, on: boolean) {
  if (s.root) setCutawaySides(s.root, on);
  for (const { obj } of [...s.parts.values(), ...s.cables.values(), ...s.solar.values()]) setCutawaySides(obj.object, on);
}

/** Murs en coupe (cf. `modelPatch`) : activés ou non, et la caméra qui peut descendre avec. */
function applyCutaway(s: Stage) {
  // Activée : les faces arrière tout de suite, pour la tranche. Désactivée :
  // une fois les murs remontés (`slideWalls`).
  if (s.cutaway) cutawaySides(s, true);
  s.controls.maxPolarAngle = s.cutaway ? MAX_POLAR.cutaway : MAX_POLAR.plain;
  s.controls.update();
}

/** Hauteurs vers lesquelles glissent les murs : celles de la coupe, ou tout debout. */
function wallTargets(s: Stage, c: CutState) {
  return {
    height: s.cutaway ? c.low : c.top,
    sides: c.back.map(back => (s.cutaway && !back ? c.low : c.top)) as Sides<number>,
  };
}

/** Un mur ne paraît ni ne disparaît d'un coup : il monte ou descend, en glissant vers sa hauteur. */
function slideWalls(s: Stage, c: CutState) {
  if (c.sliding) return;
  c.sliding = true;
  let last = 0;
  s.animate(now => {
    const k = 1 - Math.exp(-(last ? now - last : 16) / WALL_SLIDE_MS);
    last = now;
    const target = wallTargets(s, c);
    let moving = false;
    const toward = (value: number, goal: number) => {
      const next = value + (goal - value) * k;
      if (Math.abs(goal - next) < 1e-3) return goal;
      moving = true;
      return next;
    };
    c.height = toward(c.height, target.height);
    c.sides = c.sides.map((value, i) => toward(value, target.sides[i])) as Sides<number>;
    s.uniforms.fpCutaway.value.x = c.height;
    s.uniforms.fpSides.value.set(...c.sides);
    s.render();
    if (!moving) {
      c.sliding = false;
      if (!s.cutaway) cutawaySides(s, false);
    }
    return moving;
  });
}

/** Les murs du fond changent quand la caméra tourne : ils glissent vers leur nouvelle hauteur. */
function updateCutaway(s: Stage) {
  const c = s.cut;
  if (!c) return;
  c.back = backSides(s.camera.position.toArray() as Vec3, s.controls.target.toArray() as Vec3, c.back);
  const target = wallTargets(s, c);
  if (target.height !== c.height || target.sides.some((goal, i) => goal !== c.sides[i])) slideWalls(s, c);
}

/**
 * Un étage à la fois : ceux du dessus disparaissent — ni dessinés, ni touchés
 * par les rayons —, et la coupe des murs se règle sur l'étage montré, sinon
 * sur toute la maison. Ses murs glissent vers leur nouvelle hauteur.
 */
function applyLevel(s: Stage, level: string | null | undefined) {
  s.level = level ?? null;
  const { root, cut } = s;
  if (!root || !cut) return;
  const levels = s.model?.detected.levels ?? [];
  const index = level ? levels.findIndex(l => l.id === level) : -1;
  const shown = new Set(levels.slice(0, index + 1).map(l => l.id));
  for (const [name, object] of s.model?.objects ?? []) {
    const id = levelOf(name);
    object.visible = index < 0 || !id || shown.has(id);
  }
  const bounds = levels[index];
  const floor = bounds ? root.localToWorld(new Vector3(0, bounds.floor, 0)).y : cut.ground;
  const height = (bounds ? root.localToWorld(new Vector3(0, bounds.top, 0)).y : cut.ceiling) - floor;
  cut.low = floor + height * CUTAWAY_HEIGHT;
  s.uniforms.fpFade.value = Math.max(height * CUTAWAY_FADE, 1e-3);
  s.host.dataset.floorplanLevel = index < 0 ? '' : levels[index].id;
  // La caméra suit l'étage : même angle, même distance, à sa hauteur.
  const shift = bounds ? floor + height / 2 - (cut.ground + cut.ceiling) / 2 : 0;
  if (shift !== s.levelShift) {
    s.camera.position.y += shift - s.levelShift;
    s.controls.target.y += shift - s.levelShift;
    s.levelShift = shift;
    s.controls.update();
  }
  updateCutaway(s);
  s.render();
}

/**
 * Des éléments générés — portes, câbles, panneaux — accordés à leur liste :
 * construits à leur forme (`key`), reconstruits quand elle change, retirés
 * quand ils n'y sont plus. Coupés par les murets comme la maquette, mais pas
 * par les découpes : un élément occupe justement celle de l'original qu'il
 * remplace. Vrai si la scène a changé de forme.
 */
function syncGenerated<T extends { id: string }, E extends { obj: { object: Object3D }; key: string }>(
  s: Stage,
  entries: Map<string, E>,
  items: T[],
  keyOf: (item: T) => string,
  build: (item: T, key: string) => E | null
) {
  let reshaped = false;
  const ids = new Set(items.map(item => item.id));
  for (const id of entries.keys()) {
    if (ids.has(id)) continue;
    removeGenerated(s, entries, id);
    reshaped = true;
  }
  for (const item of items) {
    const key = keyOf(item);
    if (entries.get(item.id)?.key === key) continue;
    if (entries.has(item.id)) {
      removeGenerated(s, entries, item.id);
      reshaped = true;
    }
    const entry = build(item, key);
    if (!entry) continue;
    patchModel(entry.obj.object, s.uniforms, s.depth.generated, false);
    if (s.cutaway) setCutawaySides(entry.obj.object, true);
    s.scene.add(entry.obj.object);
    entries.set(item.id, entry);
    reshaped = true;
  }
  return reshaped;
}

/** Éléments animés : construits à leur forme, puis mus vers leur ouverture. */
function placeParts(s: Stage, parts: PartProp[]) {
  const root = s.root;
  if (!root) return;
  const reshaped = syncGenerated(
    s,
    s.parts,
    parts,
    part => JSON.stringify({ ...part, open: undefined }),
    ({ open, ...part }, key) => {
      const obj = buildPart(part, root);
      obj?.apply(open);
      return obj && { obj, key, value: open, target: open };
    }
  );
  for (const { id, open } of parts) {
    const entry = s.parts.get(id);
    if (!entry || entry.target === open) continue;
    entry.target = open;
    // Hors de la maquette, il ne cache aucune pastille : seules ses ombres bougent.
    s.animate(
      swing(
        s,
        entry,
        v => entry.obj.apply(v),
        () => !!entry.obj.object.parent
      )
    );
  }
  // Un élément posé ou retiré découpe autrement la maquette ; un élément qui
  // s'ouvre, `swing` le dessine.
  if (!reshaped) return;
  // Lisibles sur la page, comme les ouvertures : un test y trouve le volet posé devant une fenêtre.
  s.host.dataset.floorplanParts = [...s.parts.keys()].join(' ');
  setCuts(
    s.uniforms,
    [...s.parts.values()].flatMap(entry => (entry.obj.cut ? [entry.obj.cut] : []))
  );
  s.render();
}

/**
 * Les objets de la maquette, lus une fois au chargement : leurs sommets, de
 * quoi reconnaître ses ouvertures. `null` pour une maquette « fondue » — un
 * objet par matière, ou un seul tenant : rien n'y est séparable, inutile d'en
 * parcourir les sommets.
 */
function readModel(root: Object3D): ModelObjects | null {
  const children = root.children.filter(c => c.name);
  if (children.length < 2 || !children.some(c => structureOf(c.name) || /_\d+$/.test(c.name))) return null;
  const toModel = new Matrix4();
  const inverse = root.matrixWorld.clone().invert();
  const point = new Vector3();
  const nodes = new Map<string, ModelNode>();
  const objects = new Map<string, Object3D>();
  for (const child of children) {
    const meshes: Mesh[] = [];
    child.traverse(o => {
      if ((o as Mesh).isMesh && (o as Mesh).geometry.attributes.position) meshes.push(o as Mesh);
    });
    // Dans les coordonnées de la maquette, d'un seul tableau : une grosse
    // maquette compte des centaines de milliers de sommets.
    const positions = new Float32Array(meshes.reduce((n, mesh) => n + mesh.geometry.attributes.position.count * 3, 0));
    let k = 0;
    for (const mesh of meshes) {
      const position = mesh.geometry.attributes.position;
      toModel.multiplyMatrices(inverse, mesh.matrixWorld);
      for (let i = 0; i < position.count; i++, k += 3) {
        point.fromBufferAttribute(position, i).applyMatrix4(toModel);
        positions[k] = point.x;
        positions[k + 1] = point.y;
        positions[k + 2] = point.z;
      }
    }
    nodes.set(child.name, modelNode(child.name, positions));
    objects.set(child.name, child);
  }
  return { nodes, objects, detected: detectOpenings([...nodes.values()]) };
}

/** Les meubles de la maquette, qui s'estompent au lieu d'être coupés — aucun, sans objets séparés. */
function furnitureOf(model: ModelObjects | null): Object3D[] {
  return model ? furnitureNodes(model.detected).flatMap(name => model.objects.get(name) ?? []) : [];
}

/** Un battant tourne sur ses gonds, un panneau glisse, un tablier s'enroule : chaque pivot à cette ouverture. */
function applyOpening(entry: OpeningEntry, openness: number) {
  for (const { pivot, motion } of entry.parts) {
    const value = motionAt(motion, openness);
    if (motion.type === 'swing') pivot.rotation.y = value;
    else if (motion.type === 'slide') pivot.position.set(motion.axis[0] * value, 0, motion.axis[1] * value);
    else pivot.scale.y = Math.max(value, 1e-3);
  }
}

/**
 * Monte une ouverture de la maquette : ses maillages mobiles passent sous un
 * pivot — sur l'axe des gonds, qui glisse, ou en haut d'un tablier qui
 * s'enroule. Ils restent ceux de la maquette :
 * ses retouches (coupe des murs, pièces) les suivent, et sa BVH aussi, le
 * rayon étant ramené dans l'espace du maillage. Introuvable — la maquette a
 * changé depuis la liaison — ou sans rien de mobile : ignorée.
 */
function mountOpening(s: Stage, root: Object3D, model: ModelObjects, { open, ...opening }: OpeningProp) {
  const found = model.detected.openings.find(o => o.id === opening.id);
  if (!found) return null;
  const parts = openingMotion(
    found.nodes.flatMap(name => model.nodes.get(name) ?? []),
    opening.kind,
    { cm: model.detected.cm, center: model.detected.center, flip: opening.flip, hinge: opening.hinge }
  );
  if (!parts.length) return null;
  const entry: OpeningEntry = {
    key: JSON.stringify(opening),
    value: open,
    target: open,
    parts: parts.map(({ nodes, motion }) => {
      const pivot = new Group();
      pivot.userData.fpPivot = true;
      if (motion.type === 'swing') pivot.position.set(motion.pivot[0], 0, motion.pivot[1]);
      // Un tablier s'enroule vers son haut.
      if (motion.type === 'roll') pivot.position.set(0, motion.top, 0);
      root.add(pivot);
      pivot.updateMatrixWorld(true);
      for (const name of nodes) {
        const object = model.objects.get(name);
        if (object) pivot.attach(object);
      }
      return { pivot, motion };
    }),
  };
  applyOpening(entry, open);
  s.openings.set(opening.id, entry);
  return entry;
}

/** Rend ses maillages à la maquette, dans la pose où elle les dessine. */
function unmountOpening(s: Stage, id: string) {
  const entry = s.openings.get(id);
  s.openings.delete(id);
  const root = s.root;
  if (!entry || !root) return;
  for (const { pivot, motion } of entry.parts) {
    pivot.rotation.y = 0;
    pivot.scale.y = 1;
    if (motion.type === 'slide') pivot.position.set(0, 0, 0);
    pivot.updateMatrixWorld(true);
    for (const child of [...pivot.children]) root.attach(child);
    root.remove(pivot);
  }
}

/**
 * Les ouvertures montées, et où elles en sont (`id=0.5`), lisibles sur la page
 * comme les pastilles et les câbles : un test y vérifie qu'une porte a bougé.
 */
function reportOpenings(s: Stage) {
  s.host.dataset.floorplanOpenings = [...s.openings].map(([id, e]) => `${id}=${Math.round(e.value * 100) / 100}`).join(' ');
}

/** Ouvertures de la maquette : montées à leur type, puis mues vers leur ouverture. */
function placeOpenings(s: Stage, openings: OpeningProp[]) {
  const { root, model } = s;
  if (!root || !model) return;
  const seen = new Set<string>();
  let reshaped = false;
  for (const opening of openings) {
    seen.add(opening.id);
    const { open, ...shape } = opening;
    let entry = s.openings.get(opening.id);
    if (entry && entry.key !== JSON.stringify(shape)) {
      unmountOpening(s, opening.id);
      entry = undefined;
      reshaped = true;
    }
    if (!entry) {
      entry = mountOpening(s, root, model, opening) ?? undefined;
      if (!entry) continue;
      reshaped = true;
    }
    if (entry.target !== open) {
      entry.target = open;
      const moving = entry;
      s.animate(
        swing(
          s,
          moving,
          v => applyOpening(moving, v),
          () => s.openings.get(opening.id) === moving,
          // Une vraie porte fait partie de la maquette : arrivée, elle peut
          // cacher une pastille, ou la montrer.
          () => {
            s.render('view');
            reportOpenings(s);
          }
        )
      );
    }
  }
  for (const id of s.openings.keys()) {
    if (seen.has(id)) continue;
    unmountOpening(s, id);
    reshaped = true;
  }
  if (!reshaped) return;
  s.render();
  reportOpenings(s);
}

/** Intensité des traits lumineux dans un câble où passe le courant. */
const FLOW_GLOW = 3;

/** Câbles d'énergie : construits à leur forme, allumés selon ce qui y circule. */
function placeCables(s: Stage, cables: CableProp[]) {
  const root = s.root;
  if (!root) return;
  const reshaped = syncGenerated(
    s,
    s.cables,
    cables,
    cable => JSON.stringify([cable.points, cable.kind]),
    (cable, key) => {
      const obj = buildCable(cable, root);
      return obj && { obj, key, direction: cable.direction, watts: cable.watts };
    }
  );
  let lit = false;
  for (const { id, direction, watts } of cables) {
    const entry = s.cables.get(id);
    if (!entry) continue;
    entry.direction = direction;
    entry.watts = watts;
    // Au repos, la gaine seule ; quand le courant passe, la lumière court dedans.
    const glow = direction ? FLOW_GLOW : 0;
    if (entry.obj.material.emissiveIntensity === glow) continue;
    entry.obj.material.emissiveIntensity = glow;
    lit = true;
  }
  // Un câble posé ou retiré change les ombres ; un courant qui passe ou cesse,
  // l'image seule ; un courant qui varie, rien : `runFlows` en règle la vitesse.
  // Hors de la maquette, un câble ne cache aucune pastille.
  if (reshaped || lit) s.render(reshaped ? 'shadows' : 'draw');
  runFlows(s);
}

/** Éclat d'un champ de panneaux en pleine production. */
const SOLAR_GLOW = 1.4;

/** Champs de panneaux : construits à leurs coins, puis éclairés par leur production. */
function placeSolar(s: Stage, fields: SolarProp[]) {
  const root = s.root;
  if (!root) return;
  const reshaped = syncGenerated(
    s,
    s.solar,
    fields,
    field => JSON.stringify([field.a, field.b, field.normal]),
    (field, key) => {
      const obj = buildSolar(field, root, s.meter);
      return obj && { obj, key };
    }
  );
  let lit = false;
  for (const { id, glow } of fields) {
    const material = s.solar.get(id)?.obj.material;
    if (!material || material.emissiveIntensity === glow * SOLAR_GLOW) continue;
    material.emissiveIntensity = glow * SOLAR_GLOW;
    lit = true;
  }
  s.host.dataset.floorplanSolar = String(s.solar.size);
  if (reshaped || lit) s.render(reshaped ? 'shadows' : 'draw');
}

/** Retire un élément généré — porte, volet, câble — de la scène, et le libère. */
function removeGenerated(s: Stage, entries: Map<string, { obj: { object: Object3D } }>, id: string) {
  const entry = entries.get(id);
  if (!entry) return;
  s.scene.remove(entry.obj.object);
  disposeTree(entry.obj.object);
  entries.delete(id);
}

/**
 * L'énergie circule : les traits lumineux avancent dans chaque câble où passe
 * le courant, d'autant plus vite qu'il est fort. Ils avancent à chaque
 * battement, et profitent ainsi de chaque image de la rotation au repos ;
 * seuls, ils ne demandent une image qu'un battement sur deux — quinze par
 * seconde, sans recalculer les ombres : le courant anime la page toute une
 * journée de soleil.
 */
function runFlows(s: Stage) {
  if (s.flowRunning) return;
  s.flowRunning = true;
  let last = 0;
  s.animate(now => {
    const active = [...s.cables.values()].filter(c => c.direction !== 0);
    if (!s.flowAllowed || !active.length) {
      s.flowRunning = false;
      return false;
    }
    if (!s.onBeat) return true;
    const dt = last ? (now - last) / 1000 : 0;
    last = now;
    for (const c of active) c.obj.dashes.offset.x -= (c.direction * dt) / flowDuration(c.watts);
    if (s.beat % 2 === 0) s.render('draw');
    return true;
  });
}

/**
 * Une porte s'ouvre, un volet descend : en douceur, jusqu'à l'ouverture
 * demandée. `apply` met l'élément à une ouverture ; `alive` dit s'il est
 * toujours dans la scène ; `settled` suit l'arrivée.
 */
function swing(
  s: Stage,
  entry: { value: number; target: number },
  apply: (openness: number) => void,
  alive: () => boolean,
  settled?: () => void
) {
  const from = entry.value;
  const to = entry.target;
  let start = 0;
  return (now: number) => {
    // Remplacé par un mouvement plus récent, ou retiré de la scène.
    if (entry.target !== to || !alive()) return false;
    start ||= now;
    const t = s.flowAllowed ? Math.min(1, (now - start) / SWING_MS) : 1;
    entry.value = from + (to - from) * easeInOut(t);
    apply(entry.value);
    s.render('shadows');
    if (t < 1) return true;
    settled?.();
    return false;
  };
}

/** Couleur de la maquette sous ce point, vu de la caméra : texture moyennée autour, teinte du matériau. */
let sampler: CanvasRenderingContext2D | null = null;
function colorAt(s: Stage, local: Vec3): string | null {
  if (!s.root) return null;
  const target = s.root.localToWorld(new Vector3(...local));
  raycaster.set(s.camera.position, target.clone().sub(s.camera.position).normalize());
  const hit = intersect(s.root).find(h => isShown(h.object) && !isCut(s, h.point));
  if (!hit) return null;
  const material = materialsOf(hit.object)[hit.face?.materialIndex ?? 0] as MeshStandardMaterial | undefined;
  const color = material?.color?.clone() ?? new Color(1, 1, 1);
  const image = material?.map?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (image?.width && hit.uv) {
    sampler ??= Object.assign(document.createElement('canvas'), { width: 5, height: 5 }).getContext('2d', { willReadFrequently: true });
    if (sampler) {
      // Un carré de 5 × 5 pixels : un seul tomberait sur une veine du bois.
      const x = Math.floor((hit.uv.x - Math.floor(hit.uv.x)) * image.width) - 2;
      const y = Math.floor((hit.uv.y - Math.floor(hit.uv.y)) * image.height) - 2;
      sampler.clearRect(0, 0, 5, 5);
      sampler.drawImage(image, x, y, 5, 5, 0, 0, 5, 5);
      const data = sampler.getImageData(0, 0, 5, 5).data;
      const mean = [0, 1, 2].map(c => data.filter((_, i) => i % 4 === c).reduce((a, b) => a + b, 0) / 25 / 255);
      color.multiply(new Color().setRGB(mean[0], mean[1], mean[2], SRGBColorSpace));
    }
  }
  return `#${color.getHexString()}`;
}

/**
 * Le rectangle qu'on dessine, par-dessus tout — il suit la souris jusqu'au
 * second coin : on vise l'ouverture, pas au jugé.
 */
function placeOutline(s: Stage, corners: [Vec3, Vec3] | null | undefined) {
  if (!corners || !s.root) {
    if (s.outline?.visible) {
      s.outline.visible = false;
      s.render('draw');
    }
    return;
  }
  const a = s.root.localToWorld(new Vector3(...corners[0]));
  const b = s.root.localToWorld(new Vector3(...corners[1]));
  const bottom = Math.min(a.y, b.y);
  const top = Math.max(a.y, b.y);
  const points = new Float32BufferAttribute([a.x, bottom, a.z, b.x, bottom, b.z, b.x, top, b.z, a.x, top, a.z], 3);
  if (!s.outline) {
    const overlay = { depthTest: false, transparent: true, color: DRAFT_COLOR };
    const fill = new BufferGeometry().setIndex([0, 1, 2, 0, 2, 3]);
    s.outline = new Group().add(
      new Mesh(fill, new MeshBasicMaterial({ ...overlay, opacity: 0.22, side: DoubleSide })),
      new LineLoop(new BufferGeometry(), new LineBasicMaterial(overlay))
    );
    s.outline.renderOrder = 10;
    s.outline.children.forEach(child => (child.renderOrder = 10));
    s.scene.add(s.outline);
  }
  for (const child of s.outline.children) (child as Mesh).geometry.setAttribute('position', points);
  s.outline.visible = true;
  s.render('draw');
}

/**
 * Contour d'une ouverture de la maquette — sa boîte —, par-dessus tout, comme
 * le rectangle d'un dessin : celle qu'on survole avec l'outil « Porte · volet »,
 * celle qu'on lie. Dans la scène, pas dans la maquette : les rayons ne le
 * voient pas, et il survit à un changement de maquette.
 */
function placeHighlight(s: Stage, id: string | null | undefined) {
  const opening = id ? s.model?.detected.openings.find(o => o.id === id) : undefined;
  if (!opening || !s.root) {
    if (s.highlight?.visible) {
      s.highlight.visible = false;
      s.render('draw');
    }
    return;
  }
  if (!s.highlight) {
    s.highlight = boxOutline(DRAFT_COLOR);
    s.scene.add(s.highlight);
  }
  fitOutline(s.root, s.highlight, opening.min, opening.max);
  s.highlight.visible = true;
  s.render('draw');
}

/** Un contour de boîte — un cube unité, que `fitOutline` pose —, dessiné par-dessus tout. */
function boxOutline(color: ColorRepresentation) {
  const line = new LineSegments(
    new EdgesGeometry(new BoxGeometry(1, 1, 1)),
    new LineBasicMaterial({ color, depthTest: false, transparent: true })
  );
  line.renderOrder = 10;
  return line;
}

/** Vide un groupe d'éléments générés, et les libère. */
function clearGroup(group: Group) {
  for (const child of [...group.children]) {
    group.remove(child);
    disposeTree(child);
  }
}

/** Pose un contour de boîte (un cube unité) sur deux coins opposés de la maquette. */
function fitOutline(root: Object3D, line: LineSegments, a: Vec3, b: Vec3) {
  const min = root.localToWorld(new Vector3(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])));
  const max = root.localToWorld(new Vector3(Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])));
  line.position.addVectors(min, max).multiplyScalar(0.5);
  line.scale.subVectors(max, min).max(new Vector3(0.01, 0.01, 0.01));
}

/** Rouge d'une ouverture restée ouverte. */
const ALERT_COLOR = 0xf87171;

/**
 * Vue sécurité : chaque porte, fenêtre ou baie restée ouverte, cernée de
 * rouge par-dessus tout — on la voit au travers des murs. Tout refait à chaque
 * changement : elles sont peu nombreuses. Leur nombre se lit sur la page.
 */
function placeAlerts(s: Stage, boxes: [Vec3, Vec3][]) {
  clearGroup(s.alerts);
  const root = s.root;
  if (root) {
    for (const [a, b] of boxes) {
      const line = boxOutline(ALERT_COLOR);
      fitOutline(root, line, a, b);
      s.alerts.add(line);
    }
  }
  s.host.dataset.floorplanAlerts = String(s.alerts.children.length);
  s.render('draw');
}

/** Tracés au sol, un rien au-dessus du sol pour ne pas s'y confondre. */
const FLOOR_LIFT = 0.03;

/** Remplis et cernés d'après leur contour ; tout refait à chaque changement — ils sont peu nombreux. */
/**
 * Une valeur écrite à plat au centre d'une pièce, comme peinte sur le sol :
 * large de la moitié de la pièce au plus. Par-dessus les meubles — une table au
 * milieu la cacherait —, et tournée vers la caméra (`faceLabels`).
 */
function floorLabel(world: Vector3[], y: number, { text, sub }: { text: string; sub?: string }) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext('2d')!;
  g.textAlign = 'center';
  g.lineJoin = 'round';
  g.shadowColor = 'rgba(0, 0, 0, 0.5)';
  g.shadowBlur = 16;
  // Un contour sombre sous le blanc : lisible sur un parquet clair comme sur un carrelage sombre.
  const write = (value: string, size: number, y: number) => {
    g.font = `800 ${size}px system-ui, sans-serif`;
    g.lineWidth = size / 7;
    g.strokeStyle = 'rgba(15, 23, 42, 0.6)';
    g.strokeText(value, 256, y, 500);
    g.fillStyle = '#ffffff';
    g.fillText(value, 256, y, 500);
  };
  write(text, 132, sub ? 140 : 175);
  if (sub) write(sub, 80, 228);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const box = new Box3().setFromPoints(world);
  // La moitié de la pièce, mais ni illisible dans une salle d'eau, ni démesurée dans un séjour.
  const width = Math.min(Math.max(Math.min(box.max.x - box.min.x, box.max.z - box.min.z) * 0.6, MODEL_SIZE * 0.1), MODEL_SIZE * 0.17);
  const label = new Mesh(
    new PlaneGeometry(width, width / 2),
    new MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })
  );
  label.position.set((box.min.x + box.max.x) / 2, y + FLOOR_LIFT, (box.min.z + box.max.z) / 2);
  label.renderOrder = 7;
  label.userData.facesCamera = true;
  return label;
}

/** Les valeurs écrites au sol, le haut du texte loin de la caméra : lisibles quel que soit le tour de la maison. */
function faceLabels(s: Stage) {
  for (const label of s.floors.children) {
    if (!label.userData.facesCamera) continue;
    const yaw = Math.atan2(s.camera.position.x - label.position.x, s.camera.position.z - label.position.z);
    label.rotation.set(-Math.PI / 2, yaw, 0, 'YXZ');
  }
}

function placeFloors(s: Stage, floors: FloorOverlay[]) {
  clearGroup(s.floors);
  const root = s.root;
  if (root) {
    for (const floor of floors) {
      if (!floor.points.length) continue;
      const world = floor.points.map(([x, z]) => root.localToWorld(new Vector3(x, floor.y, z)));
      const y = world[0].y + FLOOR_LIFT;
      if (floor.fill > 0 && world.length >= 3) {
        // Le contour dessiné dans le plan (x, z), couché au sol.
        const fill = new Mesh(
          new ShapeGeometry(new Shape(world.map(p => new Vector2(p.x, p.z)))),
          new MeshBasicMaterial({
            color: floor.color,
            transparent: true,
            opacity: floor.fill,
            depthWrite: false,
            side: DoubleSide,
            ...(floor.glow && { blending: AdditiveBlending }),
          })
        );
        fill.rotation.x = Math.PI / 2;
        fill.position.y = y;
        fill.renderOrder = 5;
        s.floors.add(fill);
      }
      if (floor.label && world.length >= 3) s.floors.add(floorLabel(world, y, floor.label));
      if (floor.edge === false) continue;
      const line = new (floor.closed ? LineLoop : Line)(
        new BufferGeometry().setAttribute(
          'position',
          new Float32BufferAttribute(
            world.flatMap(p => [p.x, y, p.z]),
            3
          )
        ),
        new LineBasicMaterial({ color: floor.color, transparent: true, opacity: 0.9, depthTest: false })
      );
      line.renderOrder = 6;
      s.floors.add(line);
    }
  }
  faceLabels(s);
  // Ce qui est écrit au sol, et le nombre de pièces en lueur : les tests le lisent sur le conteneur.
  s.host.dataset.floorplanLabels = floors
    .flatMap(f => (f.label ? [[f.label.text, f.label.sub].filter(Boolean).join(' ')] : []))
    .join(' | ');
  s.host.dataset.floorplanGlows = String(floors.filter(f => f.glow && f.fill > 0).length);
  s.render('draw');
}

/** Plus grand côté d'une texture de la maquette, en pixels. */
const MAX_TEXTURE = 2048;

/**
 * Les textures de la maquette, ramenées à `MAX_TEXTURE` px au plus. Un export
 * Sketchfab ou Sweet Home 3D en porte souvent de 4096 : 85 Mo de mémoire
 * vidéo chacune, pour des détails que la vue d'ensemble ne montre pas.
 *
 * Les couleurs seulement, d'un matériau opaque : un canevas 2D prémultiplie
 * l'alpha et gère les couleurs — il noircirait le contour d'un feuillage
 * découpé, et fausserait une carte de normales ou de rugosité.
 */
function shrinkTextures(root: Object3D) {
  const done = new Set<Texture>();
  root.traverse(o => {
    for (const material of materialsOf(o)) {
      if (material.transparent || material.alphaTest > 0) continue;
      for (const value of Object.values(material)) {
        const texture = value as Texture | null;
        if (!texture?.isTexture || texture.colorSpace !== SRGBColorSpace || done.has(texture)) continue;
        done.add(texture);
        const image: unknown = texture.image;
        if (!(image instanceof ImageBitmap || image instanceof HTMLImageElement || image instanceof HTMLCanvasElement)) continue;
        const scale = MAX_TEXTURE / Math.max(image.width, image.height);
        if (!(scale < 1)) continue;
        const canvas = Object.assign(document.createElement('canvas'), {
          width: Math.round(image.width * scale),
          height: Math.round(image.height * scale),
        });
        const context = canvas.getContext('2d');
        if (!context) continue;
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        if (image instanceof ImageBitmap) image.close();
        texture.image = canvas;
        texture.needsUpdate = true;
      }
    }
  });
}

function disposeTree(root: Object3D) {
  root.traverse(o => {
    (o as Mesh).geometry?.dispose();
    for (const material of materialsOf(o)) {
      for (const value of Object.values(material)) {
        if (value && typeof value === 'object' && (value as Texture).isTexture) (value as Texture).dispose();
      }
      material.dispose();
    }
  });
}

export default function Floorplan3D(props: Floorplan3DProps) {
  const {
    ref,
    model,
    sunElevation,
    sunAzimuth,
    north,
    cloudiness,
    nightLight,
    shadows,
    cutaway,
    inset = 0,
    idleRotate,
    lampGlow,
    compass,
    lamps,
    parts,
    openings,
    cables,
    solar,
    flowing,
    outline,
    highlight,
    alerts,
    level,
    floors,
    focus,
    anchors,
  } = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);

  // Dernières valeurs, lues par des écouteurs posés une fois pour toutes.
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });

  // ── Scène, caméra, rendu ───────────────────────────────────────────────────
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      // Tablette trop ancienne, ou WebGL coupé par le navigateur.
      latest.current.onError('webgl');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, PIXEL_RATIO));
    renderer.toneMapping = ACESFilmicToneMapping;
    // Un cran plus clair que le rendu neutre : ACES assombrit les tons moyens,
    // et l'on regarde surtout des intérieurs.
    renderer.toneMappingExposure = 1.2;
    renderer.shadowMap.type = PCFShadowMap;
    // Les ombres ne sont recalculées que quand elles changent : ni la caméra
    // ni le courant dans les câbles ne les déplacent.
    renderer.shadowMap.autoUpdate = false;
    renderer.domElement.style.display = 'block';
    host.appendChild(renderer.domElement);

    const scene = new Scene();
    // La scène ne bouge jamais : elle n'oblige pas, à chaque image, tout ce
    // qu'elle porte à recalculer sa place. Ce qui bouge s'en charge seul.
    scene.matrixAutoUpdate = false;
    const cam = new PerspectiveCamera(FOV, 1, 0.1, MODEL_SIZE * 20);
    const controls = new OrbitControls(cam, renderer.domElement);
    // Ni si près ou si loin qu'on s'y perde. L'inclinaison dépend de la coupe
    // des murs (`applyCutaway`).
    controls.minDistance = MODEL_SIZE * 0.25;
    controls.maxDistance = MODEL_SIZE * 3;
    // Au repos : un tour en deux minutes, la caméra mise à jour 30 fois par
    // seconde (cf. la rotation au repos).
    controls.autoRotateSpeed = 1;

    const hemi = new HemisphereLight(0xdde6ff, 0x3b3328, 1);
    const sun = new DirectionalLight(0xfff1dc, 3);
    sun.shadow.mapSize.set(2048, 2048);
    const half = MODEL_SIZE * 0.6;
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: MODEL_SIZE * 4 });
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    scene.add(hemi, sun, sun.target);

    // Rendu à la demande : une maison immobile n'a pas à être redessinée
    // soixante fois par seconde — sur une tablette murale, c'est de la
    // chaleur et de la batterie pour rien. Une seule image par frame, même si
    // plusieurs changements arrivent ensemble. Une animation, elle, demande
    // des frames tant qu'elle dure — et n'est redessinée que si elle a changé
    // quelque chose.
    let frame = 0;
    let dirty = false;
    // La scène ou la caméra ont bougé : pastilles à recaler, occlusion à revérifier.
    let moved = false;
    let shadowsDirty = true;
    const animators = new Set<(now: number) => boolean>();
    // Ce que la maquette cache : vérifié une fois la scène posée, quelques
    // rayons par image. Une vérification commencée va jusqu'au bout ; la
    // suivante l'annule et repart, à jour.
    let settle = 0;
    let checking = 0;
    let checked = 0;
    const checkOcclusion = () => {
      cancelAnimationFrame(checking);
      checking = 0;
      checked = performance.now();
      const root = s.root;
      if (!root || !latest.current.anchors || !latest.current.onOcclusion) return;
      const queue = Object.entries(latest.current.anchors);
      const hidden = new Set<string>();
      const step = () => {
        const until = performance.now() + OCCLUSION_BUDGET_MS;
        while (queue.length && performance.now() < until) {
          const [id, anchor] = queue.pop()!;
          if (occluded(s, root, anchor)) hidden.add(id);
        }
        if (queue.length) {
          checking = requestAnimationFrame(step);
          return;
        }
        checking = 0;
        latest.current.onOcclusion?.(hidden);
      };
      step();
    };
    const tick = (now: number) => {
      // Pendant le tick, une demande de rendu ne planifie rien : on décide à la fin.
      frame = -1;
      const beat = Math.floor(now / BEAT_MS);
      s.onBeat = beat !== s.beat;
      s.beat = beat;
      for (const step of animators) if (!step(now)) animators.delete(step);
      if (dirty) {
        dirty = false;
        // La maison tourne au repos : l'image bouge, sa finesse ne se voit pas — une densité de 1.
        const ratio = Math.min(window.devicePixelRatio, s.controls.autoRotate ? 1 : PIXEL_RATIO);
        if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
        if (moved) {
          updateCutaway(s);
          faceLabels(s);
        }
        if (shadowsDirty) {
          renderer.shadowMap.needsUpdate = true;
          shadowsDirty = false;
        }
        renderer.render(scene, cam);
        if (moved) {
          moved = false;
          latest.current.onFrame(anchor => project(s, anchor));
          window.clearTimeout(settle);
          settle = window.setTimeout(checkOcclusion, SETTLE_MS);
          // Tant que la maison tourne, la scène ne se pose jamais : on vérifie
          // quand même, à intervalles, sans attendre qu'elle s'arrête.
          if (!checking && now - checked > RECHECK_MS) checkOcclusion();
        }
      }
      frame = animators.size || dirty ? requestAnimationFrame(tick) : 0;
    };
    const render = (what: 'all' | 'view' | 'shadows' | 'draw' = 'all') => {
      dirty = true;
      if (what === 'all' || what === 'view') moved = true;
      if (what === 'all' || what === 'shadows') shadowsDirty = true;
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const animate = (step: (now: number) => boolean) => {
      animators.add(step);
      if (!frame) frame = requestAnimationFrame(tick);
    };
    controls.addEventListener('change', () => render('view'));

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      renderer.setSize(w, h);
      cam.aspect = w / h;
      // Une colonne couvre la gauche : le centre de la vue glisse à droite, de
      // moitié — la maison se centre dans ce qui reste. Pastilles et clics
      // suivent : ils passent par la caméra.
      const inset = (stage.current?.inset ?? 0) * w;
      if (inset) cam.setViewOffset(w, h, -inset / 2, 0, w, h);
      else cam.clearViewOffset();
      cam.updateProjectionMatrix();
      render('view');
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);

    const uniforms = createModelUniforms();
    const s: Stage = {
      renderer,
      host,
      scene,
      camera: cam,
      controls,
      sun,
      hemi,
      root: null,
      depth: { model: depthMaterial(uniforms, true), generated: depthMaterial(uniforms, false) },
      lamps: new Map(),
      lampGlow: false,
      glowMap: null,
      parts: new Map(),
      model: null,
      openings: new Map(),
      cables: new Map(),
      solar: new Map(),
      meter: 1,
      flowAllowed: false,
      flowRunning: false,
      outline: null,
      highlight: null,
      alerts: new Group(),
      level: null,
      levelShift: 0,
      floors: new Group(),
      uniforms,
      cutaway: false,
      inset: latest.current.inset ?? 0,
      resize,
      cut: null,
      home: null,
      flight: 0,
      render,
      animate,
      beat: 0,
      onBeat: false,
    };
    stage.current = s;
    scene.add(s.floors, s.alerts);
    resize();

    // Un clic pose ; un glisser fait tourner la caméra et ne pose rien.
    let down: { x: number; y: number; moved?: boolean } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      const start = down;
      down = null;
      if (!start || e.button !== 0 || Math.hypot(e.clientX - start.x, e.clientY - start.y) > CLICK_TOLERANCE) return;
      const hit = hitAt(s, e.clientX, e.clientY);
      latest.current.onPick?.(hit?.point ?? null, e.clientX, e.clientY, hit?.node ?? null, hit?.normal ?? null);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    // Survol : un lancer de rayon par image au plus, et seulement pendant un dessin.
    let hoverFrame = 0;
    const onMove = (e: PointerEvent) => {
      // Tourner la maison à la main interrompt un vol en cours, et la boussole.
      if (down && !down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_TOLERANCE) {
        down.moved = true;
        s.flight++;
        latest.current.onOrbit?.();
      }
      if (!latest.current.onHover || hoverFrame) return;
      const { clientX, clientY } = e;
      hoverFrame = requestAnimationFrame(() => {
        hoverFrame = 0;
        const hit = hitAt(s, clientX, clientY);
        latest.current.onHover?.(hit?.point ?? null, hit?.node ?? null);
      });
    };
    renderer.domElement.addEventListener('pointermove', onMove);

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(hoverFrame);
      cancelAnimationFrame(checking);
      window.clearTimeout(settle);
      observer.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointermove', onMove);
      disposeTree(scene);
      s.depth.model.dispose();
      s.depth.generated.dispose();
      renderer.dispose();
      // Rendre le contexte tout de suite : un navigateur n'en garde qu'une
      // poignée, et changer de page en boucle finirait par les épuiser.
      renderer.forceContextLoss();
      renderer.domElement.remove();
      stage.current = null;
    };
  }, []);

  // ── Maquette ───────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!stage.current) return;
    let cancelled = false;
    new GLTFLoader().load(
      model,
      gltf => {
        const s = stage.current;
        if (cancelled || !s) return;
        const root = gltf.scene;
        // Toute maquette ramenée à la même taille, posée au sol au centre :
        // caméra, soleil et lampes se règlent une fois pour toutes, que
        // l'export soit en centimètres ou en mètres.
        const size = new Box3().setFromObject(root).getSize(new Vector3()).length() || 1;
        root.scale.setScalar(MODEL_SIZE / size);
        s.meter = unitsPerMeter(size);
        root.updateMatrixWorld(true);
        const box = new Box3().setFromObject(root);
        const center = box.getCenter(new Vector3());
        root.position.set(-center.x, -box.min.y, -center.z);
        root.updateMatrixWorld(true);
        root.traverse(o => {
          o.castShadow = true;
          o.receiveShadow = true;
          // Posée, la maquette ne bouge plus : seuls les pivots des ouvertures,
          // ajoutés ensuite, bougent — et entraînent ce qu'ils portent.
          o.matrixAutoUpdate = false;
          const { geometry } = o as Mesh;
          if ((o as Mesh).isMesh && !geometry.boundsTree) geometry.computeBoundsTree();
        });
        shrinkTextures(root);
        if (s.root) {
          s.scene.remove(s.root);
          disposeTree(s.root);
        }
        s.scene.add(root);
        s.root = root;
        // Ses objets, lus avant les retouches : ses meubles ne se coupent pas,
        // ils s'estompent — la maquette dit lesquels, comme ses ouvertures.
        s.model = readModel(root);
        const furniture = furnitureOf(s.model);
        patchModel(root, s.uniforms, s.depth.model, true, furniture);
        s.host.dataset.floorplanGhosts = furniture.map(o => o.name).join(' ');
        // Emprise, une fois la maquette posée au sol et centrée. Les murs
        // partent debout, et s'abaissent en glissant : la maison s'ouvre.
        const { min, max } = new Box3().setFromObject(root);
        const top = max.y + 0.01;
        // La coupe se règle sur les murs, quand la maquette les distingue : un
        // objet plus haut qu'eux ne la relève pas, et ce qui est au-delà — le
        // jardin, la terrasse — n'éloigne pas de la façade la bande du fond.
        const walls = s.model && wallBounds(s.model.nodes.values());
        const [w0, w1] = walls ? [root.localToWorld(new Vector3(...walls.min)), root.localToWorld(new Vector3(...walls.max))] : [min, max];
        s.cut = {
          height: top,
          box: [w0.x, w0.z, w1.x, w1.z],
          sides: [top, top, top, top],
          margin: BACK_WALL_MARGIN,
          top,
          low: top,
          ground: min.y,
          ceiling: w1.y,
          back: [true, true, true, true],
          sliding: false,
        };
        s.uniforms.fpCutaway.value.set(top, top, BACK_WALL_MARGIN, CAP_DEPTH);
        s.uniforms.fpBox.value.set(...s.cut.box);
        s.uniforms.fpSides.value.set(...s.cut.sides);
        applyCutaway(s);
        // Ses ouvertures : les pivots de l'ancienne sont partis avec elle.
        s.openings.clear();
        reportOpenings(s);
        placeHighlight(s, null);
        placeAlerts(s, latest.current.alerts);
        placeOpenings(s, latest.current.openings);
        // Placés d'après la maquette : tous reconstruits sur la nouvelle.
        for (const entries of [s.parts, s.cables, s.solar]) for (const id of entries.keys()) removeGenerated(s, entries, id);
        placeParts(s, latest.current.parts);
        placeCables(s, latest.current.cables);
        placeSolar(s, latest.current.solar);
        placeFloors(s, latest.current.floors);
        placeLamps(s, latest.current.lamps);
        s.home = null;
        s.flight++;
        applyView(s, latest.current.camera);
        s.levelShift = 0;
        applyLevel(s, latest.current.level);
        // `applyView` ne redessine que si la caméra a bougé : une autre
        // maquette vue du même point n'en provoquerait aucun.
        s.render();
        latest.current.onLoad(s.model?.detected ?? null);
      },
      undefined,
      () => {
        if (!cancelled) latest.current.onError('model');
      }
    );
    return () => {
      cancelled = true;
    };
  }, [model]);

  // ── Soleil ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    const light = sunLighting({ elevation: sunElevation, azimuth: sunAzimuth }, north, cloudiness, nightLight);
    // Le soleil, ou la lune une fois la nuit tombée.
    s.sun.position.set(...light.dir).multiplyScalar(MODEL_SIZE * 2);
    s.sun.intensity = light.sun;
    s.sun.color.setRGB(light.color[0] / 255, light.color[1] / 255, light.color[2] / 255, SRGBColorSpace);
    s.sun.shadow.radius = light.softness;
    s.sun.shadow.intensity = light.shadow;
    // Les pièces, qu'on voit par-dessus les murets, ne reçoivent guère que
    // cette lumière-là : plus généreuse que le soleil ne le voudrait.
    s.hemi.intensity = light.ambient * AMBIENT_BOOST;
    s.hemi.color.setRGB(light.sky[0] / 255, light.sky[1] / 255, light.sky[2] / 255, SRGBColorSpace);
    const cast = shadows && light.sun > 0 && light.shadow > 0;
    if (s.renderer.shadowMap.enabled !== cast) {
      s.renderer.shadowMap.enabled = cast;
      // Les matériaux déjà compilés ne verraient pas le changement.
      s.scene.traverse(o => materialsOf(o).forEach(m => (m.needsUpdate = true)));
    }
    s.sun.castShadow = cast;
    s.render('shadows');
  }, [sunElevation, sunAzimuth, north, cloudiness, nightLight, shadows]);

  // ── Lampes ─────────────────────────────────────────────────────────────────
  // Clé sérialisée : le tableau est neuf à chaque rendu du parent, et chaque
  // image rendue en provoque un — l'effet ne doit repartir que si une lampe
  // a réellement changé.
  const lampsKey = JSON.stringify(lamps);
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    s.lampGlow = lampGlow;
    placeLamps(s, latest.current.lamps);
    // Sans ombres, une lampe ne change que l'image. Recaler les pastilles, puis
    // revérifier ce que la maquette cache, relancerait l'effet : une lueur
    // suit sa pastille, cachée ou non.
    s.render('draw');
  }, [lampsKey, lampGlow]);

  // ── Câbles d'énergie ───────────────────────────────────────────────────────
  const cablesKey = JSON.stringify(cables);
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    s.flowAllowed = !!flowing;
    placeCables(s, latest.current.cables);
  }, [cablesKey, flowing]);

  // ── Portes, fenêtres, volets ───────────────────────────────────────────────
  const partsKey = JSON.stringify(parts);
  useEffect(() => {
    const s = stage.current;
    if (s) placeParts(s, latest.current.parts);
  }, [partsKey]);

  // ── Portes, fenêtres et baies de la maquette ──────────────────────────────
  const openingsKey = JSON.stringify(openings);
  useEffect(() => {
    const s = stage.current;
    if (s) placeOpenings(s, latest.current.openings);
  }, [openingsKey]);

  // Points d'accroche changés sans que la caméra bouge : ce que la maquette
  // cache est à revérifier.
  const anchorsKey = JSON.stringify(anchors ?? null);
  useEffect(() => {
    stage.current?.render('view');
  }, [anchorsKey]);

  const floorsKey = JSON.stringify(floors);
  useEffect(() => {
    if (stage.current) placeFloors(stage.current, latest.current.floors);
  }, [floorsKey]);

  useEffect(() => {
    if (stage.current) placeHighlight(stage.current, highlight);
  }, [highlight]);

  useEffect(() => {
    if (stage.current) applyLevel(stage.current, level);
  }, [level]);

  const solarKey = JSON.stringify(solar);
  useEffect(() => {
    if (stage.current) placeSolar(stage.current, latest.current.solar);
  }, [solarKey]);

  const alertsKey = JSON.stringify(alerts);
  useEffect(() => {
    if (stage.current) placeAlerts(stage.current, latest.current.alerts);
  }, [alertsKey]);

  const outlineKey = JSON.stringify(outline ?? null);
  useEffect(() => {
    if (stage.current) placeOutline(stage.current, outline);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clé sérialisée
  }, [outlineKey]);

  // ── Vol vers une pièce ─────────────────────────────────────────────────────
  // À l'aller, la vue de départ est gardée : le retour y ramène.
  const focusKey = JSON.stringify(focus ?? null);
  useEffect(() => {
    const s = stage.current;
    if (!s?.root) return;
    const to = focus ? roomView(s, s.root, focus) : s.home;
    s.home = focus ? (s.home ?? currentView(s)) : null;
    if (to) fly(s, to);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clé sérialisée
  }, [focusKey]);

  // ── Murs en coupe ──────────────────────────────────────────────────────────
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    s.cutaway = cutaway;
    applyCutaway(s);
    s.render();
  }, [cutaway]);

  // ── Colonne de widgets ─────────────────────────────────────────────────────
  useEffect(() => {
    const s = stage.current;
    if (!s || s.inset === inset) return;
    s.inset = inset;
    s.resize();
  }, [inset]);

  // ── Boussole ───────────────────────────────────────────────────────────────
  // La caméra regarde vers le cap du téléphone. Elle le suit en douceur, et
  // reste immobile tant qu'il ne bouge pas d'un degré : pas une image de trop.
  useEffect(() => {
    const s = stage.current;
    if (!s || !compass) return;
    let goal: number | null = null;
    let turning = false;
    let last = 0;
    const azimuth = () => new Spherical().setFromVector3(s.camera.position.clone().sub(s.controls.target));
    const step = (now: number) => {
      if (goal === null) return (turning = false);
      const k = 1 - Math.exp(-(last ? now - last : 16) / COMPASS_SMOOTH_MS);
      last = now;
      const at = azimuth();
      const turn = shortestTurn(at.theta, goal);
      at.theta += turn * k;
      s.camera.position.setFromSpherical(at).add(s.controls.target);
      s.controls.update();
      turning = Math.abs(turn) > COMPASS_DEADBAND / 10;
      if (!turning) last = 0;
      return turning;
    };
    const onOrientation = (e: DeviceOrientationEvent) => {
      const heading = compassHeading(e.alpha, screen.orientation?.angle);
      if (heading === null) return;
      // Le nord de la maquette est −z, tourné de `north` : la caméra se place
      // à l'opposé du cap, et regarde vers lui.
      goal = (-(heading + north) * Math.PI) / 180;
      if (!turning && Math.abs(shortestTurn(azimuth().theta, goal)) > COMPASS_DEADBAND) {
        turning = true;
        s.animate(step);
      }
    };
    window.addEventListener('deviceorientationabsolute', onOrientation);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrientation);
      goal = null;
    };
  }, [compass, north]);

  // ── Rotation au repos ──────────────────────────────────────────────────────
  // Le moindre geste, n'importe où sur la page, l'arrête et relance l'attente.
  // Toujours personne après dix minutes : elle s'arrête d'elle-même.
  useEffect(() => {
    const s = stage.current;
    if (!s || !idleRotate) return;
    let timer = 0;
    const rest = () => {
      if (!s.controls.autoRotate) return;
      s.controls.autoRotate = false;
      // L'image arrêtée retrouve sa finesse.
      s.render('view');
    };
    const spin = () => {
      s.controls.autoRotate = true;
      s.animate(() => {
        // Un cran par battement : un tour en deux minutes, sur tout écran.
        if (s.controls.autoRotate && s.onBeat) s.controls.update();
        return s.controls.autoRotate;
      });
      timer = window.setTimeout(rest, SPIN_MS);
    };
    const wake = () => {
      rest();
      window.clearTimeout(timer);
      timer = window.setTimeout(spin, IDLE_MS);
    };
    const events = ['pointerdown', 'wheel', 'keydown'] as const;
    for (const event of events) window.addEventListener(event, wake, { passive: true });
    wake();
    return () => {
      for (const event of events) window.removeEventListener(event, wake);
      window.clearTimeout(timer);
      rest();
    };
  }, [idleRotate]);

  useImperativeHandle(
    ref,
    () => ({
      pick: (clientX, clientY) => (stage.current && hitAt(stage.current, clientX, clientY)?.point) ?? null,
      floorAt: (clientX, clientY, y) => (stage.current ? floorAt(stage.current, clientX, clientY, y) : null),
      // La vue d'accueil, sans le décalage de l'étage montré : elle vaut pour toute la maison.
      view: () => {
        const s = stage.current;
        if (!s) return null;
        const { position, target } = currentView(s);
        return {
          position: [position[0], position[1] - s.levelShift, position[2]],
          target: [target[0], target[1] - s.levelShift, target[2]],
        };
      },
      resetView() {
        const s = stage.current;
        if (!s) return;
        s.home = null;
        s.flight++;
        applyView(s, latest.current.camera);
        s.levelShift = 0;
        applyLevel(s, s.level);
      },
      colorAt: point => (stage.current ? colorAt(stage.current, point) : null),
      facing(a, b) {
        const s = stage.current;
        const frame = partFrame(a, b);
        if (!s?.root || !frame) return 1;
        const middle = s.root.localToWorld(new Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2));
        const toCamera = s.camera.position.clone().sub(middle);
        return toCamera.x * frame.n[0] + toCamera.z * frame.n[2] >= 0 ? 1 : -1;
      },
    }),
    []
  );

  return <div ref={hostRef} data-floorplan-3d className='absolute inset-0' />;
}
