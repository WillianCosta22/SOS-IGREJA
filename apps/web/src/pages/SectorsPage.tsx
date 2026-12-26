import {
  SECTOR_CATEGORIES,
  SECTOR_CATEGORY_LABELS,
  type SectorCategory,
} from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Search,
  User,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DynamicIcon } from '../components/Icons';
import { ConnectivityBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { db, filterRecordsForActiveScope } from '../db/local-db';
import { computeSectorInsights } from '../db/repositories';

function wrappedOffset(index: number, active: number, total: number): number {
  let diff = index - active;
  if (total <= 1) return 0;
  const half = total / 2;
  if (diff > half) diff -= total;
  if (diff < -half) diff += total;
  return diff;
}

export function SectorsPage() {
  const navigate = useNavigate();
  const { profile, indicator, pendingSyncCount, triggerSync } = useApp();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'todos' | SectorCategory>('todos');
  const [activeIndex, setActiveIndex] = useState(0);
  const wheelCooldownRef = useRef(false);
  const touchStartYRef = useRef<number | null>(null);

  const sectors = useLiveQuery(() => db.sectors.orderBy('sortOrder').toArray(), [], []);
  const problems = useLiveQuery(() => db.problems.toArray(), [], []);
  const equipment = useLiveQuery(() => db.equipment.toArray(), [], []);
  const allOccurrences = useLiveQuery(
    () => db.occurrences.filter((o) => !o.deletedAt).toArray(),
    [],
    [],
  );
  const occurrences = useMemo(
    () => filterRecordsForActiveScope(allOccurrences, profile),
    [allOccurrences, profile],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return sectors.filter((sector) => {
      if (category !== 'todos' && sector.category !== category) return false;
      if (!term) return true;
      const inSector =
        sector.name.toLowerCase().includes(term) ||
        sector.description.toLowerCase().includes(term);
      if (inSector) return true;
      const inProblem = problems.some(
        (p) =>
          p.sectorId === sector.id &&
          (p.title.toLowerCase().includes(term) ||
            p.keywords.some((k) => k.toLowerCase().includes(term))),
      );
      if (inProblem) return true;
      return equipment.some(
        (e) => e.sectorId === sector.id && e.name.toLowerCase().includes(term),
      );
    });
  }, [sectors, problems, equipment, search, category]);

  useEffect(() => {
    setActiveIndex(0);
  }, [category, search]);

  const safeActiveIndex =
    filtered.length === 0 ? 0 : ((activeIndex % filtered.length) + filtered.length) % filtered.length;

  function stepWheel(delta: number) {
    if (filtered.length <= 1) return;
    setActiveIndex((prev) => (prev + delta + filtered.length) % filtered.length);
  }

  function handleWheelEvent(e: React.WheelEvent<HTMLDivElement>) {
    if (filtered.length <= 1) return;
    if (wheelCooldownRef.current) return;
    if (Math.abs(e.deltaY) < 12) return;
    wheelCooldownRef.current = true;
    stepWheel(e.deltaY > 0 ? 1 : -1);
    setTimeout(() => {
      wheelCooldownRef.current = false;
    }, 220);
  }

  function handleTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  }

  function handleTouchEnd(e: React.TouchEvent<HTMLDivElement>) {
    if (touchStartYRef.current === null || filtered.length <= 1) return;
    const endY = e.changedTouches[0]?.clientY ?? touchStartYRef.current;
    const delta = touchStartYRef.current - endY;
    touchStartYRef.current = null;
    if (Math.abs(delta) >= 32) {
      stepWheel(delta > 0 ? 1 : -1);
    }
  }

  const useMobileWheel = search.trim() === '' && filtered.length >= 2;

  return (
    <div className="px-5 pt-6 pb-4 lg:px-10 lg:pt-9 space-y-6">
      {/* Header */}
      <header className="flex items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap lg:hidden">
            {profile.churchName && (
              <span className="text-xs text-[#44464F] font-medium truncate">
                {profile.churchName}
              </span>
            )}
            <ConnectivityBadge
              indicator={indicator}
              pendingCount={pendingSyncCount}
              onClick={() => void triggerSync(true)}
            />
          </div>
          <h1 className="font-display text-[26px] lg:text-[32px] font-bold text-[#1B1B1F] tracking-[-0.02em]">
            Setores da igreja
          </h1>
          <p className="text-sm text-[#44464F]">
            <span className="lg:hidden">
              {useMobileWheel
                ? 'Gire a roleta para escolher o setor com problema.'
                : 'Toque no setor com problema para ver as orientações.'}
            </span>
            <span className="hidden lg:inline">
              Escolha o setor com problema para ver procedimentos guiados e dicas da comunidade.
            </span>
          </p>
        </div>

        <button
          type="button"
          aria-label="Abrir perfil"
          onClick={() => navigate('/perfil')}
          className="lg:hidden w-10 h-10 rounded-[10px] bg-white border border-[#E1E2EC] flex items-center justify-center text-[#1B1B1F] hover:bg-[#F5F3F7] shrink-0 cursor-pointer overflow-hidden"
        >
          {profile.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt={profile.displayName || 'Perfil'}
              className="w-full h-full object-cover"
            />
          ) : (
            <User className="w-5 h-5" />
          )}
        </button>
      </header>

      {/* Search & Category Filters */}
      <section aria-label="Buscar e filtrar setores" className="space-y-3.5">
        <div className="relative">
          <Search className="w-4 h-4 text-[#757780] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por microfone, câmera, projetor..."
            aria-label="Buscar setores ou equipamentos"
            className="w-full h-11 pl-10 pr-4 rounded-[10px] bg-white border border-[#E1E2EC] text-sm text-[#1B1B1F] placeholder:text-[#757780] focus:outline-none focus:ring-2 focus:ring-[#001840]/15 focus:border-[#001840]"
          />
        </div>

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por categoria">
            <button
              type="button"
              onClick={() => setCategory('todos')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                category === 'todos'
                  ? 'bg-[#001840] text-white border-[#001840]'
                  : 'bg-white text-[#44464F] border-[#E1E2EC] hover:bg-[#F5F3F7]'
              }`}
            >
              Todos
            </button>
            {SECTOR_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  category === cat
                    ? 'bg-[#001840] text-white border-[#001840]'
                    : 'bg-white text-[#44464F] border-[#E1E2EC] hover:bg-[#F5F3F7]'
                }`}
              >
                {SECTOR_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <span className="hidden lg:inline font-mono text-xs text-[#44464F] tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'setor' : 'setores'}
          </span>
        </div>
      </section>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-[12px] bg-white border border-dashed border-[#C5C6D0] p-8 text-center space-y-1.5">
          <p className="text-sm font-semibold text-[#1B1B1F]">Nenhum setor encontrado</p>
          <p className="text-xs text-[#44464F]">
            Tente limpar a busca ou escolher outra categoria.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop 2x3 Editorial Grid */}
          <div className="hidden lg:grid lg:grid-cols-3 gap-4">
            {filtered.map((sector) => {
              const insight = computeSectorInsights(occurrences, sector.id);
              return (
                <button
                  key={sector.id}
                  type="button"
                  onClick={() => navigate(`/setores/${sector.id}`)}
                  className="text-left rounded-[14px] bg-white border border-[#E1E2EC] hover:border-[#001840]/50 p-5 flex flex-col justify-between gap-4 transition-colors cursor-pointer group"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="w-11 h-11 rounded-[10px] bg-[#F5F3F7] text-[#001840] flex items-center justify-center shrink-0 group-hover:bg-[#001840] group-hover:text-white transition-colors">
                        <DynamicIcon name={sector.icon} className="w-5 h-5" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#757780] group-hover:text-[#001840] transition-colors mt-1" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="font-display font-semibold text-[17px] text-[#1B1B1F]">
                        {sector.name}
                      </h2>
                      <p className="text-xs text-[#44464F] leading-relaxed line-clamp-2">
                        {sector.description}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#F5F3F7] flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[#44464F] font-medium">
                      <ClipboardList className="w-3.5 h-3.5 text-[#757780]" />
                      {insight.totalCount === 0
                        ? 'Sem registros'
                        : `${insight.totalCount} ocorrência${insight.totalCount > 1 ? 's' : ''}`}
                    </span>
                    {insight.pendingCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#78350F] font-semibold">
                        {insight.pendingCount} em aberto
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Mobile: Interactive Vertical Sector Wheel (when browsing) OR List (when searching) */}
          <div className="lg:hidden">
            {useMobileWheel ? (
              <section aria-label="Roleta de setores" className="space-y-4">
                <div
                  tabIndex={0}
                  role="listbox"
                  aria-label="Selecione um setor girando a roleta"
                  onWheel={handleWheelEvent}
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleTouchEnd}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      stepWheel(1);
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      stepWheel(-1);
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      const current = filtered[safeActiveIndex];
                      if (current) navigate(`/setores/${current.id}`);
                    }
                  }}
                  className="relative h-[360px] overflow-hidden select-none touch-pan-x focus:outline-none"
                >
                  {filtered.map((sector, idx) => {
                    const offset = wrappedOffset(idx, safeActiveIndex, filtered.length);
                    const abs = Math.abs(offset);
                    const isCenter = offset === 0;
                    const insight = computeSectorInsights(occurrences, sector.id);

                    let style: React.CSSProperties;
                    if (isCenter) {
                      style = {
                        transform: 'translateY(-50%) scale(1)',
                        opacity: 1,
                        filter: 'blur(0px)',
                        zIndex: 15,
                        pointerEvents: 'auto',
                      };
                    } else if (abs === 1) {
                      style = {
                        transform: `translateY(calc(-50% + ${offset * 108}px)) scale(0.92)`,
                        opacity: 1,
                        filter: 'blur(2px)',
                        zIndex: 10,
                        pointerEvents: 'auto',
                      };
                    } else {
                      style = {
                        transform: `translateY(calc(-50% + ${(offset > 0 ? 1 : -1) * 195}px)) scale(0.8)`,
                        opacity: 0,
                        filter: 'blur(4px)',
                        zIndex: 1,
                        pointerEvents: 'none',
                      };
                    }

                    return (
                      <button
                        key={sector.id}
                        type="button"
                        role="option"
                        aria-selected={isCenter}
                        style={style}
                        onClick={() => {
                          if (isCenter) {
                            navigate(`/setores/${sector.id}`);
                          } else {
                            setActiveIndex(idx);
                          }
                        }}
                        className={`wheel-card w-full text-left rounded-[14px] bg-white border p-5 space-y-3 cursor-pointer ${
                          isCenter
                            ? 'border-[#001840] shadow-sm'
                            : 'border-[#E1E2EC]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-11 h-11 rounded-[10px] flex items-center justify-center shrink-0 ${
                                isCenter
                                  ? 'bg-[#001840] text-white'
                                  : 'bg-[#F5F3F7] text-[#001840]'
                              }`}
                            >
                              <DynamicIcon name={sector.icon} className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <h2 className="font-display font-bold text-[17px] text-[#1B1B1F] truncate">
                                {sector.name}
                              </h2>
                              <p className="text-xs text-[#44464F] line-clamp-2 mt-0.5">
                                {sector.description}
                              </p>
                            </div>
                          </div>
                          <ChevronRight className="w-5 h-5 text-[#001840] shrink-0 mt-1" />
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F5F3F7] text-xs">
                          <span className="inline-flex items-center gap-1.5 text-[#44464F]">
                            <ClipboardList className="w-3.5 h-3.5" />
                            {insight.totalCount === 0
                              ? 'Sem registros'
                              : `${insight.totalCount} ocorrência${insight.totalCount > 1 ? 's' : ''}`}
                          </span>
                          {insight.pendingCount > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#78350F] font-semibold">
                              {insight.pendingCount} em aberto
                            </span>
                          ) : (
                            <span className="font-semibold text-[#001840]">Abrir setor →</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Wheel Controls */}
                <div className="flex items-center justify-between gap-3 px-1">
                  <button
                    type="button"
                    aria-label="Setor anterior"
                    onClick={() => stepWheel(-1)}
                    className="h-10 px-3.5 rounded-[10px] bg-white border border-[#E1E2EC] hover:bg-[#F5F3F7] text-[#1B1B1F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ChevronUp className="w-4 h-4" />
                    Anterior
                  </button>

                  <span className="font-mono text-xs font-medium text-[#44464F] tabular-nums">
                    {safeActiveIndex + 1} de {filtered.length} setores
                  </span>

                  <button
                    type="button"
                    aria-label="Próximo setor"
                    onClick={() => stepWheel(1)}
                    className="h-10 px-3.5 rounded-[10px] bg-white border border-[#E1E2EC] hover:bg-[#F5F3F7] text-[#1B1B1F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    Próximo
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </section>
            ) : (
              <div className="space-y-2.5">
                {filtered.map((sector) => {
                  const insight = computeSectorInsights(occurrences, sector.id);
                  return (
                    <button
                      key={sector.id}
                      type="button"
                      onClick={() => navigate(`/setores/${sector.id}`)}
                      className="w-full text-left rounded-[12px] bg-white border border-[#E1E2EC] hover:border-[#001840]/50 p-4 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-[10px] bg-[#F5F3F7] text-[#001840] flex items-center justify-center shrink-0">
                          <DynamicIcon name={sector.icon} className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h2 className="font-display font-semibold text-base text-[#1B1B1F] truncate">
                            {sector.name}
                          </h2>
                          <p className="text-xs text-[#44464F] line-clamp-1">
                            {sector.description}
                          </p>
                          <div className="flex items-center gap-2 mt-1 text-[11px] text-[#44464F]">
                            <span>
                              {insight.totalCount === 0
                                ? 'Sem registros'
                                : `${insight.totalCount} ocorrência${insight.totalCount > 1 ? 's' : ''}`}
                            </span>
                            {insight.pendingCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#78350F] font-semibold">
                                {insight.pendingCount} em aberto
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#757780] shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
