import type {
  AirportFootprint,
  CityBlock,
  CityTier,
  RoadCategory,
  RoadNetworkSummary,
  RoadSegmentRecord,
} from "../types/city";

export const ROAD_CELL_SIZE = 28;
export const ROAD_GRID_LINES = 13; // Line indices 0..12
export const ROAD_EDGE_SPANS = 12; // Span indices 0..11

export interface RoadNodeCoord {
  rLine: number;
  cLine: number;
}

export interface RoadCategorySpec {
  id: RoadCategory;
  label: string;
  shortLabel: string;
  description: string;
  width: number;
  sidewalkWidth: number;
  cost: number;
  dailyUpkeep: number;
  capacity: number;
  transitBonus: number;
  supportsBus: boolean;
  supportsTram: boolean;
}

export const ROAD_CATEGORY_ORDER: readonly RoadCategory[] = [
  "local",
  "collector",
  "boulevard",
  "transit",
];

export const ROAD_CATEGORY_SPECS: Record<RoadCategory, RoadCategorySpec> = {
  local: {
    id: "local",
    label: "Local Street",
    shortLabel: "Local",
    description: "Neighborhood street with sidewalks and dashed centerline.",
    width: 3.6,
    sidewalkWidth: 1.1,
    cost: 15,
    dailyUpkeep: 1,
    capacity: 25,
    transitBonus: 0,
    supportsBus: false,
    supportsTram: false,
  },
  collector: {
    id: "collector",
    label: "Collector Road",
    shortLabel: "Collector",
    description: "Two-lane connector street with crosswalks and bus stops.",
    width: 4.8,
    sidewalkWidth: 1.3,
    cost: 28,
    dailyUpkeep: 2,
    capacity: 55,
    transitBonus: 2,
    supportsBus: true,
    supportsTram: false,
  },
  boulevard: {
    id: "boulevard",
    label: "Boulevard",
    shortLabel: "Boulevard",
    description: "Wide tree-lined avenue with double brass median lines.",
    width: 6.4,
    sidewalkWidth: 1.6,
    cost: 48,
    dailyUpkeep: 3,
    capacity: 95,
    transitBonus: 5,
    supportsBus: true,
    supportsTram: false,
  },
  transit: {
    id: "transit",
    label: "Transit Corridor",
    shortLabel: "Transit",
    description: "Dedicated teal bus lane and embedded light-rail tramway.",
    width: 6.8,
    sidewalkWidth: 1.6,
    cost: 70,
    dailyUpkeep: 4,
    capacity: 130,
    transitBonus: 10,
    supportsBus: true,
    supportsTram: true,
  },
};

export const ROAD_CATEGORY_RANK: Record<RoadCategory, number> = {
  local: 1,
  collector: 2,
  boulevard: 3,
  transit: 4,
};

export interface RoadClassificationGuideItem {
  category: RoadCategory;
  label: string;
  cost: number;
  dailyUpkeep: number;
  capacity: number;
  supportsBus: boolean;
  supportsTram: boolean;
  whenToUse: string;
}

export function getRoadClassificationGuide(): RoadClassificationGuideItem[] {
  return ROAD_CATEGORY_ORDER.map((category) => {
    const spec = ROAD_CATEGORY_SPECS[category];
    const whenToUse =
      category === "local"
        ? "Best for low-cost housing side streets and connecting single plots."
        : category === "collector"
          ? "Links neighborhoods to shops & services; supports municipal bus stops."
          : category === "boulevard"
            ? "High-capacity tree-lined avenues for dense commercial & transit corridors."
            : "Dedicated bus lane & light-rail tramway boosting city-wide transit fares & capacity.";
    return {
      category,
      label: spec.label,
      cost: spec.cost,
      dailyUpkeep: spec.dailyUpkeep,
      capacity: spec.capacity,
      supportsBus: spec.supportsBus,
      supportsTram: spec.supportsTram,
      whenToUse,
    };
  });
}

export function makeRoadEdgeId(
  orientation: "h" | "v",
  line: number,
  pos: number
): string {
  return `${orientation.toUpperCase()}:${line}:${pos}`;
}

