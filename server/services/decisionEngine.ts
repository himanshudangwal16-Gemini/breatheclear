import type {
  AirQualitySnapshot,
  CadrRecommendation,
  DailyRoutineBlock,
  DecisionEngineOutput,
  HourlyForecastPoint,
  IndoorActionItem,
  RiskTier,
  TimeWindowRecommendation,
  UserProfile,
} from '../../src/types/airQuality.ts';
import { calculateImpactAlternatives } from './impactCalculator.ts';

export const HEALTH_DISCLAIMER =
  'Informational air-quality guidance only — not medical advice or diagnosis. If anyone experiences wheezing, chest tightness, persistent cough, dizziness, or shortness of breath, seek prompt medical care.';

const RISK_LABELS: Record<RiskTier, string> = {
  low: 'Low Risk',
  moderate: 'Moderate Risk',
  elevated: 'Elevated Risk',
  high: 'High Risk',
  severe: 'Severe Health Alert',
};

function getVulnerableGroups(profile: UserProfile): string[] {
  const groups: string[] = [];
  if (profile.household.asthmaCopd) groups.push('Asthma / COPD');
  if (profile.household.cardiac) groups.push('Cardiac condition');
  if (profile.household.pregnant) groups.push('Pregnancy');
  if (profile.household.children) groups.push('Children');
  if (profile.household.elderly) groups.push('Older adults (65+)');
  if (profile.household.pets) groups.push('Household pets');
  return groups;
}

export function computeRiskTier(
  usAqi: number | null,
  profile: UserProfile,
): { tier: RiskTier; reasons: string[]; vulnerableGroups: string[] } {
  const vulnerableGroups = getVulnerableGroups(profile);
  const hasHighSensitivity =
    profile.household.asthmaCopd ||
    profile.household.cardiac ||
    profile.household.pregnant;
  const hasSensitiveMembers =
    hasHighSensitivity || profile.household.children || profile.household.elderly;

  const reasons: string[] = [];

  if (usAqi === null) {
    return {
      tier: hasSensitiveMembers ? 'moderate' : 'low',
      reasons: [
        'Live AQI is currently unavailable; defaulting to cautious precautionary guidance without fabricating numbers.',
      ],
      vulnerableGroups,
    };
  }

  // Base tier from US EPA AQI
  let score = 0; // 0=low, 1=moderate, 2=elevated, 3=high, 4=severe
  if (usAqi <= 50) score = 0;
  else if (usAqi <= 100) score = 1;
  else if (usAqi <= 150) score = 2;
  else if (usAqi <= 200) score = 3;
  else score = 4;

  reasons.push(`Current US AQI is ${usAqi}.`);

  // Sensitivity escalation: a child with asthma at AQI 140 faces higher clinical risk than a healthy adult
  if (hasHighSensitivity && usAqi >= 75) {
    score = Math.min(4, score + 1);
    reasons.push(
      `Risk escalated by 1 tier because your household includes high-sensitivity members (${vulnerableGroups.join(', ')}).`,
    );
  } else if (hasSensitiveMembers && usAqi >= 101) {
    score = Math.min(4, score + 1);
    reasons.push(
      `Risk escalated for sensitive household members (${vulnerableGroups.join(', ')}).`,
    );
  }

  if (profile.homeType === 'apartment_leaky' && usAqi >= 151 && !profile.hasAirPurifier) {
    reasons.push(
      'Leaky windows without mechanical HEPA filtration allow 50–70% of outdoor PM2.5 to infiltrate indoors.',
    );
  }

  if (profile.cookingFuel === 'biomass_kerosene') {
    reasons.push(
      'Indoor biomass or kerosene cooking significantly compounds ambient smog exposure inside the home.',
    );
  }

  const tiers: RiskTier[] = ['low', 'moderate', 'elevated', 'high', 'severe'];
  return { tier: tiers[score], reasons, vulnerableGroups };
}

function getHourNumber(isoTime: string): number {
  const m = isoTime.match(/T(\d{2})/);
  return m ? Number(m[1]) : 12;
}

