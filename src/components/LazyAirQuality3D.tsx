import React, { lazy, Suspense } from 'react';
import type { AirQuality3DVisualizer as Visualizer } from './AirQuality3DVisualizer';

type VisualizerProps = React.ComponentProps<typeof Visualizer>;

// three.js is ~700 kB: load it on demand so the first paint of the dashboard stays fast.
const AirQuality3DVisualizer = lazy(() =>
  import('./AirQuality3DVisualizer').then((module) => ({ default: module.AirQuality3DVisualizer })),
);

export const LazyAirQuality3D: React.FC<VisualizerProps> = (props) => (
  <Suspense
    fallback={
      <div
        role="status"
        aria-live="polite"
        className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-6 text-sm text-[#506A84] dark:text-[#93B3D1]"
      >
        Loading interactive 3D air-quality view…
      </div>
    }
  >
    <AirQuality3DVisualizer {...props} />
  </Suspense>
);
