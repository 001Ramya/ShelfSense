import React, { useState } from 'react';
import {
  Brain,
  ClipboardList,
  Leaf,
  LogOut,
  Menu,
  RefreshCw,
  Scale,
  Settings,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react';
import type { Language, NavPage, UserProfile } from '../types/index.ts';

interface LayoutProps {
  user: UserProfile;
  lang: Language;
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  onLanguageChange: (lang: Language) => void;
  onRetrainMl: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  user,
  lang,
  activePage,
  onNavigate,
  onLanguageChange,
  onRetrainMl,
  onLogout,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{
    id: NavPage;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    {
      id: 'ml-suggestions',
      label: lang === 'ta' ? 'இன்றைய சமையல் திட்டம்' : "Today's Prep Plan",
      Icon: Sparkles,
    },
    {
      id: 'ml-simulator',
      label: lang === 'ta' ? 'திட்டங்களை ஒப்பிடு' : 'Compare Plans',
      Icon: Scale,
    },
    {
      id: 'ml-training',
      label: lang === 'ta' ? 'AI எப்படி கற்கிறது' : 'How AI Learns',
      Icon: Brain,
    },
    {
      id: 'ml-logs',
      label: lang === 'ta' ? 'தினசரி விற்பனை பதிவு' : 'Daily Sales Logs',
      Icon: ClipboardList,
    },
    {
      id: 'ml-menu',
      label: lang === 'ta' ? 'உணவு & விலை பட்டியல்' : 'Menu & Costs',
      Icon: Utensils,
    },
    {
      id: 'settings',
      label: lang === 'ta' ? 'அமைப்புகள்' : 'Settings',
      Icon: Settings,
    },
  ];

  const activeLabel =
    navItems.find((n) => n.id === activePage)?.label ?? "Today's Prep Plan";

  const handleNavClick = (page: NavPage) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-stone-200">
      <div className="flex h-16 items-center justify-between px-5 border-b border-stone-200 shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('ml-suggestions')}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#15803D] text-white shrink-0">
            <Leaf className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold tracking-tight text-stone-900 whitespace-nowrap">
              ShelfSense
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="mx-3 mt-3 rounded-lg bg-[#FAF6EC] px-3 py-2.5 border border-stone-200/70">
        <div className="truncate text-xs font-semibold text-stone-900">
          {user.businessName}
        </div>
        <div className="truncate text-[11px] text-stone-600">
          Smart Kitchen Profit Planner
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map(({ id, label, Icon }) => {
          const isActive = activePage === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNavClick(id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors text-left ${
                isActive
                  ? 'bg-[#EAF5EE] text-[#15803D] font-semibold'
                  : 'text-stone-600 font-medium hover:bg-stone-100 hover:text-stone-900'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive ? 'text-[#15803D]' : 'text-stone-500'
                }`}
              />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-stone-200 p-3 shrink-0">
        <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-stone-900">
              {user.name}
            </div>
            <div className="truncate text-xs text-stone-500">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign Out"
            className="rounded-lg p-2 text-stone-500 hover:bg-red-50 hover:text-red-700 transition-colors shrink-0"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F7F5] flex">
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 no-print">
        <div className="fixed inset-y-0 left-0 w-64 z-30">{sidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden no-print">
          <div
            className="fixed inset-0 bg-stone-950/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw]">{sidebarContent}</div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-stone-200 bg-white px-4 sm:px-6 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-stone-600 hover:bg-stone-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-stone-400 font-medium whitespace-nowrap">
                ShelfSense
              </span>
              <span className="hidden sm:inline text-stone-300">/</span>
              <span className="font-semibold text-stone-900 truncate">
                {activeLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <div className="inline-flex items-center rounded-lg border border-stone-200 bg-[#FAF6EC] p-0.5">
              <button
                type="button"
                onClick={() => onLanguageChange('en')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  lang === 'en'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => onLanguageChange('ta')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  lang === 'ta'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                தமிழ்
              </button>
            </div>

            <button
              type="button"
              onClick={onRetrainMl}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#166534] whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{lang === 'ta' ? 'திட்டத்தைப் புதுப்பி' : 'Update Plan'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto print-only-full">
          {children}
        </main>
      </div>
    </div>
  );
};
