import type {
  CityRegionState,
  CommunityRequest,
  LivingRealmSave,
  QuarterId,
} from "../types/city";

const QUARTER_NAMES: Record<QuarterId, string> = {
  civic_square: "Town Square",
  commercial_nw: "NW Commercial",
  residential_ne: "NE Residential",
  waterfront_sw: "SW Parkland",
  transit_se: "SE Transit & Craft",
  outskirts: "Outskirts",
};

/**
 * Generate citizen petitions & community requests based on the region's current state.
 */
export function generateDefaultCommunityRequests(
  region: CityRegionState
): CommunityRequest[] {
  const requests: CommunityRequest[] = [];
  const reqPrefix = `${region.id}_d${region.dayCount}`;

  // 1. NE Residential — Healthcare & Clinic
  const hasClinicInNE = region.grid.some(
    (b) => b.quarter === "residential_ne" && b.facility === "clinic"
  );
  if (!hasClinicInNE) {
    requests.push({
      id: `${reqPrefix}_health_ne`,
      title: "Neighborhood Walk-in Clinic",
      quarter: "residential_ne",
      category: "health",
      requesterGroup: "NE Family Council",
      description:
        "Families in the northeastern district are requesting a local clinic so elderly residents don't need to travel across town for checkups.",
      targetDescription: "Build or host an active Clinic in NE Residential.",
      cashReward: 260,
      reputationReward: 12,
      satisfactionBonus: 6,
      completed: hasClinicInNE,
      claimed: false,
      targetParcel: { row: 2, col: 9 },
    });
  }

  // 2. SW Parkland — Greenery & Recreation
  const parkCount = region.grid.filter((b) => b.facility === "park").length;
  requests.push({
    id: `${reqPrefix}_park_recreation`,
    title: "Protected Nature Walkway",
    quarter: "waterfront_sw",
    category: "parks",
    requesterGroup: "Southwest Environmental Trust",
    description:
      "Local outdoor clubs are seeking dedicated parkland to preserve natural waterways, filter particulate emissions, and give children safe playgrounds.",
    targetDescription: "Maintain at least 2 public parks in the city.",
    cashReward: 220,
    reputationReward: 10,
    satisfactionBonus: 8,
    completed: parkCount >= 2,
    claimed: false,
    targetParcel: { row: 8, col: 2 },
  });

  // 3. NW Commercial — Road & Transit Accessibility
  const hasRoadAccessNW = region.grid.some(
    (b) => b.quarter === "commercial_nw" && b.facility === "market"
  );
  requests.push({
    id: `${reqPrefix}_market_commerce`,
    title: "Marketplace Delivery Access",
    quarter: "commercial_nw",
    category: "roads",
    requesterGroup: "Downtown Merchants Association",
    description:
      "Shopkeepers in the commercial corridor need reliable street connectivity so delivery trucks can stock grocery aisles without traffic gridlock.",
    targetDescription: "Keep a functioning Market operational with connected roads.",
    cashReward: 300,
    reputationReward: 14,
    satisfactionBonus: 5,
    completed: hasRoadAccessNW,
    claimed: false,
    targetParcel: { row: 2, col: 2 },
  });

  // 4. Clean Energy — Solar Panels
  const hasSolar = region.grid.some((b) => b.facility === "solar_array");
  requests.push({
    id: `${reqPrefix}_clean_energy`,
    title: "Rooftop & Microgrid Power",
    quarter: "transit_se",
    category: "power",
    requesterGroup: "Clean Grid Initiative",
    description:
      "Civic engineers urge installing modern solar arrays to supply renewable power and protect workshops from brownout disruptions.",
    targetDescription: "Construct at least one Solar Array facility.",
    cashReward: 280,
    reputationReward: 15,
    satisfactionBonus: 7,
    completed: hasSolar,
    claimed: false,
    targetParcel: { row: 8, col: 8 },
  });

  // 5. Education — Primary & Secondary Schooling
  const hasSchool = region.grid.some((b) => b.facility === "school");
  requests.push({
    id: `${reqPrefix}_education_hub`,
    title: "District Academy & School Campus",
    quarter: "residential_ne",
    category: "education",
    requesterGroup: "Teachers & Apprentices Union",
    description:
      "Educating the growing population provides the skilled workforce required to operate advanced manufacturing and clean utility plants.",
    targetDescription: "Build an active School campus.",
    cashReward: 340,
    reputationReward: 16,
    satisfactionBonus: 9,
    completed: hasSchool,
    claimed: false,
    targetParcel: { row: 3, col: 7 },
  });

  return requests;
}

