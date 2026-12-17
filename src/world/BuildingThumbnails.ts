import { useEffect, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { BuildingLevel, FacilityType } from "../types/city";
import { buildFacilityBuilding } from "./AssetFactory";
import { createStylizedMaterialSet, type StylizedMaterialSet } from "./MaterialLibrary";

type BuildableFacility = Exclude<FacilityType, "none" | "airport">;

const thumbnailCache = new Map<string, string>();
let sharedRenderer: THREE.WebGLRenderer | null = null;
let sharedScene: THREE.Scene | null = null;
let sharedCamera: THREE.PerspectiveCamera | null = null;
let sharedMats: StylizedMaterialSet | null = null;
let sharedEnvTarget: THREE.WebGLRenderTarget | null = null;
let webglUnavailable = false;

const FALLBACK_COLORS: Record<BuildableFacility, { bg: string; accent: string; roof: string }> = {
  housing: { bg: "#EAF2EA", accent: "#E0A458", roof: "#C76342" },
  market: { bg: "#F4EFE4", accent: "#D97706", roof: "#2D7A6E" },
  workshop: { bg: "#EFF1F4", accent: "#D97706", roof: "#475569" },
  clinic: { bg: "#F7ECEC", accent: "#B83B3B", roof: "#7E907C" },
  school: { bg: "#EEF3EE", accent: "#3B82F6", roof: "#4B6A88" },
  water_plant: { bg: "#E8F4F8", accent: "#0EA5E9", roof: "#3B82A6" },
  solar_array: { bg: "#EBF3F7", accent: "#0284C7", roof: "#1E3A5F" },
  park: { bg: "#E7F4E4", accent: "#2F855A", roof: "#5E9B47" },
  recycling: { bg: "#E8F3F0", accent: "#0D9488", roof: "#2D7A6E" },
  transit_hub: { bg: "#EEF2F3", accent: "#14B8A6", roof: "#2D7A6E" },
  road: { bg: "#E2E8F0", accent: "#475569", roof: "#334155" },
};

export function createFallbackThumbnailSvg(facility: BuildableFacility, level: BuildingLevel = 1): string {
  const pal = FALLBACK_COLORS[facility] ?? FALLBACK_COLORS.housing;
  const h = 34 + level * 10;
  const y = 112 - h;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 168" width="220" height="168">
    <rect width="220" height="168" fill="${pal.bg}" />
    <ellipse cx="110" cy="126" rx="64" ry="18" fill="#8BAE6A" opacity="0.45" />
    <rect x="66" y="${y}" width="88" height="${h}" rx="4" fill="#F4EDE0" stroke="#CBD5C0" stroke-width="2"/>
    <polygon points="58,${y} 110,${y - 26} 162,${y}" fill="${pal.roof}" />
    <rect x="98" y="${112 - 22}" width="24" height="22" rx="2" fill="${pal.accent}" />
    <rect x="76" y="${y + 12}" width="16" height="14" rx="2" fill="#4C738A" />
    <rect x="128" y="${y + 12}" width="16" height="14" rx="2" fill="#4C738A" />
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function disposeTempGroup(root: THREE.Object3D) {
  root.traverse((child) => {
    child.userData.disposed = true;
    if (child.userData.isSharedGlb) return;
    if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
      child.geometry?.dispose();
    }
  });
}

function ensureThumbnailStage(): boolean {
  if (webglUnavailable) return false;
  if (sharedRenderer && sharedScene && sharedCamera && sharedMats) return true;

  try {
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: "low-power",
    });
    renderer.setSize(220, 168);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#EDF2EA");

    const pmrem = new THREE.PMREMGenerator(renderer);
    sharedEnvTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = sharedEnvTarget.texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight("#FFF9EC", "#88A06E", 1.15);
    scene.add(hemi);

    const key = new THREE.DirectionalLight("#FFF0D6", 1.65);
    key.position.set(18, 28, 22);
    scene.add(key);

    const rim = new THREE.DirectionalLight("#D9ECFF", 0.55);
    rim.position.set(-16, 14, -18);
    scene.add(rim);

    const mats = createStylizedMaterialSet();

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(13.5, 14.0, 0.5, 24),
      mats.foliageOlive
    );
    plinth.position.y = -0.25;
    scene.add(plinth);

    const camera = new THREE.PerspectiveCamera(34, 220 / 168, 0.5, 180);

    sharedRenderer = renderer;
    sharedScene = scene;
    sharedCamera = camera;
    sharedMats = mats;
    return true;
  } catch {
    webglUnavailable = true;
    return false;
  }
}

export function renderBuildingThumbnail(
  facility: BuildableFacility,
  level: BuildingLevel = 1
): string {
  const key = `${facility}:${level}`;
  const cached = thumbnailCache.get(key);
  if (cached) return cached;

  if (!ensureThumbnailStage() || !sharedRenderer || !sharedScene || !sharedCamera || !sharedMats) {
    const svg = createFallbackThumbnailSvg(facility, level);
    thumbnailCache.set(key, svg);
    return svg;
  }

  const group = buildFacilityBuilding(facility, sharedMats, 101, 1, false, level);
  group.rotation.y = Math.PI * 0.14;
  sharedScene.add(group);

  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const radius = Math.max(size.x, size.y * 1.1, size.z, 10) * 0.55;
  const dist = radius * 2.55;
  sharedCamera.position.set(
    center.x + dist * 0.72,
    center.y + dist * 0.46,
    center.z + dist * 0.82
  );
  sharedCamera.lookAt(center.x, center.y + size.y * 0.06, center.z);
  sharedCamera.updateProjectionMatrix();

  sharedRenderer.render(sharedScene, sharedCamera);
  const dataUrl = sharedRenderer.domElement.toDataURL("image/png");

  sharedScene.remove(group);
  disposeTempGroup(group);

  thumbnailCache.set(key, dataUrl);
  return dataUrl;
}

export function useBuildingThumbnail(
  facility: BuildableFacility,
  level: BuildingLevel = 1
): string {
  const key = `${facility}:${level}`;
  const [rendered, setRendered] = useState<{ key: string; url: string } | null>(null);
  const cached = thumbnailCache.get(key);

  useEffect(() => {
    if (thumbnailCache.has(key)) return;

    let cancelled = false;
    const id = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const url = renderBuildingThumbnail(facility, level);
      if (!cancelled) {
        setRendered({ key, url });
      }
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(id);
    };
  }, [facility, key, level]);

  if (cached) return cached;
  if (rendered && rendered.key === key) return rendered.url;
  return createFallbackThumbnailSvg(facility, level);
}

export function disposeBuildingThumbnailRenderer() {
  if (sharedEnvTarget) {
    sharedEnvTarget.dispose();
    sharedEnvTarget = null;
  }
  if (sharedMats) {
    sharedMats.dispose();
    sharedMats = null;
  }
  if (sharedRenderer) {
    sharedRenderer.dispose();
    sharedRenderer = null;
  }
  sharedScene = null;
  sharedCamera = null;
}
