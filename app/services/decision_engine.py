"""Pure-Python deterministic decision engine (zero LLM calls, 100% unit-testable)."""

from __future__ import annotations

import re
from typing import Any
from app.models.schemas import UserProfile
from app.services.impact import calculate_impact_alternatives

HEALTH_DISCLAIMER = (
    "Informational air-quality guidance only — not medical advice or diagnosis. "
    "If anyone experiences wheezing, chest tightness, persistent cough, dizziness, "
    "or shortness of breath, seek prompt medical care."
)

RISK_LABELS = {
    "low": "Low Risk",
    "moderate": "Moderate Risk",
    "elevated": "Elevated Risk",
    "high": "High Risk",
    "severe": "Severe Health Alert",
}


def compute_risk_tier(us_aqi: int | None, profile: UserProfile) -> tuple[str, list[str], list[str]]:
    """Map US AQI + household vulnerabilities to a deterministic risk tier."""
    h = profile.household
    vulnerable: list[str] = []
    if h.asthmaCopd:
        vulnerable.append("Asthma / COPD")
    if h.cardiac:
        vulnerable.append("Cardiac condition")
    if h.pregnant:
        vulnerable.append("Pregnancy")
    if h.children:
        vulnerable.append("Children")
    if h.elderly:
        vulnerable.append("Older adults (65+)")
    if h.pets:
        vulnerable.append("Household pets")

    high_sens = h.asthmaCopd or h.cardiac or h.pregnant
    any_sens = high_sens or h.children or h.elderly

    if us_aqi is None:
        return (
            "moderate" if any_sens else "low",
            ["Live AQI is currently unavailable; using cautious precautionary guidance without inventing numbers."],
            vulnerable,
        )

    if us_aqi <= 50:
        score = 0
    elif us_aqi <= 100:
        score = 1
    elif us_aqi <= 150:
        score = 2
    elif us_aqi <= 200:
        score = 3
    else:
        score = 4

    reasons = [f"Current US AQI is {us_aqi}."]
    if high_sens and us_aqi >= 75:
        score = min(4, score + 1)
        reasons.append(f"Risk escalated by 1 tier for high-sensitivity members ({', '.join(vulnerable)}).")
    elif any_sens and us_aqi >= 101:
        score = min(4, score + 1)
        reasons.append(f"Risk escalated for sensitive household members ({', '.join(vulnerable)}).")

    if profile.homeType == "apartment_leaky" and us_aqi >= 151 and not profile.hasAirPurifier:
        reasons.append("Leaky windows without HEPA filtration allow 50–70% of outdoor PM2.5 indoors.")
    if profile.cookingFuel == "biomass_kerosene":
        reasons.append("Indoor biomass/kerosene cooking compounds ambient smog exposure.")

    tiers = ["low", "moderate", "elevated", "high", "severe"]
    return tiers[score], reasons, vulnerable


def compute_cadr(room_area_sqm: float) -> dict[str, Any]:
    """Compute recommended purifier CADR (m³/h) for ~4.8 air changes per hour."""
    area = min(200, max(6, round(room_area_sqm or 20)))
    ceiling = 2.7
    ach = 4.8
    cadr = round(area * ceiling * ach)
    return {
        "roomAreaSqm": area,
        "ceilingHeightM": ceiling,
        "recommendedCadrM3h": cadr,
        "achTarget": ach,
        "formula": f"{area} m² × {ceiling} m ceiling × {ach} ACH = {cadr} m³/h CADR",
        "diyNote": "DIY low-cost option: a 50 cm box fan sealed to a MERV-13 filter delivers ~350–650 m³/h CADR.",
    }


def _hour_num(iso_time: str) -> int:
    m = re.search(r"T(\d{2})", iso_time)
    return int(m.group(1)) if m else 12


