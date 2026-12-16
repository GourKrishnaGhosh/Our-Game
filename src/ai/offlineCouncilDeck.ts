import type {
  AppliedSimulationChange,
  BoundedWorldSnapshot,
  CouncilAdvisor,
  CouncilAdvisorId,
  CouncilBudgetState,
  CouncilConversationTurn,
  CouncilDeliberationPackage,
  CouncilResolutionNarrative,
  CouncilTurnApiResponse,
  DeliberationResolutionResult,
} from "../types/city.ts";
import {
  CouncilDeliberationPackageSchema,
  CouncilProviderPayloadSchema,
  CouncilResolutionNarrativeSchema,
  DELIBERATION_SCHEMA_VERSION,
  normalizeQuestion,
  quantizeWorldContext,
} from "./deliberationSchema.ts";

interface ScenarioTemplate {
  id: string;
  keywords: string[];
  situationSummary: (snap: BoundedWorldSnapshot) => string;
  advisors: [CouncilAdvisor, CouncilAdvisor, CouncilAdvisor];
}

const SCENARIO_TEMPLATES: readonly ScenarioTemplate[] = [
  {
    id: "water_utilities",
    keywords: ["water", "power", "grid", "energy", "flood", "drought", "infra", "utility"],
    situationSummary: (snap) =>
      `${snap.regionName} (Day ${snap.dayCount}, Tier ${snap.tier}) reports ${snap.waterSurplus >= 0 ? `+${snap.waterSurplus}` : snap.waterSurplus} Water and ${snap.powerSurplus >= 0 ? `+${snap.powerSurplus}` : snap.powerSurplus} Power surplus with Flood Risk at ${snap.floodRisk}%.`,
    advisors: [
      {
        id: "guild",
        name: "The Guild",
        perspective:
          "Focuses on municipal engineering capacity, grid load, skilled maintenance staffing, and capital outlays.",
        socraticQuestions: [
          "Which utility bottleneck stops existing workshops and homes from operating cleanly if left unresolved?",
          "Can treasury reserves sustain upfront capital works without starving daily payroll?",
        ],
        options: [
          {
            id: "guild_opt_1",
            advisorId: "guild",
            label: "Commission Modular Water & Pump Retrofit",
            explanation:
              "Allocates local crews to upgrade existing mains and pump stations for steady supply gains.",
            chronicleSnippet:
              "Contracted municipal crews to modernize pump stations and seal main-line water leaks.",
            meterDeltas: { environment: 4, publicHealth: 5, prosperity: -2, order: 4 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 90 },
            rewardInput: { category: "water", difficulty: 2, estimatedCost: 140, recurringUpkeepImpact: 8 },
          },
          {
            id: "guild_opt_2",
            advisorId: "guild",
            label: "Fast-Track Industrial Generator Dispatch",
            explanation:
              "Deploys diesel backup generators to industrial yards to prevent immediate production stalls.",
            chronicleSnippet:
              "Dispatched temporary industrial generators to keep commercial workshops running at full output.",
            meterDeltas: { environment: -7, publicHealth: -4, prosperity: 9, order: 2 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 50 },
            rewardInput: { category: "energy", difficulty: 1, estimatedCost: 90, recurringUpkeepImpact: 12 },
          },
          {
            id: "guild_opt_3",
            advisorId: "guild",
            label: "Solar Microgrid & Apprentice Crew Charter",
            explanation:
              "Constructs clean solar array microgrid capacity on open municipal land to permanently restore power headroom.",
            chronicleSnippet:
              "Constructed clean solar array microgrid capacity across commercial blocks, ending power brownouts.",
            meterDeltas: { environment: 7, publicHealth: 2, prosperity: 4, order: 1 },
            secondaryEffects: { constructFacility: "solar_array", weatherShift: "unchanged", cashProjectCost: 0 },
            rewardInput: { category: "energy", difficulty: 3, estimatedCost: 260, recurringUpkeepImpact: 6 },
          },
          {
            id: "guild_opt_4",
            advisorId: "guild",
            label: "Peak-Hour Industrial Rationing",
            explanation:
              "Schedules heavy craft shifts off-peak to lower grid strain without capital borrowing.",
            chronicleSnippet:
              "Shifted heavy workshop production off peak hours to preserve utility headroom.",
            meterDeltas: { environment: 3, publicHealth: 1, prosperity: -4, order: 3 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 0 },
            rewardInput: { category: "infrastructure", difficulty: 1, estimatedCost: 40, recurringUpkeepImpact: -4 },
          },
        ],
      },
      {
        id: "commons",
        name: "The Commons",
        perspective:
          "Examines household water access, heat and smog burden, neighborhood fairness, and daily livability.",
        socraticQuestions: [
          "Which neighborhoods experience pressure drops or shutoffs first when reserves tighten?",
          "Are conservation duties shared fairly between workshops and family blocks?",
        ],
        options: [
          {
            id: "commons_opt_1",
            advisorId: "commons",
            label: "Neighborhood Cisterns & Shade Corridors",
            explanation:
              "Installs local rainwater storage and street shade trees to protect residential blocks.",
            chronicleSnippet:
              "Installed neighborhood cisterns and green shade strips to buffer summer heat and runoff.",
            meterDeltas: { environment: 6, publicHealth: 5, prosperity: -1, order: 3 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 70 },
            rewardInput: { category: "environment", difficulty: 2, estimatedCost: 130, recurringUpkeepImpact: 4 },
          },
          {
            id: "commons_opt_2",
            advisorId: "commons",
            label: "Household Utility Rebate Tier",
            explanation:
              "Subsidizes basic household water and power consumption while billing heavy commercial draws higher.",
            chronicleSnippet:
              "Enacted lifeline utility pricing that protects residential households and bills peak excess.",
            meterDeltas: { environment: 1, publicHealth: 4, prosperity: -3, order: 6 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 60 },
            rewardInput: { category: "governance", difficulty: 2, estimatedCost: 100, recurringUpkeepImpact: 10 },
          },
          {
            id: "commons_opt_3",
            advisorId: "commons",
            label: "Voluntary Neighborhood Conservation Compact",
            explanation:
              "Pairs public hydration stations with voluntary household saving pledges and block stewards.",
            chronicleSnippet:
              "Organized neighborhood water stewards and public hydration stations across residential quarters.",
            meterDeltas: { environment: 4, publicHealth: 2, prosperity: 1, order: 3 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 20 },
            rewardInput: { category: "water", difficulty: 1, estimatedCost: 60, recurringUpkeepImpact: 2 },
          },
          {
            id: "commons_opt_4",
            advisorId: "commons",
            label: "Prioritize Full Clinic & School Grid Shielding",
            explanation:
              "Dedicates reserve power and clean water lines exclusively to clinics and schools during stress.",
            chronicleSnippet:
              "Guaranteed uninterrupted water and power feeds for civic clinics and public schools.",
            meterDeltas: { environment: -1, publicHealth: 8, prosperity: -2, order: 4 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 45 },
            rewardInput: { category: "healthcare", difficulty: 2, estimatedCost: 110, recurringUpkeepImpact: 6 },
          },
        ],
      },
      {
        id: "directorate",
        name: "The Directorate",
        perspective:
          "Evaluates failure cascades, emergency reserves, flood preparedness, and long-term grid resilience.",
        socraticQuestions: [
          "What single point of failure could turn a localized shortfall into a multi-district outage?",
          "How many days of strategic water and fuel reserve exist if severe weather strikes tomorrow?",
        ],
        options: [
          {
            id: "directorate_opt_1",
            advisorId: "directorate",
            label: "Mandate 30-Day Municipal Emergency Reserves",
            explanation:
              "Sets aside strategic water and battery reserves, reducing near-term expansion speed for security.",
            chronicleSnippet:
              "Established mandatory 30-day emergency water and battery reserves across city districts.",
            meterDeltas: { environment: 2, publicHealth: 3, prosperity: -4, order: 9 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 85 },
            rewardInput: { category: "security", difficulty: 2, estimatedCost: 150, recurringUpkeepImpact: 8 },
          },
          {
            id: "directorate_opt_2",
            advisorId: "directorate",
            label: "Floodgate & Drainage Canal Reinforcement",
            explanation:
              "Hardens low-lying intersections and pump rooms against storm surges and runoff.",
            chronicleSnippet:
              "Reinforced drainage channels and floodgates along vulnerable waterfront and transit streets.",
            meterDeltas: { environment: 6, publicHealth: 4, prosperity: 1, order: 5 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 110 },
            rewardInput: { category: "infrastructure", difficulty: 3, estimatedCost: 200, recurringUpkeepImpact: 6 },
          },
          {
            id: "directorate_opt_3",
            advisorId: "directorate",
            label: "Strict Metering & Unlicensed Tap Audits",
            explanation:
              "Audits unauthorized commercial hookups and enforces grid penalties for wastage.",
            chronicleSnippet:
              "Audited commercial utility lines and enforced strict metering penalties for excess draw.",
            meterDeltas: { environment: 4, publicHealth: 1, prosperity: 2, order: 4 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 30 },
            rewardInput: { category: "governance", difficulty: 1, estimatedCost: 70, recurringUpkeepImpact: 2 },
          },
          {
            id: "directorate_opt_4",
            advisorId: "directorate",
            label: "Defer Capital Hardening for Cash Buffer",
            explanation:
              "Keeps treasury liquid for crisis response while accepting higher outage exposure this week.",
            chronicleSnippet:
              "Preserved treasury liquidity in place of immediate physical grid hardening.",
            meterDeltas: { environment: -3, publicHealth: -2, prosperity: 6, order: -4 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 0 },
            rewardInput: { category: "economy", difficulty: 1, estimatedCost: 25, recurringUpkeepImpact: -5 },
          },
        ],
      },
    ],
  },
  {
    id: "health_environment",
    keywords: ["health", "pollut", "smog", "clinic", "hospital", "clean", "air", "park", "green"],
    situationSummary: (snap) =>
      `${snap.regionName} (Day ${snap.dayCount}) stands at ${snap.pollution}% Pollution and ${snap.coreMeters.publicHealth}% Public Health under ${snap.weather} conditions.`,
    advisors: [
      {
        id: "guild",
        name: "The Guild",
        perspective:
          "Focuses on industrial emission controls, workshop productivity, clinic staffing, and retrofit costs.",
        socraticQuestions: [
          "Will emission rules slow workshop payroll if alternative clean equipment isn't funded?",
          "Are enough skilled clinicians and technicians trained to staff new facilities?",
        ],
        options: [
          {
            id: "guild_opt_1",
            advisorId: "guild",
            label: "Co-Fund Workshop Scrubbers & Waste Sorting",
            explanation:
              "Splits retrofit costs with workshop owners to cut smoke without halting commercial output.",
            chronicleSnippet:
              "Co-funded industrial smoke scrubbers and sorting equipment across craft workshops.",
            meterDeltas: { environment: 8, publicHealth: 5, prosperity: -2, order: 2 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 110 },
            rewardInput: { category: "environment", difficulty: 2, estimatedCost: 180, recurringUpkeepImpact: 6 },
          },
          {
            id: "guild_opt_2",
            advisorId: "guild",
            label: "Expand Evening Craft Shifts for Revenue",
            explanation:
              "Boosts trade receipts to fund future clinics, accepting higher near-term particulate emissions.",
            chronicleSnippet:
              "Authorized extended workshop shifts to build treasury reserves ahead of civic investments.",
            meterDeltas: { environment: -8, publicHealth: -5, prosperity: 10, order: 1 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 20 },
            rewardInput: { category: "economy", difficulty: 1, estimatedCost: 80, recurringUpkeepImpact: -8 },
          },
          {
            id: "guild_opt_3",
            advisorId: "guild",
            label: "Vocational Medical & Sanitation Training",
            explanation:
              "Retrains underemployed workers as clinic aides and waste technicians.",
            chronicleSnippet:
              "Launched vocational training to qualify residents for clinic support and sanitation crews.",
            meterDeltas: { environment: 3, publicHealth: 6, prosperity: 5, order: 2 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 80 },
            rewardInput: { category: "healthcare", difficulty: 2, estimatedCost: 145, recurringUpkeepImpact: 5 },
          },
          {
            id: "guild_opt_4",
            advisorId: "guild",
            label: "Permit Fee Trade-Off for Green Logistics",
            explanation:
              "Lowers licensing fees for low-emission market haulers and electric transit vans.",
            chronicleSnippet:
              "Reduced market licensing fees for low-emission commercial freight operators.",
            meterDeltas: { environment: 5, publicHealth: 2, prosperity: 3, order: 1 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 45 },
            rewardInput: { category: "transit", difficulty: 1, estimatedCost: 90, recurringUpkeepImpact: 2 },
          },
        ],
      },
      {
        id: "commons",
        name: "The Commons",
        perspective:
          "Focuses on preventive clinics, respiratory stress, green park access, and community trust.",
        socraticQuestions: [
          "How long can households tolerate air alerts before clinic queues overflow?",
          "Do outer blocks have walkable green space and clean clinics nearby?",
        ],
        options: [
          {
            id: "commons_opt_1",
            advisorId: "commons",
            label: "Mobile Triage & Neighborhood Screening",
            explanation:
              "Brings preventive health checkups and clean masks directly to high-density housing blocks.",
            chronicleSnippet:
              "Dispatched mobile triage and preventive respiratory screening into dense residential blocks.",
            meterDeltas: { environment: 1, publicHealth: 9, prosperity: -2, order: 4 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 80 },
            rewardInput: { category: "healthcare", difficulty: 2, estimatedCost: 150, recurringUpkeepImpact: 8 },
          },
          {
            id: "commons_opt_2",
            advisorId: "commons",
            label: "Pocket Parks & Boulevard Tree Canopy",
            explanation:
              "Converts vacant verge parcels into shaded green corridors that cool streets and capture dust.",
            chronicleSnippet:
              "Planted boulevard tree belts and pocket parks along commuter avenues.",
            meterDeltas: { environment: 8, publicHealth: 5, prosperity: 0, order: 3 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 75 },
            rewardInput: { category: "environment", difficulty: 2, estimatedCost: 140, recurringUpkeepImpact: 5 },
          },
          {
            id: "commons_opt_3",
            advisorId: "commons",
            label: "Public Health & Air-Quality Charter",
            explanation:
              "Publishes daily block-level air readings and guarantees paid sick leave for municipal staff.",
            chronicleSnippet:
              "Adopted transparent block air-quality alerts and protective sick-leave standards.",
            meterDeltas: { environment: 3, publicHealth: 5, prosperity: -3, order: 6 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 40 },
            rewardInput: { category: "governance", difficulty: 2, estimatedCost: 95, recurringUpkeepImpact: 7 },
          },
          {
            id: "commons_opt_4",
            advisorId: "commons",
            label: "Community Cleanup & Compost Brigades",
            explanation:
              "Organizes paid neighborhood sanitation drives to clear street refuse rapidly.",
            chronicleSnippet:
              "Funded community sanitation drives to clear alley waste and restore street cleanliness.",
            meterDeltas: { environment: 5, publicHealth: 4, prosperity: 2, order: 2 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 35 },
            rewardInput: { category: "environment", difficulty: 1, estimatedCost: 75, recurringUpkeepImpact: 3 },
          },
        ],
      },
      {
        id: "directorate",
        name: "The Directorate",
        perspective:
          "Monitors epidemic surge thresholds, smog compliance enforcement, and contingency readiness.",
        socraticQuestions: [
          "What threshold triggers mandatory emission curtailment before public health drops into crisis?",
          "Are medical supplies stockpiled if seasonal illness spikes simultaneously with smog?",
        ],
        options: [
          {
            id: "directorate_opt_1",
            advisorId: "directorate",
            label: "Enforce Threshold-Triggered Smog Curbs",
            explanation:
              "Automatically restricts heavy smoke output whenever pollution crosses safety caps.",
            chronicleSnippet:
              "Enacted automatic industrial curtailment rules tied to city air-quality thresholds.",
            meterDeltas: { environment: 7, publicHealth: 4, prosperity: -4, order: 6 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 25 },
            rewardInput: { category: "security", difficulty: 2, estimatedCost: 85, recurringUpkeepImpact: 4 },
          },
          {
            id: "directorate_opt_2",
            advisorId: "directorate",
            label: "Strategic Medical Stockpile & Surge Plan",
            explanation:
              "Pre-positions clinic supplies and emergency beds to absorb acute health spikes.",
            chronicleSnippet:
              "Built a municipal reserve of medical supplies and clinic surge protocols.",
            meterDeltas: { environment: 0, publicHealth: 7, prosperity: -3, order: 8 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 95 },
            rewardInput: { category: "healthcare", difficulty: 3, estimatedCost: 175, recurringUpkeepImpact: 7 },
          },
          {
            id: "directorate_opt_3",
            advisorId: "directorate",
            label: "Polluter Fines Reinvested in Filtration",
            explanation:
              "Levies progressive penalties on excess waste and earmarks proceeds for clean filtration.",
            chronicleSnippet:
              "Introduced graduated pollution fines dedicated to public filtration upgrades.",
            meterDeltas: { environment: 6, publicHealth: 3, prosperity: 1, order: 4 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 20 },
            rewardInput: { category: "governance", difficulty: 2, estimatedCost: 90, recurringUpkeepImpact: 0 },
          },
          {
            id: "directorate_opt_4",
            advisorId: "directorate",
            label: "Light-Touch Advisory Monitoring Only",
            explanation:
              "Issues voluntary advisories without restricting commercial traffic or craft production.",
            chronicleSnippet:
              "Limited environmental intervention to advisory warnings to avoid commercial disruption.",
            meterDeltas: { environment: -4, publicHealth: -3, prosperity: 6, order: -2 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 0 },
            rewardInput: { category: "economy", difficulty: 1, estimatedCost: 30, recurringUpkeepImpact: 0 },
          },
        ],
      },
    ],
  },
  {
    id: "general_governance",
    keywords: [],
    situationSummary: (snap) =>
      `${snap.regionName} (Day ${snap.dayCount}, Tier ${snap.tier}) holds $${snap.treasuryCash} in treasury with ${snap.employedTotal}/${snap.populationTotal} residents employed and Core Meters at Env ${snap.coreMeters.environment}, Health ${snap.coreMeters.publicHealth}, Pros ${snap.coreMeters.prosperity}, Order ${snap.coreMeters.order}.`,
    advisors: [
      {
        id: "guild",
        name: "The Guild",
        perspective:
          "Evaluates construction feasibility, labor supply, trade revenue, and operating upkeep.",
        socraticQuestions: [
          "Does the current workforce and cash balance support expansion without overextending upkeep?",
          "Which commercial or utility bottle-neck offers the highest return per treasury dollar?",
        ],
        options: [
          {
            id: "guild_opt_1",
            advisorId: "guild",
            label: "Streamline Commercial & Market Charters",
            explanation:
              "Expands local trade permits and market stalls to lift tax receipts and job openings.",
            chronicleSnippet:
              "Issued streamlined trade charters to expand neighborhood market stalls and employment.",
            meterDeltas: { environment: -3, publicHealth: -1, prosperity: 9, order: 2 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 60 },
            rewardInput: { category: "economy", difficulty: 1, estimatedCost: 110, recurringUpkeepImpact: -6 },
          },
          {
            id: "guild_opt_2",
            advisorId: "guild",
            label: "Fund Skilled Workforce & Apprenticeship Grants",
            explanation:
              "Invests treasury into technical training so existing facilities operate at higher efficiency.",
            chronicleSnippet:
              "Funded municipal apprenticeships to lift skilled staffing across clinics, utilities, and shops.",
            meterDeltas: { environment: 2, publicHealth: 3, prosperity: 6, order: 3 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 90 },
            rewardInput: { category: "infrastructure", difficulty: 2, estimatedCost: 160, recurringUpkeepImpact: 6 },
          },
          {
            id: "guild_opt_3",
            advisorId: "guild",
            label: "Modernize Municipal Transit Corridors",
            explanation:
              "Upgrades commuter stops and fleet scheduling to link housing blocks with job hubs.",
            chronicleSnippet:
              "Expanded scheduled commuter corridors linking residential quarters to commercial hubs.",
            meterDeltas: { environment: 5, publicHealth: 2, prosperity: 5, order: 2 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 110 },
            rewardInput: { category: "transit", difficulty: 3, estimatedCost: 210, recurringUpkeepImpact: 8 },
          },
          {
            id: "guild_opt_4",
            advisorId: "guild",
            label: "Hold Capital Spending & Audit Maintenance",
            explanation:
              "Pauses new projects to trim municipal waste and rebuild operating reserves.",
            chronicleSnippet:
              "Paused discretionary construction to tighten maintenance budgets and stabilize reserves.",
            meterDeltas: { environment: 2, publicHealth: 0, prosperity: -2, order: 5 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 0 },
            rewardInput: { category: "governance", difficulty: 1, estimatedCost: 40, recurringUpkeepImpact: -8 },
          },
        ],
      },
      {
        id: "commons",
        name: "The Commons",
        perspective:
          "Focuses on neighborhood fairness, public services, household affordability, and social cohesion.",
        socraticQuestions: [
          "Who absorbs the daily cost of this policy across residential and working quarters?",
          "Will public services keep pace if more residents settle in the city?",
        ],
        options: [
          {
            id: "commons_opt_1",
            advisorId: "commons",
            label: "Expand Neighborhood Clinics & Family Services",
            explanation:
              "Prioritizes preventive care and household stability over immediate commercial revenue.",
            chronicleSnippet:
              "Expanded neighborhood health and family support clinics across residential blocks.",
            meterDeltas: { environment: 2, publicHealth: 8, prosperity: -2, order: 4 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 85 },
            rewardInput: { category: "healthcare", difficulty: 2, estimatedCost: 160, recurringUpkeepImpact: 8 },
          },
          {
            id: "commons_opt_2",
            advisorId: "commons",
            label: "Affordable Housing & Park Buffer Compact",
            explanation:
              "Pairs new housing standards with green courtyards to keep neighborhoods livable.",
            chronicleSnippet:
              "Adopted neighborhood housing and courtyard greenery standards for balanced growth.",
            meterDeltas: { environment: 6, publicHealth: 5, prosperity: 2, order: 2 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 95 },
            rewardInput: { category: "housing", difficulty: 2, estimatedCost: 170, recurringUpkeepImpact: 6 },
          },
          {
            id: "commons_opt_3",
            advisorId: "commons",
            label: "Open Civic Budget Assemblies",
            explanation:
              "Engages district representatives directly in prioritizing neighborhood repairs.",
            chronicleSnippet:
              "Convened open district assemblies to co-design neighborhood maintenance priorities.",
            meterDeltas: { environment: 2, publicHealth: 3, prosperity: 1, order: 6 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 25 },
            rewardInput: { category: "governance", difficulty: 1, estimatedCost: 70, recurringUpkeepImpact: 3 },
          },
          {
            id: "commons_opt_4",
            advisorId: "commons",
            label: "Targeted Commuter Fare Relief",
            explanation:
              "Lowers daily transit fares for workers commuting from outer blocks.",
            chronicleSnippet:
              "Reduced commuter transit fares to support lower-income households and retail turnout.",
            meterDeltas: { environment: 3, publicHealth: 2, prosperity: 3, order: 3 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 40 },
            rewardInput: { category: "transit", difficulty: 1, estimatedCost: 90, recurringUpkeepImpact: 5 },
          },
        ],
      },
      {
        id: "directorate",
        name: "The Directorate",
        perspective:
          "Assesses systemic risks, supply-chain dependencies, civic order, and crisis contingency readiness.",
        socraticQuestions: [
          "What hidden dependency could disrupt the whole city if weather or supply worsens?",
          "Do our enforcement and contingency plans prevent escalation without eroding trust?",
        ],
        options: [
          {
            id: "directorate_opt_1",
            advisorId: "directorate",
            label: "Establish Cross-District Contingency Drills",
            explanation:
              "Coordinates emergency response teams, transit detours, and utility fallbacks across quarters.",
            chronicleSnippet:
              "Completed city-wide contingency drills linking emergency crews, transit, and utility mains.",
            meterDeltas: { environment: 1, publicHealth: 4, prosperity: -1, order: 9 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 55 },
            rewardInput: { category: "security", difficulty: 2, estimatedCost: 120, recurringUpkeepImpact: 5 },
          },
          {
            id: "directorate_opt_2",
            advisorId: "directorate",
            label: "Clean Infrastructure & Waste Enforcement",
            explanation:
              "Tightens zoning and environmental compliance around workshops and transit yards.",
            chronicleSnippet:
              "Enforced stricter zoning and emission compliance around industrial and transit yards.",
            meterDeltas: { environment: 7, publicHealth: 4, prosperity: -2, order: 5 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 40 },
            rewardInput: { category: "environment", difficulty: 2, estimatedCost: 110, recurringUpkeepImpact: 4 },
          },
          {
            id: "directorate_opt_3",
            advisorId: "directorate",
            label: "Diversify Supply Routes & Credit Reserves",
            explanation:
              "Builds financial and logistics buffers to weather trade slowdowns or repair spikes.",
            chronicleSnippet:
              "Secured diversified municipal supply agreements and a dedicated repair reserve.",
            meterDeltas: { environment: 0, publicHealth: 1, prosperity: 6, order: 6 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 70 },
            rewardInput: { category: "economy", difficulty: 2, estimatedCost: 140, recurringUpkeepImpact: 3 },
          },
          {
            id: "directorate_opt_4",
            advisorId: "directorate",
            label: "Keep Lean Oversight & Local Discretion",
            explanation:
              "Minimizes regulatory friction for workshops and builders while monitoring key indicators.",
            chronicleSnippet:
              "Maintained streamlined regulatory oversight to preserve rapid local initiative.",
            meterDeltas: { environment: -3, publicHealth: -2, prosperity: 7, order: -2 },
            secondaryEffects: { constructFacility: "none", weatherShift: "unchanged", cashProjectCost: 0 },
            rewardInput: { category: "governance", difficulty: 1, estimatedCost: 35, recurringUpkeepImpact: 0 },
          },
        ],
      },
    ],
  },
];

