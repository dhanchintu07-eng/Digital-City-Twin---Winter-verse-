import { memo } from 'react';
import stormBg from '../assets/images/winter_storm_sky_1797680386842.jpg';
import type { MotionLevel, WeatherVisualState } from '../types/environment';

interface AtmosphericBackgroundProps {
  condition: Exclude<WeatherVisualState, 'auto'>;
  motionLevel: MotionLevel;
  windKmh: number | null;
}

const RAIN_STREAKS = Array.from({ length: 18 }, (_, idx) => ({
  left: `${(idx * 5.8 + 1.5) % 97}%`,
  delay: `${((idx * 0.19) % 1.3).toFixed(2)}s`,
  duration: `${(0.95 + (idx % 4) * 0.16).toFixed(2)}s`,
}));

export const AtmosphericBackground = memo(function AtmosphericBackground({
  condition,
  motionLevel,
  windKmh,
}: AtmosphericBackgroundProps) {
  const animationsAllowed = motionLevel !== 'reduced';
  const showWindFlow = animationsAllowed && (windKmh ?? 0) >= 9;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#04121b]"
      style={{ contain: 'strict' }}
      aria-hidden="true"
    >
      {/* Full-bleed dramatic storm / winter sky landscape photograph */}
      <div
        className="absolute inset-0 bg-cover bg-no-repeat transition-transform duration-1000"
        style={{
          backgroundImage: `url(${stormBg})`,
          backgroundPosition: 'center 25%',
          filter:
            condition === 'clear'
              ? 'brightness(1.08) saturate(1.06)'
              : condition === 'haze'
                ? 'brightness(0.84) saturate(0.75) sepia(0.14)'
                : condition === 'thunderstorm'
                  ? 'brightness(0.82) contrast(1.08)'
                  : 'brightness(0.96) saturate(1.02)',
        }}
      />

      {/* Exact Aurora Weather stage vignette for crystal-clear frosted glass legibility */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(105deg, rgba(4,16,24,.46) 0%, rgba(4,16,24,.26) 42%, rgba(4,16,24,.10) 78%, rgba(4,16,24,.12) 100%), linear-gradient(180deg, rgba(4,16,24,.22) 0%, transparent 24%), linear-gradient(0deg, rgba(4,16,24,.34) 0%, transparent 32%)',
        }}
      />

      {/* Subtle Moving Cloud Veils */}
      {(condition === 'cloudy' ||
        condition === 'fog' ||
        condition === 'rain' ||
        condition === 'thunderstorm') &&
        animationsAllowed && (
          <div className="wa-cloud-layer absolute inset-x-[-14%] top-0 h-[44%] opacity-28">
            <svg viewBox="0 0 1440 360" className="h-full w-full" preserveAspectRatio="none">
              <defs>
                <radialGradient id="cloudMist" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#cfeae8" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#04121b" stopOpacity="0" />
                </radialGradient>
              </defs>
              <ellipse cx="320" cy="110" rx="340" ry="105" fill="url(#cloudMist)" />
              <ellipse cx="860" cy="90" rx="420" ry="120" fill="url(#cloudMist)" />
              <ellipse cx="1220" cy="145" rx="300" ry="95" fill="url(#cloudMist)" />
            </svg>
          </div>
        )}

      {/* Layered Fog / Pollution Haze */}
      {(condition === 'fog' || condition === 'haze') && (
        <div
          className={`${animationsAllowed ? 'wa-fog-layer' : ''} absolute inset-x-[-10%] bottom-0 h-[40%]`}
          style={{
            background:
              condition === 'haze'
                ? 'linear-gradient(0deg, rgba(217,155,78,0.16) 0%, rgba(18,45,52,0.12) 55%, transparent 100%)'
                : 'linear-gradient(0deg, rgba(190,232,230,0.18) 0%, rgba(12,38,48,0.08) 55%, transparent 100%)',
          }}
        />
      )}

      {/* Rain Streaks + Ground Ripples */}
      {(condition === 'rain' || condition === 'thunderstorm') && animationsAllowed && (
        <div className="absolute inset-0 overflow-hidden">
          {RAIN_STREAKS.map((drop, i) => (
            <span
              key={i}
              className="wa-rain-drop absolute top-0 h-14 w-[1.25px] rounded-full bg-gradient-to-b from-transparent via-white/50 to-white/25"
              style={{
                left: drop.left,
                animationDelay: drop.delay,
                animationDuration: drop.duration,
              }}
            />
          ))}
          {[22, 54, 78].map((leftPct, i) => (
            <span
              key={leftPct}
              className="wa-rain-ripple absolute bottom-10 h-10 w-10 rounded-full border border-white/25"
              style={{ left: `${leftPct}%`, animationDelay: `${i * 0.8}s` }}
            />
          ))}
        </div>
      )}

      {/* Subtle Distant Thunderstorm Flash */}
      {condition === 'thunderstorm' && animationsAllowed && (
        <div className="wa-lightning-overlay absolute inset-0 bg-[#dff6f7]/25 mix-blend-screen" />
      )}

      {/* Directional Wind Streaks */}
      {showWindFlow && motionLevel === 'full' && (
        <div className="absolute inset-0 overflow-hidden opacity-35">
          {[22, 48, 76].map((topPct, idx) => (
            <div
              key={topPct}
              className="wa-wind-streak absolute h-[1px] w-48 bg-gradient-to-r from-transparent via-white/50 to-transparent"
              style={{ top: `${topPct}%`, animationDelay: `${idx * 2.1}s` }}
            />
          ))}
        </div>
      )}
    </div>
  );
});
