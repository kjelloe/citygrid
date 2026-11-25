// Instanced meshes for everything repeated.
//
// One InstancedMesh per (variant, material) pair. Buildings come in four
// silhouettes per category, chosen deterministically from the building's id, so
// a street is a street rather than a row of identical boxes — and it still
// costs a couple of dozen draw calls, because each variant is one instanced
// mesh however many of them stand in the city.

import * as THREE from "three";
import { familyColour } from "./palette.js";
import { PALETTES, makeMaterial, slabGeometry, flatGeometry, faceContrastFor } from "./style-assets.js";
import { isBurning, ruinPlots, ruinWalls, rubbleOf, emberTint, charTint } from "../world/damage.js";
// CHUNK from the DATA, not a fourth copy of 16 (E2 put it in
// `data/cityviewer.json` because three things had three copies; this was the
// fourth, found in R2).
import { CHUNK, chunkKey, chunkOfLot } from "../world/chunks.js";
import { bandAt, BAND } from "../ui/overlays.js";
import {
  buildingVariants, treeVariants, carVariants, pedVariants, tuftVariants, lampGeometry, cityPersonGeometry,
  boulderVariants, BOULDER_VARIANTS, signGeometry,
  rotorGeometry, flagGeometry, craneGeometry, smokeGeometry, rainGeometry, radarGeometry, planeGeometry,
  moverGeometry,
  FLAG_LEN, CRANE_SLEW, CIVIC_W, SMOKE_HALF,
  carLampGeometry,
  CAR_VARIANTS, TUFT_VARIANTS,
  benchGeometry, pondGeometry, shedGeometry,
} from "./building-kit.js";
import { buildingParams } from "../world/params.js";
import { jitter } from "../world/hash.js";
import { setFaceContrast } from "./detail-kit.js";
import { DIR4 } from "../../shared/grid.js";
import { TIER, setCosts, inBounds, planForChunk, tilePixels, usesChunkPlans } from "./lod.js";
import { civicSpin } from "../world/civic-spec.js";
import { unitsOf } from "../world/units.js";
import { countrysideFor } from "../world/countryside.js";
import { treesFor, backGardens } from "../world/foliage.js";
import { streetProps } from "../world/street-furniture.js";
import { civicShape, civicHeight, civicPointOnLot, parkHasPond } from "../world/civic-spec.js";
import { MOTION } from "../world/motion.js";
import { addMotion } from "./motion-material.js";

/** A flag's colours (S6), by building id. */
const FLAGS = [0xc83c3c, 0x3c64c8, 0xf0f0f0];

/** A field hedgerow's green, and a marsh reed's (S2). */
const HEDGEROW = 0x4a8a3c;
/** A tree's leaves by species (S5): the wood's own green for the three wild
 * ones, a paler willow, a darker street tree, a bright orchard. */
const TREE_COLOURS = { willow: 0x7fae55, street: 0x3f8a3a, orchard: 0x6aa84a };
/** A flower bed's colour, hashed per house. */
const BEDS = [0xc0587a, 0xd8a03a, 0x9a6ac0, 0xc8643c];
/** The top of the lawn quad every house and civic lot is drawn on (its lift in
 * `make("lawn", …)`). A bench, a pond or a shed stood on the lot's SEAT is
 * under it: the pond was invisible and the benches were slivers (S5). */
const LAWN_TOP = 0.055;
const REED = 0x8f9f58;
import { getConfig } from "../world/config.js";
import { streaksAround, rainsAt, RAIN } from "../world/rain.js";
import {
  ZONE_NONE,
  TERRAIN_FOREST, TERRAIN_GRASS, TERRAIN_MARSH, TERRAIN_ROCK, TERRAIN_DIRT, TERRAIN_WATER, TERRAIN_SHALLOW,
  FLAG_RUINED, NET_PRESENT, NET_AVENUE,
} from "../constants-mirror.js";

/** Parked cars and flowers carry the only strong accent colours in the scene,
 * which is what the reference uses them for. */
export const CAR_COLOURS = [0xe0e4e8, 0x3f4a58, 0xc84a4a, 0x4a7fc8, 0xd8b84a, 0x5aa86a];
const FLOWER_COLOURS = [0xf2e27a, 0xf0f0f0, 0xe8a0c8, 0xf0c060];

const dummy = new THREE.Object3D();
const tint = new THREE.Color();