const ADVISOR_TITLES: Record<CouncilAdvisorId, string> = {
  guild: "The Guild",
  commons: "The Commons",
  directorate: "The Directorate",
};

type PlayerPriorityIntent = "fiscal_caution" | "growth_first" | "equity_health" | "resilience_order";

function detectPlayerIntents(texts: string[]): PlayerPriorityIntent[] {
  const combined = texts.join(" ").toLowerCase();
  const intents: PlayerPriorityIntent[] = [];
  if (
    /budget|save|cash|debt|cost|spend less|cheap|reserve|treasury|afford|frugal/.test(combined)
  ) {
    intents.push("fiscal_caution");
  }
  if (/job|growth|trade|market|industry|workshop|revenue|fast|economy|prosper/.test(combined)) {
    intents.push("growth_first");
  }
  if (/health|clinic|family|resident|fair|clean|green|park|air|smog|livab|quality/.test(combined)) {
    intents.push("equity_health");
  }
  if (/risk|order|flood|storm|backup|protect|enforce|security|grid|water|power|stable/.test(combined)) {
    intents.push("resilience_order");
  }
  return intents;
}

function summarizeWeakestMeter(snap: BoundedWorldSnapshot): { key: string; val: number } {
  const entries = [
    { key: "Environment", val: snap.coreMeters.environment },
    { key: "Public Health", val: snap.coreMeters.publicHealth },
    { key: "Prosperity", val: snap.coreMeters.prosperity },
    { key: "Order", val: snap.coreMeters.order },
  ];
  entries.sort((a, b) => a.val - b.val);
  return entries[0];
}