function computeBestWorstWindows(
  hourly: HourlyForecastPoint[],
  riskTier: RiskTier,
  hasSensitive: boolean,
): TimeWindowRecommendation[] {
  const next24 = hourly.slice(0, 24).filter((p) => p.usAqi !== null);

  if (next24.length < 4) {
    return [
      {
        activity: 'outdoor',
        label: 'General Outdoor Errands',
        bestWindow: 'Midday (12 PM – 3 PM typical)',
        bestAvgAqi: null,
        worstWindow: 'Early morning & late night',
        worstAvgAqi: null,
        guidance: 'Live hourly forecast is unavailable. Midday typically offers stronger thermal mixing than dawn or late evening.',
        status: 'caution',
      },
      {
        activity: 'school_run',
        label: 'School Run & Play',
        bestWindow: 'Afternoon dismissal',
        bestAvgAqi: null,
        worstWindow: 'Early morning rush',
        worstAvgAqi: null,
        guidance: 'Monitor local visibility and carry N95/KF94 kids masks if haze is visible.',
        status: 'caution',
      },
      {
        activity: 'exercise',
        label: 'Outdoor Exercise',
        bestWindow: 'Indoors until live data returns',
        bestAvgAqi: null,
        worstWindow: 'Peak traffic hours',
        worstAvgAqi: null,
        guidance: 'Keep vigorous cardio indoors when live AQI cannot be confirmed.',
        status: 'caution',
      },
      {
        activity: 'ventilate',
        label: 'Window Ventilation',
        bestWindow: 'Brief midday cross-ventilation',
        bestAvgAqi: null,
        worstWindow: 'Overnight inversion hours',
        worstAvgAqi: null,
        guidance: 'Crack windows briefly only if outdoor air appears clear and wind is moving.',
        status: 'caution',
      },
    ];
  }

  // Sliding 2-hour window helper over filtered hours
  const findBestAndWorst = (subset: HourlyForecastPoint[]) => {
    const arr = subset.length >= 2 ? subset : next24;
    let bestIdx = 0;
    let bestAvg = Infinity;
    let worstIdx = 0;
    let worstAvg = -Infinity;

    for (let i = 0; i < arr.length - 1; i++) {
      const avg = ((arr[i].usAqi ?? 0) + (arr[i + 1].usAqi ?? 0)) / 2;
      if (avg < bestAvg) {
        bestAvg = avg;
        bestIdx = i;
      }
      if (avg > worstAvg) {
        worstAvg = avg;
        worstIdx = i;
      }
    }
    const formatSpan = (idx: number) => `${arr[idx].hourLabel} – ${arr[Math.min(arr.length - 1, idx + 1)].hourLabel}`;
    return {
      bestWindow: formatSpan(bestIdx),
      bestAvg: Math.round(bestAvg),
      worstWindow: formatSpan(worstIdx),
      worstAvg: Math.round(worstAvg),
    };
  };

  const daytime = next24.filter((p) => {
    const h = getHourNumber(p.time);
    return h >= 7 && h <= 19;
  });
  const schoolHours = next24.filter((p) => {
    const h = getHourNumber(p.time);
    return h >= 7 && h <= 17;
  });

  const outdoorStats = findBestAndWorst(daytime);
  const schoolStats = findBestAndWorst(schoolHours);
  const allStats = findBestAndWorst(next24);

  const statusFor = (avg: number, exerciseMode = false): 'recommended' | 'caution' | 'avoid' => {
    const limitGood = exerciseMode ? (hasSensitive ? 65 : 85) : hasSensitive ? 85 : 110;
    const limitCaution = exerciseMode ? (hasSensitive ? 115 : 145) : hasSensitive ? 150 : 185;
    if (avg <= limitGood) return 'recommended';
    if (avg <= limitCaution) return 'caution';
    return 'avoid';
  };

  const outdoorStatus = statusFor(outdoorStats.bestAvg);
  const exerciseStatus = statusFor(outdoorStats.bestAvg, true);
  const schoolStatus = statusFor(schoolStats.bestAvg);
  const ventStatus =
    allStats.bestAvg <= 85 ? 'recommended' : allStats.bestAvg <= 135 ? 'caution' : 'avoid';

  return [
    {
      activity: 'outdoor',
      label: 'Outdoor Errands & Walks',
      bestWindow: outdoorStats.bestWindow,
      bestAvgAqi: outdoorStats.bestAvg,
      worstWindow: outdoorStats.worstWindow,
      worstAvgAqi: outdoorStats.worstAvg,
      guidance:
        outdoorStatus === 'recommended'
          ? `Lowest daytime exposure is around ${outdoorStats.bestWindow} (US AQI ~${outdoorStats.bestAvg}).`
          : outdoorStatus === 'caution'
            ? `Schedule essential errands during ${outdoorStats.bestWindow} (US AQI ~${outdoorStats.bestAvg}) and wear a fitted N95/FFP2.`
            : `Even the lowest window (${outdoorStats.bestWindow}, AQI ~${outdoorStats.bestAvg}) is unhealthy—minimize outdoor time and mask up.`,
      status: outdoorStatus,
    },
    {
      activity: 'school_run',
      label: 'School Runs & Kids Play',
      bestWindow: schoolStats.bestWindow,
      bestAvgAqi: schoolStats.bestAvg,
      worstWindow: schoolStats.worstWindow,
      worstAvgAqi: schoolStats.worstAvg,
      guidance:
        schoolStatus === 'recommended'
          ? `Outdoor recess is fine during ${schoolStats.bestWindow} (AQI ~${schoolStats.bestAvg}).`
          : schoolStatus === 'caution'
            ? `Shift outdoor play to ${schoolStats.bestWindow} (AQI ~${schoolStats.bestAvg}) and shorten vigorous running.`
            : `Move school recess indoors today; use kids-sized KF94/N95 masks for the morning commute (${schoolStats.worstWindow} peaks near AQI ${schoolStats.worstAvg}).`,
      status: schoolStatus,
    },
    {
      activity: 'exercise',
      label: 'Cardio & Running',
      bestWindow: exerciseStatus === 'avoid' ? 'Move indoors today' : outdoorStats.bestWindow,
      bestAvgAqi: outdoorStats.bestAvg,
      worstWindow: outdoorStats.worstWindow,
      worstAvgAqi: outdoorStats.worstAvg,
      guidance:
        exerciseStatus === 'recommended'
          ? `Good conditions for outdoor cardio around ${outdoorStats.bestWindow} (AQI ~${outdoorStats.bestAvg}).`
          : exerciseStatus === 'caution'
            ? `Keep outdoor workouts light during ${outdoorStats.bestWindow} (AQI ~${outdoorStats.bestAvg}); heavy breathing increases inhaled PM2.5 dose 4–6x.`
            : `Avoid outdoor running today (${riskTier} risk). Switch to indoor stretching, yoga, or strength work in a filtered room.`,
      status: exerciseStatus,
    },
    {
      activity: 'ventilate',
      label: 'Ventilate Home Windows',
      bestWindow: ventStatus === 'avoid' ? 'Keep sealed; run HEPA' : allStats.bestWindow,
      bestAvgAqi: allStats.bestAvg,
      worstWindow: allStats.worstWindow,
      worstAvgAqi: allStats.worstAvg,
      guidance:
        ventStatus === 'recommended'
          ? `Cross-ventilate for 15–20 minutes around ${allStats.bestWindow} (AQI ~${allStats.bestAvg}) to flush indoor CO2.`
          : ventStatus === 'caution'
            ? `Limit natural ventilation to a brief 5–10 minute flush at ${allStats.bestWindow} (AQI ~${allStats.bestAvg}), then close windows and filter.`
            : `Keep exterior windows closed all day (lowest AQI ~${allStats.bestAvg}). Use exhaust fans briefly while cooking and run mechanical HEPA filtration.`,
      status: ventStatus,
    },
  ];
}