export function createInstances(scene, styleName = "plain") {
  // Before ANY geometry: the shading is baked in at build time, so this has to
  // be set first or the style gets the previous style's faces.
  setFaceContrast(faceContrastFor(styleName));
  const palette = PALETTES[styleName] ?? PALETTES.plain;
  const pools = {};

  const make = (name, geometry, colour, capacity) => {
    const material = makeMaterial(styleName, colour);
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    mesh.count = 0;
    mesh.frustumCulled = false;
    scene.add(mesh);
    pools[name] = mesh;
  };

  // WHITE, not the palette colour. three multiplies material colour by instance
  // colour, and every one of these pools is also given its colour per instance
  // at push time — so passing it here too drew each of them at the SQUARE of
  // its colour. A mid-grey road (0x6f7278, 0.44) came out at 0.19, which is why
  // the ground read as near-black asphalt in every style.
  // No road pool. A road is painted into the terrain mesh (`terrain.js`), where
  // it is seamless by construction and costs nothing — see the note there.
  // A unit-length stripe, scaled per instance: one centred dash on a straight
  // run, an arm per direction at a corner or a junction. Four a tile at an X,
  // where there used to be one.
  // Every lift is applied at push time now (slice V4) so the whole table of
  // them is in one place and each can be reasoned about against the slope.
  make("mark", flatGeometry(styleName, 0.06, 1, 0), 0xffffff, 60000);
  // A BRIDGE's deck (S13, ruling 047). The one piece of road surface that
  // cannot be a colour of the terrain mesh: under a crossing the terrain is
  // still the riverbed, so painting the tile tarmac would paint the bed. Scaled
  // per instance — the carriageway and its two pavements across, the tile along
  // — and `road.deckDepth` thick, which is what is seen from a boat.
  make("deck", slabGeometry(styleName, 1, getConfig().road.deckDepth / getConfig().tileM, 1), 0xffffff, 512);
  make("wire", slabGeometry(styleName, 0.035, 0.34, 0.035), 0xffffff, 24000);
  // A hub and four possible arms per tile, so a run READS as a run. A square
  // per tile left a dotted line with a gap at every boundary — the playtest
  // called it "just a dot on each tile" (P32).
  //
  // ONE WIDTH from end to end. N27 gave the hub 0.20 and the arm 0.14, and at
  // city zoom the arm falls under a pixel while the hub survives: a bead on a
  // string, which is the same complaint again (P33). Quads, not boxes: N28
  // skirted these too and it cost 48,600 triangles for wire and pipe together
  // (P35). They are drawn well clear of the ground, and that offset already
  // carries a run over any step it crosses.
  //
  // Thinner since S3 (A80): at 0.16 a tile the wire edged every road in grey
  // from the air and a street read as a wiring diagram. And no pipe here at
  // all: a water main is underground and shows only while the water overlay
  // is on, as that overlay's texture (ruling 041) — which already marks every
  // piped tile, supplied or dry.
  make("wireHub", flatGeometry(styleName, 0.09, 0.09, 0), 0xffffff, 40000);
  make("wireArm", flatGeometry(styleName, 0.09, 0.56, 0), 0xffffff, 80000);
  // The railway (T2). Drawn like wire and pipe — a hub and an arm per
  // connection, so a run reads as a run (ruling 030) — and drawn at all
  // because the alternative is a tool a player uses and sees nothing from.
  // Wider than the wire and darker than the road, which is what a track looks
  // like from the air; the rails, the sleepers and the crossings are T3.
  make("railHub", flatGeometry(styleName, 0.16, 0.16, 0), 0xffffff, 20000);
  make("railArm", flatGeometry(styleName, 0.16, 0.56, 0), 0xffffff, 40000);
  // A carriage (T3): a box on the track, one instance each, coloured per
  // instance so the head is not the same as the two behind it. Sized from
  // `rail.carriage*` rather than from a literal, because the train's length is
  // what `client/life/train.js` spaces the carriages by and two copies of that
  // number is a train with gaps in it.
  // Boats (T4b). A hull is a slab on the water — a sailing boat and a moored
  // one are the same shape, coloured per instance — and a ferry is a bigger
  // one. The wake is a flat quad scaled per instance, so a trail costs eight
  // quads rather than a ribbon rebuilt every frame for three metres of foam.
  const boat = getConfig().boat;
  const boatM = getConfig().tileM;
  // A hull, a bow, a deck, a mast and a sail (S17), not a slab. One geometry
  // per pool, so a marina is a hundred boats of one shape rather than a hundred
  // draw calls — the variety is in the colour the pose gives each instance and
  // in the hash the kit built the shape from.
  make("boat", moverGeometry(boatM, "sailBoat", 1, getConfig()), 0xffffff, 96);
  // A boat at a berth has its sail FURLED, and a cargo ship is not a ferry with
  // a different colour on it — two more pools, because one geometry cannot be
  // two shapes and `boats.js` already knows which of its boats is which.
  make("moored", moverGeometry(boatM, "moored", 1, getConfig()), 0xffffff, 32);
  make("ferry", moverGeometry(boatM, "ferry", 1, getConfig()), 0xffffff, 16);
  make("cargo", moverGeometry(boatM, "cargo", 1, getConfig()), 0xffffff, 16);
  make("wake", flatGeometry(styleName, 3.4 / boatM, 5 / boatM, 0), 0xffffff, 160);
  // The airport (T5b): one aircraft at a time and a radar head that turns.
  // Both are posed from modules node can load — `client/life/plane.js` and the
  // shape's `radar` point — and the radar's motion is the rotor's about the
  // other axis.
  const air = getConfig().airport;
  make("plane", planeGeometry(getConfig().tileM, air), 0xffffff, 8);
  make("radar", radarGeometry(getConfig().tileM, air), 0xffffff, 16);
  addMotion(pools.radar.material, "radar");
  const carriage = getConfig().rail;
  const tileM = getConfig().tileM;
  // A body on two bogies with a window band down each side, and an ENGINE with
  // a cab at the head of it (S17). Two pools, because a cab is a shape.
  make("train", moverGeometry(tileM, "carriage", 1, getConfig()), 0xffffff, 64);
  make("loco", moverGeometry(tileM, "locomotive", 1, getConfig()), 0xffffff, 16);
  // Burnt GROUND: flat, like the lawn quad. It was a 0.14-tile slab — a solid
  // block 2.8 m tall covering most of the tile — which is why a ruin has always
  // read as a dark box, and which buried B1b's walls and rubble inside it.
  make("ruin", flatGeometry(styleName, 1, 1, 0.05), 0xffffff, 6000);
  // What is left standing of a burnt-out building (B1b): one tile of wall, and
  // rubble on the plot. Scaled per instance — a segment's height is what the
  // fire left of it, which is the difference between a ruin and a roofless box.
  make("ruinWall", slabGeometry(styleName, 1, 1, 0.02), 0xffffff, 8000);
  make("rubble", slabGeometry(styleName, 0.1, 1, 0.1), 0xffffff, 12000);
  // A garden plot under every house. In the reference this is doing far more
  // work than it looks: it is what stops a suburb reading as buildings dropped
  // onto a road surface, and it is why the green there is foreground rather
  // than leftover background.
  make("lawn", flatGeometry(styleName, 1, 1, 0.055), 0xffffff, 12000);
  // The rest of the front garden (slice V6). The lawn alone reads as a green
  // rectangle; what makes it a garden is a boundary and a way in. Both are
  // instanced per lot, so a suburb costs two more instances a house.
  // A hedge ACROSS THE FRONTAGE, not a ring: at city zoom the two side hedges
  // are behind the house and the back one is never seen, so a ring is three
  // instances of nothing. One per lot.
  // Hedgerows round the fields (S2) share it, so it holds both.
  make("hedge", slabGeometry(styleName, 1, 0.1, 0.07), 0xffffff, 30000);
  make("path", flatGeometry(styleName, 0.16, 0.5, 0.06), 0xffffff, 12000);
  // A park's benches and pond, and a back garden's bed and shed (S5).
  make("bench", benchGeometry(), 0xffffff, 2000);
  make("pond", pondGeometry(), 0xffffff, 400);
  make("shed", shedGeometry(), 0xffffff, 8000);
  make("bed", flatGeometry(styleName, 1, 1, 0.062), 0xffffff, 12000);

  // The overlay pass. One tint quad per tile, plus a per-band MARK — a dot, a
  // bar, a cross — because §16 and §30 both say never colour alone, and a
  // legend under the map does not help someone comparing two tiles in it.
  //
  // Four pools, whichever overlay is showing, so the cost of an overlay does
  // not depend on which one it is.
  // No `ovl` pool. The wash is a byte plane on the terrain material now
  // (ruling 041, slice V7): it followed the ground for nothing, it costs one
  // upload on toggle instead of 24,000 quads a frame, and the mean-of-four-
  // corners float that V4 left behind is gone. The MARKS stay instanced,
  // seated on `heightAt` — never colour alone (art-direction §1.6).
  make("ovlGood", flatGeometry(styleName, 0.2, 0.2, 0.08), 0xffffff, 24000);
  make("ovlFair", flatGeometry(styleName, 0.5, 0.14, 0.08), 0xffffff, 24000);
  make("ovlSevere", flatGeometry(styleName, 0.62, 0.14, 0.08), 0xffffff, 24000);

  // One pool per (category, variant, detail tier). Only one tier is populated
  // at a time — an orthographic camera puts every building at the same zoom —
  // so the extra pools cost memory, not draw calls.
  const measured = { building: {}, tree: {} };
  for (const tier of [TIER.FULL, TIER.SHAPE, TIER.BLOCK]) {
    let sample = 0;
    for (const kind of ["residential", "commercial", "industrial", "civic"]) {
      const geometries = buildingVariants(kind, tier);
      const capacity = kind === "civic" ? 1200 : 6000;
      for (let v = 0; v < geometries.length; v += 1) {
        const { walls, roof } = geometries[v];
        make(`${kind}${v}_${tier}`, walls, 0xffffff, capacity);
        sample += triangleCount(walls);
        // The roof is a second mesh sharing the walls' matrix, so it can take
        // its own colour. It costs one draw call per variant, not per building.
        if (roof) {
          make(`${kind}${v}_${tier}_roof`, roof, 0xffffff, capacity);
          sample += triangleCount(roof);
        }
      }
    }
    measured.building[tier] = Math.round(sample / 16);

    const trees = treeVariants(tier);
    let treeSample = 0;
    for (let v = 0; v < trees.length; v += 1) {
      make(`tree${v}_${tier}`, trees[v], 0xffffff, 14000);
      // Sway (S6): a vertex offset by height and a slow sine, per variant's
      // own height so a tall pine and a squat oak move alike.
      trees[v].computeBoundingBox();
      addMotion(pools[`tree${v}_${tier}`].material, "sway", Math.max(0.05, trees[v].boundingBox.max.y));
      treeSample += triangleCount(trees[v]);
    }
    measured.tree[tier] = Math.round(treeSample / trees.length);
  }
  const cars = carVariants();
  // The near kit, one pool a body (B3a). The item's own rule: "the L2 pool
  // keeps its two-box silhouette" — a car from the air is four pixels, and a
  // hundred triangles each puts the frame's ESTIMATE 28% over what it draws,
  // which costs the whole city a rung of the ladder (the over-charging half of
  // ruling 019's amendment).
  const nearCars = carVariants(2);
  // Twice what the parked cars ever needed: the moving ones (V1) share these
  // pools, and the High tier does not cap them. A pool that overflows drops
  // instances silently, which reads as cars vanishing at the edge of a jam.
  for (let v = 0; v < cars.length; v += 1) make(`car${v}`, cars[v], 0xffffff, 12000);
  for (let v = 0; v < nearCars.length; v += 1) make(`car${v}_near`, nearCars[v], 0xffffff, 2000);
  // People (E7). A quarter of the cars' capacity: the tier caps them at 120 at
  // High and the pool is shared by nothing else, but a pool that overflows
  // drops instances silently — which reads as pedestrians blinking out of a
  // crowd, and is the artefact the cars' oversized pools were sized against.
  const peds = pedVariants();
  for (let v = 0; v < peds.length; v += 1) make(`ped${v}`, peds[v], 0xffffff, 3000);
  // The same people from the air (B7): one pool, twelve triangles a figure,
  // sized for the High tier's six hundred with room for a crowd at a junction.
  make("pedCity", cityPersonGeometry(), 0xffffff, 1500);
  const tufts = tuftVariants();
  for (let v = 0; v < tufts.length; v += 1) make(`tuft${v}`, tufts[v], 0xffffff, 30000);
  // The ground's matter (S2): stones on rock and dirt, a kerb round an empty
  // plot, and a sign on some of them.
  const boulders = boulderVariants();
  for (let v = 0; v < boulders.length; v += 1) make(`boulder${v}`, boulders[v], 0xffffff, 8000);
  make("kerb", flatGeometry(styleName, 1, 0.08, 0.05), 0xffffff, 20000);
  make("sign", signGeometry(), 0xffffff, 3000);
  // The things that move (S6), each on the one clock (`motion-material.js`).
  make("rotor", rotorGeometry(), 0xffffff, 400);
  addMotion(pools.rotor.material, "rotor");
  make("flag", flagGeometry(), 0xffffff, 800);
  addMotion(pools.flag.material, "flag", FLAG_LEN);
  make("crane", craneGeometry(), 0xffffff, 1000);
  addMotion(pools.crane.material, "crane", CRANE_SLEW);
  make("smoke", smokeGeometry(), 0xffffff, 3000);
  addMotion(pools.smoke.material, "smoke", SMOKE_HALF);
  // A building on fire gets its own pool (Q107, A114): the puff count and the
  // opacity are compiled into the shader, so "denser and more opaque for a fire
  // only" is a second material, and a second material is a second pool. The cap
  // is nine puffs on a hundred burning buildings, which no city has ever had.
  make("fireSmoke", smokeGeometry(), 0xffffff, 900);
  addMotion(pools.fireSmoke.material, "fire", SMOKE_HALF);
  // The rain (Q112, A115). Its own pool, posed from `client/world/rain.js` —
  // the placement is pure and tested there, because all three defects B6 found
  // were about WHERE the streaks were and none of them could be seen from
  // inside three.
  make("rain", rainGeometry(RAIN.width / 2), 0xffffff, RAIN.count);
  // Pale and see-through, and not writing depth: a raindrop is water, and a
  // solid grey tile of it in front of the camera is what the first shot of this
  // slice showed. The same two flags the smoke takes.
  pools.rain.material.transparent = true;
  pools.rain.material.opacity = RAIN.opacity;
  pools.rain.material.depthWrite = false;
  make("lamp", lampGeometry(), 0xffffff, 8000);
  // What a car is DOING (B4): brakes at the back, an indicator at the corner.
  // Their own pools, pushed into only for the cars actually showing them, so a
  // city of two hundred cars pays for the dozen that are stopping.
  //
  // UNLIT, for the same reason the headlights are: a lamp shaded by the sun is
  // off at the one hour it exists for. Drawn after the bodies so a lamp sitting
  // on the bumper is not z-fought by it.
  for (const [name, kind] of [["carBrake", "brake"], ["carTurn", "turn"]]) {
    const mesh = new THREE.InstancedMesh(carLampGeometry(kind),
      new THREE.MeshBasicMaterial({ vertexColors: false }), 1200);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(1200 * 3), 3);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    pools[name] = mesh;
  }
  // A signal lens (V8, spec §9.2). Unlit for the same reason a headlight is:
  // a green light that goes off at night is not a light.
  {
    // An OCTAHEDRON, not a sphere. A 6x4 sphere is 36 triangles for something
    // two pixels across, and three hundred of them took the night frame's
    // ladder from "detail dropped" to "silhouettes only" — the lights were
    // being paid for in buildings (V8).
    const lens = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.009),
      new THREE.MeshBasicMaterial({ vertexColors: false }), 6000);
    lens.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    lens.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(6000 * 3), 3);
    lens.count = 0;
    lens.frustumCulled = false;
    scene.add(lens);
    pools.signalLens = lens;
  }
  // Headlights and tail lights (V8, spec §9.1). UNLIT, and that is the point:
  // a lamp lit by the sun is off at night, which is the one hour it exists for.
  // Two quads a car, posed only when `night` is up.
  const lampQuad = new THREE.PlaneGeometry(0.055, 0.02);
  for (const name of ["headlight", "taillight"]) {
    const mesh = new THREE.InstancedMesh(lampQuad, new THREE.MeshBasicMaterial({
      vertexColors: false, transparent: true, opacity: 0.95, depthWrite: false,
      side: THREE.DoubleSide,
    }), 4000);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(4000 * 3), 3);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    pools[name] = mesh;
  }

  // The budget is spent against MEASURED costs, not remembered ones — and the
  // GROUND and the PROPS are measured too now. They were remembered, and the
  // memory went stale the moment a road became a skirted box: the table still
  // said "one upward quad" while three drew twelve, and a prop was priced at 90
  // whatever it was (P35). Last thing in this function, because it can only
  // measure pools that exist.
  const propSample = [
    triangleCount(pools.lamp.geometry),
    ...cars.map(triangleCount),
    ...tufts.map(triangleCount),
  ];
  setCosts({
    ...measured,
    // The SILHOUETTE's cost, because that is what the far cars are drawn with
    // and the far cars are what a frame is full of (B3a).
    car: Math.round(propSample.slice(1, 1 + cars.length).reduce((a, b) => a + b, 0) / cars.length),
    ped: Math.round(peds.map(triangleCount).reduce((a, b) => a + b, 0) / peds.length),
    pedCity: triangleCount(pools.pedCity.geometry),
    // S2: a kerb, and the average of the ground's matter (stones, a sign, a
    // hedgerow piece, an undergrowth tuft), so the estimate prices them as what
    // they are.
    kerb: triangleCount(pools.kerb.geometry),
    groundProp: Math.round([pools.boulder0, pools.boulder1, pools.boulder2, pools.sign, pools.hedge, pools.tuft0]
      .map((m) => triangleCount(m.geometry)).reduce((a, b) => a + b, 0) / 6),
    prop: { 2: Math.round(propSample.reduce((a, b) => a + b, 0) / propSample.length), 1: 0, 0: 0 },
    road: 0,  // painted into the terrain mesh
    deck: triangleCount(pools.deck.geometry),
    marking: triangleCount(pools.mark.geometry),
    pole: triangleCount(pools.wire.geometry),
    wireHub: triangleCount(pools.wireHub.geometry),
    wireArm: triangleCount(pools.wireArm.geometry),
  });

  return pools;
}

