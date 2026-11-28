# Emission Factors, Exposure Multipliers & Assumptions

BreatheClear never hides calculations behind black-box estimates. Every quantified savings card in **Greener Choices** uses the deterministic formulas below.

## 1. Commute Emission Factors & Microenvironment Exposure

| Mode | CO2e Factor (g/passenger-km) | Direct PM2.5 Factor (g/km) | Relative In-Commute PM2.5 Exposure Ratio | Primary Source |
| --- | ---: | ---: | ---: | --- |
| Petrol Car (solo) | 170 | 0.025 | 1.15× ambient | UK DEFRA 2024 / US EPA |
| Diesel Car (solo) | 168 | 0.048 | 1.20× ambient | UK DEFRA 2024 / EEA |
| Motorbike / Scooter | 113 | 0.036 | 1.45× ambient | UK DEFRA 2024 / Cepeda et al. (2017) |
| City Bus / BRT | 82 | 0.012 | 1.00× ambient | UK DEFRA 2024 |
| Carpool (3 riders) | 57 | 0.009 | 1.05× ambient | Petrol car ÷ 3 occupants |
| Electric Car (grid avg) | 55 | 0.014 | 0.90× ambient | IEA Global Grid Avg (incl. brake/tire PM) |
| Metro / Urban Rail (HVAC) | 35 | 0.004 | 0.65× ambient | UK DEFRA / Cepeda et al. (2017) |
| Bicycle | 0 | 0.000 | 1.10× ambient | Zero tailpipe; higher minute ventilation |
| Work From Home | 0 | 0.000 | 0.45× ambient | Indoor infiltration factor (~0.4–0.5) |

### Commute Formula
```text
Weekly CO2 Saved (kg) = (EF_current - EF_target) × (OneWayKm × 2) × ShiftedDays ÷ 1000
Monthly CO2 Saved (kg) = Weekly CO2 Saved × 4.33
Exposure Change (%) = ((Ratio_current - Ratio_target) ÷ Ratio_current) × 100
```

## 2. Indoor Air Purifier CADR Formula

```text
Recommended CADR (m³/h) = Room Area (m²) × Ceiling Height (2.7 m) × 4.8 ACH
```
- **4.8 Air Changes per Hour (ACH)** matches EPA/AHAM recommendations for heavy smoke/smog events (roughly one full room air volume filtered every 12.5 minutes).

## 3. Cooking Fuel & Engine Idling Estimates

- **Biomass / Kerosene -> Induction / Clean LPG:** Based on WHO Household Air Pollution guidelines (~70–85% reduction in peak kitchen PM2.5 and ~14.5 kg CO2e/week avoided including non-renewable biomass fraction).
- **Gas -> Partial Induction + Exhaust Hood:** Shifting ~45% of daily stovetop boiling/simmering to induction avoids ~3.2 kg CO2/week and reduces indoor NO2/ultrafine spikes by ~40%.
- **Engine Idling (>30s):** Argonne National Laboratory / US DOE idle consumption (~0.8 L/hr petrol × 15 min/day × 5 days × 2.31 kg CO2/L ≈ 2.3–2.8 kg CO2/week).

## 4. Limitations & Honest Science Notes

- **Global Model vs. Street-Level Monitors:** Open-Meteo provides global CAMS/atmospheric dispersion coverage at ~10–40 km grid resolution; hyper-local traffic intersections can read higher. Add `OPENAQ_API_KEY` or `WAQI_TOKEN` for street-level ground monitors where available.
- **Houseplants:** Following Cummings & Waring (2020, *Journal of Exposure Science & Environmental Epidemiology*), potted houseplants clean VOCs/particulates orders of magnitude slower than mechanical HEPA/MERV-13 filtration. We explicitly state this rather than repeating myths.
- **Not Medical Advice:** All guidance is informational and does not substitute for a physician's asthma/cardiac action plan.