export function makeRoadNodeKey(rLine: number, cLine: number): string {
  return `${rLine},${cLine}`;
}

export function roadNodeToWorld(rLine: number, cLine: number): { x: number; z: number } {
  return {
    x: (cLine - 6) * ROAD_CELL_SIZE,
    z: (rLine - 6) * ROAD_CELL_SIZE,
  };
}

export function worldToNearestRoadNode(x: number, z: number): RoadNodeCoord {
  const cLine = Math.max(0, Math.min(ROAD_GRID_LINES - 1, Math.round(x / ROAD_CELL_SIZE + 6)));
  const rLine = Math.max(0, Math.min(ROAD_GRID_LINES - 1, Math.round(z / ROAD_CELL_SIZE + 6)));
  return { rLine, cLine };
}

export function isPlazaInteriorEdge(
  orientation: "h" | "v",
  line: number,
  pos: number
): boolean {
  void orientation;
  return line === 6 && (pos === 5 || pos === 6);
}

export function isCivicPerimeterEdge(
  orientation: "h" | "v",
  line: number,
  pos: number
): boolean {
  void orientation;
  return (line === 5 || line === 7) && (pos === 5 || pos === 6);
}

export function isValidRoadEdgeCoords(
  orientation: "h" | "v",
  line: number,
  pos: number
): boolean {
  if (!Number.isInteger(line) || !Number.isInteger(pos)) return false;
  if (line < 0 || line >= ROAD_GRID_LINES) return false;
  if (pos < 0 || pos >= ROAD_EDGE_SPANS) return false;
  if (isPlazaInteriorEdge(orientation, line, pos)) return false;
  return true;
}

export function getAirportFootprintDimensions(
  level: 1 | 2,
  rotationQuarter: 0 | 1 | 2 | 3 = 0
): { spanRows: number; spanCols: number } {
  // Regional Airport (Level 1): 2x2 parcels; International Airport (Level 2): 3x2 (or 2x3 rotated)
  if (level <= 1) {
    return { spanRows: 2, spanCols: 2 };
  }
  return rotationQuarter % 2 === 0
    ? { spanRows: 2, spanCols: 3 }
    : { spanRows: 3, spanCols: 2 };
}

export function isAirportAnchorBlock(block: Pick<CityBlock, "row" | "col" | "facility" | "airportFootprint">): boolean {
  if (block.facility !== "airport") return false;
  if (!block.airportFootprint) return true;
  return (
    block.airportFootprint.anchorRow === block.row &&
    block.airportFootprint.anchorCol === block.col
  );
}

export function getAirportFootprintParcels(
  fp: Pick<AirportFootprint, "anchorRow" | "anchorCol" | "spanRows" | "spanCols">
): Array<{ row: number; col: number }> {
  const cells: Array<{ row: number; col: number }> = [];
  for (let r = fp.anchorRow; r < fp.anchorRow + fp.spanRows; r++) {
    for (let c = fp.anchorCol; c < fp.anchorCol + fp.spanCols; c++) {
      cells.push({ row: r, col: c });
    }
  }
  return cells;
}

export function getAirportInteriorEdgeIds(
  fp: Pick<AirportFootprint, "anchorRow" | "anchorCol" | "spanRows" | "spanCols">
): string[] {
  const ids: string[] = [];
  // Horizontal interior edges between rows inside the footprint
  for (let r = fp.anchorRow + 1; r < fp.anchorRow + fp.spanRows; r++) {
    for (let c = fp.anchorCol; c < fp.anchorCol + fp.spanCols; c++) {
      ids.push(makeRoadEdgeId("h", r, c));
    }
  }
  // Vertical interior edges between cols inside the footprint
  for (let c = fp.anchorCol + 1; c < fp.anchorCol + fp.spanCols; c++) {
    for (let r = fp.anchorRow; r < fp.anchorRow + fp.spanRows; r++) {
      ids.push(makeRoadEdgeId("v", c, r));
    }
  }
  return ids;
}

