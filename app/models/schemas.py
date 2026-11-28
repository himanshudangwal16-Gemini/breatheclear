"""Pydantic v2 input/output validation schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

CommuteMode = Literal[
    "car_petrol",
    "car_diesel",
    "motorbike",
    "bus",
    "metro_rail",
    "carpool",
    "ev_car",
    "cycle",
    "walk",
    "wfh",
]
CookingFuel = Literal["induction", "lpg_gas", "piped_gas", "biomass_kerosene"]
HomeType = Literal["apartment_sealed", "apartment_leaky", "independent_house"]
MaskType = Literal["none", "cloth", "surgical", "n95_ffp2"]
BudgetLevel = Literal["free", "low", "medium"]
AqiScale = Literal["us_epa", "india_naqi", "eu_eaqi"]


class HouseholdFlags(BaseModel):
    children: bool = True
    elderly: bool = False
    pregnant: bool = False
    asthmaCopd: bool = False
    cardiac: bool = False
    pets: bool = False


class UserProfile(BaseModel):
    household: HouseholdFlags = Field(default_factory=HouseholdFlags)
    commuteMode: CommuteMode = "car_petrol"
    commuteDistanceKm: float = Field(default=12.0, ge=0.0, le=200.0)
    workFromHomeDays: int = Field(default=1, ge=0, le=5)
    homeType: HomeType = "apartment_leaky"
    roomAreaSqm: float = Field(default=20.0, ge=6.0, le=250.0)
    hasAirPurifier: bool = False
    hasAc: bool = True
    maskType: MaskType = "surgical"
    cookingFuel: CookingFuel = "lpg_gas"
    budget: BudgetLevel = "low"
    language: str = Field(default="English", min_length=1, max_length=40)


class GeoLocation(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    admin1: str | None = Field(default=None, max_length=120)
    country: str = Field(default="", max_length=120)
    countryCode: str | None = Field(default=None, max_length=8)
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    timezone: str = Field(default="auto", max_length=64)


class AssessmentRequest(BaseModel):
    location: GeoLocation
    profile: UserProfile = Field(default_factory=UserProfile)


class CompareRequest(BaseModel):
    locations: list[GeoLocation] = Field(min_length=1, max_length=3)


class PlanRequest(BaseModel):
    location: GeoLocation
    profile: UserProfile = Field(default_factory=UserProfile)
    language: str | None = Field(default=None, min_length=1, max_length=40)


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=1500)


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=600)
    history: list[ChatTurn] = Field(default_factory=list, max_length=10)
    location: GeoLocation
    profile: UserProfile = Field(default_factory=UserProfile)
    language: str | None = Field(default=None, min_length=1, max_length=40)
