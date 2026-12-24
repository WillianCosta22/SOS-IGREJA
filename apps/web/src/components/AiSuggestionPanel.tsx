import type { AiSuggestionResponse } from '@sos-igreja/shared';
import { AlertTriangle, ChevronRight, History, Loader2, Sparkles, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { ApiError, requestAiSuggestion } from '../services/api';

interface AiSuggestionPanelProps {
  sectorId: string;
  title: string;
  description: string;
  equipmentName?: string | null;
}

/** Assistente IA — sugestão imediata de solução dentro do formulário de nova ocorrência. */
export function AiSuggestionPanel({ sectorId, title, description, equipmentName }: AiSuggestionPanelProps) {
  const { profile, isOnline } = useApp();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AiSuggestionResponse | null>(null);

  const churchId = profile.activeChurchId;
  const textLength = (description.trim() + ' ' + title.trim()).trim().length;
  const canSuggest = Boolean(churchId) && isOnline && textLength >= 5 && !loading;

  async function handleSuggest() {
    if (!churchId) return;
    setError('');
    setLoading(true);
    try {
      const res = await requestAiSuggestion({
        churchId,
        sectorId: sectorId || null,
        title: title.trim() || null,
        description: description.trim(),
        equipmentName: equipmentName?.trim() || null,
      });
      setResult(res);
    } catch (err) {
      setResult(null);
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível consultar o assistente de IA agora.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-2xl bg-white border border-[#C7DCF7] p-4 space-y-3">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-[#EAF2FC] flex items-center justify-center shrink-0">
          <Sparkles className="w-5 h-5 text-[#0A58CA]" />
        </div>
        <div className="space-y-0.5">
          <h2 className="text-sm font-bold text-[#102A4C]">Assistente IA — Sugestão imediata</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Descreva o problema e receba passos práticos, baseados no histórico da sua igreja e na
            experiência anônima de outras igrejas.
          </p>
        </div>
      </div>

      {!isOnline ? (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 flex items-start gap-2">
          <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Você está offline. As sugestões da IA precisam de internet, mas você pode continuar
            registrando a ocorrência normalmente.
          </span>
        </div>
      ) : !churchId ? (
        <p className="text-xs text-slate-500">
          Entre em uma igreja para usar o assistente de IA.
        </p>
      ) : null}

      <button
        type="button"
        onClick={() => void handleSuggest()}
        disabled={!canSuggest}
        className="w-full h-11 rounded-xl bg-[#0A58CA] hover:bg-[#084298] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        {loading ? 'Consultando a IA...' : result ? 'Sugerir novamente' : 'Sugerir solução com IA'}
      </button>
      {isOnline && churchId && textLength < 5 && (
        <p className="text-xs text-slate-500 text-center">
          Escreva uma breve descrição do problema (ou escolha o problema) para liberar a sugestão.
        </p>
      )}

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</div>
      )}

      {result && (
        <div className="space-y-3 pt-1" aria-live="polite">
          {!result.aiAvailable && result.fallbackReason && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
              {result.fallbackReason}
            </div>
          )}

          <div className="rounded-xl bg-[#F4F7FB] p-3 space-y-1">
            <div className="text-xs font-bold text-slate-700">
              {result.aiAvailable ? 'Causa provável' : 'Resumo'}
            </div>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{result.summary}</p>
          </div>

          {result.immediateSteps.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700">
                {result.aiAvailable ? 'O que tentar agora' : 'Soluções registradas anteriormente'}
              </div>
              <ol className="space-y-2">
                {result.immediateSteps.map((step, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 rounded-xl bg-white border border-slate-200 p-3"
                  >
                    <span className="w-6 h-6 rounded-full bg-[#102A4C] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {result.caution && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{result.caution}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EAF2FC] text-[#102A4C] text-xs font-semibold">
              <History className="w-3.5 h-3.5" />
              Baseado no histórico da sua igreja ({result.basedOnOwnChurchCount})
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
              Experiência anônima de outras igrejas ({result.basedOnCommunityCount})
            </span>
          </div>

          {result.relatedOwnOccurrences.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700">Ocorrências parecidas da sua igreja</div>
              {result.relatedOwnOccurrences.map((occ) => (
                <Link
                  key={occ.id}
                  to={'/ocorrencias/' + occ.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-white border border-slate-200 p-3 hover:border-[#0A58CA]/40 transition"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0F172A] truncate">{occ.title}</div>
                    <div className="text-xs text-slate-500 line-clamp-2">
                      {occ.resolutionSummary?.trim() || occ.description || 'Sem descrição'}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </Link>
              ))}
            </div>
          )}

          {result.aiAvailable && (
            <p className="text-[11px] text-slate-400">
              Sugestão gerada por IA. Confira sempre as condições reais do equipamento antes de agir.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