export function getAirportPerimeterEdgeIds(
  fp: Pick<AirportFootprint, "anchorRow" | "anchorCol" | "spanRows" | "spanCols">
): string[] {
  const ids: string[] = [];
  const topRow = fp.anchorRow;
  const bottomRow = fp.anchorRow + fp.spanRows;
  const leftCol = fp.anchorCol;
  const rightCol = fp.anchorCol + fp.spanCols;

  for (let c = leftCol; c < rightCol; c++) {
    ids.push(makeRoadEdgeId("h", topRow, c));
    ids.push(makeRoadEdgeId("h", bottomRow, c));
  }
  for (let r = topRow; r < bottomRow; r++) {
    ids.push(makeRoadEdgeId("v", leftCol, r));
    ids.push(makeRoadEdgeId("v", rightCol, r));
  }
  return ids;
}

export function collectOccupiedAirportInteriorEdges(grid: CityBlock[]): Set<string> {
  const blocked = new Set<string>();
  for (const b of grid) {
    if (b.facility !== "airport" || !b.airportFootprint || !isAirportAnchorBlock(b)) continue;
    for (const eid of getAirportInteriorEdgeIds(b.airportFootprint)) {
      blocked.add(eid);
    }
  }
  return blocked;
}

export function getEdgeEndpoints(
  seg: Pick<RoadSegmentRecord, "orientation" | "line" | "pos">
): [RoadNodeCoord, RoadNodeCoord] {
  if (seg.orientation === "h") {
    return [
      { rLine: seg.line, cLine: seg.pos },
      { rLine: seg.line, cLine: seg.pos + 1 },
    ];
  }
  return [
    { rLine: seg.pos, cLine: seg.line },
    { rLine: seg.pos + 1, cLine: seg.line },
  ];
}

export function createRoadSegment(
  orientation: "h" | "v",
  line: number,
  pos: number,
  category: RoadCategory
): RoadSegmentRecord {
  return {
    id: makeRoadEdgeId(orientation, line, pos),
    orientation,
    line,
    pos,
    category,
  };
}

/**
 * Builds the default connected starter municipal road grid for Tier 1 (lines 3..9),
 * framing the Central Civic Square with Boulevards and surrounding residential,
 * commercial, parkland, and transit quarters with Collector & Local streets.
 */
export function generateStarterRoadsForTier(tier: CityTier = 1): RoadSegmentRecord[] {
  const halfSpan = tier === 1 ? 3 : tier === 2 ? 4 : tier === 3 ? 5 : 6;
  const minLine = 6 - halfSpan;
  const maxLine = 6 + halfSpan;
  const segments: RoadSegmentRecord[] = [];

  const categoryForLine = (line: number): RoadCategory => {
    const dist = Math.abs(line - 6);
    if (dist === 1) return "boulevard";
    if (dist === 2 || dist === 3) return "collector";
    return "local";
  };

  for (let rLine = minLine; rLine <= maxLine; rLine++) {
    const cat = categoryForLine(rLine);
    for (let pos = minLine; pos < maxLine; pos++) {
      if (isPlazaInteriorEdge("h", rLine, pos)) continue;
      segments.push(createRoadSegment("h", rLine, pos, cat));
    }
  }

  for (let cLine = minLine; cLine <= maxLine; cLine++) {
    const cat = categoryForLine(cLine);
    for (let pos = minLine; pos < maxLine; pos++) {
      if (isPlazaInteriorEdge("v", cLine, pos)) continue;
      segments.push(createRoadSegment("v", cLine, pos, cat));
    }
  }

  return segments;
}

export function normalizeRoadSegments(
  roads: RoadSegmentRecord[] | undefined
): RoadSegmentRecord[] {
  if (!Array.isArray(roads)) return [];
  const byId = new Map<string, RoadSegmentRecord>();
  for (const raw of roads) {
    if (!raw || (raw.orientation !== "h" && raw.orientation !== "v")) continue;
    if (!isValidRoadEdgeCoords(raw.orientation, raw.line, raw.pos)) continue;
    const category: RoadCategory =
      raw.category === "local" ||
      raw.category === "collector" ||
      raw.category === "boulevard" ||
      raw.category === "transit"
        ? raw.category
        : "local";
    const id = makeRoadEdgeId(raw.orientation, raw.line, raw.pos);
    byId.set(id, {
      id,
      orientation: raw.orientation,
      line: raw.line,
      pos: raw.pos,
      category,
    });
  }
  return Array.from(byId.values());
}

