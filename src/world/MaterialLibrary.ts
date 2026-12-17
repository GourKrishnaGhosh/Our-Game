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
  storefrontGlass: THREE.MeshStandardMaterial;
  architecturalConcrete: THREE.MeshStandardMaterial;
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
  canopyDeep: THREE.MeshStandardMaterial;
  canopyAutumn: THREE.MeshStandardMaterial;
  canopyOrnamental: THREE.MeshStandardMaterial;
  barkDark: THREE.MeshStandardMaterial;
  barkWarm: THREE.MeshStandardMaterial;
  grassBladeMat: THREE.MeshLambertMaterial;
  groundPlantMat: THREE.MeshLambertMaterial;
  soilPatchMat: THREE.MeshStandardMaterial;
  treeLeafLush: THREE.MeshStandardMaterial;
  treeLeafDeep: THREE.MeshStandardMaterial;
  treeLeafOrnamental: THREE.MeshStandardMaterial;
  treeLeafAutumn: THREE.MeshStandardMaterial;
  treeLeafGold: THREE.MeshStandardMaterial;
  protestCrimson: THREE.MeshStandardMaterial;
  monumentBrass: THREE.MeshStandardMaterial;
  crosswalkStripe: THREE.MeshStandardMaterial;
  limestoneLight: THREE.MeshStandardMaterial;
  charcoalTrim: THREE.MeshStandardMaterial;
  sageFacade: THREE.MeshStandardMaterial;
  warmGlow: THREE.MeshStandardMaterial;
  poolWater: THREE.MeshStandardMaterial;
  hedgeGreen: THREE.MeshStandardMaterial;
  curbStone: THREE.MeshStandardMaterial;
  ironDark: THREE.MeshStandardMaterial;
  zoneCommercial: THREE.MeshStandardMaterial;
  zoneResidential: THREE.MeshStandardMaterial;
  zonePark: THREE.MeshStandardMaterial;
  zoneTransit: THREE.MeshStandardMaterial;
  zoneLocked: THREE.MeshStandardMaterial;
  updateVegetationUniforms: (timeSec: number, camPos: THREE.Vector3) => void;
  dispose: () => void;
}

