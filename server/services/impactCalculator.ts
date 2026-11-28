import type { CommuteMode, ImpactAlternative, UserProfile } from '../../src/types/airQuality.ts';

/**
 * Transparent emission factors & personal PM2.5 exposure multipliers.
 * Sources: UK DEFRA 2024 GHG Conversion Factors, US EPA Automotive Trends,
 * IEA Transport Emissions, and Cepeda et al. (2017) Lancet Public Health
 * commute microenvironment PM2.5 exposure review.
 */
export const COMMUTE_FACTORS: Record<
  CommuteMode,
  {
    label: string;
    co2GPerKm: number; // direct + well-to-wheel gCO2e per passenger-km
    pm25GPerKm: number; // tailpipe + brake/tire wear PM2.5 g per passenger-km
    inVehicleExposureRatio: number; // relative to ambient background PM2.5 (1.0 = ambient)
  }
> = {
  car_petrol: { label: 'Petrol Car (solo)', co2GPerKm: 170, pm25GPerKm: 0.025, inVehicleExposureRatio: 1.15 },
  car_diesel: { label: 'Diesel Car (solo)', co2GPerKm: 168, pm25GPerKm: 0.048, inVehicleExposureRatio: 1.2 },
  motorbike: { label: 'Motorbike / Scooter', co2GPerKm: 113, pm25GPerKm: 0.036, inVehicleExposureRatio: 1.45 },
  carpool: { label: 'Carpool (3 riders)', co2GPerKm: 57, pm25GPerKm: 0.009, inVehicleExposureRatio: 1.05 },
  ev_car: { label: 'Electric Car (grid avg)', co2GPerKm: 55, pm25GPerKm: 0.014, inVehicleExposureRatio: 0.9 },
  bus: { label: 'City Bus / BRT', co2GPerKm: 82, pm25GPerKm: 0.012, inVehicleExposureRatio: 1.0 },
  metro_rail: { label: 'Metro / Urban Rail (HVAC)', co2GPerKm: 35, pm25GPerKm: 0.004, inVehicleExposureRatio: 0.65 },
  cycle: { label: 'Bicycle', co2GPerKm: 0, pm25GPerKm: 0, inVehicleExposureRatio: 1.1 },
  walk: { label: 'Walking', co2GPerKm: 0, pm25GPerKm: 0, inVehicleExposureRatio: 1.0 },
  wfh: { label: 'Work From Home', co2GPerKm: 0, pm25GPerKm: 0, inVehicleExposureRatio: 0.45 },
};

