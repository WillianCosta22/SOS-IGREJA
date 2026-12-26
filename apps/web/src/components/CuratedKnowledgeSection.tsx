import type { CuratedKnowledgeCase } from '@sos-igreja/shared';
import { BookOpenCheck, CheckCircle2, ChevronDown, ExternalLink, Lightbulb, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

const SEVERITY_LABEL: Record<string, string> = {
 alta: 'Urgente no culto',
 media: 'Atenção',
 baixa: 'Pode aguardar',
};

export function CuratedKnowledgeCard({
 item,
 defaultOpen = false,
 compact = false,
}: {
 item: CuratedKnowledgeCase;
 defaultOpen?: boolean;
 compact?: boolean;
}) {
 const [open, setOpen] = useState(defaultOpen);
 const panelId = 'curated-' + item.slug;
 return (
    <div className="rounded-[10px] bg-white border border-[#E1E2EC] overflow-hidden">
      <button
 type="button"
 aria-expanded={open}
 aria-controls={panelId}
 onClick={() => setOpen((v) => !v)}
 className="w-full flex items-start justify-between gap-2 p-3 text-left cursor-pointer hover:bg-[#FAF8FD]"
      >
        <div className="min-w-0 space-y-1">
          <div className={`font-semibold text-[#001840] leading-snug ${compact ? 'text-xs' : 'text-sm'}`}>{item.title}</div>
          {!open && (
            <p className="text-xs text-[#44464F] leading-snug line-clamp-2">{item.problemSummary}</p>
          )}
        </div>
        <ChevronDown
 className={`w-4 h-4 text-[#757780] shrink-0 mt-0.5 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (
        <div id={panelId} className="px-3 pb-3 space-y-2.5 border-t border-[#F5F3F7] pt-2.5">
          <p className="text-xs text-[#44464F] leading-relaxed">{item.problemSummary}</p>
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#137333]">
              <CheckCircle2 className="w-3.5 h-3.5" />
 Solução confirmada
            </div>
            <ol className="list-decimal list-inside space-y-1 text-xs text-[#1B1B1F]">
              {item.steps.map((step, idx) => (
                <li key={idx} className="leading-snug">
                  {step}
                </li>
              ))}
            </ol>
          </div>
          {item.tips.length > 0 && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800">
                <Lightbulb className="w-3.5 h-3.5" />
 Dicas e prevenção
              </div>
              <ul className="list-disc list-inside space-y-0.5 text-xs text-amber-900">
                {item.tips.map((tip, idx) => (
                  <li key={idx} className="leading-snug">
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-[#757780]">{SEVERITY_LABEL[item.severity] ?? ''}</span>
            <a
 href={item.sourceUrl}
 target="_blank"
 rel="noopener noreferrer"
 className="inline-flex items-center gap-1 text-[11px] text-[#44464F] hover:text-[#001840] hover:underline max-w-full"
            >
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span className="truncate">Fonte: {item.sourceName}</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

export function CuratedKnowledgeSection({ cases }: { cases: CuratedKnowledgeCase[] }) {
 const [filter, setFilter] = useState('');
 const [expanded, setExpanded] = useState(false);

 const visible = useMemo(() => {
 const norm = (s: string) =>
 s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
 const tokens = norm(filter)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 2);
 const sorted = [...cases].sort((a, b) => a.sortOrder - b.sortOrder);
 if (tokens.length === 0) return sorted;
 return sorted.filter((c) => {
 const hay = norm([c.title, c.problemSummary, c.keywords, ...c.equipmentKeywords, ...c.steps, ...c.tips].join(' '));
 return tokens.every((t) => hay.includes(t));
    });
  }, [cases, filter]);

 if (cases.length === 0) return null;

 const filtering = filter.trim().length > 0;
 const shown = expanded || filtering ? visible : visible.slice(0, 4);

 return (
    <section className="rounded-[14px] bg-white border border-[#E1E2EC] p-5 space-y-3" aria-labelledby="curated-knowledge-title">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-[10px] bg-[#F5F3F7] text-[#001840] flex items-center justify-center shrink-0">
            <BookOpenCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 id="curated-knowledge-title" className="text-base font-bold text-[#1B1B1F] leading-tight">
 Dicas e soluções confirmadas da comunidade
            </h2>
            <p className="text-xs text-[#44464F] leading-snug pt-0.5">
 Problemas reais relatados por equipes técnicas, todos com solução confirmada. Disponível offline.
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-[#F5F3F7] text-[#001840] text-[11px] font-bold px-2.5 py-1">
          {cases.length} {cases.length === 1 ? 'solução' : 'soluções'}
        </span>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-[#757780] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
 type="search"
 value={filter}
 onChange={(e) => setFilter(e.target.value)}
 placeholder="Filtrar soluções deste setor"
 aria-label="Filtrar soluções confirmadas deste setor"
 className="w-full h-10 pl-9 pr-3 rounded-[10px] bg-[#FAF8FD] border border-[#E1E2EC] text-sm focus:outline-none focus:ring-2 focus:ring-[#001840]/30"
        />
      </div>

      {shown.length === 0 ? (
        <p className="text-xs text-[#44464F] text-center py-2">Nenhuma solução encontrada para esse filtro.</p>
      ) : (
        <div className="space-y-2">
          {shown.map((item) => (
            <CuratedKnowledgeCard key={item.id} item={item} />
          ))}
        </div>
      )}

      {!filtering && visible.length > 4 && (
        <button
 type="button"
 onClick={() => setExpanded((v) => !v)}
 className="w-full h-10 rounded-[10px] bg-white border border-[#E1E2EC] hover:bg-[#FAF8FD] text-[#001840] text-xs font-semibold cursor-pointer"
        >
          {expanded ? 'Mostrar menos' : `Ver todas as ${visible.length} soluções`}
        </button>
      )}
    </section>
  );
}
