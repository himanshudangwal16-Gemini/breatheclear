"""Pure-Python quantified CO2 and personal PM2.5 exposure impact estimator."""

from __future__ import annotations

from typing import Any

from app.models.schemas import UserProfile

COMMUTE_FACTORS: dict[str, dict[str, Any]] = {
    "car_petrol": {"label": "Petrol Car (solo)", "co2": 170.0, "pm25": 0.025, "exposure": 1.15},
    "car_diesel": {"label": "Diesel Car (solo)", "co2": 168.0, "pm25": 0.048, "exposure": 1.20},
    "motorbike": {"label": "Motorbike / Scooter", "co2": 113.0, "pm25": 0.036, "exposure": 1.45},
    "carpool": {"label": "Carpool (3 riders)", "co2": 57.0, "pm25": 0.009, "exposure": 1.05},
    "ev_car": {"label": "Electric Car (grid avg)", "co2": 55.0, "pm25": 0.014, "exposure": 0.90},
    "bus": {"label": "City Bus / BRT", "co2": 82.0, "pm25": 0.012, "exposure": 1.00},
    "metro_rail": {"label": "Metro / Urban Rail (HVAC)", "co2": 35.0, "pm25": 0.004, "exposure": 0.65},
    "cycle": {"label": "Bicycle", "co2": 0.0, "pm25": 0.0, "exposure": 1.10},
    "walk": {"label": "Walking", "co2": 0.0, "pm25": 0.0, "exposure": 1.00},
    "wfh": {"label": "Work From Home", "co2": 0.0, "pm25": 0.0, "exposure": 0.45},
}