/**
 * Generates an ordered list of grid edges along a straight line or clean L-corridor
 * between two intersection nodes. Automatically routes around the Civic Square center (6,6)
 * and prefers following existing road alignments when upgrading/extending corridors.
 */
export function buildRoadPathSegments(
  start: RoadNodeCoord,
  end: RoadNodeCoord,
  category: RoadCategory,
  existingRoads?: RoadSegmentRecord[]
): {
  segments: RoadSegmentRecord[];
  blockedReason: string | null;
} {
  const sr = Math.max(0, Math.min(ROAD_GRID_LINES - 1, Math.round(start.rLine)));
  const sc = Math.max(0, Math.min(ROAD_GRID_LINES - 1, Math.round(start.cLine)));
  const er = Math.max(0, Math.min(ROAD_GRID_LINES - 1, Math.round(end.rLine)));
  const ec = Math.max(0, Math.min(ROAD_GRID_LINES - 1, Math.round(end.cLine)));

  if (sr === er && sc === ec) {
    return { segments: [], blockedReason: null };
  }

  const buildOrder = (horizontalFirst: boolean): RoadSegmentRecord[] => {
    const out: RoadSegmentRecord[] = [];
    const addH = (r: number, cA: number, cB: number) => {
      const step = cB >= cA ? 1 : -1;
      for (let c = cA; c !== cB; c += step) {
        const pos = step > 0 ? c : c - 1;
        out.push(createRoadSegment("h", r, pos, category));
      }
    };
    const addV = (c: number, rA: number, rB: number) => {
      const step = rB >= rA ? 1 : -1;
      for (let r = rA; r !== rB; r += step) {
        const pos = step > 0 ? r : r - 1;
        out.push(createRoadSegment("v", c, pos, category));
      }
    };

    if (horizontalFirst) {
      addH(sr, sc, ec);
      addV(ec, sr, er);
    } else {
      addV(sc, sr, er);
      addH(er, sc, ec);
    }
    return out;
  };

  const candA = buildOrder(true);
  const candB = buildOrder(false);
  const validA = candA.every((s) => isValidRoadEdgeCoords(s.orientation, s.line, s.pos));
  const validB = candB.every((s) => isValidRoadEdgeCoords(s.orientation, s.line, s.pos));

  let chosen = validA ? candA : validB ? candB : candA;
  if (validA && validB && existingRoads && existingRoads.length > 0) {
    const existingSet = new Set(existingRoads.map((r) => r.id));
    const hitsA = candA.filter((s) => existingSet.has(s.id)).length;
    const hitsB = candB.filter((s) => existingSet.has(s.id)).length;
    if (hitsB > hitsA) {
      chosen = candB;
    }
  }
  const allValid = validA || validB;

  return {
    segments: chosen,
    blockedReason: allValid
      ? null
      : "Cannot route road directly through the central Town Square plaza",
  };
}

export type JunctionKind =
  | "dead_end"
  | "straight"
  | "corner"
  | "t_junction"
  | "four_way";

export interface RoadNodeInfo {
  key: string;
  rLine: number;
  cLine: number;
  degree: number;
  junctionKind: JunctionKind;
  connectedToCivicHub: boolean;
  arms: {
    north: RoadSegmentRecord | null;
    south: RoadSegmentRecord | null;
    west: RoadSegmentRecord | null;
    east: RoadSegmentRecord | null;
  };
}

export type ParcelRoadAccessStatus =
  | "connected"
  | "disconnected_road"
  | "no_road";