function reset(pools) {
  for (const mesh of Object.values(pools)) mesh.count = 0;
}

/** Adds one instance to a pool. Exported for `client/life/`, which poses the
 * moving cars into the same pools the parked ones use — so a car is one
 * instance whether it is driving or parked, and the budget counts it once. */
export function pushInstance(mesh, x, y, z, sx, sy, sz, colour, rotation = 0) {
  push(mesh, x, y, z, sx, sy, sz, colour, rotation);
}

/**
 * Hides the empty pools and counts what is left.
 *
 * EXPORTED, and called again after the traffic has posed (R1.2). The moving
 * cars go into the same pools as the parked ones and they go in AFTER this
 * pass — so a pool whose parked cars were all off screen had `visible = false`
 * written on it and then filled, and every moving car of that variant was
 * invisible. It also means the cars' triangles were missing from the frame's
 * own count of itself.
 */
export function settlePools(pools) {
  let triangles = 0;
  let instances = 0;
  for (const mesh of Object.values(pools)) {
    // An empty pool is hidden rather than drawn with zero instances, so unused
    // tiers cost nothing at all.
    mesh.visible = mesh.count > 0;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    instances += mesh.count;
    if (mesh.visible) triangles += mesh.count * triangleCount(mesh.geometry);
  }
  return { instances, triangles };
}

