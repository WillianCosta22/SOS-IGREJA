import {
  OCCURRENCE_STATUSES,
  OCCURRENCE_STATUS_LABELS,
  occurrenceDisplayTitle,
  occurrenceEquipmentName,
  type OccurrenceStatus,
} from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowUpDown, ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { OccurrenceStatusBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { activeChurchScope, db } from '../db/local-db';
import { formatRelativeTime } from '../utils/format';

export function HistoryPage() {
  const navigate = useNavigate();
  const { profile } = useApp();
  const churchScope = activeChurchScope(profile);
  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState('todos');
  const [statusFilter, setStatusFilter] = useState<'todos' | OccurrenceStatus>('todos');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  const sectors = useLiveQuery(() => db.sectors.orderBy('sortOrder').toArray(), [], []);
  const problems = useLiveQuery(() => db.problems.toArray(), [], []);
  const occurrences = useLiveQuery(
    async () =>
      churchScope
        ? (await db.occurrences.where('churchId').equals(churchScope).toArray()).filter(
            (o) => !o.deletedAt,
          )
        : [],
    [churchScope],
    [],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = occurrences.filter((occ) => {
      if (sectorFilter !== 'todos' && occ.sectorId !== sectorFilter) return false;
      if (statusFilter !== 'todos' && occ.status !== statusFilter) return false;
      if (!term) return true;
      const probTitle = problems.find((p) => p.id === occ.problemId)?.title ?? '';
      return (
        probTitle.toLowerCase().includes(term) ||
        (occ.customProblemTitle ?? '').toLowerCase().includes(term) ||
        (occ.equipmentLabel ?? '').toLowerCase().includes(term) ||
        (occ.equipmentName ?? '').toLowerCase().includes(term) ||
        occ.description.toLowerCase().includes(term)
      );
    });
    return list.sort((a, b) =>
      sortOrder === 'desc'
        ? b.occurredAt.localeCompare(a.occurredAt)
        : a.occurredAt.localeCompare(b.occurredAt),
    );
  }, [occurrences, problems, search, sectorFilter, statusFilter, sortOrder]);

  return (
    <div className="px-5 pt-6 pb-4 lg:px-10 lg:pt-9 space-y-6">
      {/* Header */}
      <header className="space-y-1">
        <h1 className="font-display text-[26px] lg:text-[32px] font-bold text-[#1B1B1F] tracking-[-0.02em]">
          Histórico de ocorrências
        </h1>
        <p className="text-sm text-[#44464F] font-mono tabular-nums">
          {occurrences.length}{' '}
          {occurrences.length === 1 ? 'registro neste dispositivo' : 'registros neste dispositivo'}
        </p>
      </header>

      {/* Filters Panel */}
      <section className="rounded-[12px] bg-white border border-[#E1E2EC] p-4 lg:p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="relative lg:col-span-7">
            <Search className="w-4 h-4 text-[#757780] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por problema, equipamento ou relato..."
              aria-label="Buscar ocorrências"
              className="w-full h-11 pl-10 pr-4 rounded-[10px] bg-[#FAF8FD] border border-[#E1E2EC] text-sm text-[#1B1B1F] placeholder:text-[#757780] focus:outline-none focus:ring-2 focus:ring-[#001840]/15 focus:border-[#001840] focus:bg-white"
            />
          </div>

          <div className="lg:col-span-5">
            <label htmlFor="sectorFilter" className="sr-only">
              Filtrar por setor
            </label>
            <select
              id="sectorFilter"
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              className="w-full h-11 px-3.5 rounded-[10px] bg-[#FAF8FD] border border-[#E1E2EC] text-sm text-[#1B1B1F] focus:outline-none focus:ring-2 focus:ring-[#001840]/15 focus:border-[#001840] focus:bg-white"
            >
              <option value="todos">Todos os setores</option>
              {sectors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status chips */}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por status">
          <button
            type="button"
            onClick={() => setStatusFilter('todos')}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
              statusFilter === 'todos'
                ? 'bg-[#001840] text-white border-[#001840]'
                : 'bg-white text-[#44464F] border-[#E1E2EC] hover:bg-[#F5F3F7]'
            }`}
          >
            Todos
          </button>
          {OCCURRENCE_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#001840] text-white border-[#001840]'
                  : 'bg-white text-[#44464F] border-[#E1E2EC] hover:bg-[#F5F3F7]'
              }`}
            >
              {OCCURRENCE_STATUS_LABELS[st]}
            </button>
          ))}
        </div>

        {/* Sort & Result count */}
        <div className="pt-3 border-t border-[#F5F3F7] flex items-center justify-between gap-2">
          <span className="font-mono text-xs text-[#44464F] tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'resultado' : 'resultados'}
          </span>
          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-[#F5F3F7] hover:bg-[#EFEDF2] text-xs font-semibold text-[#1B1B1F] transition-colors cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-[#001840]" />
            {sortOrder === 'desc' ? 'Mais recentes primeiro' : 'Mais antigas primeiro'}
          </button>
        </div>
      </section>

      {/* Occurrence Cards */}
      {filtered.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {filtered.map((occ) => {
            const sector = sectors.find((s) => s.id === occ.sectorId);
            const problem = problems.find((p) => p.id === occ.problemId);
            const title = occurrenceDisplayTitle(occ, problem?.title);
            const equipmentName = occurrenceEquipmentName(occ);
            return (
              <button
                key={occ.id}
                type="button"
                onClick={() => navigate(`/ocorrencias/${occ.id}`)}
                className="w-full text-left rounded-[12px] bg-white border border-[#E1E2EC] hover:border-[#001840]/50 p-4 flex items-start justify-between gap-3 transition-colors cursor-pointer"
              >
                <div className="space-y-2.5 min-w-0">
                  <div>
                    <h2 className="font-display font-semibold text-[16px] text-[#1B1B1F] truncate">
                      {title}
                    </h2>
                    <p className="text-xs text-[#44464F] mt-0.5">
                      {sector?.name ?? 'Setor'} • {formatRelativeTime(occ.occurredAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <OccurrenceStatusBadge status={occ.status} />
                    {equipmentName && (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#F5F3F7] text-[#44464F]">
                        {equipmentName}
                      </span>
                    )}
                  </div>
                  {(occ.resolutionSummary || occ.description) && (
                    <p className="text-xs sm:text-sm text-[#44464F] line-clamp-2 leading-relaxed">
                      {occ.resolutionSummary || occ.description}
                    </p>
                  )}
                </div>
                <ChevronRight className="w-4 h-4 text-[#757780] shrink-0 mt-1" />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="rounded-[12px] bg-white border border-dashed border-[#C5C6D0] p-8 text-center space-y-1.5">
          <p className="text-sm font-semibold text-[#1B1B1F]">Nenhuma ocorrência encontrada</p>
          <p className="text-xs text-[#44464F]">
            {occurrences.length === 0
              ? 'Registre uma ocorrência ou conclua um diagnóstico para preencher seu histórico.'
              : 'Ajuste os filtros ou a pesquisa para visualizar outros registros.'}
          </p>
        </div>
      )}
    </div>
  );
}