def _best_worst_windows(hourly: list[dict[str, Any]], risk_tier: str, has_sens: bool) -> list[dict[str, Any]]:
    next24 = [p for p in hourly[:24] if p.get("usAqi") is not None]
    if len(next24) < 4:
        return [
            {"activity": "outdoor", "label": "Outdoor Errands & Walks", "bestWindow": "Midday (12 PM – 3 PM typical)", "bestAvgAqi": None, "worstWindow": "Dawn & late night", "worstAvgAqi": None, "guidance": "Live hourly forecast unavailable; prefer midday thermal mixing.", "status": "caution"},
            {"activity": "school_run", "label": "School Runs & Kids Play", "bestWindow": "Afternoon dismissal", "bestAvgAqi": None, "worstWindow": "Early morning rush", "worstAvgAqi": None, "guidance": "Keep kids KF94/N95 masks ready if haze is visible.", "status": "caution"},
            {"activity": "exercise", "label": "Cardio & Running", "bestWindow": "Indoors until live data returns", "bestAvgAqi": None, "worstWindow": "Peak traffic hours", "worstAvgAqi": None, "guidance": "Keep vigorous workouts indoors.", "status": "caution"},
            {"activity": "ventilate", "label": "Ventilate Home Windows", "bestWindow": "Brief midday flush", "bestAvgAqi": None, "worstWindow": "Overnight inversion", "worstAvgAqi": None, "guidance": "Ventilate briefly only if air appears clear.", "status": "caution"},
        ]

    def scan(subset: list[dict[str, Any]]) -> tuple[str, int, str, int]:
        arr = subset if len(subset) >= 2 else next24
        best_i, best_avg = 0, float("inf")
        worst_i, worst_avg = 0, float("-inf")
        for i in range(len(arr) - 1):
            avg = (arr[i]["usAqi"] + arr[i + 1]["usAqi"]) / 2.0
            if avg < best_avg:
                best_avg, best_i = avg, i
            if avg > worst_avg:
                worst_avg, worst_i = avg, i
        span = lambda idx: f"{arr[idx]['hourLabel']} – {arr[min(len(arr) - 1, idx + 1)]['hourLabel']}"
        return span(best_i), round(best_avg), span(worst_i), round(worst_avg)

    daytime = [p for p in next24 if 7 <= _hour_num(p["time"]) <= 19]
    school = [p for p in next24 if 7 <= _hour_num(p["time"]) <= 17]
    o_best, o_bavg, o_worst, o_wavg = scan(daytime)
    s_best, s_bavg, s_worst, s_wavg = scan(school)
    a_best, a_bavg, a_worst, a_wavg = scan(next24)

    def status_for(avg: int, exercise: bool = False) -> str:
        good = (65 if has_sens else 85) if exercise else (85 if has_sens else 110)
        caut = (115 if has_sens else 145) if exercise else (150 if has_sens else 185)
        return "recommended" if avg <= good else ("caution" if avg <= caut else "avoid")

    o_st = status_for(o_bavg)
    s_st = status_for(s_bavg)
    e_st = status_for(o_bavg, exercise=True)
    v_st = "recommended" if a_bavg <= 85 else ("caution" if a_bavg <= 135 else "avoid")

    return [
        {"activity": "outdoor", "label": "Outdoor Errands & Walks", "bestWindow": o_best, "bestAvgAqi": o_bavg, "worstWindow": o_worst, "worstAvgAqi": o_wavg, "guidance": f"Cleanest window is {o_best} (avg US AQI ~{o_bavg}).", "status": o_st},
        {"activity": "school_run", "label": "School Runs & Kids Play", "bestWindow": s_best, "bestAvgAqi": s_bavg, "worstWindow": s_worst, "worstAvgAqi": s_wavg, "guidance": f"Best school outdoor window: {s_best} (~AQI {s_bavg}); worst near {s_worst} (~AQI {s_wavg}).", "status": s_st},
        {"activity": "exercise", "label": "Cardio & Running", "bestWindow": "Move indoors today" if e_st == "avoid" else o_best, "bestAvgAqi": o_bavg, "worstWindow": o_worst, "worstAvgAqi": o_wavg, "guidance": f"Avoid outdoor running ({risk_tier} risk)." if e_st == "avoid" else f"Keep cardio within {o_best} (~AQI {o_bavg}).", "status": e_st},
        {"activity": "ventilate", "label": "Ventilate Home Windows", "bestWindow": "Keep sealed; run HEPA" if v_st == "avoid" else a_best, "bestAvgAqi": a_bavg, "worstWindow": a_worst, "worstAvgAqi": a_wavg, "guidance": "Keep windows sealed and run HEPA filtration." if v_st == "avoid" else f"Cross-ventilate briefly around {a_best} (~AQI {a_bavg}).", "status": v_st},
    ]


