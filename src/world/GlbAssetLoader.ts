import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

export type TownModelKey =
  | "plaza_fountain"
  | "town_house_brick"
  | "town_house_stucco"
  | "town_shop_awning"
  | "town_tower_glass"
  | "tree_canopy"
  | "park_bench"
  | "street_lamp"
  | "vehicle_pickup"
  | "vehicle_scooter"
  | "vehicle_bus"
  | "vehicle_tram";

export const TOWN_MODEL_PATHS: Record<TownModelKey, string> = {
  plaza_fountain: "/models/plaza_fountain.glb",
  town_house_brick: "/models/town_house_brick.glb",
  town_house_stucco: "/models/town_house_stucco.glb",
  town_shop_awning: "/models/town_shop_awning.glb",
  town_tower_glass: "/models/town_tower_glass.glb",
  tree_canopy: "/models/tree_canopy.glb",
  park_bench: "/models/park_bench.glb",
  street_lamp: "/models/street_lamp.glb",
  vehicle_pickup: "/models/vehicle_pickup.glb",
  vehicle_scooter: "/models/vehicle_scooter.glb",
  vehicle_bus: "/models/vehicle_bus.glb",
  vehicle_tram: "/models/vehicle_tram.glb",
};

export class GlbAssetLibrary {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<TownModelKey, THREE.Group>();
  private readonly failed = new Set<TownModelKey>();
  private readonly pending = new Map<TownModelKey, Promise<THREE.Group | null>>();

  public getCachedClone(key: TownModelKey): THREE.Group | null {
    const template = this.cache.get(key);
    if (!template) return null;
    const clone = template.clone(true);
    this.enableShadows(clone);
    return clone;
  }

  public async loadModel(key: TownModelKey): Promise<THREE.Group | null> {
    if (this.cache.has(key)) {
      return this.getCachedClone(key);
    }
    if (this.failed.has(key)) {
      return null;
    }
    const existing = this.pending.get(key);
    if (existing) {
      const res = await existing;
      return res ? this.getCachedClone(key) : null;
    }

    const url = TOWN_MODEL_PATHS[key];
    const promise = new Promise<THREE.Group | null>((resolve) => {
      this.loader.load(
        url,
        (gltf: GLTF) => {
          const root = gltf.scene || new THREE.Group();
          this.enableShadows(root);
          this.cache.set(key, root);
          resolve(root);
        },
        undefined,
        () => {
          this.failed.add(key);
          resolve(null);
        }
      );
    }).finally(() => {
      this.pending.delete(key);
    });

    this.pending.set(key, promise);
    const loaded = await promise;
    return loaded ? this.getCachedClone(key) : null;
  }

  public preloadAll(keys: TownModelKey[] = Object.keys(TOWN_MODEL_PATHS) as TownModelKey[]): Promise<void> {
    return Promise.all(keys.map((k) => this.loadModel(k))).then(() => undefined);
  }

  private enableShadows(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  public dispose(): void {
    this.cache.forEach((group) => {
      group.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry?.dispose();
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => m?.dispose());
        }
      });
    });
    this.cache.clear();
    this.pending.clear();
  }
}