/** Two colours mixed, `t` of the way from `a` to `b`. */
function mixHex(a, b, t) {
  const ch = (shift) => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

function push(mesh, x, y, z, sx, sy, sz, colour, rotation = 0) {
  const i = mesh.count;
  if (i >= mesh.instanceMatrix.count) return;
  dummy.position.set(x, y, z);
  dummy.scale.set(sx, sy, sz);
  dummy.rotation.set(0, rotation, 0);
  dummy.updateMatrix();
  mesh.setMatrixAt(i, dummy.matrix);
  tint.setHex(colour);
  mesh.instanceColor.setXYZ(i, tint.r, tint.g, tint.b);
  mesh.count = i + 1;
}

/** A streak, tilted (CG94).
 *
 * `push` rotates about Y, which spins a vertical bar on the spot and shows
 * nothing. A lean is a rotation about Z — the streak's own length tipped out of
 * vertical — and the rain's `lean` field had never been spent at all: the pose
 * passed 0 and the comment claimed a wind.
 */
function pushLeaning(mesh, x, y, z, length, colour, lean) {
  const i = mesh.count;
  if (i >= mesh.instanceMatrix.count) return;
  dummy.position.set(x, y, z);
  dummy.scale.set(1, length, 1);
  dummy.rotation.set(0, 0, lean);
  dummy.updateMatrix();
  mesh.setMatrixAt(i, dummy.matrix);
  tint.setHex(colour);
  mesh.instanceColor.setXYZ(i, tint.r, tint.g, tint.b);
  mesh.count = i + 1;
}

// Heights come from the model now (slice V4, ruling 038). See `terrain.js` for
// why the flattening constant went.

/** Triangles in a geometry. An INDEXED geometry has fewer vertices than
 * triangle corners — a PlaneGeometry has four vertices and two triangles — so
 * dividing the vertex count by three undercounts it, and a cost model built on
 * that is wrong in exactly the places that matter most. */
export function triangleCount(geometry) {
  if (geometry.index) return geometry.index.count / 3;
  return geometry.getAttribute("position").count / 3;
}

/** Water mains, as a trace in the surface. Not from the palette: it is the same
 * blue in every style because it stands for water, like the pipe overlay. */

/** Draws one tile of a network as a hub plus an arm towards every neighbour it
 * is joined to.
 *
 * The low four bits of a network tile are its connection mask, in `DIR4`
 * order — the same mask the road renderer turns into centre markings. An arm
 * reaches from the centre to the tile edge, so two neighbouring tiles each draw
 * half and the join is seamless.
 *
 * An isolated tile still gets its hub: a single pole with nothing attached is
 * something the player placed and must be able to see.
 */
function connect(hubPool, armPool, tile, x, y, lift, colour, at) {
  const cx = x + 0.5;
  const cy = y + 0.5;
  push(hubPool, cx, at(cx, cy) + lift, cy, 1, 1, 1, colour);
  const mask = tile & 15;
  for (let d = 0; d < 4; d += 1) {
    if ((mask & (1 << d)) === 0) continue;
    const dir = DIR4[d];
    // Half a tile long, so it stops exactly on the boundary the neighbour's
    // own arm starts from. Rotated a quarter turn when it runs east-west.
    //
    // Sampled at the ARM's own centre rather than at the tile's (slice V4): an
    // arm reaching into the next tile at this tile's height is the flat-layer
    // problem in miniature, and on a slope the run would step.
    const ax = cx + dir.dx * 0.25;
    const az = cy + dir.dy * 0.25;
    push(armPool, ax, at(ax, az) + lift, az,
      1, 1, 1, colour, dir.dx === 0 ? 0 : Math.PI / 2);
  }
}

/** How far the centre markings sit above the road surface, in tile units.
 *
 * It used to be baked into the geometry. Since V4 every lift is applied at push
 * time against a height sampled at the piece's own position, so the whole table
 * of them is in one place and each can be reasoned about against a slope. */
const MARK_LIFT = 0.056;

/** How far a junction's markings stop short of the tile centre.
 *
 * A road does not paint its centre line through a crossroads — the lines stop
 * at the junction and the box is left clear. Without this a T reads as a
 * three-armed star and an X as a plus sign, neither of which is a road. */
const JUNCTION_GAP = 0.22;

/** The centre markings for one road tile, drawn from its connection mask.
 *
 * The mask is the same low four bits the network ribbons read (ruling 030), and
 * the three cases are what a person recognises as a road:
 *
 *   straight — one dash across the tile centre, the lane divider
 *   corner   — two arms meeting AT the centre, so the elbow has no hole in it
 *   T or X   — an arm per approach, stopping short of the middle
 *
 * A stub with one connection or none gets nothing: there is no lane to divide,
 * and a lone dash on the end of a road reads as a mistake.
 *
 * An AVENUE's straight is two dashes at the edges of its median (T1), which is
 * where L3 puts the median's kerbs — so the two levels agree, and from the air
 * the avenue is the heavier line through the grid. Its corners and junctions
 * are the same arms as a street's: the median stops at the junction mouth.
 */
function roadMarkings(pool, mask, x, y, lift, colour, at, medianTiles = 0) {
  const cx = x + 0.5;
  const cy = y + 0.5;
  let bits = 0;
  for (let d = 0; d < 4; d += 1) if (mask & (1 << d)) bits += 1;
  if (bits < 2) return;

  // North and south, or east and west: a road running through.
  const straight = mask === 5 || mask === 10;
  if (straight) {
    const eastWest = (mask & 10) !== 0;
    const spin = eastWest ? Math.PI / 2 : 0;
    for (const side of medianTiles > 0 ? [-1, 1] : [0]) {
      const off = side * medianTiles / 2;
      const mx = cx + (eastWest ? 0 : off);
      const mz = cy + (eastWest ? off : 0);
      push(pool, mx, at(mx, mz) + lift, mz, 1, 1, 0.34, colour, spin);
    }
    return;
  }

  const inner = bits >= 3 ? JUNCTION_GAP : 0;
  const length = 0.5 - inner;
  for (let d = 0; d < 4; d += 1) {
    if ((mask & (1 << d)) === 0) continue;
    const dir = DIR4[d];
    const centre = inner + length / 2;
    // Each arm at its own height (slice V4): a junction on a slope has four
    // approaches at four heights, and one shared y sinks half of them.
    const mx = cx + dir.dx * centre;
    const mz = cy + dir.dy * centre;
    push(pool, mx, at(mx, mz) + lift, mz,
      1, 1, length, colour, dir.dx === 0 ? 0 : Math.PI / 2);
  }
}

export function updateInstances(state, pools, options = {}) {
  reset(pools);
  const styleName = options.style ?? "plain";
  const palette = PALETTES[styleName] ?? PALETTES.plain;
  // Greyer from the air (S3, A80): street furniture, not a coloured network.
  const wireColour = mixHex(palette.wire, 0xa4a6a8, 0.5);
  // A road tile in front of a shop has its cars in the shop's bays (S3); a
  // random one as well parks on top of them.
  const besideShop = (x, y) => {
    for (const d of DIR4) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
      const id = state.tiles.buildingId[ny * state.width + nx];
      if (id !== 0 && model.lotOf(id)?.building.zone === 2) return true;
    }
    return false;
  };
  const model = options.model;
  const tileM = model.tileM;
  /** A tile CENTRE's height, in tile units. Everything that stands on a tile
   * uses this; anything that spans more than one samples at its own position,
   * because a flat quad at its tile's height does not meet its neighbour on a
   * slope (ruling 030's amendment, spec §5.6). */
  const ground = (index) => {
    const x = index % state.width;
    const y = (index - x) / state.width;
    return model.heightAt((x + 0.5) * tileM, (y + 0.5) * tileM) / tileM;
  };
  /** Any point's height, in tile units, from tile coordinates. */
  const at = (x, z) => model.heightAt(x * tileM, z * tileM) / tileM;
  /** The MEAN of a tile's four corners, in tile units.
   *
   * A flat quad covering a whole tile cannot follow a slope, and there is no
   * placement that is right on a cliff — only a least wrong one. Seating it on
   * the highest corner was tried and is worse than it sounds: on the steepest
   * slope of a `hilly` map the overlay hovered as a visible sheet above the
   * grass, which reads as a bug rather than as a diagnostic. The mean grazes
   * the surface instead, half in and half out, which at a glance reads as a
   * wash lying on the ground.
   *
   * The zone tint took the other way out and stopped being a quad at all
   * (`world/ground-colour.js`); the overlay cannot, because it is toggled at
   * runtime and folding it into the mesh would rebuild every chunk on every
   * switch. Recorded in spec §5.6 and as a question. */
  const tileMid = (x, y) => (
    model.cornerHeightAt(x, y) + model.cornerHeightAt(x + 1, y)
    + model.cornerHeightAt(x, y + 1) + model.cornerHeightAt(x + 1, y + 1)
  ) / 4 / tileM;
  const showOwner = options.territory === true;
  // The LOD plan decides what exists this frame. Callers may still force
  // things off (reduced-effects mode), but never on.
  const plan = options.plan ?? { buildings: TIER.FULL, treeDetail: TIER.FULL, trees: true, props: true };
  // A plan per CHUNK, not per frame (slice V5, spec §8.2).
  //
  // An orthographic camera puts every tile at the same size, so one plan for the
  // frame was the whole truth. A perspective camera does not, and drawing the
  // horizon at the same fidelity as the tile under the cursor is most of a
  // frame spent on things a pixel wide. A chunk's plan is the frame's plan with
  // whatever that chunk's own distance cannot resolve taken away — never
  // anything added back, so a far chunk can never come out finer than a near
  // one.

  const chunkPlans = new Map();
  const planAt = (x, y) => {
    // `usesChunkPlans` rather than a comparison here: `lod.js`'s estimate asks
    // the same question and the two must give the same answer, or the ladder is
    // pricing a frame nobody draws (F1).
    if (options.canvasHeight === undefined || !usesChunkPlans(plan.mode)) return plan;
    const key = ((y / CHUNK) | 0) * 4096 + ((x / CHUNK) | 0);
    let found = chunkPlans.get(key);
    if (found) return found;
    const cx = (((x / CHUNK) | 0) + 0.5) * CHUNK;
    const cz = (((y / CHUNK) | 0) + 0.5) * CHUNK;
    found = planForChunk(plan, tilePixels(options.view, options.canvasHeight, { x: cx, z: cz }));
    chunkPlans.set(key, found);
    return found;
  };

  // Chunks the street cache has actually baked. Inside one, the L2 street
  // furniture is not drawn: the baked group carries the real markings, poles
  // and wires, and a pipe is underground (slice E3).
  const baked = options.bakedChunks;
  const country = options.model ? countrysideFor(state, options.model) : undefined;
  const isBaked = (x, y) => baked !== undefined
    && baked.has(((y / CHUNK) | 0) * 4096 + ((x / CHUNK) | 0));
  /** The same question for a LOT, by the one rule (R2): its centre's chunk, not
   * its anchor tile's. */
  const lotIsBaked = (lot) => {
    if (baked === undefined || !lot) return false;
    const owner = chunkOfLot(lot);
    return baked.has(chunkKey(owner.cx, owner.cy));
  };

  const bounds = options.bounds;


  // Only what the camera can see. Everything below is per-tile work, and on a
  // 128x128 region at street zoom that is 16k tiles of which perhaps 300 are
  // visible.
  const x0 = bounds ? Math.max(0, Math.floor(bounds.x0)) : 0;
  const x1 = bounds ? Math.min(state.width - 1, Math.ceil(bounds.x1)) : state.width - 1;
  const y0 = bounds ? Math.max(0, Math.floor(bounds.y0)) : 0;
  const y1 = bounds ? Math.min(state.height - 1, Math.ceil(bounds.y1)) : state.height - 1;

  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const index = y * state.width + x;
      const h = ground(index);
      // This tile's chunk decides what it may draw; under orthographic every
      // chunk gets the frame's plan and nothing changes.
      const local = planAt(x, y);
      const drawn = !isBaked(x, y);
      const markings = drawn && local.markings !== false;
      const poles = drawn && local.poles !== false;
      const networks = drawn && local.networks !== false;
      // Street furniture is gated on `drawn` like the markings and the networks
      // are (R2, finding 10). It was not, so inside a baked chunk the L2 lamp
      // and parked-car pass still ran on top of the L3 one — which is why E5's
      // screenshots showed lamps while its prop pass was building nothing at
      // all. And the parked car sits 5.2 m from the centre line, which at L3 is
      // on the PAVEMENT: the carriageway is 4 m half-width.
      const props = drawn && local.props !== false && options.props !== false;
      // Tufts are on GRASS, which no baked chunk draws, so they stay.
      const grassDetail = local.props !== false && options.props !== false;

      if (state.tiles.road[index] & NET_PRESENT) {
        // Except over water, where the terrain mesh is the riverbed and the
        // road is a deck above it (S13). Ungated by tier and by `markings`: a
        // crossing with no deck is a hole in the city at every zoom, and there
        // are a handful of these tiles in a city rather than thousands.
        const terrain = state.tiles.terrain[index];
        if (terrain === TERRAIN_WATER || terrain === TERRAIN_SHALLOW) {
          const deckWidth = (getConfig().road.width + 2 * getConfig().road.sidewalk) / getConfig().tileM;
          const eastWest = (state.tiles.road[index] & 10) !== 0;
          const top = at(x + 0.5, y + 0.5);
          push(pools.deck, x + 0.5, top - getConfig().road.deckDepth / getConfig().tileM, y + 0.5,
            eastWest ? 1 : deckWidth, 1, eastWest ? deckWidth : 1, palette.road);
        }
        // The road surface itself is the terrain mesh's colour; only the
        // markings are instanced. Below a few pixels a tile they are invisible
        // and there are thousands of them.
        if (markings) {
          roadMarkings(pools.mark, state.tiles.road[index] & 15, x, y, MARK_LIFT, palette.roadMark, at,
            (state.tiles.road[index] & NET_AVENUE) !== 0 ? getConfig().road.avenue.median / getConfig().tileM : 0);
        }
      }
      // Zoned ground is a COLOUR of the terrain mesh since V4, not a quad on
      // top of it — see `client/world/ground-colour.js`.

      // Wire and pipe are drawn like roads are: joined. The connection mask is
      // the low four bits the network pass already maintains, so an arm is
      // drawn towards each neighbour that is actually part of the same run and
      // the line closes across the tile boundary.
      if (networks && (state.tiles.wire[index] & NET_PRESENT)) {
        // ABOVE the road surface (0.05), not under it. Both networks were drawn
        // below it, so a run crossing a street broke in two — the boundary gap
        // again, one tile wide (P33).
        connect(pools.wireHub, pools.wireArm, state.tiles.wire[index], x, y, 0.07, wireColour, at);
        // A pole per tile is a picket fence down every street, and it buries
        // the city in clutter — every third, and only where one is resolvable.
        if (poles && ((x + y) % 3 === 0)) {
          push(pools.wire, x + 0.5, h, y + 0.5, 1, 1, 1, palette.wire);
        }
      }
      // The rail line (T2). ABOVE the road surface, like the wire, so a level
      // crossing shows the track across the street rather than under it.
      //
      // Gated on `drawn` like every other L2 network again (T3): a baked chunk
      // lays real track now — ballast, sleepers and two rails — so the flat
      // quad underneath it would be a second railway in the same place. T2
      // shipped it ungated, deliberately and with the reason in the comment,
      // because until this slice nothing else drew a line at all.
      if (networks && (state.tiles.rail[index] & NET_PRESENT)) {
        connect(pools.railHub, pools.railArm, state.tiles.rail[index], x, y, 0.06, palette.rail, at);
      }
      if (state.tiles.flags[index] & FLAG_RUINED) {
        // The burnt ground itself. The walls and the rubble that stand on it
        // are drawn per PLOT below, because a ruin is what is left of one
        // building and four slabs in a square are not that (B1b).
        push(pools.ruin, x + 0.5, h, y + 0.5, 1, 1, 1, charTint(0x6b625a));
      }

      const paved = (state.tiles.road[index] & NET_PRESENT) !== 0;
      if (paved && props) {
        // Street furniture and parked cars, placed off the centre line and
        // aligned to the road. A road with nothing on it reads as a corridor;
        // a road with a lamp and a parked car reads as a street.
        const mask = state.tiles.road[index] & 15;
        const horizontal = (mask & 2) !== 0 || (mask & 8) !== 0;
        const roll = jitter(index, 41);
        if (roll > 0.72) {
          const side = jitter(index, 43) > 0.5 ? 0.34 : -0.34;
          const lx = x + 0.5 + (horizontal ? 0 : side);
          const lz = y + 0.5 + (horizontal ? side : 0);
          push(pools.lamp, lx, at(lx, lz), lz,
            1, 1, 1, palette.lamp ?? 0x9aa0a6, horizontal ? 0 : Math.PI / 2);
        } else if (roll > 0.44 && !besideShop(x, y)) {
          const side = jitter(index, 47) > 0.5 ? 0.26 : -0.26;
          const v = Math.floor(jitter(index, 53) * CAR_VARIANTS) % CAR_VARIANTS;
          const px = x + 0.5 + (horizontal ? (jitter(index, 59) - 0.5) * 0.5 : side);
          const pz = y + 0.5 + (horizontal ? side : (jitter(index, 61) - 0.5) * 0.5);
          push(pools[`car${v}`], px, at(px, pz), pz,
            1, 1, 1, CAR_COLOURS[Math.floor(jitter(index, 67) * CAR_COLOURS.length)],
            horizontal ? 0 : Math.PI / 2);
        }
      }

      // Grass detail. The reference's fields are covered in tufts and flowers,
      // and they are most of the reason its ground does not look like a
      // bedsheet. Sparse enough to stay cheap, dense enough to read.
      if (grassDetail && !paved && state.tiles.buildingId[index] === 0
        && (state.tiles.terrain[index] === TERRAIN_GRASS || state.tiles.terrain[index] === TERRAIN_MARSH)) {
        const count = jitter(index, 71) > 0.55 ? 2 : 1;
        for (let k = 0; k < count; k += 1) {
          const v = Math.floor(jitter(index, 73 + k) * TUFT_VARIANTS) % TUFT_VARIANTS;
          const tx = x + 0.12 + jitter(index, 79 + k) * 0.76;
          const tz = y + 0.12 + jitter(index, 83 + k) * 0.76;
          push(pools[`tuft${v}`], tx, at(tx, tz), tz,
            1, 0.8 + jitter(index, 89 + k) * 0.6, 1,
            v === 1 ? FLOWER_COLOURS[Math.floor(jitter(index, 97 + k) * FLOWER_COLOURS.length)]
              : palette.terrain[TERRAIN_GRASS], jitter(index, 101 + k) * Math.PI * 2);
        }
      }

      // The ground's matter (S2, D4 finding 1): stones on rock, a few on dirt,
      // undergrowth in the woods, reeds in the marsh, hedgerows between the
      // fields and a kerb round an empty plot. On the props rung like the
      // tufts, and drawn inside baked chunks too — the baker places none of it.
      // `countScene` charges each at the rate it is placed here.
      if (grassDetail && !paved && state.tiles.buildingId[index] === 0) {
        const terrain = state.tiles.terrain[index];
        if (terrain === TERRAIN_ROCK) {
          const n = jitter(index, 151) > 0.5 ? 2 : 1;
          for (let k = 0; k < n; k += 1) {
            const v = Math.floor(jitter(index, 157 + k) * BOULDER_VARIANTS) % BOULDER_VARIANTS;
            const bx = x + 0.15 + jitter(index, 163 + k) * 0.7;
            const bz = y + 0.15 + jitter(index, 167 + k) * 0.7;
            push(pools[`boulder${v}`], bx, at(bx, bz), bz, 1, 1, 1,
              palette.terrain[TERRAIN_ROCK], jitter(index, 173 + k) * Math.PI * 2);
          }
        } else if (terrain === TERRAIN_DIRT && jitter(index, 179) < 0.6) {
          const bx = x + 0.2 + jitter(index, 181) * 0.6;
          const bz = y + 0.2 + jitter(index, 183) * 0.6;
          push(pools.boulder0, bx, at(bx, bz), bz, 0.6, 0.5, 0.6,
            palette.terrain[TERRAIN_ROCK], jitter(index, 185) * Math.PI * 2);
        } else if (terrain === TERRAIN_FOREST) {
          const ux = x + 0.15 + jitter(index, 187) * 0.7;
          const uz = y + 0.15 + jitter(index, 189) * 0.7;
          push(pools.tuft0, ux, at(ux, uz), uz, 1.4, 1.1, 1.4,
            palette.tree ?? palette.terrain[TERRAIN_FOREST], jitter(index, 193) * Math.PI * 2);
        } else if (terrain === TERRAIN_MARSH) {
          const rx = x + 0.2 + jitter(index, 195) * 0.6;
          const rz = y + 0.2 + jitter(index, 197) * 0.6;
          push(pools.tuft0, rx, at(rx, rz), rz, 0.8, 2.2, 0.8, REED, jitter(index, 199) * Math.PI * 2);
        }
        // Each hedgerow once: the east and south edges of the tile it bounds.
        const field = country ? country.at(x, y) : undefined;
        if (field) {
          if (field.hedge[1]) push(pools.hedge, x + 1, at(x + 1, y + 0.5), y + 0.5, 1, 1, 1, HEDGEROW, Math.PI / 2);
          if (field.hedge[2]) push(pools.hedge, x + 0.5, at(x + 0.5, y + 1), y + 1, 1, 1, 1, HEDGEROW, 0);
        }
        // An empty plot's kerb, in the zone's own colour, on every edge it does
        // not share with the same kind of plot — the "this is zoned" the ground
        // no longer says across the whole tile (Q73) — and a sign on a quarter.
        const zone = state.tiles.zone[index];
        if (zone !== 0) {
          const kerb = palette.zone[zone] ?? 0x888888;
          const same = (nx, ny) => nx >= 0 && ny >= 0 && nx < state.width && ny < state.height
            && state.tiles.zone[ny * state.width + nx] === zone
            && state.tiles.buildingId[ny * state.width + nx] === 0
            && (state.tiles.road[ny * state.width + nx] & NET_PRESENT) === 0;
          if (!same(x, y - 1)) push(pools.kerb, x + 0.5, at(x + 0.5, y + 0.04), y + 0.04, 1, 1, 1, kerb, 0);
          if (!same(x, y + 1)) push(pools.kerb, x + 0.5, at(x + 0.5, y + 0.96), y + 0.96, 1, 1, 1, kerb, 0);
          if (!same(x - 1, y)) push(pools.kerb, x + 0.04, at(x + 0.04, y + 0.5), y + 0.5, 1, 1, 1, kerb, Math.PI / 2);
          if (!same(x + 1, y)) push(pools.kerb, x + 0.96, at(x + 0.96, y + 0.5), y + 0.5, 1, 1, 1, kerb, Math.PI / 2);
          if (jitter(index, 191) < 0.25) push(pools.sign, x + 0.5, at(x + 0.5, y + 0.2), y + 0.2, 1, 1, 1, 0xf2efe6, 0);
        }
      }
    }
  }

  // Parked cars in their bays in front of the shops (S3), at every zoom: a car
  // is not baked, so near the camera it is posed here like a moving one.
  for (const bay of streetProps(model).bays) {
    const tx = Math.floor(bay.x / getConfig().tileM);
    const ty = Math.floor(bay.z / getConfig().tileM);
    if (!inBounds(bounds, tx, ty) || planAt(tx, ty).props === false || options.props === false) continue;
    const key = Math.round(bay.x * 3 + bay.z * 7);
    if (jitter(key, 97) < 0.35) continue;   // an empty bay now and then
    const v = Math.floor(jitter(key, 53) * CAR_VARIANTS) % CAR_VARIANTS;
    const px = bay.x / getConfig().tileM;
    const pz = bay.z / getConfig().tileM;
    push(pools[`car${v}`], px, at(px, pz), pz, 1, 1, 1, CAR_COLOURS[Math.floor(jitter(key, 67) * CAR_COLOURS.length)],
      Math.abs(bay.along.x) >= Math.abs(bay.along.z) ? 0 : Math.PI / 2);
  }

  // Trees (V8, S5), from the city's one list (`world/foliage.js`): the wood's,
  // the shore's willows, and the ones a lot plants — a street tree in front of
  // a shop, an orchard row, a park's ring. Species, size, offset and spin are
  // all hashed, so a wood looks planted rather than tiled and none of it has
  // to be remembered. `drawn`, like the markings and the props: inside a baked
  // chunk the real trees are in the group, and drawing these as well is two
  // trees in one place (V8).
  const forest = treesFor(state, model);
  for (const t of forest.list) {
    const tx = Math.floor(t.x / forest.tileM);
    const ty = Math.floor(t.z / forest.tileM);
    if (!inBounds(bounds, tx, ty) || isBaked(tx, ty)) continue;
    const local = planAt(tx, ty);
    if (local.trees === false || options.trees === false) continue;
    const rx = t.x / forest.tileM;
    const rz = t.z / forest.tileM;
    push(pools[`tree${t.variant}_${local.treeDetail}`], rx, at(rx, rz), rz,
      t.scale, t.scale, t.scale, TREE_COLOURS[t.kind] ?? palette.tree ?? palette.terrain[TERRAIN_FOREST], t.spin);
  }

  // The rain (Q112, A115). B6's attempt drew 1,140 instances the frame counted
  // and no camera ever saw; this one poses from a pure module whose placement a
  // node test can read, and `rain_shots` reads back the first instance's matrix
  // rather than the pool's count — a count is not a picture.
  if (options.raining === true && rainsAt(options.view)) {
    // **The rain arrives with the weather** (CG93). `raining` was
    // `timeOfDay.name === "rain"` — the TARGET hour — so all 700 streaks
    // appeared in the first frame of the choice while the light took a second
    // to fade, and vanished at once on leaving. The blend is how far the light
    // has come, and the pool's opacity follows it, so the shower fades in and
    // out with the sky it belongs to.
    const blend = options.rainBlend ?? 1;
    pools.rain.material.opacity = RAIN.opacity * Math.max(0, Math.min(1, blend));
    const eye = options.eye;
    const streaks = streaksAround(eye, (options.now ?? 0) / 1000, RAIN);
    for (const s of streaks) {
      // **The lean is spent** (CG94): the pose passed 0 and the field was
      // decoration. `push`'s last argument is a rotation about Y, which turns a
      // streak on the spot and does nothing visible to a vertical bar — the
      // tilt belongs to the instance's own matrix, so it is a Z rotation.
      pushLeaning(pools.rain, s.x, s.y, s.z, s.length, RAIN.colour, s.lean);
    }
  }
  // --- what the fire left (B1b) ---------------------------------------------
  //
  // Per PLOT, not per tile: the engine removes the building and flags the
  // ground it stood on, so the burnt footprint is all that is left to read, and
  // four ruined tiles of one house are one ruin. Walls around the plot's own
  // outline, broken where the fire took them, with rubble inside.
  for (const plot of ruinPlots(state, x0, y0, x1 + 1, y1 + 1)) {
    // A baked chunk builds its own ruin (`bakeRuins`), and drawing this one as
    // well is the same wall twice with z-fighting down every face — the rule
    // the lots have followed since E5.
    if (isBaked(plot.x0, plot.y0)) continue;
    for (const wall of ruinWalls(plot)) {
      const wx = (wall.x0 + wall.x1) / 2;
      const wz = (wall.y0 + wall.y1) / 2;
      const along = wall.x1 - wall.x0 > 0;
      push(pools.ruinWall, wx, at(wx, wz), wz,
        1, wall.height / tileM, 1, charTint(palette.terrain[TERRAIN_DIRT] ?? 0x8b7d6b, 0.35),
        along ? 0 : Math.PI / 2);
    }
    for (const piece of rubbleOf(plot)) {
      push(pools.rubble, piece.x, at(piece.x, piece.y), piece.y,
        1, piece.h / tileM, 1, charTint(0xa4998c, 0.45), piece.turn);
    }
  }

  for (const building of state.buildings) {
    if (!inBounds(bounds, building.x, building.y)) continue;
    const cx = building.x + building.w / 2;
    const cz = building.y + building.h / 2;
    // Seated on the LOWEST corner of its lot (ruling 038), which is what the
    // model already computed. Seating on the tile's own height put a building
    // that spans a slope half in the air at one corner and half buried at the
    // other; a plinth makes the difference up, and under the lawn that reads
    // as the ground the house was cut into.
    const lot = model.lotOf(building.id);
    const h = lot ? lot.seat / tileM : at(cx, cz);

    // Zone and value tier set the family; the model sets the individual —
    // variant, colour, roof, height, spin — from the building's id, so the
    // box drawn here and the facade drawn at street level are the same house
    // (ruling 032).
    const family = familyColour(building, palette, showOwner, ZONE_NONE);
    // WITH the clock: a building's age decides whether it is a shell with a
    // scaffold round it (B2), and `state.tick` is the only place that lives.
    const p = buildingParams(building, palette, family, showOwner, state.tick);
    // A building with fire behind its walls (B1b). The colour is the building's
    // own pushed toward ember, so a burning brick house is still a brick house.
    const alight = isBurning(state, building);
    if (alight) {
      p.colour = emberTint(p.colour);
      p.roof = emberTint(p.roof);
    }
    // A civic box turns to face its street, like the facade it stands in for
    // (S1). Every other category keeps the hashed spin: a house has a front
    // door on its frontage already, and a shop's sign is on its own edge.
    const spin = p.kind === "civic" ? civicSpin(lot?.frontage, building.def) * (Math.PI / 2) : p.spin;
    // The lawn takes the building's seat, not its own tile's height: it is the
    // ground the house was cut into, so on a slope the uphill half of it is
    // buried and that is what a plinth looks like from above (spec §5.6).
    // Scaled (w, 1, h): the quad's DEPTH is its z. It was (w, h, 1), which on
    // a two-deep lot drew the lawn one tile deep and at twice its lift — over
    // the back garden's bed and shed (S5). And not on a BAKED lot (R5): its
    // lift is 0.055 of a tile, which at street scale is 1.1 m, and it showed
    // as a pale band through every house's ground floor and over a baked
    // park's own lawn and path. A baked lot stands on the ground the chunk
    // draws. An instanced park keeps it: its one-colour kit is a grey slab.
    if (p.lawn && !lotIsBaked(lot)) {
      push(pools.lawn, cx, h, cz, building.w, 1, building.h, p.lawn);
    }
    // A works' yard, the same quad in hardstanding (S16c). The baked chunks
    // draw their own, which follows the ground as a mesh — this is the one the
    // air sees, and the air is where "sheds on a lawn" was spotted.
    if (p.yard && !lotIsBaked(lot)) {
      push(pools.lawn, cx, h, cz, building.w, 1, building.h, p.yard);
    }
    // The rest of the front garden (slice V6): a boundary and a way in. Both
    // sit on the lot's own seat like the lawn, and both are skipped inside a
    // baked chunk, where E5's prop pass draws the real thing.
    if (p.garden && !lotIsBaked(lot)) {
      // The hedge stands on the lot line and the path crosses the setback to
      // the door. Both in the same +z direction the kit puts the door in, and
      // both rotated with the house so a spun one keeps its own front. A wall
      // (S5) is the same slab, lower and in stone.
      const rise = p.garden.fence === "wall" ? 0.7 : 1;
      push(pools.hedge, cx, h, cz + building.h / 2 - 0.03, building.w * 0.9, rise, 1, p.garden.hedge, p.spin);
      push(pools.path, cx, h, cz + building.h / 2 - p.setback / 2, 1, 1, p.setback * 2, p.garden.path, p.spin);
    }

    // Ambient motion (S6). Before the baked-lot `continue`: close to the camera
    // a lot is baked, and skipping it there took the rotor and the smoke away
    // at exactly the zooms where motion is seen. Each lot is posed in the frame
    // its building was drawn in — the street builder's for a baked lot, the
    // instanced kit's otherwise — so a rotor sits on its nacelle either way.
    if (planAt(building.x, building.y).props !== false) {
      const baked = lotIsBaked(lot);
      const tileM = getConfig().tileM;
      // What a bench, a shed or a bed stands on: the lawn quad where there is
      // one, the ground on a baked lot — where the quad is not drawn and its
      // 1.1 m would leave them floating (R5).
      const standOn = baked ? 0 : LAWN_TOP;
      const depthL2 = (building.h - p.setback) * 0.98;
      const bzL2 = cz - p.setback / 2;
      const c = Math.cos(spin);
      const s = Math.sin(spin);
      const civicAt = (m) => {
        if (baked) {
          const at = civicPointOnLot(lot, p, m);
          return { x: at.x / tileM, y: at.y / tileM, z: at.z / tileM, turn: at.turn, scale: at.scale / tileM / CIVIC_W };
        }
        const lx = m.x * CIVIC_W * building.w * 0.98;
        const lz = m.z * CIVIC_W * depthL2;
        return { x: cx + lx * c + lz * s, y: h + m.y * CIVIC_W * 2 * p.height, z: bzL2 - lx * s + lz * c,
          turn: spin, scale: building.w * 0.98 };
      };
      // `scale` because a building on fire is not a chimney (B1b). A puff is
      // `SMOKE_HALF` — 1.6 m across, about four pixels at city zoom — which is
      // why neither this smoke nor the coal plant's has ever been visible in a
      // shot: `smoke-S6-smoke-t2.png` has the plant dead centre and nothing
      // above it. The gate counted instances; nobody had looked.
      const puffs = (at, colour, scale = 1, pool = pools.smoke, spec = MOTION.smoke) => {
        for (let k = 0; k < spec.puffs; k += 1) {
          push(pool, at.x, at.y, at.z, scale, scale, scale, colour, 0);
        }
      };
      if (p.kind === "civic" && p.state.phase === "standing") {
        const shape = civicShape(building.def);
        if (shape.hub) {
          const at = civicAt(shape.hub);
          push(pools.rotor, at.x, at.y, at.z, at.scale, at.scale, at.scale, 0xf4f4f0, at.turn);
        }
        // The airport's radar (T5b): the same arrangement, about the other
        // axis, and NOT scaled by the lot — a six-tile lot would make a
        // thirty-metre radar head.
        if (shape.radar) {
          const at = civicAt(shape.radar);
          push(pools.radar, at.x, at.y, at.z, 1, 1, 1, 0xe8e8ea, at.turn);
        }
        for (const e of shape.emits ?? []) puffs(civicAt(e), 0xdcdcd6);
        if (shape.flag) {
          const at = civicAt({ x: 0, y: civicHeight(building.def), z: 0 });
          push(pools.flag, at.x, at.y, at.z, 1, 1, 1, FLAGS[building.id % FLAGS.length], at.turn);
        }
      }
      // A park (S5): two benches beside its path and, on a big one, a pond —
      // in the same frame as the lawn they stand on.
      if (building.def === "park" && p.state.phase === "standing") {
        for (const [ux, uz] of [[-0.24, -0.35], [0.24, 0.35]]) {
          const at = civicAt({ x: ux, y: 0, z: uz });
          push(pools.bench, at.x, h + standOn, at.z, 1, 1, 1, 0x7a5a3c, at.turn + (ux < 0 ? Math.PI / 2 : -Math.PI / 2));
        }
        // Its path, in path colour. The L2 civic mesh takes ONE instance
        // colour and every part is a shade of it, so a park's path was a shade
        // of its lawn and could not be seen. A baked park builds its own.
        if (!baked) {
          push(pools.path, cx, h, cz, 1, 1, building.h * 1.9,
            palette.civic ?? 0xcfc8b8, spin);
        }
        if (parkHasPond(building)) {
          const at = civicAt({ x: 0.45, y: 0, z: -0.42 });
          const r = 0.55 * CIVIC_W * at.scale;
          push(pools.pond, at.x, h + standOn, at.z, r, 1, r, 0x5b8fa8, 0);
        }
      }
      // A back garden (S5): a bed along the house and a shed in the far
      // corner, from the lot's own metres — the frame both passes share.
      if (p.kind === "residential" && lot) {
        for (const g of backGardens(lot)) {
          // Clear of the eaves — 1.6 m off the back wall, or the middle of a
          // narrow strip; at a metre the roof hid it from every city camera.
          const bed = g.at(0.35, Math.min(1.6, g.depth / 2) / g.depth);
          // Its lift is in the geometry; on a baked lot a tenth of it.
          push(pools.bed, bed.x / tileM, h, bed.z / tileM, (g.width * 0.45) / tileM, baked ? 0.1 : 1, 1.2 / tileM,
            BEDS[g.id % BEDS.length], g.turn);
          if (g.shed) {
            // The middle of a narrow strip; towards the back of a deep one.
            const shed = g.at(0.82, g.depth < 3.5 ? 0.5 : 0.72);
            push(pools.shed, shed.x / tileM, h + standOn, shed.z / tileM, 1, 1, 1, 0x8a6e52, g.turn);
          }
        }
      }
      if (p.state.phase === "site") {
        push(pools.crane, building.x + 0.18, h, building.y + 0.18, 1, 1, 1, 0xe8b830,
          jitter(building.id, 211) * Math.PI * 2);
      }
      // From the TILES, not from the record: `building.flags` is created as 0
      // by `development.js` and written by nothing in the engine, so this test
      // has been false since S6 and the smoke §9.4b describes has never drawn
      // (B1b). The lane may not touch `engine/` (ruling 037).
      if (isBurning(state, building)) {
        // From the roof, in METRES, both ways round (B1b).
        //
        // The instanced branch was `h + p.height`, which adds a geometry SCALE
        // to a height in tile units: on a two-storey house that put the column
        // 28 m above its roof, off the top of the frame. It has been wrong since
        // S6 and nobody saw it, because a puff is 1.6 m across and the gate
        // counted instances. The baked branch already did the metre arithmetic,
        // so now both do, from the same fields the facade is built from.
        const storeys = (baked ? lot.storeys ?? p.storeys : p.storeys) ?? 1;
        const wallTop = (p.groundH + (storeys - 1) * p.floorH) * (p.state.progress ?? 1);
        const roof = baked ? (lot.seat + wallTop) / tileM : h + wallTop / tileM;
        // 1.6, not 3.5: the shader's rise and drift are in LOCAL units, so the
        // instance scale multiplies them too — at 3.5 the column stood a
        // hundred metres up and drifted across the river.
        // 2.2, not 1.6, and nine puffs at three quarters opacity rather than
        // six at three fifths (A114): B1b made this draw for the first time
        // since S6 and what it drew was invisible from the city camera, which
        // is the one place a fire has to be noticed.
        puffs({ x: cx, y: roof, z: cz }, 0x3a3632, 2.2, pools.fireSmoke, MOTION.fire);
      }
    }

    // A baked chunk builds this lot as a real facade (slice E5); drawing the
    // instanced box as well is the same house twice, z-fighting on every face.
    if (lotIsBaked(lot)) continue;
    const tier = planAt(building.x, building.y).buildings;
    const pool = pools[`${p.kind}${p.variant}_${tier}`];
    if (!pool) continue;
    const roofPool = pools[`${p.kind}${p.variant}_${tier}_roof`];
    // Set back from the street, for residential only: the front of the lot is
    // the garden (slice V6). The box moves back by half the setback and loses
    // it from its depth, so the BACK of the house stays where it was.
    const depth = (building.h - p.setback) * 0.98;
    const bz = cz - p.setback / 2;

    // One box per BUILDING on the lot, not one per lot: a level-1 residential
    // 2×1 lot is two detached houses (S10) and a 40 m level-1 commercial lot is
    // a parade of three shops (S16a). The sub-lots come from the same function
    // the baked facade uses, so the silhouette from the air is the street from
    // the pavement (E5's rule). `unitsOf` hands back the lot itself when the
    // lot is one mass — a civic definition, a block, a works — and that is the
    // path below, which knows about the setback.
    const homes = lot ? unitsOf(lot, p.kind) : undefined;
    if (homes && homes.length > 0 && homes[0] !== lot) {
      const m = getConfig().tileM;
      for (const home of homes) {
        const hx = (home.x0 + home.x1) / 2 / m;
        const hz = (home.z0 + home.z1) / 2 / m;
        const hw = (home.x1 - home.x0) / m;
        const hd = (home.z1 - home.z0) / m;
        // The form's own storeys, scaled the way `unitHeight` scales a level:
        // a two-storey house is not `1 + level` tall.
        const height = p.height * (home.storeys / Math.max(1, p.storeys));
        push(pool, hx, h, hz, hw, height, hd, p.colour, 0);
        if (roofPool) push(roofPool, hx, h, hz, hw, height, hd, p.roof, 0);
      }
      continue;
    }
    push(pool, cx, h, bz, building.w * 0.98, p.height, depth, p.colour, spin);
    if (roofPool) push(roofPool, cx, h, bz, building.w * 0.98, p.height, depth, p.roof, spin);
  }

  // --- the overlay pass -----------------------------------------------------
  //
  // One traversal of the visible tiles, whichever overlay is showing. The band
  // functions are pure and tested (client/ui/overlays.js); this only turns a
  // band into a tint and a mark.
  if (options.overlay) {
    const MARKS = [pools.ovlGood, pools.ovlFair, pools.ovlSevere];
    for (let index = 0; index < state.tiles.terrain.length; index += 1) {
      const x = index % state.width;
      const y = (index - x) / state.width;
      if (!inBounds(bounds, x, y)) continue;
      const band = bandAt(state, options.overlay, index);
      // Grey is not drawn. A tile with nothing to say is more useful showing
      // the city than showing a wash of grey over it.
      if (band === BAND.NONE) continue;
      const mid = tileMid(x, y);
      const mark = MARKS[band];
      if (mark) push(mark, x + 0.5, mid, y + 0.5, 1, 1, 1, 0x1b1d21);
    }
  }

  const settled = settlePools(pools);
  return {
    ...settled,
    // Whether the frame thought it was raining (B6).
    raining: options.raining === true,

    // How many chunks were planned separately. One under orthographic by
    // construction; more than one under perspective is the proof that the
    // policy is per chunk and not per frame (slice V5).
    chunkPlans: Math.max(1, chunkPlans.size),
    // And how many of them actually DIFFER. Sixteen chunks all planned the
    // same way is a per-chunk policy that is doing nothing.
    chunkTiers: Math.max(1, new Set([...chunkPlans.values()].map(
      (p) => `${p.buildings}${p.treeDetail}${p.props ? 1 : 0}${p.markings ? 1 : 0}${p.trees ? 1 : 0}${p.cars ? 1 : 0}`,
    )).size),
  };
}
