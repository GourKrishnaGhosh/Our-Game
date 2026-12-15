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
  clinicWhite: THREE.MeshStandardMaterial;
  slateRoof: THREE.MeshStandardMaterial;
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
  canopyLush: THREE.MeshStandardMaterial;
  canopyOlive: THREE.MeshStandardMaterial;
  canopyGold: THREE.MeshStandardMaterial;
  protestCrimson: THREE.MeshStandardMaterial;
  monumentBrass: THREE.MeshStandardMaterial;
  crosswalkStripe: THREE.MeshStandardMaterial;
  zoneCommercial: THREE.MeshStandardMaterial;
  zoneResidential: THREE.MeshStandardMaterial;
  zonePark: THREE.MeshStandardMaterial;
  zoneTransit: THREE.MeshStandardMaterial;
  zoneLocked: THREE.MeshStandardMaterial;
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
      roughness: 0.88,
      metalness: 0.02,
    })
  );

  const outskirtsSoil = track(
    new THREE.MeshStandardMaterial({
      map: atlas.grassMap,
      bumpMap: atlas.grassBump,
      bumpScale: 0.09,
      color: "#9BAA72",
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
      color: "#4B525C",
      roughness: 0.82,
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
      color: "#DDD5C7",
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

  const clinicWhite = track(
    new THREE.MeshStandardMaterial({
      color: "#F4F7FA",
      roughness: 0.55,
      metalness: 0.06,
    })
  );

  const slateRoof = track(
    new THREE.MeshStandardMaterial({
      color: "#434C59",
      roughness: 0.68,
      metalness: 0.14,
    })
  );

  const glassTower = track(
    new THREE.MeshStandardMaterial({
      color: "#6FA6C4",
      roughness: 0.16,
      metalness: 0.68,
    })
  );

  const glassWindow = track(
    new THREE.MeshStandardMaterial({
      map: atlas.windowMap,
      roughness: 0.22,
      metalness: 0.42,
    })
  );

  const solarPanel = track(
    new THREE.MeshStandardMaterial({
      map: atlas.solarMap,
      roughness: 0.24,
      metalness: 0.55,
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
      roughness: 0.34,
      metalness: 0.78,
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
      color: "#5BB8D4",
      roughness: 0.14,
      metalness: 0.24,
    })
  );

  // Existing foliage materials also texture park lawns and facility ground
  // pads, so keep their grass surface unchanged.
  const foliageLush = track(
    new THREE.MeshStandardMaterial({
      map: atlas.grassMap,
      bumpMap: atlas.grassBump,
      bumpScale: 0.08,
      color: "#679C48",
      roughness: 0.76,
      metalness: 0.02,
    })
  );

  const foliageOlive = track(
    new THREE.MeshStandardMaterial({
      map: atlas.grassMap,
      bumpMap: atlas.grassBump,
      bumpScale: 0.08,
      color: "#82A34C",
      roughness: 0.78,
      metalness: 0.02,
    })
  );

  const foliageGold = track(
    new THREE.MeshStandardMaterial({
      map: atlas.grassMap,
      bumpMap: atlas.grassBump,
      bumpScale: 0.08,
      color: "#C4A349",
      roughness: 0.78,
      metalness: 0.03,
    })
  );

  // Canopy-only materials use leaf atlases; they are deliberately separate
  // from foliageLush/Olive/Gold because those existing keys texture lawns.
  const canopyLush = track(
    new THREE.MeshStandardMaterial({
      map: atlas.foliageLushMap,
      bumpMap: atlas.foliageBump,
      bumpScale: 0.035,
      roughness: 0.9,
      metalness: 0,
    })
  );

  const canopyOlive = track(
    new THREE.MeshStandardMaterial({
      map: atlas.foliageOliveMap,
      bumpMap: atlas.foliageBump,
      bumpScale: 0.035,
      roughness: 0.91,
      metalness: 0,
    })
  );

  const canopyGold = track(
    new THREE.MeshStandardMaterial({
      map: atlas.foliageGoldMap,
      bumpMap: atlas.foliageBump,
      bumpScale: 0.035,
      roughness: 0.91,
      metalness: 0,
    })
  );

  const protestCrimson = track(
    new THREE.MeshStandardMaterial({
      color: "#C93B30",
      roughness: 0.58,
      metalness: 0.08,
    })
  );

  const monumentBrass = track(
    new THREE.MeshStandardMaterial({
      color: "#D4AA52",
      roughness: 0.28,
      metalness: 0.78,
    })
  );

  const crosswalkStripe = track(
    new THREE.MeshStandardMaterial({
      color: "#F3EFE4",
      roughness: 0.7,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const makeZoneOverlay = (hex: string, opacity: number) =>
    track(
      new THREE.MeshStandardMaterial({
        color: hex,
        transparent: true,
        opacity,
        roughness: 0.85,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );

  const zoneCommercial = makeZoneOverlay("#38BDF8", 0.26);
  const zoneResidential = makeZoneOverlay("#4ADE80", 0.24);
  const zonePark = makeZoneOverlay("#22C55E", 0.24);
  const zoneTransit = makeZoneOverlay("#FBBF24", 0.24);
  const zoneLocked = makeZoneOverlay("#64748B", 0.14);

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
    clinicWhite,
    slateRoof,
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
    canopyLush,
    canopyOlive,
    canopyGold,
    protestCrimson,
    monumentBrass,
    crosswalkStripe,
    zoneCommercial,
    zoneResidential,
    zonePark,
    zoneTransit,
    zoneLocked,
    dispose: () => {
      materials.forEach((m) => m.dispose());
      atlas.dispose();
    },
  };
}