function summarizeConversationText(turns: CouncilConversationTurn[]): string {
  const playerTurns = turns.filter((t) => t.speaker === "player");
  if (playerTurns.length === 0) return "";
  const latest = playerTurns[playerTurns.length - 1];
  return latest.message.slice(0, 140);
}

export function selectOfflineScenarioTemplate(
  question: string,
  snapshot: BoundedWorldSnapshot,
  turns: CouncilConversationTurn[] = []
): ScenarioTemplate {
  const playerTexts = turns
    .filter((t) => t.speaker === "player")
    .map((t) => t.message)
    .join(" ");
  const lower = `${question} ${playerTexts}`.toLowerCase();

  for (const tpl of SCENARIO_TEMPLATES) {
    if (tpl.keywords.length > 0 && tpl.keywords.some((kw) => lower.includes(kw))) {
      return tpl;
    }
  }
  if (snapshot.waterSurplus < 4 || snapshot.powerSurplus < 4 || snapshot.floodRisk >= 55) {
    return SCENARIO_TEMPLATES[0];
  }
  if (snapshot.pollution >= 48 || snapshot.coreMeters.publicHealth < 45) {
    return SCENARIO_TEMPLATES[1];
  }
  return SCENARIO_TEMPLATES[2];
}

export function generateOfflineAdvisorTurn(params: {
  sessionId: string;
  question: string;
  advisorId: CouncilAdvisorId;
  turns: CouncilConversationTurn[];
  playerResponse?: string;
  snapshot: BoundedWorldSnapshot;
  offlineReason?: string;
  budget: CouncilBudgetState;
}): CouncilTurnApiResponse {
  const {
    sessionId,
    question,
    advisorId,
    turns,
    playerResponse,
    snapshot,
    offlineReason,
    budget,
  } = params;

  const trimmedQuestion = question.trim();
  const latestReply = playerResponse?.trim() || summarizeConversationText(turns);
  const playerReplies = [
    ...turns.filter((t) => t.speaker === "player").map((t) => t.message),
    ...(playerResponse ? [playerResponse] : []),
  ];
  const intents = detectPlayerIntents(playerReplies);
  const weakest = summarizeWeakestMeter(snapshot);
  const advisorTurnsDone = new Set(
    turns
      .filter((t) => t.speaker === "guild" || t.speaker === "commons" || t.speaker === "directorate")
      .map((t) => t.speaker)
  );
  advisorTurnsDone.add(advisorId);

  const priorGuild = [...turns].reverse().find((t) => t.speaker === "guild");
  const priorCommons = [...turns].reverse().find((t) => t.speaker === "commons");
  const sameAdvisorPrior = [...turns].reverse().find((t) => t.speaker === advisorId);

  const unemployed = Math.max(0, snapshot.populationTotal - snapshot.employedTotal);
  const replyEcho = latestReply
    ? `You noted "${latestReply.slice(0, 95)}${latestReply.length > 95 ? "..." : ""}". `
    : "";

  let statement = "";
  let followUpQuestion = "";
  let suggestedReplies: string[] = [];

  if (advisorId === "guild") {
    if (sameAdvisorPrior && latestReply) {
      statement = `${replyEcho}Accounting for that constraint, The Guild sees $${snapshot.treasuryCash} in municipal cash and ${unemployed} unemployed residents. ${
        intents.includes("fiscal_caution")
          ? "We can phase work via low-cost scheduling and targeted permits before touching reserves."
          : "Focusing capital on revenue-bearing upgrades keeps operating payroll covered."
      }`;
      followUpQuestion = `Given ${snapshot.waterSurplus}W / ${snapshot.powerSurplus}P utility headroom, should The Guild favor zero-outlay operational tweaks or invest up to $90-$120?`;
      suggestedReplies = [
        "Keep municipal outlays lean and preserve cash reserves.",
        "Authorize targeted upgrades if they pay back quickly.",
        "Focus strictly on jobs and infrastructure reliability.",
      ];
    } else {
      statement = `Addressing "${trimmedQuestion.slice(0, 90)}" in ${snapshot.regionName} (Day ${snapshot.dayCount}): treasury holds $${snapshot.treasuryCash} with ${snapshot.employedTotal}/${snapshot.populationTotal} residents employed and ${snapshot.waterSurplus >= 0 ? `+${snapshot.waterSurplus}` : snapshot.waterSurplus}W / ${snapshot.powerSurplus >= 0 ? `+${snapshot.powerSurplus}` : snapshot.powerSurplus}P utility balance.`;
      followUpQuestion =
        snapshot.treasuryCash < 200
          ? "With municipal cash tight, are you willing to trade short-term output for low-cost fixes, or spend reserves on core infrastructure?"
          : "As The Commons weighs household impact next, how much treasury risk are you comfortable committing to raise output or capacity?";
      suggestedReplies = [
        "Protect cash reserves and rely on low-cost policy shifts.",
        "Invest moderately if it lifts employment and utility supply.",
        "Prioritize steady output without raising neighborhood smog.",
      ];
    }
  } else if (advisorId === "commons") {
    const guildNote = priorGuild
      ? "Responding to The Guild's production view: "
      : "";
    statement = `${guildNote}${replyEcho}Across ${snapshot.regionName}'s neighborhoods, Public Health sits at ${snapshot.coreMeters.publicHealth}%, Environment at ${snapshot.coreMeters.environment}%, and Smog at ${snapshot.pollution}% under ${snapshot.weather} skies.`;
    if (intents.includes("growth_first")) {
      followUpQuestion =
        "If workshops and trade expand as you suggested, what safeguard guarantees neighborhoods don't absorb rising smog or clinic delays?";
      suggestedReplies = [
        "Pair growth with green buffers and preventive neighborhood care.",
        "Cap heavy output whenever pollution climbs above comfort.",
        "Accept temporary strain only if services receive dedicated funding.",
      ];
    } else if (intents.includes("fiscal_caution")) {
      followUpQuestion =
        "Since you want to keep municipal spending restrained, which residents or public services must stay shielded first while budgets stay tight?";
      suggestedReplies = [
        "Shield clinics, water access, and residential blocks first.",
        "Ask communities to coordinate voluntary conservation drives.",
        "Keep transit and daily living costs affordable for workers.",
      ];
    } else {
      followUpQuestion = `Because ${weakest.key} is our lowest core meter (${weakest.val}/100), what daily household trade-off is acceptable while we act on "${trimmedQuestion.slice(0, 60)}"?`;
      suggestedReplies = [
        "Prioritize public health and clean air over fast expansion.",
        "Balance household livability with steady job creation.",
        "Focus on neighborhood fairness and open civic assemblies.",
      ];
    }
  } else {
    const contextParts: string[] = [];
    if (priorGuild) contextParts.push("The Guild's fiscal baseline");
    if (priorCommons) contextParts.push("The Commons' social concerns");
    const bridge =
      contextParts.length > 0
        ? `Weighing ${contextParts.join(" and ")}: `
        : "";
    statement = `${bridge}${replyEcho}Order is ${snapshot.coreMeters.order}%, Flood Risk is ${snapshot.floodRisk}%, and our weakest pillar is ${weakest.key} (${weakest.val}/100). Any meter slipping below 25 risks crisis or Compound Collapse.`;
    followUpQuestion = intents.includes("resilience_order")
      ? "With resilience prioritized, should The Directorate lock in strict compliance reserves or leave operators flexible headroom?"
      : `Before we draft the 12 policy choices for "${trimmedQuestion.slice(0, 55)}", what risk boundary should never be crossed this turn?`;
    suggestedReplies = [
      "Keep all four core meters safely balanced above crisis risk.",
      "Accept mild short-term pressure if long-term Order holds firm.",
      "Avoid heavy enforcement so commercial momentum stays positive.",
    ];
  }

  return {
    ok: true,
    sessionId,
    advisorId,
    advisorName: ADVISOR_TITLES[advisorId],
    statement,
    followUpQuestion,
    suggestedReplies,
    readyForOptions: advisorTurnsDone.size >= 3 || advisorId === "directorate",
    source: "offline_fallback",
    offlineMode: true,
    offlineReason:
      offlineReason ??
      "Offline Council Mode active (local rule-based deliberation, not Gemini).",
    budget,
  };
}

