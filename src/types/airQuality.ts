export type AqiScale = 'us_epa' | 'india_naqi' | 'eu_eaqi';

export type RiskTier = 'low' | 'moderate' | 'elevated' | 'high' | 'severe';

export type BudgetLevel = 'free' | 'low' | 'medium';

export type CommuteMode =
  | 'car_petrol'
  | 'car_diesel'
  | 'motorbike'
  | 'bus'
  | 'metro_rail'
  | 'carpool'
  | 'ev_car'
  | 'cycle'
  | 'walk'
  | 'wfh';

export type CookingFuel = 'induction' | 'lpg_gas' | 'piped_gas' | 'biomass_kerosene';

export type HomeType = 'apartment_sealed' | 'apartment_leaky' | 'independent_house';

export type MaskType = 'none' | 'cloth' | 'surgical' | 'n95_ffp2';

export interface GeoLocation {
  name: string;
  admin1?: string;
  country: string;
  countryCode?: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface UserProfile {
  household: {
    children: boolean;
    elderly: boolean;
    pregnant: boolean;
    asthmaCopd: boolean;
    cardiac: boolean;
    pets: boolean;
  };
  commuteMode: CommuteMode;
  commuteDistanceKm: number; // one-way daily distance
  workFromHomeDays: number; // 0-5 days per week
  homeType: HomeType;
  roomAreaSqm: number;
  hasAirPurifier: boolean;
  hasAc: boolean;
  maskType: MaskType;
  cookingFuel: CookingFuel;
  budget: BudgetLevel;
  language: string;
}

export interface ScaleRating {
  scale: AqiScale;
  scaleLabel: string;
  value: number | null;
  category: string;
  severityIndex: 1 | 2 | 3 | 4 | 5 | 6;
  iconName: 'check-circle' | 'info' | 'alert-circle' | 'alert-triangle' | 'shield-alert' | 'octagon-alert';
  colorToken: 'good' | 'fair' | 'moderate' | 'poor' | 'very_poor' | 'severe';
}

export interface PollutantReading {
  key: 'pm2_5' | 'pm10' | 'no2' | 'o3' | 'so2' | 'co';
  label: string;
  value: number | null;
  unit: string;
  who2021Guideline: number | null;
  whoRatio: number | null;
  usSubAqi: number | null;
}

export interface WeatherDispersion {
  temperatureC: number | null;
  humidityPct: number | null;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
  boundaryLayerHeightM: number | null;
  precipitationMm: number | null;
  visibilityM: number | null;
  inversionRisk: 'low' | 'moderate' | 'high' | 'unknown';
  dispersionSummary: string;
}

export interface HourlyForecastPoint {
  time: string;
  hourLabel: string;
  pm2_5: number | null;
  pm10: number | null;
  no2: number | null;
  o3: number | null;
  usAqi: number | null;
  euAqi: number | null;
  indiaNaqi: number | null;
  uvIndex: number | null;
  windSpeedKmh: number | null;
  temperatureC: number | null;
}

export interface DataProvenance {
  sources: string[];
  fetchedAtIso: string;
  dataAgeMinutes: number;
  confidence: 'high' | 'medium' | 'low';
  isCached: boolean;
  isFallback: boolean;
  fallbackNotice?: string;
  groundStationSummary?: string;
  fireHotspotsCount?: number | null;
  fireHotspotsNotice?: string;
  pollenNote?: string;
}

export interface AirQualitySnapshot {
  location: GeoLocation;
  current: {
    usAqi: number | null;
    euAqi: number | null;
    indiaNaqi: number | null;
    dominantPollutant: string;
    dustUgM3: number | null;
    uvIndex: number | null;
    pollutants: PollutantReading[];
    scales: Record<AqiScale, ScaleRating>;
  };
  weather: WeatherDispersion;
  hourly: HourlyForecastPoint[];
  provenance: DataProvenance;
}

export interface TimeWindowRecommendation {
  activity: 'outdoor' | 'school_run' | 'exercise' | 'ventilate';
  label: string;
  bestWindow: string;
  bestAvgAqi: number | null;
  worstWindow: string;
  worstAvgAqi: number | null;
  guidance: string;
  status: 'recommended' | 'caution' | 'avoid';
}

export interface DailyRoutineBlock {
  period: 'morning' | 'afternoon' | 'evening';
  title: string;
  timeRange: string;
  expectedAqi: number | null;
  actions: string[];
}

export interface IndoorActionItem {
  id: string;
  title: string;
  category: 'filtration' | 'sealing' | 'source_control' | 'cleaning' | 'masking' | 'plants_fact';
  cost: BudgetLevel;
  effort: 'low' | 'medium' | 'high';
  impact: 'high' | 'medium' | 'low';
  summary: string;
  evidenceNote: string;
}

export interface CadrRecommendation {
  roomAreaSqm: number;
  ceilingHeightM: number;
  recommendedCadrM3h: number;
  achTarget: number;
  formula: string;
  diyNote: string;
}

export interface ImpactAlternative {
  id: string;
  title: string;
  category: 'commute' | 'cooking' | 'energy' | 'community';
  fromLabel: string;
  toLabel: string;
  weeklyCo2SavedKg: number;
  monthlyCo2SavedKg: number;
  personalPm25ExposureChangePct: number;
  directPm25TailpipeAvoidedG: number;
  headline: string;
  formula: string;
  assumptions: string[];
}

export interface DecisionEngineOutput {
  riskTier: RiskTier;
  riskLabel: string;
  riskReasons: string[];
  vulnerableGroupsActive: string[];
  maskGuidance: {
    required: boolean;
    recommendedType: string;
    currentMaskStatus: string;
    fitNotes: string;
  };
  windows: TimeWindowRecommendation[];
  dailyRoutine: DailyRoutineBlock[];
  indoorChecklist: IndoorActionItem[];
  cadr: CadrRecommendation;
  impactAlternatives: ImpactAlternative[];
  shareableFamilyAlert: string;
  communityAdvisory: {
    school: string[];
    rwa: string[];
    workplace: string[];
  };
  healthDisclaimer: string;
}

export interface FullAssessmentResponse {
  snapshot: AirQualitySnapshot;
  decision: DecisionEngineOutput;
}

export interface DailyPlanAiResponse {
  mode: 'gemini' | 'demo';
  model: string;
  language: string;
  planMarkdown: string;
  cached: boolean;
  disclaimer: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  mode?: 'gemini' | 'demo';
}

export const DEFAULT_PROFILE: UserProfile = {
  household: {
    children: true,
    elderly: false,
    pregnant: false,
    asthmaCopd: false,
    cardiac: false,
    pets: false,
  },
  commuteMode: 'car_petrol',
  commuteDistanceKm: 12,
  workFromHomeDays: 1,
  homeType: 'apartment_leaky',
  roomAreaSqm: 20,
  hasAirPurifier: false,
  hasAc: true,
  maskType: 'surgical',
  cookingFuel: 'lpg_gas',
  budget: 'low',
  language: 'English',
};