export function calculateImpactAlternatives(
  profile: UserProfile,
  currentUsAqi: number | null,
): ImpactAlternative[] {
  const commuteDays = Math.max(0, 5 - Math.min(5, Math.max(0, profile.workFromHomeDays)));
  const roundTripKm = Math.max(1, profile.commuteDistanceKm) * 2;
  const weeklyKm = roundTripKm * Math.max(1, commuteDays);
  const current = COMMUTE_FACTORS[profile.commuteMode];
  const results: ImpactAlternative[] = [];

  const addCommuteShift = (
    id: string,
    targetMode: CommuteMode,
    daysShifted: number,
    extraNote?: string,
  ) => {
    const target = COMMUTE_FACTORS[targetMode];
    const shiftedKm = roundTripKm * daysShifted;
    const weeklyCo2SavedKg = Number((((current.co2GPerKm - target.co2GPerKm) * shiftedKm) / 1000).toFixed(1));
    const monthlyCo2SavedKg = Number((weeklyCo2SavedKg * 4.33).toFixed(1));
    const directPm25AvoidedG = Number(((current.pm25GPerKm - target.pm25GPerKm) * shiftedKm).toFixed(2));
    // Exposure reduction when shifting mode (positive % = lower exposure)
    const exposureDropPct = Math.round(
      ((current.inVehicleExposureRatio - target.inVehicleExposureRatio) / current.inVehicleExposureRatio) * 100,
    );

    if (weeklyCo2SavedKg <= 0 && exposureDropPct <= 0) return;

    results.push({
      id,
      title: `Switch ${daysShifted} day${daysShifted > 1 ? 's' : ''}/week to ${target.label}`,
      category: 'commute',
      fromLabel: current.label,
      toLabel: target.label,
      weeklyCo2SavedKg: Math.max(0, weeklyCo2SavedKg),
      monthlyCo2SavedKg: Math.max(0, monthlyCo2SavedKg),
      personalPm25ExposureChangePct: exposureDropPct,
      directPm25TailpipeAvoidedG: Math.max(0, directPm25AvoidedG),
      headline: `Taking ${target.label.toLowerCase()} instead of ${current.label.toLowerCase()} saves ~${Math.max(0, weeklyCo2SavedKg)} kg CO2/week${
        exposureDropPct > 0
          ? ` and cuts commute PM2.5 exposure by ~${exposureDropPct}%`
          : exposureDropPct < 0
            ? ` (note: outdoor exertion raises intake by ~${Math.abs(exposureDropPct)}% unless AQI < 100 or masked)`
            : ''
      }.`,
      formula: `CO2 saved = (${current.co2GPerKm} - ${target.co2GPerKm}) g/km × ${roundTripKm} km/day × ${daysShifted} days ÷ 1000 = ${Math.max(0, weeklyCo2SavedKg)} kg/wk`,
      assumptions: [
        `Round-trip distance: ${roundTripKm} km (${profile.commuteDistanceKm} km each way), shifted ${daysShifted} day(s)/week.`,
        `Emission factors: ${current.label} = ${current.co2GPerKm} gCO2/km; ${target.label} = ${target.co2GPerKm} gCO2/km (DEFRA/IEA averages).`,
        `Exposure ratio estimates compare in-traffic/microenvironment PM2.5 concentrations (${current.inVehicleExposureRatio}x vs ${target.inVehicleExposureRatio}x ambient); wearing a fitted N95 cuts inhaled PM2.5 by an additional ~80–90%.`,
        ...(extraNote ? [extraNote] : []),
      ],
    });
  };

  if (profile.commuteMode !== 'metro_rail' && profile.commuteMode !== 'wfh') {
    addCommuteShift('shift_metro', 'metro_rail', Math.max(1, commuteDays), 'Filtered metro/rail cars reduce peak kerbside exhaust exposure.');
  }

  if (profile.commuteMode === 'car_petrol' || profile.commuteMode === 'car_diesel' || profile.commuteMode === 'motorbike') {
    addCommuteShift('shift_carpool', 'carpool', Math.max(1, commuteDays), 'Assumes 3 occupants sharing one vehicle.');
  }

  if (commuteDays >= 2 && profile.commuteMode !== 'wfh') {
    const extraWfh = Math.min(2, commuteDays);
    addCommuteShift(
      'shift_wfh_peak',
      'wfh',
      extraWfh,
      'Working from home on peak-smog days eliminates rush-hour tailpipe exposure and cuts vehicle emissions.',
    );
  }

  // Cycling option ONLY recommended when AQI is manageable (< 100) and distance <= 10 km
  if (
    (currentUsAqi === null || currentUsAqi <= 100) &&
    profile.commuteDistanceKm <= 10 &&
    profile.commuteMode !== 'cycle' &&
    profile.commuteMode !== 'walk' &&
    profile.commuteMode !== 'wfh'
  ) {
    addCommuteShift(
      'shift_cycle',
      'cycle',
      Math.min(3, Math.max(1, commuteDays)),
      'Recommended on low-AQI days (US AQI ≤ 100) using quieter side streets away from arterial diesel traffic.',
    );
  }

  // Cooking fuel transition (massive indoor PM2.5 impact!)
  if (profile.cookingFuel === 'biomass_kerosene') {
    results.push({
      id: 'shift_cooking_biomass_to_induction',
      title: 'Transition from biomass/kerosene to LPG or electric induction',
      category: 'cooking',
      fromLabel: 'Biomass / Kerosene stove',
      toLabel: 'Induction / Clean LPG',
      weeklyCo2SavedKg: 14.5,
      monthlyCo2SavedKg: 62.8,
      personalPm25ExposureChangePct: 75,
      directPm25TailpipeAvoidedG: 18.0,
      headline: 'Replacing indoor biomass or kerosene cooking cuts kitchen PM2.5 exposure by ~70–85% and avoids ~14.5 kg CO2e/week.',
      formula: 'Kitchen PM2.5 drops from ~300–800 µg/m³ peak (biomass) to ~35–80 µg/m³ (induction + exhaust); ~2.1 kg CO2e/day avoided.',
      assumptions: [
        'WHO Household Air Pollution guidelines estimate 70–90% kitchen PM2.5 drop when replacing unvented solid fuels with induction or vented LPG.',
        'Weekly CO2e accounts for non-renewable biomass fraction and black-carbon co-pollutants.',
      ],
    });
  } else if (profile.cookingFuel === 'lpg_gas' || profile.cookingFuel === 'piped_gas') {
    results.push({
      id: 'shift_cooking_gas_to_induction',
      title: 'Use electric induction kettle/cooktop for daily boiling & simmering',
      category: 'cooking',
      fromLabel: 'Gas burner',
      toLabel: 'Electric induction + exhaust hood',
      weeklyCo2SavedKg: 3.2,
      monthlyCo2SavedKg: 13.9,
      personalPm25ExposureChangePct: 40,
      directPm25TailpipeAvoidedG: 0.6,
      headline: 'Shifting half of stovetop cooking to induction + exhaust hood cuts indoor NO2/cooking PM2.5 spikes by ~40% and saves ~3.2 kg CO2/week.',
      formula: 'Gas combustion (~1.4 kg CO2/day household average) × 45% electric shift minus grid electricity factor ≈ 3.2 kg CO2/week.',
      assumptions: [
        'Gas burners emit indoor NO2 and ultrafine particles even without frying; induction eliminates combustion byproducts completely.',
        'Assumes venting hood or open kitchen exhaust fan during high-heat oil cooking.',
      ],
    });
  }

  // Zero idling & community burning avoidance
  results.push({
    id: 'shift_no_idling',
    title: 'Eliminate engine idling & report open leaf/waste burning',
    category: 'community',
    fromLabel: '15 min/day engine idling + open waste burning',
    toLabel: 'Engine off at >30s stops + wet composting',
    weeklyCo2SavedKg: 2.8,
    monthlyCo2SavedKg: 12.1,
    personalPm25ExposureChangePct: 15,
    directPm25TailpipeAvoidedG: 0.9,
    headline: 'Switching off engines at long traffic signals (>30s) saves ~2.8 kg CO2/week and prevents localized kerbside NO2/PM2.5 plumes near schools.',
    formula: 'Idle fuel burn (~0.8 L/hr) × 0.25 hr/day × 5 days × 2.31 kg CO2/L ≈ 2.3–2.8 kg CO2/week.',
    assumptions: [
      'US DOE / Argonne National Lab data shows restarting modern engines after >10–30s saves net fuel and cuts cold-zone emissions.',
      'Open leaf/plastic burning emits ~8–15 g PM2.5 per kg of dry waste—stopping a single neighborhood burn protects dozens of homes.',
    ],
  });

  // Always return at least 3 well-calibrated cards even for WFH users
  if (weeklyKm > 0 && results.length < 3) {
    results.push({
      id: 'shift_offpeak_route',
      title: 'Shift errands to midday low-smog windows & side streets',
      category: 'commute',
      fromLabel: 'Peak rush-hour arterial route',
      toLabel: 'Midday off-peak low-traffic corridor',
      weeklyCo2SavedKg: 1.5,
      monthlyCo2SavedKg: 6.5,
      personalPm25ExposureChangePct: 28,
      directPm25TailpipeAvoidedG: 0.4,
      headline: 'Moving errands away from peak rush-hour arterial roads cuts kerbside PM2.5/black-carbon exposure by ~25–35% and reduces stop-start fuel burn.',
      formula: 'Side-street PM2.5/BC levels average 25–35% lower than congested arterial roads (WHO/Lancet urban exposure studies).',
      assumptions: [
        'Avoids peak morning inversion (6–9 AM) and evening traffic buildup (6–9 PM).',
        'Combining errands into one trip reduces cold-start catalytic converter emissions.',
      ],
    });
  }

  return results;
}