def run_decision_engine(snapshot: dict[str, Any], profile: UserProfile) -> dict[str, Any]:
    """Produce complete structured decision guidance from a live snapshot and profile."""
    us_aqi = snapshot["current"]["usAqi"]
    india_naqi = snapshot["current"]["indiaNaqi"]
    tier, reasons, vulnerable = compute_risk_tier(us_aqi, profile)
    has_sens = len(vulnerable) > 0
    mask_req = (us_aqi is not None and us_aqi >= 151) or (has_sens and us_aqi is not None and us_aqi >= 101)
    cadr = compute_cadr(profile.roomAreaSqm)
    windows = _best_worst_windows(snapshot.get("hourly", []), tier, has_sens)
    impacts = calculate_impact_alternatives(profile, us_aqi)

    mask_guidance = {
        "required": mask_req,
        "recommendedType": "Certified N95 / FFP2 / KF94 respirator (tight nose-bridge seal)" if mask_req else "No mask needed for ambient air quality",
        "currentMaskStatus": (
            f"Upgrade from {profile.maskType} to certified N95/FFP2/KF94 for >=94% PM2.5 filtration."
            if mask_req and profile.maskType != "n95_ffp2"
            else "Current mask readiness matches today's conditions."
        ),
        "fitNotes": "Seal metal nose bridge tightly; use pediatric KF94/KN95 for children.",
    }

    checklist = [
        {"id": "source_incense_smoke", "title": "Pause indoor incense, scented candles, mosquito coils & smoking", "category": "source_control", "cost": "free", "effort": "low", "impact": "high", "summary": "Indoor combustion spikes bedroom PM2.5 above 200 µg/m³.", "evidenceNote": "Immediate zero-cost reduction of fine particulates."},
        {"id": "kitchen_exhaust", "title": "Run kitchen exhaust hood on high before frying and 15 min after", "category": "source_control", "cost": "free", "effort": "low", "impact": "high", "summary": "Cooking oil aerosols and gas NO2 can exceed outdoor smog indoors.", "evidenceNote": "Use lids and rear burners under the hood."},
        {"id": "hepa_or_diy", "title": f"Run True HEPA purifier or DIY MERV-13 box fan (target {cadr['recommendedCadrM3h']} m³/h)", "category": "filtration", "cost": "free" if profile.hasAirPurifier else "low", "effort": "low" if profile.hasAirPurifier else "medium", "impact": "high", "summary": "Prioritize one sealed clean-air bedroom during smog peaks.", "evidenceNote": "Avoid ozone-producing ionizers."},
        {"id": "damp_mopping", "title": "Switch from dry sweeping to damp mopping", "category": "cleaning", "cost": "free", "effort": "low", "impact": "medium", "summary": "Dry brooms resuspend settled dust into breathing height.", "evidenceNote": "Reduces toddler floor-level dust exposure."},
        {"id": "plants_honest_limit", "title": "Houseplants: helpful for comfort, NOT a HEPA replacement", "category": "plants_fact", "cost": "low", "effort": "low", "impact": "low", "summary": "Chamber studies show potted plants clean air ~100–1000x slower than HEPA filters.", "evidenceNote": "Keep plants for well-being, not winter smog filtration."},
    ]

    daily_routine = [
        {"period": "morning", "title": "Morning Commute & School Start", "timeRange": "6:00 AM – 11:00 AM", "expectedAqi": us_aqi, "actions": ["Keep windows shut during morning inversion.", f"Mask guidance: {mask_guidance['recommendedType']}."]},
        {"period": "afternoon", "title": "Midday Window & Indoor Reset", "timeRange": "12:00 PM – 4:30 PM", "expectedAqi": windows[0]["bestAvgAqi"], "actions": [windows[3]["guidance"], windows[0]["guidance"]]},
        {"period": "evening", "title": "Evening Smog Build-Up & Sleep Clean Room", "timeRange": "5:30 PM – 11:00 PM", "expectedAqi": us_aqi, "actions": ["Close exterior windows before dusk.", "Run bedroom HEPA or sealed clean room 60 min before sleep."]},
    ]

    city = f"{snapshot['location']['name']}, {snapshot['location']['country']}".strip(", ")
    alert = "\n".join(
        [
            f"Air Quality Update — {city}",
            f"US AQI: {us_aqi if us_aqi is not None else 'Unavailable'} ({snapshot['current']['scales']['us_epa']['category']}) | India NAQI: {india_naqi if india_naqi is not None else 'Unavailable'}",
            f"Household Risk: {RISK_LABELS[tier]} | Mask: {mask_guidance['recommendedType']}",
            f"Best outdoor window: {windows[0]['bestWindow']}",
            f"Why: {snapshot['weather']['dispersionSummary']}",
            f"Source: {', '.join(snapshot['provenance']['sources'])}. Informational guidance only, not medical advice.",
        ]
    )

    return {
        "riskTier": tier,
        "riskLabel": RISK_LABELS[tier],
        "riskReasons": reasons,
        "vulnerableGroupsActive": vulnerable,
        "maskGuidance": mask_guidance,
        "windows": windows,
        "dailyRoutine": daily_routine,
        "indoorChecklist": checklist,
        "cadr": cadr,
        "impactAlternatives": impacts,
        "shareableFamilyAlert": alert,
        "communityAdvisory": {
            "school": ["Shift outdoor PE indoors when US AQI exceeds 150.", "Enforce a strict no-idling school gate drop-off zone."],
            "rwa": ["Zero open leaf or waste burning across society grounds.", "Use damp sweeping after 11 AM and cover construction dust."],
            "workplace": ["Enable WFH for sensitive staff on severe smog days.", "Maintain HVAC MERV-13/HEPA intake filters."],
        },
        "healthDisclaimer": HEALTH_DISCLAIMER,
    }