export function computeCadr(roomAreaSqm: number): CadrRecommendation {
  const clampedArea = Math.min(200, Math.max(6, Math.round(roomAreaSqm || 20)));
  const ceilingHeightM = 2.7;
  const achTarget = 4.8; // ~5 Air Changes per Hour recommended by EPA/AHAM for smog episodes
  const volumeM3 = clampedArea * ceilingHeightM;
  const recommendedCadrM3h = Math.round(volumeM3 * achTarget);

  return {
    roomAreaSqm: clampedArea,
    ceilingHeightM,
    recommendedCadrM3h,
    achTarget,
    formula: `${clampedArea} m² × ${ceilingHeightM} m ceiling × ${achTarget} ACH = ${recommendedCadrM3h} m³/h CADR`,
    diyNote: `Low-cost alternative: a 50 cm box fan taped cleanly to a MERV-13 filter (or 4-filter Corsi-Rosenthal cube) delivers ~350–650 m³/h CADR at a fraction of commercial cost.`,
  };
}

function buildIndoorChecklist(
  usAqi: number | null,
  profile: UserProfile,
  cadr: CadrRecommendation,
): IndoorActionItem[] {
  const highSmog = usAqi !== null && usAqi >= 151;
  const items: IndoorActionItem[] = [
    {
      id: 'source_incense_smoke',
      title: 'Pause indoor incense, scented candles, mosquito coils & smoking',
      category: 'source_control',
      cost: 'free',
      effort: 'low',
      impact: 'high',
      summary: 'A single stick of incense or coil can spike bedroom PM2.5 above 200 µg/m³ for hours inside closed rooms.',
      evidenceNote: 'Immediate zero-cost reduction of fine combustion aerosols.',
    },
    {
      id: 'damp_mopping',
      title: 'Switch from dry sweeping to damp mopping and microfiber wiping',
      category: 'cleaning',
      cost: 'free',
      effort: 'low',
      impact: 'medium',
      summary: 'Dry brooms resuspend settled PM10 and heavy dust back into breathing height; damp mopping captures particles cleanly.',
      evidenceNote: 'Especially effective for toddlers crawling near floor level.',
    },
    {
      id: 'kitchen_exhaust',
      title:
        profile.cookingFuel === 'biomass_kerosene'
          ? 'Cook with maximum cross-ventilation or move stove outdoors/hooded; prioritize clean fuel'
          : 'Run kitchen chimney/exhaust fan on high before frying and 15 min after',
      category: 'source_control',
      cost: 'free',
      effort: 'low',
      impact: 'high',
      summary: 'High-heat oil frying and gas burners create indoor NO2 and ultrafine PM2.5 peaks exceeding outdoor smog.',
      evidenceNote: 'Cover pans with lids and use back burners under the hood to cut kitchen plume escape by >50%.',
    },
    {
      id: 'seal_gaps',
      title: 'Seal leaky window frames and under-door gaps with weatherstripping or damp towels',
      category: 'sealing',
      cost: profile.homeType === 'apartment_leaky' ? 'low' : 'free',
      effort: 'medium',
      impact: highSmog ? 'high' : 'medium',
      summary: 'Foam tape around sliding windows and a draft stopper under the main door slow down overnight smog seepage.',
      evidenceNote: 'In leaky apartments, sealing cuts outdoor-to-indoor PM2.5 infiltration ratio from ~0.7 down toward ~0.35.',
    },
    {
      id: 'hepa_or_diy',
      title: profile.hasAirPurifier
        ? `Run your HEPA purifier continuously on Auto/Medium (target ≥${cadr.recommendedCadrM3h} m³/h for ${cadr.roomAreaSqm} m²)`
        : `Build a DIY MERV-13 box-fan filter or run a True HEPA purifier (target ${cadr.recommendedCadrM3h} m³/h)`,
      category: 'filtration',
      cost: profile.hasAirPurifier ? 'free' : profile.budget === 'medium' ? 'medium' : 'low',
      effort: profile.hasAirPurifier ? 'low' : 'medium',
      impact: 'high',
      summary: profile.hasAirPurifier
        ? 'Keep bedroom doors shut while running the purifier; vacuum the pre-filter every 2 weeks during winter smog.'
        : 'Create one dedicated "clean air bedroom" first—taping a MERV-13 filter to a box fan removes 70–85% of indoor PM2.5.',
      evidenceNote: 'Avoid ionizers or ozone-generating purifiers—they create indoor ozone that irritates airways.',
    },
    {
      id: 'ac_recirculate',
      title: profile.hasAc
        ? 'Keep split AC on recirculate mode (fresh-air damper closed) and clean mesh filters'
        : 'Use car/bus cabin AC strictly on Recirculate mode during commutes',
      category: 'filtration',
      cost: 'free',
      effort: 'low',
      impact: 'medium',
      summary: 'Recirculation prevents pulling unfiltered roadside smog directly into indoor or vehicle cabins.',
      evidenceNote: 'In vehicles, switching AC to Recirculate cuts in-cabin PM2.5 by 50–70% compared to open windows.',
    },
    {
      id: 'mask_upgrade',
      title:
        profile.maskType === 'n95_ffp2'
          ? 'Verify a tight nose-bridge seal on your N95/FFP2 respirator'
          : 'Upgrade from cloth/surgical masks to certified N95 / FFP2 / KF94 respirators',
      category: 'masking',
      cost: 'low',
      effort: 'low',
      impact: 'high',
      summary: 'Cloth masks block <25% of fine PM2.5; surgical masks leak at the cheeks. Certified N95/FFP2/KF94 filters ≥94% when sealed.',
      evidenceNote: 'Use valveless masks if protecting others from respiratory illness; replace when straps loosen or breathing resistance rises.',
    },
    {
      id: 'plants_honest_limit',
      title: 'Houseplants: great for comfort, NOT a substitute for HEPA filtration',
      category: 'plants_fact',
      cost: 'low',
      effort: 'low',
      impact: 'low',
      summary: 'Evidence check: peer-reviewed chamber studies (Cummings & Waring, 2020) show potted plants clean air ~100–1000x slower than a HEPA purifier.',
      evidenceNote: 'Keep plants for mental well-being and gentle humidity, but never rely on them to remove winter PM2.5 smog.',
    },
  ];

  // Rank by impact (high -> medium -> low), then budget match
  const impactScore = { high: 3, medium: 2, low: 1 };
  const costScore = { free: 3, low: 2, medium: 1 };
  return items.sort(
    (a, b) =>
      impactScore[b.impact] - impactScore[a.impact] ||
      costScore[b.cost] - costScore[a.cost],
  );
}

