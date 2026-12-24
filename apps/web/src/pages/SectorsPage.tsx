import {
  SECTOR_CATEGORIES,
  SECTOR_CATEGORY_LABELS,
  type SectorCategory,
} from '@sos-igreja/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { ClipboardList, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DynamicIcon } from '../components/Icons';
import { useApp } from '../context/AppContext';
import { filterRecordsForActiveScope, db } from '../db/local-db';
import { computeSectorInsights } from '../db/repositories';

export function SectorsPage() {
  const navigate = useNavigate();
  const { profile } = useApp();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'todos' | SectorCategory>('todos');

  const sectors = useLiveQuery(() => db.sectors.orderBy('sortOrder').toArray(), [], []);
  const problems = useLiveQuery(() => db.problems.toArray(), [], []);
  const equipment = useLiveQuery(() => db.equipment.toArray(), [], []);
  const allOccurrences = useLiveQuery(() => db.occurrences.filter((o) => !o.deletedAt).toArray(), [], []);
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

  return (
    <div className="min-h-dvh bg-[#F7F9FC]">
      <header className="px-4 pt-6 pb-4 lg:px-8 bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto">
          <h1 className="text-xl lg:text-2xl font-bold text-[#0F172A]">Setores da igreja</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Escolha o setor com problema para ver as orientações
          </p>
        </div>
      </header>

      <div className="px-4 py-5 lg:px-8 space-y-5">
        {/* Search */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por microfone, câmera, projetor..."
            className="w-full h-12 pl-11 pr-4 rounded-2xl bg-white border border-slate-200 text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0A58CA]/30 focus:border-[#0A58CA]"
          />
        </div>

        {/* Category Filter Pills — matching prototype screen 7 */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCategory('todos')}
            className={`px-4 py-2 rounded-full text-sm font-semibold border transition cursor-pointer ${
              category === 'todos'
                ? 'bg-[#102A4C] text-white border-[#102A4C]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Todos
          </button>
          {SECTOR_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-4 py-2 rounded-full text-sm font-semibold border transition cursor-pointer ${
                category === cat
                  ? 'bg-[#102A4C] text-white border-[#102A4C]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {SECTOR_CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        <p className="text-xs font-medium text-slate-500">
          {filtered.length} {filtered.length === 1 ? 'setor encontrado' : 'setores encontrados'}
        </p>

        {/* Sectors List */}
        {filtered.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filtered.map((sector) => {
              const insights = computeSectorInsights(occurrences, sector.id);
              return (
                <button
                  key={sector.id}
                  type="button"
                  onClick={() => navigate(`/setores/${sector.id}`)}
                  className="rounded-2xl bg-white border border-slate-200 p-4 text-left hover:border-[#0A58CA]/50 hover:shadow-sm transition cursor-pointer flex items-start gap-4"
                >
                  <div className="w-14 h-14 rounded-2xl bg-[#EAF2FC] text-[#102A4C] flex items-center justify-center shrink-0">
                    <DynamicIcon name={sector.icon} className="w-6 h-6" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <h2 className="font-bold text-base text-[#0F172A]">{sector.name}</h2>
                    <p className="text-sm text-slate-500 leading-snug">{sector.description}</p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500 font-medium">
                        <ClipboardList className="w-3.5 h-3.5" />
                        {insights.totalCount}{' '}
                        {insights.totalCount === 1 ? 'ocorrência' : 'ocorrências'}
                      </span>
                      {insights.pendingCount > 0 && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#D98A00] text-white">
                          {insights.pendingCount}{' '}
                          {insights.pendingCount === 1 ? 'pendente' : 'pendentes'}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">Nenhum setor encontrado</p>
            <p className="text-xs text-slate-500 mt-1">
              Tente limpar a busca ou escolher outra categoria.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