export interface ParcelRoadAccess {
  row: number;
  col: number;
  accessStatus: ParcelRoadAccessStatus;
  hasAdjacentRoad: boolean;
  isConnectedToNetwork: boolean;
  adjacentSegmentIds: string[];
  connectedSegmentIds: string[];
  highestCategory: RoadCategory | null;
  hasBusAccess: boolean;
  hasTramCorridor: boolean;
}

export interface RoadNetworkAnalysis {
  segmentsById: Map<string, RoadSegmentRecord>;
  nodes: Map<string, RoadNodeInfo>;
  connectedSegmentIds: Set<string>;
  disconnectedSegmentIds: Set<string>;
  connectedNodeKeys: Set<string>;
  parcelAccess: Map<string, ParcelRoadAccess>;
  summary: RoadNetworkSummary;
}

const CIVIC_HUB_ANCHOR_KEYS: readonly string[] = [
  "5,5",
  "5,6",
  "5,7",
  "6,5",
  "6,7",
  "7,5",
  "7,6",
  "7,7",
];

/**
 * Computes full road graph topology, intersections (dead-end / straight / corner / T / 4-way),
 * connected vs disconnected components from the Central Civic Hub, and strict adjacent-edge
 * road access for every parcel on the 12x12 city grid.
 */
export function analyzeRoadNetwork(
  grid: CityBlock[],
  rawRoads: RoadSegmentRecord[] | undefined
): RoadNetworkAnalysis {
  const roads = normalizeRoadSegments(rawRoads);
  const segmentsById = new Map<string, RoadSegmentRecord>();
  const adjacency = new Map<string, Array<{ neighborKey: string; edge: RoadSegmentRecord }>>();
  const nodeArms = new Map<
    string,
    {
      rLine: number;
      cLine: number;
      north: RoadSegmentRecord | null;
      south: RoadSegmentRecord | null;
      west: RoadSegmentRecord | null;
      east: RoadSegmentRecord | null;
    }
  >();

  const ensureNode = (rLine: number, cLine: number) => {
    const key = makeRoadNodeKey(rLine, cLine);
    let entry = nodeArms.get(key);
    if (!entry) {
      entry = { rLine, cLine, north: null, south: null, west: null, east: null };
      nodeArms.set(key, entry);
      adjacency.set(key, []);
    }
    return { key, entry };
  };

  for (const seg of roads) {
    segmentsById.set(seg.id, seg);
    const [a, b] = getEdgeEndpoints(seg);
    const na = ensureNode(a.rLine, a.cLine);
    const nb = ensureNode(b.rLine, b.cLine);

    if (seg.orientation === "h") {
      // a is west (line, pos), b is east (line, pos + 1)
      na.entry.east = seg;
      nb.entry.west = seg;
    } else {
      // a is north (pos, line), b is south (pos + 1, line)
      na.entry.south = seg;
      nb.entry.north = seg;
    }

    adjacency.get(na.key)!.push({ neighborKey: nb.key, edge: seg });
    adjacency.get(nb.key)!.push({ neighborKey: na.key, edge: seg });
  }

  // BFS from Civic Square perimeter anchors to determine connected vs disconnected roads
  const connectedNodeKeys = new Set<string>();
  const connectedSegmentIds = new Set<string>();
  const queue: string[] = [];

  for (const anchorKey of CIVIC_HUB_ANCHOR_KEYS) {
    if (nodeArms.has(anchorKey)) {
      connectedNodeKeys.add(anchorKey);
      queue.push(anchorKey);
    }
  }

  let qHead = 0;
  while (qHead < queue.length) {
    const curr = queue[qHead++];
    const neighbors = adjacency.get(curr) ?? [];
    for (const { neighborKey, edge } of neighbors) {
      connectedSegmentIds.add(edge.id);
      if (!connectedNodeKeys.has(neighborKey)) {
        connectedNodeKeys.add(neighborKey);
        queue.push(neighborKey);
      }
    }
  }

  const disconnectedSegmentIds = new Set<string>();
  for (const seg of roads) {
    if (!connectedSegmentIds.has(seg.id)) {
      disconnectedSegmentIds.add(seg.id);
    }
  }

  const nodes = new Map<string, RoadNodeInfo>();
  let intersectionCount = 0;
  let tJunctionCount = 0;
  let fourWayCount = 0;

  nodeArms.forEach((n, key) => {
    const degree =
      (n.north ? 1 : 0) +
      (n.south ? 1 : 0) +
      (n.west ? 1 : 0) +
      (n.east ? 1 : 0);

    let junctionKind: JunctionKind = "dead_end";
    if (degree === 4) {
      junctionKind = "four_way";
      intersectionCount++;
      fourWayCount++;
    } else if (degree === 3) {
      junctionKind = "t_junction";
      intersectionCount++;
      tJunctionCount++;
    } else if (degree === 2) {
      const opposite = (n.north && n.south) || (n.west && n.east);
      junctionKind = opposite ? "straight" : "corner";
    }

    nodes.set(key, {
      key,
      rLine: n.rLine,
      cLine: n.cLine,
      degree,
      junctionKind,
      connectedToCivicHub: connectedNodeKeys.has(key),
      arms: {
        north: n.north,
        south: n.south,
        west: n.west,
        east: n.east,
      },
    });
  });

  // Evaluate strict per-parcel edge adjacency & network connectivity
  const parcelAccess = new Map<string, ParcelRoadAccess>();
  let connectedBuiltBuildings = 0;
  let unconnectedBuiltBuildings = 0;
  let disconnectedRoadBuildings = 0;

  for (const block of grid) {
    const { row, col } = block;
    const edgeIds =
      block.facility === "airport" && block.airportFootprint
        ? getAirportPerimeterEdgeIds(block.airportFootprint)
        : [
            makeRoadEdgeId("h", row, col),
            makeRoadEdgeId("h", row + 1, col),
            makeRoadEdgeId("v", col, row),
            makeRoadEdgeId("v", col + 1, row),
          ];

    const adjacentSegs: RoadSegmentRecord[] = [];
    for (const eid of edgeIds) {
      const seg = segmentsById.get(eid);
      if (seg) adjacentSegs.push(seg);
    }

    const connectedAdjacent = adjacentSegs.filter((s) => connectedSegmentIds.has(s.id));
    const isPlaza = block.quarter === "civic_square";
    const isConnected = isPlaza || connectedAdjacent.length > 0;
    const hasAdjacent = adjacentSegs.length > 0;

    const accessStatus: ParcelRoadAccessStatus = isConnected
      ? "connected"
      : hasAdjacent
        ? "disconnected_road"
        : "no_road";

    const rankPool = connectedAdjacent.length > 0 ? connectedAdjacent : adjacentSegs;
    let highestCategory: RoadCategory | null = null;
    for (const seg of rankPool) {
      if (
        !highestCategory ||
        ROAD_CATEGORY_RANK[seg.category] > ROAD_CATEGORY_RANK[highestCategory]
      ) {
        highestCategory = seg.category;
      }
    }

    const hasBusAccess = connectedAdjacent.some(
      (s) => ROAD_CATEGORY_SPECS[s.category].supportsBus
    );
    const hasTramCorridor = connectedAdjacent.some(
      (s) => ROAD_CATEGORY_SPECS[s.category].supportsTram
    );

    parcelAccess.set(`${row},${col}`, {
      row,
      col,
      accessStatus,
      hasAdjacentRoad: hasAdjacent,
      isConnectedToNetwork: isConnected,
      adjacentSegmentIds: adjacentSegs.map((s) => s.id),
      connectedSegmentIds: connectedAdjacent.map((s) => s.id),
      highestCategory,
      hasBusAccess,
      hasTramCorridor,
    });

    const countsAsBuiltUnit =
      block.unlocked &&
      !isPlaza &&
      block.facility !== "none" &&
      (block.facility !== "airport" || isAirportAnchorBlock(block));

    if (countsAsBuiltUnit) {
      if (accessStatus === "connected") {
        connectedBuiltBuildings++;
      } else if (accessStatus === "disconnected_road") {
        disconnectedRoadBuildings++;
        unconnectedBuiltBuildings++;
      } else {
        unconnectedBuiltBuildings++;
      }
    }
  }

  let transitCorridorSegments = 0;
  let dailyRoadUpkeep = 0;
  for (const seg of roads) {
    if (seg.category === "transit" && connectedSegmentIds.has(seg.id)) {
      transitCorridorSegments++;
    }
    dailyRoadUpkeep += ROAD_CATEGORY_SPECS[seg.category].dailyUpkeep;
  }

  return {
    segmentsById,
    nodes,
    connectedSegmentIds,
    disconnectedSegmentIds,
    connectedNodeKeys,
    parcelAccess,
    summary: {
      totalSegments: roads.length,
      connectedSegments: connectedSegmentIds.size,
      disconnectedSegments: disconnectedSegmentIds.size,
      intersectionCount,
      tJunctionCount,
      fourWayCount,
      transitCorridorSegments,
      dailyRoadUpkeep,
      connectedBuiltBuildings,
      unconnectedBuiltBuildings,
      disconnectedRoadBuildings,
    },
  };
}

