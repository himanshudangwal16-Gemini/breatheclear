import React from 'react';
import { Trash2, X } from 'lucide-react';
import { useDialogA11y } from '../lib/useDialogA11y';
import type {
  BudgetLevel,
  CommuteMode,
  CookingFuel,
  HomeType,
  MaskType,
  UserProfile,
} from '../types/airQuality';

interface ProfileDrawerProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  onChange: (next: UserProfile) => void;
  onDeleteAllData: () => void;
}

const LANGUAGES = ['English', 'Hindi', 'Urdu', 'Nepali', 'Mandarin Chinese', 'Spanish', 'French'];

export const ProfileDrawer: React.FC<ProfileDrawerProps> = ({
  open,
  onClose,
  profile,
  onChange,
  onDeleteAllData,
}) => {
  const dialogRef = useDialogA11y<HTMLDivElement>(open, onClose);

  if (!open) return null;

  const toggleHousehold = (key: keyof UserProfile['household']) => {
    onChange({
      ...profile,
      household: {
        ...profile.household,
        [key]: !profile.household[key],
      },
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#07101A]/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-drawer-title"
      ref={dialogRef}
    >
      <div className="w-full max-w-md bg-white dark:bg-[#0F1D2D] h-full flex flex-col border-l border-[#D8E6F3] dark:border-[#1E354D] shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#D8E6F3] dark:border-[#1E354D]">
          <div>
            <h2 id="profile-drawer-title" className="text-base font-display font-semibold text-[#122233] dark:text-[#EAF3FC]">
              Household & Lifestyle Profile
            </h2>
            <p className="text-xs text-[#506A84] dark:text-[#93B3D1] mt-0.5">
              Stored only in your browser · Never saved on a server
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close household profile"
            className="p-2 rounded-md text-[#506A84] dark:text-[#93B3D1] hover:text-[#122233] dark:hover:text-[#EAF3FC] hover:bg-[#E7F1FA] dark:hover:bg-[#16293E]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-display font-semibold text-[#122233] dark:text-[#EAF3FC]">
              Household Sensitivities (optional)
            </legend>
            <p className="text-xs text-[#506A84] dark:text-[#93B3D1]">
              Used strictly to tighten AQI risk thresholds and mask/outdoor-window rules.
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              {(
                [
                  ['children', 'Children / Toddlers'],
                  ['elderly', 'Older Adults (65+)'],
                  ['pregnant', 'Pregnancy'],
                  ['asthmaCopd', 'Asthma / COPD'],
                  ['cardiac', 'Heart Condition'],
                  ['pets', 'Household Pets'],
                ] as Array<[keyof UserProfile['household'], string]>
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2.5 px-3 py-2.5 rounded-md border border-[#D8E6F3] dark:border-[#1E354D] cursor-pointer hover:bg-[#F4F8FC] dark:hover:bg-[#16293E]/60 text-xs text-[#1E3A54] dark:text-[#D5E6F6]"
                >
                  <input
                    type="checkbox"
                    checked={profile.household[key]}
                    onChange={() => toggleHousehold(key)}
                    className="w-4 h-4 accent-[#2F5578] dark:accent-[#4C9BE0] rounded"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="space-y-3 pt-4 border-t border-[#E7F1FA] dark:border-[#182C42]">
            <h3 className="text-xs font-display font-semibold text-[#122233] dark:text-[#EAF3FC]">Commute & Routine</h3>
            <div className="space-y-3">
              <div>
                <label htmlFor="commute-mode" className="block text-xs text-[#506A84] dark:text-[#93B3D1] mb-1">
                  Primary Commute Mode
                </label>
                <select
                  id="commute-mode"
                  value={profile.commuteMode}
                  onChange={(e) => onChange({ ...profile, commuteMode: e.target.value as CommuteMode })}
                  className="w-full px-3 py-2 text-sm rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC]"
                >
                  <option value="car_petrol">Petrol Car (solo)</option>
                  <option value="car_diesel">Diesel Car (solo)</option>
                  <option value="motorbike">Motorbike / Scooter</option>
                  <option value="carpool">Carpool</option>
                  <option value="bus">City Bus / BRT</option>
                  <option value="metro_rail">Metro / Urban Rail</option>
                  <option value="ev_car">Electric Vehicle</option>
                  <option value="cycle">Bicycle</option>
                  <option value="walk">Walking</option>
                  <option value="wfh">Work From Home Full-Time</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="commute-km" className="block text-xs text-[#506A84] dark:text-[#93B3D1] mb-1">
                    One-way Distance (km)
                  </label>
                  <input
                    id="commute-km"
                    type="number"
                    min={0}
                    max={150}
                    value={profile.commuteDistanceKm}
                    onChange={(e) =>
                      onChange({ ...profile, commuteDistanceKm: Math.max(0, Math.min(150, Number(e.target.value) || 0)) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC]"
                  />
                </div>
                <div>
                  <label htmlFor="wfh-days" className="block text-xs text-[#506A84] dark:text-[#93B3D1] mb-1">
                    WFH Days / Week (0–5)
                  </label>
                  <input
                    id="wfh-days"
                    type="number"
                    min={0}
                    max={5}
                    value={profile.workFromHomeDays}
                    onChange={(e) =>
                      onChange({ ...profile, workFromHomeDays: Math.max(0, Math.min(5, Number(e.target.value) || 0)) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC]"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-[#E7F1FA] dark:border-[#182C42]">
            <h3 className="text-xs font-display font-semibold text-[#122233] dark:text-[#EAF3FC]">Home, Devices & Cooking</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="home-type" className="block text-xs text-[#506A84] dark:text-[#93B3D1] mb-1">
                  Home Sealing
                </label>
                <select
                  id="home-type"
                  value={profile.homeType}
                  onChange={(e) => onChange({ ...profile, homeType: e.target.value as HomeType })}
                  className="w-full px-3 py-2 text-xs rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC]"
                >
                  <option value="apartment_leaky">Apartment (drafty windows)</option>
                  <option value="apartment_sealed">Apartment (well-sealed)</option>
                  <option value="independent_house">Independent House</option>
                </select>
              </div>
              <div>
                <label htmlFor="room-sqm" className="block text-xs text-[#506A84] dark:text-[#93B3D1] mb-1">
                  Bedroom Area (m²)
                </label>
                <input
                  id="room-sqm"
                  type="number"
                  min={6}
                  max={200}
                  value={profile.roomAreaSqm}
                  onChange={(e) =>
                    onChange({ ...profile, roomAreaSqm: Math.max(6, Math.min(200, Number(e.target.value) || 20)) })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mask-type" className="block text-xs text-[#506A84] dark:text-[#93B3D1] mb-1">
                  Current Mask on Hand
                </label>
                <select
                  id="mask-type"
                  value={profile.maskType}
                  onChange={(e) => onChange({ ...profile, maskType: e.target.value as MaskType })}
                  className="w-full px-3 py-2 text-xs rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC]"
                >
                  <option value="n95_ffp2">N95 / FFP2 / KF94</option>
                  <option value="surgical">Surgical Mask</option>
                  <option value="cloth">Cloth Mask</option>
                  <option value="none">None</option>
                </select>
              </div>
              <div>
                <label htmlFor="cooking-fuel" className="block text-xs text-[#506A84] dark:text-[#93B3D1] mb-1">
                  Cooking Fuel
                </label>
                <select
                  id="cooking-fuel"
                  value={profile.cookingFuel}
                  onChange={(e) => onChange({ ...profile, cookingFuel: e.target.value as CookingFuel })}
                  className="w-full px-3 py-2 text-xs rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC]"
                >
                  <option value="induction">Electric / Induction</option>
                  <option value="lpg_gas">LPG Cylinder</option>
                  <option value="piped_gas">Piped Natural Gas</option>
                  <option value="biomass_kerosene">Biomass / Wood / Kerosene</option>
                </select>
              </div>
            </div>

            <div className="flex gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs text-[#1E3A54] dark:text-[#D5E6F6] cursor-pointer">
                <input
                  type="checkbox"
                  checked={profile.hasAirPurifier}
                  onChange={(e) => onChange({ ...profile, hasAirPurifier: e.target.checked })}
                  className="w-4 h-4 accent-[#2F5578] dark:accent-[#4C9BE0]"
                />
                Have HEPA Air Purifier
              </label>
              <label className="flex items-center gap-2 text-xs text-[#1E3A54] dark:text-[#D5E6F6] cursor-pointer">
                <input
                  type="checkbox"
                  checked={profile.hasAc}
                  onChange={(e) => onChange({ ...profile, hasAc: e.target.checked })}
                  className="w-4 h-4 accent-[#2F5578] dark:accent-[#4C9BE0]"
                />
                Have AC
              </label>
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-[#E7F1FA] dark:border-[#182C42]">
            <h3 className="text-xs font-display font-semibold text-[#122233] dark:text-[#EAF3FC]">Budget & Language</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="budget-level" className="block text-xs text-[#506A84] dark:text-[#93B3D1] mb-1">
                  Action Budget
                </label>
                <select
                  id="budget-level"
                  value={profile.budget}
                  onChange={(e) => onChange({ ...profile, budget: e.target.value as BudgetLevel })}
                  className="w-full px-3 py-2 text-xs rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC]"
                >
                  <option value="free">Free actions first</option>
                  <option value="low">Low cost (DIY / masks)</option>
                  <option value="medium">Medium (HEPA / induction)</option>
                </select>
              </div>
              <div>
                <label htmlFor="pref-language" className="block text-xs text-[#506A84] dark:text-[#93B3D1] mb-1">
                  Assistant Language
                </label>
                <select
                  id="pref-language"
                  value={profile.language}
                  onChange={(e) => onChange({ ...profile, language: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC]"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-[#D8E6F3] dark:border-[#1E354D] flex items-center justify-between gap-3 bg-[#F4F8FC] dark:bg-[#09131E]">
          <button
            type="button"
            onClick={onDeleteAllData}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Delete My Data
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-md bg-[#2F5578] text-white hover:bg-[#234361] dark:bg-[#4C9BE0] dark:text-[#09131E] dark:hover:bg-[#6EB2EC] transition-colors whitespace-nowrap"
          >
            Apply Profile
          </button>
        </div>
      </div>
    </div>
  );
};
