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
    <div className="min-h-dvh bg-[#FAF8FD] text-[#1B1B1F] flex flex-col lg:flex-row">
      {/* Desktop Sidebar Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-[#E1E2EC] px-4 py-6 z-30">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="flex items-center gap-3 px-2 mb-8 text-left cursor-pointer group"
        >
          <div className="w-10 h-10 rounded-[10px] bg-[#001840] flex items-center justify-center text-white shrink-0 group-hover:bg-[#162D59] transition-colors">
            <LifeBuoy className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-[#1B1B1F] text-base leading-tight">
              SOS Igreja
            </div>
            <div className="text-xs text-[#44464F] leading-snug">Apoio técnico offline</div>
          </div>
        </button>

        <nav aria-label="Navegação principal" className="space-y-1 flex-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-sm font-semibold transition-colors ${
                  isActive
                    ? 'bg-[#F5F3F7] text-[#001840]'
                    : 'text-[#44464F] hover:bg-[#F5F3F7] hover:text-[#1B1B1F]'
                }`
              }
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
          {profile.isPlatformAdmin && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-sm font-semibold transition-colors mt-3 ${
                  isActive
                    ? 'bg-[#001840] text-white'
                    : 'text-[#44464F] hover:bg-[#F5F3F7] hover:text-[#1B1B1F]'
                }`
              }
            >
              <Shield className="w-[18px] h-[18px] shrink-0" />
              <span>Administração</span>
            </NavLink>
          )}
        </nav>

        <div className="pt-4 border-t border-[#E1E2EC] space-y-3">
          <div>
            <ConnectivityBadge
              indicator={indicator}
              pendingCount={pendingSyncCount}
              onClick={() => void triggerSync(true)}
            />
          </div>
          {profile.churchName && (
            <div className="flex items-center gap-2.5 px-1">
              {profile.activeChurchLogoUrl ? (
                <img
                  src={profile.activeChurchLogoUrl}
                  alt={profile.churchName}
                  className="w-7 h-7 rounded-[8px] object-cover border border-[#E1E2EC] shrink-0"
                />
              ) : (
                <div className="w-7 h-7 rounded-[8px] bg-[#F5F3F7] border border-[#E1E2EC] flex items-center justify-center text-[11px] font-bold text-[#001840] shrink-0">
                  {profile.churchName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#1B1B1F] truncate">
                  {profile.churchName}
                </p>
                <p className="text-[11px] text-[#44464F] truncate">Equipe Técnica</p>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-dvh">
        {/* Safe PWA update banner — only shown when NOT interrupting an active diagnostic */}
        {swUpdateAvailable && !activeDiagnosticInProgress && onApplySwUpdate && (
          <div className="bg-[#001840] text-white px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm sticky top-0 z-40">
            <span>Nova versão do aplicativo disponível para atualização.</span>
            <button
              type="button"
              onClick={onApplySwUpdate}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[8px] bg-white text-[#001840] font-semibold cursor-pointer hover:bg-[#F5F3F7] shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Atualizar
            </button>
          </div>
        )}

        <main
          className={`flex-1 w-full max-w-md lg:max-w-5xl mx-auto ${
            hideBottomNav ? 'pb-8' : 'pb-24 lg:pb-12'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      {!hideBottomNav && (
        <nav
          aria-label="Navegação principal"
          className="lg:hidden fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-sm border-t border-[#E1E2EC] px-2 pt-2 pb-safe z-30"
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
                  className={`flex flex-col items-center justify-center py-2 px-1 rounded-[10px] transition-colors ${
                    active
                      ? 'bg-[#F5F3F7] text-[#001840]'
                      : 'text-[#44464F] hover:text-[#1B1B1F]'
                  }`}
                >
                  <Icon className="w-5 h-5 mb-0.5" strokeWidth={active ? 2.2 : 1.75} />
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
