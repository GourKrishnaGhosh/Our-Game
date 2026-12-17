export interface TutorialStepDef {
  id: string;
  title: string;
  body: string;
  hint: string;
}

export const TUTORIAL_STEPS: TutorialStepDef[] = [
  {
    id: "welcome_economy",
    title: "1. Live Real-Time Economy",
    body: "Your treasury updates every second from town taxes, transit fares, and building upkeep—there is no Next Day button.",
    hint: "Watch the (+$/s) rate in the top-left HUD bar as you build.",
  },
  {
    id: "build_facility",
    title: "2. Build Your First Facility",
    body: "Click any open green parcel in the 3D town to inspect it, pick a building (Market, Housing, Clinic, or Utility), and construct.",
    hint: "New buildings perform best when adjacent to roads connected to Town Square.",
  },
  {
    id: "roads_guide",
    title: "3. Road Network & Upgrades",
    body: "Open 'Roads & Air' in the bottom dock to pave streets or open the Road Guide. Higher tiers (Collector, Boulevard, Transit) boost capacity and unlock buses.",
    hint: "Upgrading roads never downgrades stronger existing segments.",
  },
  {
    id: "staff_buses_stops",
    title: "4. Staff, Buses & Bus Stops",
    body: "Use the Manage dock to hire staff, add buses, and place roadside Bus Stops ($25) on Collector+ corridors where buses actively stop.",
    hint: "Buses only dwell at explicitly placed Bus Stops or Transit Hubs.",
  },
  {
    id: "move_and_expand",
    title: "5. Relocate & Expand Territory",
    body: "Select any single-parcel building and click Move to relocate it cleanly with its level preserved. Check locked outskirts parcels for Tier unlock milestones.",
    hint: "Unlocking City Tiers 2–4 opens outer farmland and widens camera panning.",
  },
  {
    id: "ask_my_town",
    title: "6. Ask My Town & What-if Simulator",
    body: "Ask My Town runs instant local analysis ($0 quota) for Town Pulse, Projects, What-if simulations, and Town Memory—plus optional Gemini AI deep advice.",
    hint: "Test purchases in 'What-if' before spending treasury funds.",
  },
  {
    id: "ready",
    title: "7. Ready to Govern",
    body: "Use City Overview anytime to inspect services, switch regions, toggle Demo Mode (Unlimited Money), or replay this guide.",
    hint: "You can reopen this guide from the HUD Help button anytime.",
  },
];
