import {
  occurrenceDisplayTitle,
  occurrenceEquipmentName,
  OCCURRENCE_STATUSES,
  OCCURRENCE_STATUS_LABELS,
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
  // Somente ocorrências da igreja ativa do usuário; sem igreja aprovada => vazio.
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
    <div className="min-h-dvh bg-[#F7F9FC]">
      <header className="px-4 pt-6 pb-4 lg:px-8 bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto">
          <h1 className="text-xl lg:text-2xl font-bold text-[#0F172A]">Histórico de ocorrências</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {occurrences.length}{' '}
            {occurrences.length === 1 ? 'registro neste dispositivo' : 'registros neste dispositivo'}
          </p>
        </div>
      </header>

      <div className="px-4 py-5 lg:px-8 space-y-4">
        {/* Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por problema ou equipamento..."
            className="w-full h-12 pl-11 pr-4 rounded-2xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
          />
        </div>

        {/* Sector select */}
        <div className="space-y-1.5">
          <label htmlFor="sectorFilter" className="block text-sm font-bold text-[#0F172A]">
            Filtrar por setor
          </label>
          <select
            id="sectorFilter"
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="w-full h-12 px-4 rounded-2xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30"
          >
            <option value="todos">Todos os setores</option>
            {sectors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {/* Status pills — matching prototype screen 9 */}
        <div className="space-y-2">
          <div className="text-xs font-bold tracking-wide text-slate-500 uppercase">
            Filtrar por status
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter('todos')}
              className={`px-4 py-1.5 rounded-full text-sm font-semibold border transition cursor-pointer ${
                statusFilter === 'todos'
                  ? 'bg-[#102A4C] text-white border-[#102A4C]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Todos
            </button>
            {OCCURRENCE_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-4 py-1.5 rounded-full text-sm font-semibold border transition cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#102A4C] text-white border-[#102A4C]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {OCCURRENCE_STATUS_LABELS[st]}
              </button>
            ))}
          </div>
        </div>

        {/* Count & Sort */}
        <div className="flex items-center justify-between pt-1">
          <span className="text-xs text-slate-500 font-medium">
            {filtered.length} {filtered.length === 1 ? 'ocorrência' : 'ocorrências'}
          </span>
          <button
            type="button"
            onClick={() => setSortOrder((o) => (o === 'desc' ? 'asc' : 'desc'))}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#0F172A] hover:bg-slate-50 cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            {sortOrder === 'desc' ? 'Mais recentes primeiro' : 'Mais antigas primeiro'}
          </button>
        </div>

        {/* Occurrence cards */}
        {filtered.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filtered.map((occ) => {
              const sector = sectors.find((s) => s.id === occ.sectorId);
              const prob = problems.find((p) => p.id === occ.problemId);
              const title = occurrenceDisplayTitle(occ, prob?.title);
              const equipmentName = occurrenceEquipmentName(occ);
              return (
                <button
                  key={occ.id}
                  type="button"
                  onClick={() => navigate(`/ocorrencias/${occ.id}`)}
                  className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-[#0A58CA]/40 hover:shadow-xs transition cursor-pointer flex items-start justify-between gap-3"
                >
                  <div className="space-y-2 min-w-0">
                    <div>
                      <h2 className="font-bold text-base text-[#0F172A] truncate">{title}</h2>
                      <p className="text-xs text-slate-500">
                        {sector?.name ?? 'Setor'} • {formatRelativeTime(occ.occurredAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <OccurrenceStatusBadge status={occ.status} />
                      {equipmentName && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-[#EAF2FC] text-[#0A58CA]">
                          {equipmentName}
                        </span>
                      )}
                    </div>
                    {(occ.resolutionSummary || occ.description) && (
                      <p className="text-sm text-slate-600 line-clamp-2 leading-snug">
                        {occ.resolutionSummary || occ.description}
                      </p>
                    )}
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-400 shrink-0 mt-1" />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700">Nenhuma ocorrência encontrada</p>
            <p className="text-xs text-slate-500">
              {occurrences.length === 0
                ? 'Registre uma ocorrência ou conclua um diagnóstico para preencher seu histórico.'
                : 'Ajuste os filtros ou a pesquisa para visualizar outros registros.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