function buildDailyRoutine(
  snapshot: AirQualitySnapshot,
  riskTier: RiskTier,
  windows: TimeWindowRecommendation[],
  profile: UserProfile,
): DailyRoutineBlock[] {
  const hourly = snapshot.hourly;
  const avgForHours = (startH: number, endH: number): number | null => {
    const pts = hourly
      .slice(0, 24)
      .filter((p) => {
        const h = getHourNumber(p.time);
        return h >= startH && h <= endH && p.usAqi !== null;
      })
      .map((p) => p.usAqi!);
    if (pts.length === 0) return snapshot.current.usAqi;
    return Math.round(pts.reduce((a, b) => a + b, 0) / pts.length);
  };

  const morningAqi = avgForHours(6, 10);
  const afternoonAqi = avgForHours(12, 16);
  const eveningAqi = avgForHours(18, 22);

  const highRisk = riskTier === 'high' || riskTier === 'severe';
  const elevated = riskTier === 'elevated' || highRisk;
  const ventWindow = windows.find((w) => w.activity === 'ventilate');
  const outdoorWindow = windows.find((w) => w.activity === 'outdoor');

  return [
    {
      period: 'morning',
      title: 'Morning Commute & School Start',
      timeRange: '6:00 AM – 11:00 AM',
      expectedAqi: morningAqi,
      actions: [
        highRisk
          ? 'Keep windows closed during early-morning inversion; skip outdoor jogging and switch to indoor warm-ups.'
          : elevated
            ? 'Delay outdoor walks past 10 AM when sunlight begins breaking surface smog trapping.'
            : 'Morning air is manageable; a brisk walk away from busy intersections is fine.',
        profile.commuteMode === 'car_petrol' || profile.commuteMode === 'car_diesel'
          ? 'If commuting by car, set cabin AC to Recirculate—or swap today to Metro/carpool to cut emissions and kerbside exposure.'
          : profile.commuteMode === 'motorbike'
            ? 'Wear a tightly sealed N95/FFP2 under your helmet; two-wheeler riders inhale ~1.45x ambient PM2.5 in traffic.'
            : 'Carry a fitted N95/KF94 for transit waiting areas and busy road crossings.',
        profile.household.children
          ? 'Pack a child-sized KF94/N95 mask and remind school staff to keep recess indoors if AQI exceeds 150.'
          : 'Check quick-relief inhalers or daily medications before leaving if anyone has respiratory sensitivity.',
      ],
    },
    {
      period: 'afternoon',
      title: 'Midday Window & Indoor Reset',
      timeRange: '12:00 PM – 4:30 PM',
      expectedAqi: afternoonAqi,
      actions: [
        ventWindow
          ? `Ventilation plan: ${ventWindow.guidance}`
          : 'Briefly flush indoor CO2 only during the cleanest midday hour.',
        outdoorWindow
          ? `Best errands window: ${outdoorWindow.bestWindow}${outdoorWindow.bestAvgAqi !== null ? ` (projected US AQI ~${outdoorWindow.bestAvgAqi})` : ''}.`
          : 'Bundle outdoor errands into early afternoon when atmospheric mixing peaks.',
        'Use damp mopping instead of dry sweeping and run the kitchen exhaust hood while preparing lunch.',
      ],
    },
    {
      period: 'evening',
      title: 'Evening Smog Build-Up & Sleep Clean Room',
      timeRange: '5:30 PM – 11:00 PM',
      expectedAqi: eveningAqi,
      actions: [
        'Close exterior windows before dusk—falling temperatures and rush-hour exhaust rapidly rebuild ground-level inversions.',
        profile.hasAirPurifier
          ? 'Start bedroom HEPA purifier 60 minutes before bedtime with bedroom doors closed so sleeping PM2.5 stays low.'
          : 'Keep bedroom doors closed, seal major window drafts, and avoid burning incense, candles, or coils indoors.',
        'Rinse face, hands, and saline nasal spray after returning from heavy traffic to clear settled particulates before sleep.',
      ],
    },
  ];
}

