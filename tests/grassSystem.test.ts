import assert from "node:assert/strict";
import test from "node:test";
import { generateGrassPlacements } from "../src/world/GrassSystem.ts";

const emptyResidential = {
  row: 5,
  col: 5,
  quarter: "residential_ne",
  unlocked: true,
  kind: "residential",
  facility: "none",
} as const;

test("grass placement is deterministic for the same parcel set and seed", () => {
  const parcels = [emptyResidential, { ...emptyResidential, row: 6, col: 5 }];
  const first = generateGrassPlacements(parcels, 12345, 12);
  const second = generateGrassPlacements(parcels, 12345, 12);

  assert.deepEqual(first, second);
  assert.equal(first.length, 24);
});

test("grass is only placed on unlocked empty non-transit parcels", () => {
  const parcels = [
    emptyResidential,
    { ...emptyResidential, row: 6, unlocked: false },
    { ...emptyResidential, row: 7, facility: "housing" as const },
    { ...emptyResidential, row: 8, quarter: "civic_square" as const },
    { ...emptyResidential, row: 9, kind: "transit" as const },
  ];

  const placements = generateGrassPlacements(parcels, 77, 9);
  assert.equal(placements.length, 9);
});

test("grass blades stay inside the parcel's inset lawn footprint", () => {
  const placements = generateGrassPlacements([emptyResidential], 9, 80);
  const centerX = (emptyResidential.col - 5.5) * 28;
  const centerZ = (emptyResidential.row - 5.5) * 28;

  assert.ok(placements.length > 0);
  for (const blade of placements) {
    assert.ok(Math.abs(blade.x - centerX) <= 8.4);
    assert.ok(Math.abs(blade.z - centerZ) <= 8.4);
    assert.ok(blade.height >= 0.58 && blade.height <= 1.2);
  }
});
