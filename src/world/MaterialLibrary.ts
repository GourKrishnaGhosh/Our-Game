import * as THREE from "three";
import { createTownTextureAtlas, type TownTextureAtlas } from "./TownTexturePack";

export interface StylizedMaterialSet {
  groundGrass: THREE.MeshStandardMaterial;
  outskirtsSoil: THREE.MeshStandardMaterial;
  plazaStone: THREE.MeshStandardMaterial;
  asphaltRoad: THREE.MeshStandardMaterial;
  busLaneTeal: THREE.MeshStandardMaterial;
  sidewalkConcrete: THREE.MeshStandardMaterial;
  brickWarm: THREE.MeshStandardMaterial;
  brickTerracotta: THREE.MeshStandardMaterial;
  stuccoCream: THREE.MeshStandardMaterial;
  stuccoSand: THREE.MeshStandardMaterial;
  glassTower: THREE.MeshStandardMaterial;
  glassWindow: THREE.MeshStandardMaterial;
  solarPanel: THREE.MeshStandardMaterial;
  woodTimber: THREE.MeshStandardMaterial;
  metalSteel: THREE.MeshStandardMaterial;
  rubberTire: THREE.MeshStandardMaterial;
  waterFountain: THREE.MeshStandardMaterial;
  foliageLush: THREE.MeshStandardMaterial;
  foliageOlive: THREE.MeshStandardMaterial;
  foliageGold: THREE.MeshStandardMaterial;
  protestCrimson: THREE.MeshStandardMaterial;
  monumentBrass: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createStylizedMaterialSet(): StylizedMaterialSet {
  const atlas: TownTextureAtlas = createTownTextureAtlas();
  const materials: THREE.Material[] = [];

  const track = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const groundGrass = track(
    new THREE.MeshStandardMaterial({
      map: atlas.grassMap,
      bumpMap: atlas.grassBump,
      bumpScale: 0.08,
      roughness: 0.86,
      metalness: 0.02,
    })
  );

  const outskirtsSoil = track(
    new THREE.MeshStandardMaterial({
      map: atlas.stuccoMap,
      bumpMap: atlas.stuccoBump,
      bumpScale: 0.09,
      color: "#C4A67A",
      roughness: 0.9,
      metalness: 0.02,
    })
  );

  const plazaStone = track(
    new THREE.MeshStandardMaterial({
      map: atlas.sidewalkMap,
      bumpMap: atlas.sidewalkBump,
      bumpScale: 0.07,
      color: "#EAE2D3",
      roughness: 0.72,
      metalness: 0.04,
    })
  );

  const asphaltRoad = track(
    new THREE.MeshStandardMaterial({
      map: atlas.asphaltMap,
      bumpMap: atlas.asphaltBump,
      bumpScale: 0.08,
      roughness: 0.8,
      metalness: 0.05,
    })
  );

  const busLaneTeal = track(
    new THREE.MeshStandardMaterial({
      color: "#2E8A7E",
      roughness: 0.65,
      metalness: 0.08,
    })
  );

  const sidewalkConcrete = track(
    new THREE.MeshStandardMaterial({
      map: atlas.sidewalkMap,
      bumpMap: atlas.sidewalkBump,
      bumpScale: 0.06,
      color: "#DFD7C8",
      roughness: 0.78,
      metalness: 0.03,
    })
  );

  const brickWarm = track(
    new THREE.MeshStandardMaterial({
      map: atlas.brickMap,
      bumpMap: atlas.brickBump,
      bumpScale: 0.14,
      color: "#D87856",
      roughness: 0.76,
      metalness: 0.04,
    })
  );

  const brickTerracotta = track(
    new THREE.MeshStandardMaterial({
      map: atlas.roofTileMap,
      bumpMap: atlas.roofTileBump,
      bumpScale: 0.16,
      color: "#C65A3A",
      roughness: 0.74,
      metalness: 0.04,
    })
  );

  const stuccoCream = track(
    new THREE.MeshStandardMaterial({
      map: atlas.stuccoMap,
      bumpMap: atlas.stuccoBump,
      bumpScale: 0.08,
      color: "#F0E8D8",
      roughness: 0.75,
      metalness: 0.02,
    })
  );

  const stuccoSand = track(
    new THREE.MeshStandardMaterial({
      map: atlas.stuccoMap,
      bumpMap: atlas.stuccoBump,
      bumpScale: 0.08,
      color: "#DEC79D",
      roughness: 0.78,
      metalness: 0.02,
    })
  );

  const glassTower = track(
    new THREE.MeshStandardMaterial({
      color: "#6FA6C4",
      roughness: 0.18,
      metalness: 0.62,
    })
  );

  const glassWindow = track(
    new THREE.MeshStandardMaterial({
      map: atlas.windowMap,
      roughness: 0.24,
      metalness: 0.35,
    })
  );

  const solarPanel = track(
    new THREE.MeshStandardMaterial({
      map: atlas.solarMap,
      roughness: 0.25,
      metalness: 0.5,
    })
  );

  const woodTimber = track(
    new THREE.MeshStandardMaterial({
      map: atlas.woodMap,
      bumpMap: atlas.woodBump,
      bumpScale: 0.09,
      color: "#9A6644",
      roughness: 0.8,
      metalness: 0.03,
    })
  );

  const metalSteel = track(
    new THREE.MeshStandardMaterial({
      color: "#7E8999",
      roughness: 0.36,
      metalness: 0.75,
    })
  );

  const rubberTire = track(
    new THREE.MeshStandardMaterial({
      color: "#2B2D38",
      roughness: 0.86,
      metalness: 0.08,
    })
  );

  const waterFountain = track(
    new THREE.MeshStandardMaterial({
      map: atlas.waterMap,
      color: "#69BDD6",
      roughness: 0.16,
      metalness: 0.22,
    })
  );

  const foliageLush = track(
    new THREE.MeshStandardMaterial({
      map: atlas.grassMap,
      bumpMap: atlas.grassBump,
      bumpScale: 0.08,
      color: "#679C48",
      roughness: 0.74,
      metalness: 0.02,
    })
  );

  const foliageOlive = track(
    new THREE.MeshStandardMaterial({
      map: atlas.grassMap,
      bumpMap: atlas.grassBump,
      bumpScale: 0.08,
      color: "#82A34C",
      roughness: 0.76,
      metalness: 0.02,
    })
  );

  const foliageGold = track(
    new THREE.MeshStandardMaterial({
      map: atlas.grassMap,
      bumpMap: atlas.grassBump,
      bumpScale: 0.08,
      color: "#C4A349",
      roughness: 0.76,
      metalness: 0.03,
    })
  );

  const protestCrimson = track(
    new THREE.MeshStandardMaterial({
      color: "#B9382E",
      roughness: 0.66,
      metalness: 0.08,
    })
  );

  const monumentBrass = track(
    new THREE.MeshStandardMaterial({
      color: "#C9A24D",
      roughness: 0.32,
      metalness: 0.72,
    })
  );

  return {
    groundGrass,
    outskirtsSoil,
    plazaStone,
    asphaltRoad,
    busLaneTeal,
    sidewalkConcrete,
    brickWarm,
    brickTerracotta,
    stuccoCream,
    stuccoSand,
    glassTower,
    glassWindow,
    solarPanel,
    woodTimber,
    metalSteel,
    rubberTire,
    waterFountain,
    foliageLush,
    foliageOlive,
    foliageGold,
    protestCrimson,
    monumentBrass,
    dispose: () => {
      materials.forEach((m) => m.dispose());
      atlas.dispose();
    },
  };
}
