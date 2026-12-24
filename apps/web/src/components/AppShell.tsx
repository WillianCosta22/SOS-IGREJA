import { History, Home, LayoutGrid, LifeBuoy, RefreshCw, Shield, User } from 'lucide-react';
import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { ConnectivityBadge } from './StatusBadge';

const NAV_ITEMS = [
  { to: '/', label: 'Início', icon: Home },
  { to: '/setores', label: 'Setores', icon: LayoutGrid },
  { to: '/historico', label: 'Histórico', icon: History },
  { to: '/perfil', label: 'Perfil', icon: User },
] as const;

export function AppShell({
  children,
  hideBottomNav = false,
  swUpdateAvailable = false,
  onApplySwUpdate,
}: {
  children: React.ReactNode;
  hideBottomNav?: boolean;
  swUpdateAvailable?: boolean;
  onApplySwUpdate?: () => void;
}) {
  const { profile, indicator, pendingSyncCount, triggerSync, activeDiagnosticInProgress } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <div className="min-h-dvh bg-[#F7F9FC] flex flex-col lg:flex-row">
      {/* Desktop Sidebar Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-slate-200 px-4 py-6 z-30">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="flex items-center gap-3 px-2 mb-8 text-left cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl hero-gradient flex items-center justify-center text-white shadow-sm">
            <LifeBuoy className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-[#102A4C] leading-tight">SOS Igreja</div>
            <div className="text-xs text-slate-500">Apoio técnico offline</div>
          </div>
        </button>

        <nav className="space-y-1.5 flex-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                  isActive
                    ? 'bg-[#EAF2FC] text-[#0A58CA]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#102A4C]'
                }`
              }
            >
              <Icon className="w-5 h-5" />
              {label}
            </NavLink>
          ))}
          {profile.isPlatformAdmin && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition mt-4 ${
                  isActive
                    ? 'bg-[#102A4C] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#102A4C]'
                }`
              }
            >
              <Shield className="w-5 h-5" />
              Administração
            </NavLink>
          )}
        </nav>

        <div className="pt-4 border-t border-slate-100 space-y-2">
          <ConnectivityBadge
            indicator={indicator}
            pendingCount={pendingSyncCount}
            onClick={() => void triggerSync(true)}
          />
          {profile.churchName && (
            <div className="flex items-center gap-2 px-1">
              {profile.activeChurchLogoUrl && (
                <img
                  src={profile.activeChurchLogoUrl}
                  alt={profile.churchName}
                  className="w-6 h-6 rounded-lg object-cover border border-slate-200 shrink-0"
                />
              )}
              <p className="text-xs text-slate-600 font-medium truncate">{profile.churchName}</p>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-dvh">
        {/* Safe PWA update banner — only shown when NOT interrupting an active diagnostic */}
        {swUpdateAvailable && !activeDiagnosticInProgress && onApplySwUpdate && (
          <div className="bg-[#102A4C] text-white px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm sticky top-0 z-40">
            <span>Nova versão do aplicativo disponível para atualização.</span>
            <button
              type="button"
              onClick={onApplySwUpdate}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white text-[#102A4C] font-semibold cursor-pointer hover:bg-slate-100 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Atualizar
            </button>
          </div>
        )}

        <main
          className={`flex-1 w-full max-w-md lg:max-w-5xl mx-auto ${
            hideBottomNav ? 'pb-6' : 'pb-24 lg:pb-10'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar — matching prototype */}
      {!hideBottomNav && (
        <nav
          aria-label="Navegação principal"
          className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 px-2 pt-2 pb-safe z-30"
        >
          <div className="max-w-md mx-auto grid grid-cols-4 gap-1">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
              const active =
                to === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(to);
              return (
                <NavLink
                  key={to}
                  to={to}
                  className={`flex flex-col items-center justify-center py-2 px-1 rounded-2xl transition ${
                    active
                      ? 'bg-[#EAF2FC] text-[#0A58CA]'
                      : 'text-slate-500 hover:text-[#102A4C]'
                  }`}
                >
                  <Icon className="w-5 h-5 mb-0.5" strokeWidth={active ? 2.2 : 1.8} />
                  <span className="text-[11px] font-semibold leading-none">{label}</span>
                </NavLink>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