/**
 * Re-evaluate fulfillment status of community requests against the current region state.
 */
export function evaluateCommunityRequests(region: CityRegionState): CommunityRequest[] {
  const currentRequests =
    Array.isArray(region.communityRequests) && region.communityRequests.length > 0
      ? region.communityRequests
      : generateDefaultCommunityRequests(region);

  const parkCount = region.grid.filter(
    (b) => b.facility === "park" && b.unlocked
  ).length;
  const hasClinicInNE = region.grid.some(
    (b) => b.quarter === "residential_ne" && b.facility === "clinic"
  );
  const hasSchool = region.grid.some((b) => b.facility === "school");
  const hasSolar = region.grid.some((b) => b.facility === "solar_array");
  const hasMarket = region.grid.some((b) => b.facility === "market");
  const connectedRoadCount = region.roadNetwork?.connectedSegments ?? 0;

  return currentRequests.map((req) => {
    let completed = req.completed;

    if (!completed) {
      switch (req.category) {
        case "health":
          completed = hasClinicInNE || region.services.healthcareCoverage >= 75;
          break;
        case "parks":
          completed = parkCount >= 2 || region.environment.greenery >= 65;
          break;
        case "education":
          completed = hasSchool || region.services.educationCoverage >= 75;
          break;
        case "power":
          completed = hasSolar || region.services.powerSupply > region.services.powerDemand;
          break;
        case "roads":
          completed = connectedRoadCount >= 8 || hasMarket;
          break;
        case "cleanliness":
          completed = region.environment.cleanliness >= 70;
          break;
        case "housing":
          completed = region.population.housingCapacity >= region.population.total + 20;
          break;
        default:
          break;
      }
    }

    return { ...req, completed };
  });
}

/**
 * Claim rewards for a completed community petition.
 */
export function claimCommunityReward(
  save: LivingRealmSave,
  requestId: string
): { save: LivingRealmSave; ok: boolean; reason: string } {
  const reg = save.regions[save.activeRegionId];
  if (!reg) return { save, ok: false, reason: "Region not found" };

  const requests = evaluateCommunityRequests(reg);
  const targetReq = requests.find((r) => r.id === requestId);

  if (!targetReq) {
    return { save, ok: false, reason: "Community request not found" };
  }
  if (!targetReq.completed) {
    return { save, ok: false, reason: "Requirements not yet met" };
  }
  if (targetReq.claimed) {
    return { save, ok: false, reason: "Reward already claimed" };
  }

  const updatedRequests = requests.map((r) =>
    r.id === requestId ? { ...r, claimed: true } : r
  );

  const updatedRegion: CityRegionState = {
    ...reg,
    metrics: {
      ...reg.metrics,
      cash: reg.metrics.cash + targetReq.cashReward,
      reputation: Math.min(100, reg.metrics.reputation + targetReq.reputationReward),
    },
    population: {
      ...reg.population,
      satisfaction: Math.min(
        100,
        reg.population.satisfaction + targetReq.satisfactionBonus
      ),
    },
    communityRequests: updatedRequests,
  };

  return {
    save: {
      ...save,
      regions: {
        ...save.regions,
        [save.activeRegionId]: updatedRegion,
      },
    },
    ok: true,
    reason: `Claimed +$${targetReq.cashReward} & +${targetReq.reputationReward} Reputation from ${QUARTER_NAMES[targetReq.quarter]}!`,
  };
}
