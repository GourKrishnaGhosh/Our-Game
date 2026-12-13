import type { CityEnvironment, CityWeather, DistrictUpgrades, WorldEffectDelta } from "../types/city";

const clamp = (value: number, min = 0, max = 100) =>
  Math.max(min, Math.min(max, Math.round(Number.isFinite(value) ? value : min)));

export const INITIAL_ENVIRONMENT: CityEnvironment = {
  weather: "clear",
  weatherDaysRemaining: 1,
  pollution: 18,
  waterSecurity: 68,
  greenery: 42,
  cleanliness: 62,
  energySecurity: 55,
  floodRisk: 22,
  publicHealth: 72,
};

export function normalizeEnvironment(environment?: Partial<CityEnvironment>): CityEnvironment {
  const value = { ...INITIAL_ENVIRONMENT, ...environment };
  return {
    weather: value.weather ?? "clear",
    weatherDaysRemaining: clamp(value.weatherDaysRemaining, 0, 7),
    pollution: clamp(value.pollution),
    waterSecurity: clamp(value.waterSecurity),
    greenery: clamp(value.greenery),
    cleanliness: clamp(value.cleanliness),
    energySecurity: clamp(value.energySecurity),
    floodRisk: clamp(value.floodRisk),
    publicHealth: clamp(value.publicHealth),
  };
}

export function applyWorldEffects(
  current: Partial<CityEnvironment> | undefined,
  effects?: WorldEffectDelta
): CityEnvironment {
  const base = normalizeEnvironment(current);
  if (!effects) return base;
  const weather = effects.weather ?? base.weather;
  const weatherDaysRemaining = effects.weather
    ? clamp(effects.weatherDays ?? 2, 1, 7)
    : base.weatherDaysRemaining;
  return {
    weather,
    weatherDaysRemaining,
    pollution: clamp(base.pollution + (effects.pollution ?? 0)),
    waterSecurity: clamp(base.waterSecurity + (effects.waterSecurity ?? 0)),
    greenery: clamp(base.greenery + (effects.greenery ?? 0)),
    cleanliness: clamp(base.cleanliness + (effects.cleanliness ?? 0)),
    energySecurity: clamp(base.energySecurity + (effects.energySecurity ?? 0)),
    floodRisk: clamp(base.floodRisk + (effects.floodRisk ?? 0)),
    publicHealth: clamp(base.publicHealth + (effects.publicHealth ?? 0)),
  };
}

/** Advance persistent environmental pressures; upgrades mitigate rather than erase them. */
export function advanceEnvironmentDay(
  current: Partial<CityEnvironment> | undefined,
  upgrades: DistrictUpgrades
): CityEnvironment {
  const env = normalizeEnvironment(current);
  const pollution = clamp(
    env.pollution + (upgrades.transit >= 2 ? -2 : 1) - Math.floor(env.greenery / 35)
  );
  const waterSecurity = clamp(
    env.waterSecurity + (upgrades.infrastructure >= 2 ? 1 : 0) - (env.weather === "heatwave" ? 2 : 0)
  );
  const cleanliness = clamp(
    env.cleanliness + (upgrades.workers >= 2 ? 1 : 0) - (pollution >= 75 ? 2 : 0)
  );
  const energySecurity = clamp(
    env.energySecurity + (upgrades.infrastructure >= 3 ? 2 : 0) - (env.weather === "storm" ? 3 : 0)
  );
  const floodRisk = clamp(
    env.floodRisk + (env.weather === "rain" || env.weather === "storm" ? 3 : -1) -
      (upgrades.infrastructure >= 3 ? 2 : 0)
  );
  const publicHealth = clamp(
    env.publicHealth + (pollution <= 30 && cleanliness >= 55 ? 1 : -1)
  );

  let weather: CityWeather = env.weather;
  let weatherDaysRemaining = Math.max(0, env.weatherDaysRemaining - 1);
  if (weatherDaysRemaining === 0) {
    if (pollution >= 72) weather = "smog";
    else if (waterSecurity <= 25) weather = "heatwave";
    else if (floodRisk >= 72) weather = "rain";
    else if (weather === "storm" || weather === "rain" || weather === "smog" || weather === "heatwave") weather = "cloudy";
    else weather = "clear";
    weatherDaysRemaining = 1;
  }

  return {
    weather, weatherDaysRemaining, pollution, waterSecurity,
    greenery: env.greenery, cleanliness, energySecurity, floodRisk, publicHealth,
  };
}