export function createStylizedMaterialSet(): StylizedMaterialSet {
  const atlas: TownTextureAtlas = createTownTextureAtlas();
  const materials: THREE.Material[] = [];

  const vegUniforms = {
    uVegTime: { value: 0 },
    uVegCamPos: { value: new THREE.Vector3(75, 68, 87) },
  };

  const track = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const applyGrassWindShader = (
    mat: THREE.MeshLambertMaterial,
    cacheKey: string,
    swayAmp: number,
    fadeStart: number,
    fadeEnd: number,
    withRootAo: boolean
  ) => {
    mat.customProgramCacheKey = () => cacheKey;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uVegTime = vegUniforms.uVegTime;
      shader.uniforms.uVegCamPos = vegUniforms.uVegCamPos;

      shader.vertexShader =
        `uniform float uVegTime;\nuniform vec3 uVegCamPos;\nvarying float vBladeH;\n` +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
vBladeH = clamp(uv.y, 0.0, 1.0);
#ifdef USE_INSTANCING
  vec4 vegWorldRoot = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
#else
  vec4 vegWorldRoot = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
#endif
float vegCamDist = length(vegWorldRoot.xyz - uVegCamPos);
float vegWindFade = 1.0 - smoothstep(${fadeStart.toFixed(1)}, ${fadeEnd.toFixed(1)}, vegCamDist);
float vegBend = vBladeH * vBladeH;
float vegGust = sin(vegWorldRoot.x * 0.16 + vegWorldRoot.z * 0.11 + uVegTime * 1.9)
              + 0.45 * cos(vegWorldRoot.x * 0.31 - vegWorldRoot.z * 0.27 + uVegTime * 2.55);
float vegFlutter = sin(vegWorldRoot.x * 1.6 + vegWorldRoot.z * 1.3 + position.x * 5.0 + uVegTime * 4.1) * 0.24;
float vegSway = (vegGust * ${swayAmp.toFixed(3)} + vegFlutter * ${(swayAmp * 0.35).toFixed(3)}) * vegBend * vegWindFade;
transformed.x += vegSway;
transformed.z += vegSway * 0.65;
transformed.y -= abs(vegSway) * 0.14;
`
        );

      if (withRootAo) {
        shader.fragmentShader =
          `varying float vBladeH;\n` +
          shader.fragmentShader.replace(
            "#include <color_fragment>",
            `#include <color_fragment>
diffuseColor.rgb *= mix(0.64, 1.15, smoothstep(0.0, 0.88, vBladeH));
`
          );
      } else {
        shader.fragmentShader =
          `varying float vBladeH;\n` +
          shader.fragmentShader.replace(
            "#include <color_fragment>",
            `#include <color_fragment>
diffuseColor.rgb *= mix(0.72, 1.08, vBladeH);
`
          );
      }
    };
    return mat;
  };

  const applyTreeWindShader = (
    mat: THREE.MeshStandardMaterial,
    isFoliage: boolean
  ) => {
    mat.customProgramCacheKey = () => (isFoliage ? "tree_leaf_wind_v1" : "tree_bark_wind_v1");
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uVegTime = vegUniforms.uVegTime;
      shader.uniforms.uVegCamPos = vegUniforms.uVegCamPos;

      shader.vertexShader =
        `uniform float uVegTime;\nuniform vec3 uVegCamPos;\n` +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec4 treeRoot = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
#else
  vec4 treeRoot = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
#endif
float tDist = length(treeRoot.xyz - uVegCamPos);
float tFade = 1.0 - smoothstep(105.0, 175.0, tDist);
float hWeight = clamp((position.y - 0.8) * 0.22, 0.0, 1.0);
float swayMain = (sin(treeRoot.x * 0.09 + treeRoot.z * 0.07 + uVegTime * 1.25)
               + 0.35 * cos(treeRoot.z * 0.14 - uVegTime * 1.85)) * 0.068 * tFade;
${
  isFoliage
    ? `float tRadial = clamp(length(position.xz) * 0.45, 0.0, 1.0);
float leafFlutter = sin(position.x * 2.5 + position.y * 2.0 + position.z * 2.3 + treeRoot.x + uVegTime * 2.95) * 0.028 * tFade;
transformed.x += swayMain * hWeight + leafFlutter * tRadial;
transformed.z += swayMain * 0.6 * hWeight + leafFlutter * 0.7 * tRadial;
transformed.y += leafFlutter * 0.3 * tRadial;`
    : `float bBend = hWeight * hWeight;
transformed.x += swayMain * bBend;
transformed.z += swayMain * 0.6 * bBend;`
}
`
        );
    };
    return mat;
  };

  const groundGrass = track(
    new THREE.MeshStandardMaterial({
      map: atlas.outskirtsGrassMap,
      bumpMap: atlas.outskirtsGrassBump,
      bumpScale: 0.12,
      color: "#9EB878",
      roughness: 0.93,
      metalness: 0.01,
    })
  );

  const outskirtsSoil = track(
    new THREE.MeshStandardMaterial({
      map: atlas.outskirtsGrassMap,
      bumpMap: atlas.outskirtsGrassBump,
      bumpScale: 0.11,
      color: "#8EA064",
      roughness: 0.93,
      metalness: 0.01,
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
      color: "#3A4049",
      roughness: 0.86,
      metalness: 0.04,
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

  const storefrontGlass = track(
    new THREE.MeshStandardMaterial({
      color: "#A4D5EE",
      transparent: true,
      opacity: 0.34,
      roughness: 0.1,
      metalness: 0.56,
      depthWrite: false,
    })
  );

  const architecturalConcrete = track(
    new THREE.MeshStandardMaterial({
      map: atlas.stuccoMap,
      bumpMap: atlas.stuccoBump,
      bumpScale: 0.04,
      color: "#CFD4DA",
      roughness: 0.72,
      metalness: 0.05,
    })
  );

  const solarPanel = track(
    new THREE.MeshStandardMaterial({
      map: atlas.solarMap,
      roughness: 0.16,
      metalness: 0.64,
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

  // Existing foliage materials texture park lawns and facility ground pads;
  // kept grounded and matte so 3D grass blades blend seamlessly into the turf.
  const foliageLush = track(
    new THREE.MeshStandardMaterial({
      map: atlas.grassMap,
      bumpMap: atlas.grassBump,
      bumpScale: 0.11,
      color: "#7BA856",
      roughness: 0.91,
      metalness: 0.01,
    })
  );

  const foliageOlive = track(
    new THREE.MeshStandardMaterial({
      map: atlas.grassMap,
      bumpMap: atlas.grassBump,
      bumpScale: 0.11,
      color: "#86A056",
      roughness: 0.92,
      metalness: 0.01,
    })
  );

  const foliageGold = track(
    new THREE.MeshStandardMaterial({
      map: atlas.grassMap,
      bumpMap: atlas.grassBump,
      bumpScale: 0.1,
      color: "#BC9B4E",
      roughness: 0.91,
      metalness: 0.02,
    })
  );

  // Canopy-only materials use leaf atlases; they are deliberately separate
  // from foliageLush/Olive/Gold because those existing keys texture lawns.
  const canopyLush = track(
    new THREE.MeshStandardMaterial({
      map: atlas.foliageLushMap,
      bumpMap: atlas.foliageBump,
      bumpScale: 0.045,
      roughness: 0.88,
      metalness: 0,
    })
  );

  const canopyOlive = track(
    new THREE.MeshStandardMaterial({
      map: atlas.foliageOliveMap,
      bumpMap: atlas.foliageBump,
      bumpScale: 0.045,
      roughness: 0.89,
      metalness: 0,
    })
  );

  const canopyGold = track(
    new THREE.MeshStandardMaterial({
      map: atlas.foliageGoldMap,
      bumpMap: atlas.foliageBump,
      bumpScale: 0.045,
      roughness: 0.89,
      metalness: 0,
    })
  );

  const canopyDeep = track(
    new THREE.MeshStandardMaterial({
      map: atlas.foliageDeepMap,
      bumpMap: atlas.foliageBump,
      bumpScale: 0.045,
      roughness: 0.89,
      metalness: 0,
    })
  );

  const canopyAutumn = track(
    new THREE.MeshStandardMaterial({
      map: atlas.foliageAutumnMap,
      bumpMap: atlas.foliageBump,
      bumpScale: 0.045,
      roughness: 0.88,
      metalness: 0,
    })
  );

  const canopyOrnamental = track(
    new THREE.MeshStandardMaterial({
      map: atlas.foliageOrnamentalMap,
      bumpMap: atlas.foliageBump,
      bumpScale: 0.045,
      roughness: 0.86,
      metalness: 0,
    })
  );

  const barkDark = track(
    applyTreeWindShader(
      new THREE.MeshStandardMaterial({
        map: atlas.barkMap,
        bumpMap: atlas.barkBump,
        bumpScale: 0.14,
        color: "#8D7A6B",
        roughness: 0.93,
        metalness: 0,
      }),
      false
    )
  );

  const barkWarm = track(
    applyTreeWindShader(
      new THREE.MeshStandardMaterial({
        map: atlas.barkMap,
        bumpMap: atlas.barkBump,
        bumpScale: 0.12,
        color: "#AC937D",
        roughness: 0.91,
        metalness: 0,
      }),
      false
    )
  );

  const grassBladeMat = track(
    applyGrassWindShader(
      new THREE.MeshLambertMaterial({
        color: "#FFFFFF",
        side: THREE.DoubleSide,
      }),
      "grass_blade_wind_v2",
      0.14,
      82,
      140,
      true
    )
  );

  const groundPlantMat = track(
    applyGrassWindShader(
      new THREE.MeshLambertMaterial({
        color: "#FFFFFF",
        vertexColors: true,
        side: THREE.DoubleSide,
      }),
      "ground_plant_wind_v3",
      0.07,
      78,
      132,
      false
    )
  );

  const soilPatchMat = track(
    new THREE.MeshStandardMaterial({
      color: "#FFFFFF",
      roughness: 0.96,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const makeTreeLeafWindMat = (map: THREE.Texture) =>
    track(
      applyTreeWindShader(
        new THREE.MeshStandardMaterial({
          map,
          bumpMap: atlas.foliageBump,
          bumpScale: 0.05,
          vertexColors: true,
          roughness: 0.87,
          metalness: 0.0,
        }),
        true
      )
    );

  const treeLeafLush = makeTreeLeafWindMat(atlas.foliageLushMap);
  const treeLeafDeep = makeTreeLeafWindMat(atlas.foliageDeepMap);
  const treeLeafOrnamental = makeTreeLeafWindMat(atlas.foliageOrnamentalMap);
  const treeLeafAutumn = makeTreeLeafWindMat(atlas.foliageAutumnMap);
  const treeLeafGold = makeTreeLeafWindMat(atlas.foliageGoldMap);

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

  const limestoneLight = track(
    new THREE.MeshStandardMaterial({
      map: atlas.stuccoMap,
      bumpMap: atlas.stuccoBump,
      bumpScale: 0.05,
      color: "#ECE6D9",
      roughness: 0.68,
      metalness: 0.03,
    })
  );

  const charcoalTrim = track(
    new THREE.MeshStandardMaterial({
      color: "#2C323B",
      roughness: 0.45,
      metalness: 0.35,
    })
  );

  const sageFacade = track(
    new THREE.MeshStandardMaterial({
      map: atlas.stuccoMap,
      bumpMap: atlas.stuccoBump,
      bumpScale: 0.06,
      color: "#8EA495",
      roughness: 0.72,
      metalness: 0.04,
    })
  );

  const warmGlow = track(
    new THREE.MeshStandardMaterial({
      color: "#FFE3A6",
      emissive: "#FFCA6A",
      emissiveIntensity: 0.72,
      roughness: 0.25,
      metalness: 0.05,
    })
  );

  const poolWater = track(
    new THREE.MeshStandardMaterial({
      map: atlas.waterMap,
      color: "#33BED8",
      roughness: 0.08,
      metalness: 0.22,
    })
  );

  const hedgeGreen = track(
    new THREE.MeshStandardMaterial({
      map: atlas.foliageLushMap,
      bumpMap: atlas.foliageBump,
      bumpScale: 0.045,
      color: "#528944",
      roughness: 0.88,
      metalness: 0.0,
    })
  );

  const curbStone = track(
    new THREE.MeshStandardMaterial({
      color: "#BFB8AA",
      roughness: 0.78,
      metalness: 0.04,
    })
  );

  const ironDark = track(
    new THREE.MeshStandardMaterial({
      color: "#38404A",
      roughness: 0.52,
      metalness: 0.64,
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
    storefrontGlass,
    architecturalConcrete,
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
    canopyDeep,
    canopyAutumn,
    canopyOrnamental,
    barkDark,
    barkWarm,
    grassBladeMat,
    groundPlantMat,
    soilPatchMat,
    treeLeafLush,
    treeLeafDeep,
    treeLeafOrnamental,
    treeLeafAutumn,
    treeLeafGold,
    protestCrimson,
    monumentBrass,
    crosswalkStripe,
    limestoneLight,
    charcoalTrim,
    sageFacade,
    warmGlow,
    poolWater,
    hedgeGreen,
    curbStone,
    ironDark,
    zoneCommercial,
    zoneResidential,
    zonePark,
    zoneTransit,
    zoneLocked,
    updateVegetationUniforms: (timeSec: number, camPos: THREE.Vector3) => {
      vegUniforms.uVegTime.value = timeSec;
      vegUniforms.uVegCamPos.value.copy(camPos);
    },
    dispose: () => {
      materials.forEach((m) => m.dispose());
      atlas.dispose();
    },
  };
}
