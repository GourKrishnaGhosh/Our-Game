import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { buildPedestrian } from "../src/world/AssetFactory";
import {
  batchTreeInstances,
  buildStylizedTree,
  releaseTreeAssetPool,
  retainTreeAssetPool,
  updateTreeBatchLod,
} from "../src/world/TreeAssets";

test("tree instances share geometry and switch between near and far batches", () => {
  const materials = {
    woodTimber: new THREE.MeshStandardMaterial(),
    canopyLush: new THREE.MeshStandardMaterial(),
    canopyOlive: new THREE.MeshStandardMaterial(),
    canopyGold: new THREE.MeshStandardMaterial(),
  };
  const town = new THREE.Group();
  retainTreeAssetPool();

  try {
    const nearbyTree = buildStylizedTree(materials, "starter", 0.7, 1);
    const distantTree = buildStylizedTree(materials, "starter", 1.2, 5);
    const animatedBuilding = new THREE.Group();
    animatedBuilding.scale.setScalar(0.28);
    distantTree.position.x = 100;
    animatedBuilding.add(distantTree);
    town.add(nearbyTree, animatedBuilding);

    assert.equal(
      (nearbyTree.children[0] as THREE.Mesh).geometry,
      (distantTree.children[0] as THREE.Mesh).geometry
    );

    const batches = batchTreeInstances(town, new Set([animatedBuilding]));
    assert.equal(
      town.children.filter((child) => child instanceof THREE.InstancedMesh).length,
      4
    );
    const nearBark = batches.groups[0].nearBark;
    const farBark = batches.groups[0].farBark;
    const distantMatrix = new THREE.Matrix4();
    const distantScale = new THREE.Vector3();
    nearBark.getMatrixAt(1, distantMatrix);
    distantMatrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), distantScale);
    assert.ok(Math.abs(distantMatrix.elements[12] - 100) < 0.001);
    assert.ok(Math.abs(distantScale.x - 1.2) < 0.001);

    const nearMatrix = new THREE.Matrix4();
    const farMatrix = new THREE.Matrix4();
    nearBark.getMatrixAt(0, nearMatrix);
    farBark.getMatrixAt(0, farMatrix);
    const nearScale = new THREE.Vector3();
    const farScale = new THREE.Vector3();
    nearMatrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), nearScale);
    farMatrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), farScale);
    assert.ok(nearScale.x > 0.6);
    assert.ok(farScale.x < 0.001);

    updateTreeBatchLod(batches, new THREE.Vector3(100, 0, 0));
    nearBark.getMatrixAt(0, nearMatrix);
    farBark.getMatrixAt(0, farMatrix);
    nearMatrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), nearScale);
    farMatrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), farScale);
    assert.ok(nearScale.x < 0.001);
    assert.ok(farScale.x > 0.6);

    updateTreeBatchLod(batches, new THREE.Vector3(0, 0, 0));
    nearBark.getMatrixAt(1, nearMatrix);
    farBark.getMatrixAt(1, farMatrix);
    nearMatrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), nearScale);
    farMatrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), farScale);
    assert.ok(nearScale.x < 0.001);
    assert.ok(farScale.x > 1.1);
  } finally {
    town.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) object.dispose();
    });
    materials.woodTimber.dispose();
    materials.canopyLush.dispose();
    materials.canopyOlive.dispose();
    materials.canopyGold.dispose();
    releaseTreeAssetPool();
  }
});

test("pedestrian assets keep articulated controls for the existing walk cycle", () => {
  const material = new THREE.MeshStandardMaterial();
  const materials = {
    stuccoCream: material,
    brickWarm: material,
    stuccoSand: material,
    metalSteel: material,
    brickTerracotta: material,
    roofSage: material,
    woodTimber: material,
    slateRoof: material,
  };
  const pedestrian = buildPedestrian(materials, 17);
  const walkCycle = pedestrian.userData.walkCycle as Record<string, THREE.Object3D>;

  assert.ok(walkCycle.leftArm instanceof THREE.Group);
  assert.ok(walkCycle.rightArm instanceof THREE.Group);
  assert.ok(walkCycle.leftLeg instanceof THREE.Group);
  assert.ok(walkCycle.rightLeg instanceof THREE.Group);
  assert.ok(walkCycle.body instanceof THREE.Group);

  pedestrian.traverse((object) => {
    if (object instanceof THREE.Mesh) object.geometry.dispose();
  });
  material.dispose();
});