export function runDecisionEngine(
  snapshot: AirQualitySnapshot,
  profile: UserProfile,
): DecisionEngineOutput {
  const usAqi = snapshot.current.usAqi;
  const indiaNaqi = snapshot.current.indiaNaqi;
  const { tier, reasons, vulnerableGroups } = computeRiskTier(usAqi, profile);
  const hasSensitive = vulnerableGroups.length > 0;

  const maskRequired =
    (usAqi !== null && usAqi >= 151) ||
    (hasSensitive && usAqi !== null && usAqi >= 101);

  const maskGuidance = {
    required: maskRequired,
    recommendedType: maskRequired
      ? 'Certified N95 / FFP2 / KF94 respirator (tight nose-bridge seal)'
      : usAqi !== null && usAqi >= 75 && hasSensitive
        ? 'Optional N95 / KF94 near heavy traffic or construction dust'
        : 'No mask needed for ambient air quality',
    currentMaskStatus:
      maskRequired && profile.maskType !== 'n95_ffp2'
        ? `Your saved mask (${profile.maskType.replace('_', ' ')}) lets fine PM2.5 bypass—upgrade to N95/FFP2/KF94 for ≥94% filtration.`
        : maskRequired
          ? 'Your N95/FFP2 mask is appropriate; check for cheek/nose leaks before stepping outside.'
          : 'Current mask readiness is adequate for today’s conditions.',
    fitNotes:
      'Press the metal nose clip flush along the nose bridge; ensure air draws through the filter rather than around the cheeks. Children should use properly sized pediatric KF94/KN95 masks.',
  };

  const windows = computeBestWorstWindows(snapshot.hourly, tier, hasSensitive);
  const cadr = computeCadr(profile.roomAreaSqm);
  const indoorChecklist = buildIndoorChecklist(usAqi, profile, cadr);
  const dailyRoutine = buildDailyRoutine(snapshot, tier, windows, profile);
  const impactAlternatives = calculateImpactAlternatives(profile, usAqi);

  const outdoorWin = windows.find((w) => w.activity === 'outdoor');
  const cityLabel = [snapshot.location.name, snapshot.location.country].filter(Boolean).join(', ');
  const pm25Reading = snapshot.current.pollutants.find((p) => p.key === 'pm2_5');

  const shareableFamilyAlert = [
    `Air Quality Update — ${cityLabel} (${new Date(snapshot.provenance.fetchedAtIso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })} UTC)`,
    `US AQI: ${usAqi ?? 'Unavailable'} (${snapshot.current.scales.us_epa.category}) | India NAQI: ${indiaNaqi ?? 'Unavailable'} (${snapshot.current.scales.india_naqi.category})`,
    pm25Reading?.value !== null && pm25Reading?.value !== undefined
      ? `PM2.5: ${pm25Reading.value} µg/m³ (${pm25Reading.whoRatio}x WHO 24h guideline) | Dominant: ${snapshot.current.dominantPollutant}`
      : `Dominant pollutant: ${snapshot.current.dominantPollutant}`,
    `Household Risk: ${RISK_LABELS[tier]}${vulnerableGroups.length ? ` (for ${vulnerableGroups.join(', ')})` : ''}`,
    `Mask: ${maskGuidance.recommendedType}`,
    outdoorWin ? `Best outdoor window: ${outdoorWin.bestWindow}${outdoorWin.bestAvgAqi !== null ? ` (~AQI ${outdoorWin.bestAvgAqi})` : ''}` : '',
    `Why: ${snapshot.weather.dispersionSummary}`,
    `Source: ${snapshot.provenance.sources.join(', ')}. Informational guidance only, not medical advice.`,
  ]
    .filter(Boolean)
    .join('\n');

  const severeOrHigh = tier === 'high' || tier === 'severe';
  const communityAdvisory = {
    school: [
      severeOrHigh
        ? 'Move morning assemblies, PE classes, and outdoor sports indoors today.'
        : 'Monitor midday AQI; keep children with asthma in shaded/indoor play areas if AQI crosses 120.',
      'Enforce a strict no-idling drop-off zone outside school gates to eliminate kerbside diesel/petrol plumes.',
      'Keep classroom doors closed during peak morning rush; run HEPA filtration in infirmaries and early-grade classrooms.',
      'Ensure school nurses have updated asthma action plans and quick-relief inhalers accessible.',
    ],
    rwa: [
      'Enforce zero open leaf, garbage, or biomass burning across society grounds and security guard posts (provide electric heaters for night guards).',
      'Shift street sweeping to damp-brooming or water-sprinkled cleaning after 11 AM to avoid morning dust clouds.',
      'Cover open construction materials, sand piles, and repair work with wet tarpaulins.',
      'Coordinate neighborhood carpools or shuttle vans for office corridors and school runs.',
    ],
    workplace: [
      severeOrHigh
        ? 'Activate flexible Work-From-Home for vulnerable employees and non-essential commuters on peak smog days.'
        : 'Encourage off-peak arrival/departure windows and transit/carpool commuter incentives.',
      'Inspect HVAC MERV-13 / HEPA intake filters and keep building pressure slightly positive to reduce unfiltered infiltration.',
      'Provide certified N95/FFP2 respirators for outdoor delivery, security, and maintenance staff.',
      'Shut down standby diesel generators unless strictly necessary and maintain emissions compliance.',
    ],
  };

  return {
    riskTier: tier,
    riskLabel: RISK_LABELS[tier],
    riskReasons: reasons,
    vulnerableGroupsActive: vulnerableGroups,
    maskGuidance,
    windows,
    dailyRoutine,
    indoorChecklist,
    cadr,
    impactAlternatives,
    shareableFamilyAlert,
    communityAdvisory,
    healthDisclaimer: HEALTH_DISCLAIMER,
  };
}