export interface RoadRouteResult {
  reachable: boolean;
  nodePath: RoadNodeCoord[];
  edgeIds: string[];
  distanceBlocks: number;
}

/**
 * Finds the shortest path along existing road segments between two intersection nodes.
 * Returns reachable: false if either node lacks roads or belongs to a disconnected component.
 */
export function findShortestRoadRoute(
  rawRoads: RoadSegmentRecord[] | undefined,
  from: RoadNodeCoord,
  to: RoadNodeCoord
): RoadRouteResult {
  const roads = normalizeRoadSegments(rawRoads);
  const startKey = makeRoadNodeKey(from.rLine, from.cLine);
  const endKey = makeRoadNodeKey(to.rLine, to.cLine);

  const adj = new Map<string, Array<{ nextKey: string; edge: RoadSegmentRecord }>>();
  for (const seg of roads) {
    const [a, b] = getEdgeEndpoints(seg);
    const ka = makeRoadNodeKey(a.rLine, a.cLine);
    const kb = makeRoadNodeKey(b.rLine, b.cLine);
    if (!adj.has(ka)) adj.set(ka, []);
    if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka)!.push({ nextKey: kb, edge: seg });
    adj.get(kb)!.push({ nextKey: ka, edge: seg });
  }

  if (!adj.has(startKey) || !adj.has(endKey)) {
    return { reachable: false, nodePath: [], edgeIds: [], distanceBlocks: 0 };
  }

  if (startKey === endKey) {
    return {
      reachable: true,
      nodePath: [{ rLine: from.rLine, cLine: from.cLine }],
      edgeIds: [],
      distanceBlocks: 0,
    };
  }

  const visited = new Set<string>([startKey]);
  const parent = new Map<string, { prevKey: string; edgeId: string }>();
  const queue: string[] = [startKey];
  let qHead = 0;
  let found = false;

  while (qHead < queue.length) {
    const curr = queue[qHead++];
    if (curr === endKey) {
      found = true;
      break;
    }
    const edges = adj.get(curr) ?? [];
    for (const { nextKey, edge } of edges) {
      if (visited.has(nextKey)) continue;
      visited.add(nextKey);
      parent.set(nextKey, { prevKey: curr, edgeId: edge.id });
      queue.push(nextKey);
    }
  }

  if (!found) {
    return { reachable: false, nodePath: [], edgeIds: [], distanceBlocks: 0 };
  }

  const nodePath: RoadNodeCoord[] = [];
  const edgeIds: string[] = [];
  let cursor = endKey;
  while (cursor !== startKey) {
    const [rStr, cStr] = cursor.split(",");
    nodePath.push({ rLine: Number(rStr), cLine: Number(cStr) });
    const step = parent.get(cursor)!;
    edgeIds.push(step.edgeId);
    cursor = step.prevKey;
  }
  nodePath.push({ rLine: from.rLine, cLine: from.cLine });
  nodePath.reverse();
  edgeIds.reverse();

  return {
    reachable: true,
    nodePath,
    edgeIds,
    distanceBlocks: edgeIds.length,
  };
}