export function buildOfflineCouncilPackage(params: {
  question: string;
  snapshot: BoundedWorldSnapshot;
  turns?: CouncilConversationTurn[];
  deliberationId?: string;
  offlineReason?: string;
}): CouncilDeliberationPackage {
  const { question, snapshot, turns = [], deliberationId, offlineReason } = params;
  const tpl = selectOfflineScenarioTemplate(question, snapshot, turns);
  const playerTexts = turns.filter((t) => t.speaker === "player").map((t) => t.message);
  const intents = detectPlayerIntents(playerTexts);
  const latestReply = summarizeConversationText(turns);

  const sanitizedAdvisors = tpl.advisors.map((adv) => {
    const latestAdvTurn = [...turns].reverse().find((t) => t.speaker === adv.id);
    const adaptiveQuestion = latestAdvTurn?.followUpQuestion
      ? [latestAdvTurn.followUpQuestion, adv.socraticQuestions[0]].slice(0, 2)
      : adv.socraticQuestions;

    const perspectivePrefix = latestReply
      ? `Informed by your response ("${latestReply.slice(0, 65)}${latestReply.length > 65 ? "..." : ""}"): `
      : "";

    return {
      ...adv,
      perspective: `${perspectivePrefix}${adv.perspective}`.slice(0, 255),
      socraticQuestions: adaptiveQuestion.map((q) => q.slice(0, 195)),
      options: adv.options.map((opt) => {
        const cashCost = opt.secondaryEffects?.cashProjectCost ?? 0;
        if (cashCost > snapshot.treasuryCash && snapshot.treasuryCash >= 0) {
          return {
            ...opt,
            secondaryEffects: {
              ...opt.secondaryEffects,
              cashProjectCost: 0,
            },
          };
        }
        return opt;
      }) as CouncilAdvisor["options"],
    };
  }) as [CouncilAdvisor, CouncilAdvisor, CouncilAdvisor];

  const intentSuffix =
    intents.length > 0
      ? ` Council dialogue emphasized ${intents.map((i) => i.replace("_", " ")).join(", ")}.`
      : "";

  const payload = CouncilProviderPayloadSchema.parse({
    councilContext: `${snapshot.regionName} Offline Council · Day ${snapshot.dayCount} (Tier ${snapshot.tier})`,
    situationSummary: `${tpl.situationSummary(snapshot)}${intentSuffix}`.slice(0, 355),
    chronicleEcho: latestReply
      ? `Dialogue guidance noted: "${latestReply.slice(0, 120)}"`
      : snapshot.recentChronicle[0]
        ? `Recent Chronicle (Day ${snapshot.recentChronicle[0].day}): ${snapshot.recentChronicle[0].chosenStance}`
        : null,
    advisors: sanitizedAdvisors,
  });

  const pkg: CouncilDeliberationPackage = {
    deliberationId:
      deliberationId ?? `delib_offline_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    schemaVersion: DELIBERATION_SCHEMA_VERSION,
    question,
    normalizedQuestion: normalizeQuestion(question),
    contextKey: quantizeWorldContext(snapshot),
    councilContext: payload.councilContext,
    situationSummary: payload.situationSummary,
    chronicleEcho: payload.chronicleEcho,
    source: "offline_fallback",
    offlineMode: true,
    offlineReason:
      offlineReason ??
      "Offline Council Mode active (local deterministic deck, not live Gemini).",
    createdAt: Date.now(),
    advisors: payload.advisors,
  };

  return CouncilDeliberationPackageSchema.parse(pkg);
}

export function buildOfflineResolutionNarrative(params: {
  question: string;
  turns?: CouncilConversationTurn[];
  selectedOptions: Record<CouncilAdvisorId, string>;
  appliedChanges: AppliedSimulationChange[];
  resolution?: DeliberationResolutionResult;
  regionName?: string;
  offlineReason?: string;
}): CouncilResolutionNarrative {
  const {
    question,
    turns = [],
    selectedOptions,
    appliedChanges,
    resolution,
    regionName = "the city",
    offlineReason,
  } = params;

  const latestReply = summarizeConversationText(turns);
  const reg = resolution?.save
    ? resolution.save.regions[resolution.save.activeRegionId]
    : undefined;

  const collapseChange = appliedChanges.find((c) => c.kind === "collapse");
  const synergyChange = appliedChanges.find((c) => c.kind === "synergy");
  const crisisChanges = appliedChanges.filter((c) => c.kind === "crisis");
  const deferredChanges = appliedChanges.filter((c) => c.kind === "deferred");
  const meterChanges = appliedChanges.filter((c) => c.kind === "meter");
  const walletChange = appliedChanges.find((c) => c.kind === "wallet");
  const treasuryChange = appliedChanges.find((c) => c.kind === "treasury" && c.label === "Municipal Treasury");

  const pickedSummary = `${selectedOptions.guild}, ${selectedOptions.commons}, and ${selectedOptions.directorate}`;

  let recommendation = "";
  if (collapseChange) {
    recommendation = `On "${question.slice(0, 80)}", enacting ${pickedSummary} could not prevent a Compound Collapse. ${
      latestReply ? `Even alongside your priority ("${latestReply.slice(0, 60)}"), ` : ""
    }focus immediately on lifting Core Meters back above 25 and repairing damaged parcels.`;
  } else if (synergyChange) {
    recommendation = `For "${question.slice(0, 80)}", pairing ${pickedSummary} achieved Thriving Synergy across ${regionName}. ${
      latestReply ? `Your dialogue emphasis ("${latestReply.slice(0, 60)}") aligned well with balanced multi-pillar gains.` : "Maintain balanced meter growth next turn to preserve momentum."
    }`;
  } else {
    recommendation = `Regarding "${question.slice(0, 80)}", combining ${pickedSummary} delivered targeted movement across ${regionName}${
      latestReply ? ` aligned with your guidance ("${latestReply.slice(0, 60)}")` : ""
    }. Watch any lagging meter closely so trade-offs stay above crisis thresholds (<30).`;
  }

  const meterLine =
    meterChanges.length > 0
      ? `Core Meters: ${meterChanges.map((m) => `${m.label} ${m.deltaText ?? ""}`).join(", ")}.`
      : "Core Meters updated cleanly.";

  const financeLine = [
    treasuryChange ? `${treasuryChange.detail}` : null,
    walletChange ? `${walletChange.detail}` : null,
    deferredChanges.length > 0 ? `${deferredChanges.map((d) => d.detail).join(" ")}` : null,
    crisisChanges.length > 0 ? `Crises: ${crisisChanges.map((c) => c.label).join(", ")}.` : null,
    collapseChange ? collapseChange.detail : null,
  ]
    .filter(Boolean)
    .join(" ");

  let nextStep = "Inspect parcel opportunities or advance the day to collect revenue and track mission progress.";
  const damagedParcels = resolution?.disasters?.damagedParcels ?? [];
  if (damagedParcels.length > 0) {
    const first = damagedParcels[0];
    nextStep = `Select damaged parcel (${first.row + 1},${first.col + 1}) on the 3D map to repair its 50% output penalty, then lift Core Meters above 25.`;
  } else if (reg?.recoveryTurnRequired) {
    nextStep = "Recovery Turn is active: convene the next council or build civic services to raise fewer than two Core Meters below 25.";
  } else if (reg && (reg.services.waterSupply < reg.services.waterDemand || reg.services.powerSupply < reg.services.powerDemand)) {
    nextStep = "Utility deficit detected: construct a Water Station or Solar Array on an open parcel before adding new demand.";
  } else if (reg) {
    const entries: Array<{ label: string; val: number }> = [
      { label: "Environment", val: reg.coreMeters.environment },
      { label: "Public Health", val: reg.coreMeters.publicHealth },
      { label: "Prosperity", val: reg.coreMeters.prosperity },
      { label: "Order", val: reg.coreMeters.order },
    ];
    entries.sort((a, b) => a.val - b.val);
    if (entries[0].val < 46) {
      nextStep = `Reinforce ${entries[0].label} (currently ${entries[0].val}/100) so all four pillars stay eligible for Thriving Synergy (>45).`;
    }
  }

  return CouncilResolutionNarrativeSchema.parse({
    source: "local_fallback",
    recommendation: recommendation.slice(0, 515),
    summary: `${meterLine} ${financeLine}`.trim().slice(0, 645),
    nextStep: nextStep.slice(0, 315),
    offlineDisclosure:
      offlineReason ??
      "Generated locally in Offline Council Mode from actual committed simulation results (not Gemini).",
    generatedAt: Date.now(),
  });
}
