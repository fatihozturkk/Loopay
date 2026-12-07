import {
  BarChart3,
  Calendar,
  Gift,
  LayoutDashboard,
  Layers,
  Settings,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AdBanner } from './AdBanner';
import { LoopayLogo } from './LoopayLogo';

export type WebTab = 'overview' | 'subscriptions' | 'calendar' | 'trials' | 'insights' | 'settings';

const NAV_ITEMS: Array<{ id: WebTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Genel Bakış', icon: LayoutDashboard },
  { id: 'subscriptions', label: 'Abonelikler', icon: Layers },
  { id: 'calendar', label: 'Takvim', icon: Calendar },
  { id: 'trials', label: 'Denemeler', icon: Gift },
  { id: 'insights', label: 'Analiz', icon: BarChart3 },
  { id: 'settings', label: 'Ayarlar', icon: Settings },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  trialCount,
}: {
  activeTab: WebTab;
  onSelectTab: (tab: WebTab) => void;
  trialCount: number;
}) {
  const { activeWorkspace } = useAuth();
  const isBusiness = activeWorkspace?.type === 'business';

  return (
    <aside className="hidden w-60 shrink-0 flex-col justify-between border-r border-[#E7E3DA] bg-white px-4 py-5 lg:flex">
      <div>
        <div className="mb-6 flex items-center justify-between px-2">
          <LoopayLogo size={34} variant="emerald" />
          {isBusiness && (
            <span className="rounded-md border border-[#CBE0D8] bg-[#EAF3F0] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#0B5D47]">
              B2B
            </span>
          )}
        </div>

        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all ${
                  active
                    ? 'bg-[#EAF3F0] text-[#0B5D47] ring-1 ring-[#CBE0D8]/80'
                    : 'text-[#64625D] hover:bg-[#FAF8F4] hover:text-[#141413]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-[18px] w-[18px] ${
                      active ? 'text-[#0B5D47]' : 'text-[#96928A]'
                    }`}
                  />
                  {item.label}
                </span>
                {item.id === 'trials' && trialCount > 0 && (
                  <span className="tabular-nums rounded-full bg-[#F4F1EA] px-2 py-0.5 text-[11px] font-bold text-[#141413]">
                    {trialCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3">
        <AdBanner workspace={activeWorkspace} variant="sidebar" />
      </div>
    </aside>
  );
}
