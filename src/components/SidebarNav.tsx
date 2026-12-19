import {
  Bell,
  CloudSun,
  FileBarChart2,
  GitCompare,
  LayoutGrid,
  MapPin,
  Settings,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { memo, type ComponentType } from 'react';
import type { ViewId } from '../types/environment';

interface SidebarNavProps {
  activeView: ViewId;
  onSelectView: (view: ViewId) => void;
  activeAlertCount: number;
}

const NAV_ITEMS: ReadonlyArray<{
  id: ViewId;
  label: string;
  shortLabel: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Environmental Overview', shortLabel: 'Home', icon: LayoutGrid },
  { id: 'map', label: 'Geographical Monitoring', shortLabel: 'Map', icon: MapPin },
  { id: 'risk', label: 'Environmental Risk', shortLabel: 'Risk', icon: ShieldAlert },
  { id: 'weather', label: 'Weather Intelligence', shortLabel: 'Weather', icon: CloudSun },
  { id: 'analytics', label: 'Historical Analytics', shortLabel: 'History', icon: TrendingUp },
  { id: 'zones', label: 'Neighbourhood Comparison', shortLabel: 'Zones', icon: GitCompare },
  { id: 'alerts', label: 'Alerts & Notifications', shortLabel: 'Alerts', icon: Bell },
  { id: 'reports', label: 'Reports & Insights', shortLabel: 'Reports', icon: FileBarChart2 },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

/* Exact Aurora Weather wave-circle rounded-square logo mark */
function AuroraWaveLogo() {
  return (
    <svg viewBox="0 0 40 40" className="h-9 w-9 text-white" aria-hidden="true">
      <defs>
        <clipPath id="waWaveClip">
          <circle cx="20" cy="20" r="12.5" />
        </clipPath>
      </defs>
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="11"
        fill="rgba(255,255,255,0.12)"
        stroke="rgba(255,255,255,0.42)"
        strokeWidth="1.2"
      />
      <g clipPath="url(#waWaveClip)" fill="none" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round">
        {[11, 14, 17, 20, 23, 26, 29].map((y, idx) => (
          <path
            key={y}
            d={`M5 ${y} Q12.5 ${y - (idx % 2 === 0 ? 2.4 : 1.6)} 20 ${y} T35 ${y}`}
            opacity={0.65 + (idx % 3) * 0.14}
          />
        ))}
      </g>
    </svg>
  );
}

export const SidebarNav = memo(function SidebarNav({
  activeView,
  onSelectView,
  activeAlertCount,
}: SidebarNavProps) {
  const activeIdx = Math.max(
    0,
    NAV_ITEMS.findIndex((item) => item.id === activeView),
  );

  return (
    <>
      {/* Desktop Floating Liquid-Glass Sidebar Rail (Aurora Weather Architecture) */}
      <aside
        aria-label="Primary WINTER-AIR navigation"
        className="wa-glass-sidebar wa-slide-l fixed left-4 top-3.5 bottom-3.5 z-30 hidden w-[68px] flex-col items-center justify-between rounded-[26px] py-4 lg:flex"
      >
        <button
          type="button"
          onClick={() => onSelectView('overview')}
          title="WINTER-AIR — Bengaluru"
          aria-label="WINTER-AIR Home"
          className="wa-pop transition-transform hover:scale-105"
          style={{ animationDelay: '0.12s' }}
        >
          <AuroraWaveLogo />
        </button>

        <nav className="relative flex w-full flex-col items-center gap-2.5 px-1.5 my-auto">
          {NAV_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            const isActive = item.id === activeView;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                title={item.label}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                style={{ animationDelay: `${0.16 + idx * 0.035}s` }}
                className={`wa-rise group relative flex h-10 w-10 items-center justify-center rounded-2xl transition-all duration-200 ${
                  isActive
                    ? 'bg-white/20 text-white shadow-[0_0_16px_rgba(255,255,255,0.22)]'
                    : 'text-white/70 hover:text-white hover:bg-white/12 hover:-translate-y-[1px]'
                }`}
              >
                {/* Signature glowing white pip indicator on left edge */}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute -left-[9px] top-1/2 h-6 w-[4px] -translate-y-1/2 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.75)]"
                  />
                )}
                <Icon className="h-[20px] w-[20px]" />
                {item.id === 'alerts' && activeAlertCount > 0 && (
                  <span className="font-mono-num absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white px-1 text-[9px] font-bold text-[#04121b] shadow-sm">
                    {activeAlertCount}
                  </span>
                )}
                {/* Crisp Hover Tooltip */}
                <span className="pointer-events-none absolute left-[54px] whitespace-nowrap rounded-xl border border-white/25 bg-[#061822]/90 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg backdrop-blur-md transition-opacity group-hover:opacity-100 z-50">
                  {item.label}
                </span>
              </button>
            );
          })}
          {/* Screen-reader friendly index hint */}
          <span className="sr-only">Active view index {activeIdx + 1} of {NAV_ITEMS.length}</span>
        </nav>

        <div className="text-[9.5px] font-medium tracking-wider text-white/55">
          BLR
        </div>
      </aside>

      {/* Mobile Bottom Frosted Glass Dock */}
      <nav
        aria-label="Mobile WINTER-AIR navigation"
        className="wa-glass-sidebar fixed bottom-2.5 left-2.5 right-2.5 z-40 flex items-center gap-1 overflow-x-auto rounded-[22px] px-2 py-1.5 lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = item.id === activeView;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex shrink-0 flex-col items-center justify-center rounded-xl px-3 py-1.5 text-[10px] font-medium transition-colors ${
                isActive ? 'bg-white/22 text-white font-semibold' : 'text-white/70 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 mb-0.5" />
              <span>{item.shortLabel}</span>
              {item.id === 'alerts' && activeAlertCount > 0 && (
                <span className="font-mono-num absolute top-1 right-1.5 h-2 w-2 rounded-full bg-white" />
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
});