def calculate_impact_alternatives(profile: UserProfile, current_us_aqi: int | None) -> list[dict[str, Any]]:
    """Return prioritized low-emission choices with transparent formulas and assumptions."""
    commute_days = max(0, 5 - min(5, max(0, profile.workFromHomeDays)))
    round_trip_km = max(1.0, profile.commuteDistanceKm) * 2.0
    current = COMMUTE_FACTORS[profile.commuteMode]
    results: list[dict[str, Any]] = []

    def add_shift(item_id: str, target_mode: str, days: int, note: str) -> None:
        target = COMMUTE_FACTORS[target_mode]
        shifted_km = round_trip_km * days
        weekly_co2 = round(((current["co2"] - target["co2"]) * shifted_km) / 1000.0, 1)
        monthly_co2 = round(max(0.0, weekly_co2) * 4.33, 1)
        pm25_avoided = round(max(0.0, (current["pm25"] - target["pm25"]) * shifted_km), 2)
        exp_drop = round(((current["exposure"] - target["exposure"]) / current["exposure"]) * 100)
        if weekly_co2 <= 0 and exp_drop <= 0:
            return
        results.append(
            {
                "id": item_id,
                "title": f"Switch {days} day{'s' if days > 1 else ''}/week to {target['label']}",
                "category": "commute",
                "fromLabel": current["label"],
                "toLabel": target["label"],
                "weeklyCo2SavedKg": max(0.0, weekly_co2),
                "monthlyCo2SavedKg": monthly_co2,
                "personalPm25ExposureChangePct": exp_drop,
                "directPm25TailpipeAvoidedG": pm25_avoided,
                "headline": (
                    f"Taking {target['label'].lower()} instead of {current['label'].lower()} saves "
                    f"~{max(0.0, weekly_co2)} kg CO2/week"
                    + (f" and cuts commute PM2.5 exposure by ~{exp_drop}%." if exp_drop > 0 else ".")
                ),
                "formula": (
                    f"CO2 saved = ({int(current['co2'])} - {int(target['co2'])}) g/km × "
                    f"{round_trip_km:.1f} km/day × {days} days ÷ 1000 = {max(0.0, weekly_co2)} kg/wk"
                ),
                "assumptions": [
                    f"Round-trip distance: {round_trip_km:.1f} km/day shifted {days} day(s)/week.",
                    f"Emission factors: {current['label']} = {int(current['co2'])} gCO2/km; {target['label']} = {int(target['co2'])} gCO2/km (DEFRA/IEA).",
                    note,
                ],
            }
        )

    if profile.commuteMode not in ("metro_rail", "wfh"):
        add_shift("shift_metro", "metro_rail", max(1, commute_days), "HVAC rail cabins lower peak kerbside PM2.5 exposure.")
    if profile.commuteMode in ("car_petrol", "car_diesel", "motorbike"):
        add_shift("shift_carpool", "carpool", max(1, commute_days), "Assumes 3 occupants sharing one vehicle.")
    if commute_days >= 2 and profile.commuteMode != "wfh":
        add_shift("shift_wfh_peak", "wfh", min(2, commute_days), "WFH on peak-smog days eliminates rush-hour exposure.")
    if (current_us_aqi is None or current_us_aqi <= 100) and profile.commuteDistanceKm <= 10 and profile.commuteMode not in ("cycle", "walk", "wfh"):
        add_shift("shift_cycle", "cycle", min(3, max(1, commute_days)), "Recommended on low-AQI days (US AQI <= 100).")

    if profile.cookingFuel == "biomass_kerosene":
        results.append(
            {
                "id": "shift_cooking_biomass_to_induction",
                "title": "Transition from biomass/kerosene to LPG or electric induction",
                "category": "cooking",
                "fromLabel": "Biomass / Kerosene stove",
                "toLabel": "Induction / Clean LPG",
                "weeklyCo2SavedKg": 14.5,
                "monthlyCo2SavedKg": 62.8,
                "personalPm25ExposureChangePct": 75,
                "directPm25TailpipeAvoidedG": 18.0,
                "headline": "Replacing indoor biomass/kerosene cooking cuts kitchen PM2.5 exposure by ~70–85% and avoids ~14.5 kg CO2e/week.",
                "formula": "WHO household air pollution benchmark: ~75% indoor PM2.5 drop + ~2.1 kg CO2e/day avoided.",
                "assumptions": ["Based on WHO Household Air Pollution clean-fuel transition studies."],
            }
        )
    elif profile.cookingFuel in ("lpg_gas", "piped_gas"):
        results.append(
            {
                "id": "shift_cooking_gas_to_induction",
                "title": "Use electric induction for daily boiling & simmering",
                "category": "cooking",
                "fromLabel": "Gas burner",
                "toLabel": "Electric induction + exhaust hood",
                "weeklyCo2SavedKg": 3.2,
                "monthlyCo2SavedKg": 13.9,
                "personalPm25ExposureChangePct": 40,
                "directPm25TailpipeAvoidedG": 0.6,
                "headline": "Shifting half of stovetop cooking to induction + hood cuts indoor NO2/PM2.5 spikes by ~40% and saves ~3.2 kg CO2/week.",
                "formula": "Gas combustion (~1.4 kg CO2/day) × 45% electric shift minus grid factor ≈ 3.2 kg CO2/week.",
                "assumptions": ["Induction eliminates burner NO2; assumes exhaust ventilation during oil frying."],
            }
        )

    results.append(
        {
            "id": "shift_no_idling",
            "title": "Eliminate engine idling & prevent open leaf/waste burning",
            "category": "community",
            "fromLabel": "15 min/day engine idling",
            "toLabel": "Engine off at >30s stops + wet composting",
            "weeklyCo2SavedKg": 2.8,
            "monthlyCo2SavedKg": 12.1,
            "personalPm25ExposureChangePct": 15,
            "directPm25TailpipeAvoidedG": 0.9,
            "headline": "Turning off engines at >30s stops saves ~2.8 kg CO2/week and cuts localized kerbside exhaust.",
            "formula": "0.8 L/hr idle burn × 0.25 hr/day × 5 days × 2.31 kg CO2/L ≈ 2.3–2.8 kg CO2/week.",
            "assumptions": ["Based on US DOE / Argonne National Lab engine idling data."],
        }
    )

    return results
