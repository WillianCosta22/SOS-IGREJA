import { Eye, EyeOff, Loader2, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { db, type LocalOccurrence } from '../db/local-db';
import { ApiError, rewriteOccurrenceWithAi } from '../services/api';

/**
 * Textos da ocorrência com versão aprimorada por IA.
 * A versão aprimorada aparece por padrão; o botão "Ver texto original" no rodapé
 * sempre permite ler exatamente o que o usuário escreveu.
 */
export function AiOccurrenceTexts({ occ }: { occ: LocalOccurrence }) {
  const { isOnline, profile } = useApp();
  const [showOriginal, setShowOriginal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const autoAttemptedRef = useRef<Set<string>>(new Set());

  const rewrittenDescription = occ.aiRewrittenDescription?.trim() || '';
  const rewrittenSolution = occ.aiRewrittenSolution?.trim() || '';
  const hasRewrite = Boolean(rewrittenDescription || rewrittenSolution);
  const hasOriginalText = Boolean(occ.description?.trim() || occ.resolutionSummary?.trim());
  const showingImproved = hasRewrite && !showOriginal;
  const canUseAi = isOnline && Boolean(profile.activeChurchId) && occ.churchId === profile.activeChurchId;
  const hasEnoughTextForAuto =
    (occ.description?.trim().length ?? 0) >= 8 || (occ.resolutionSummary?.trim().length ?? 0) >= 8;

  // Reescrita automática por padrão ao abrir uma ocorrência sincronizada que ainda não tem versão de IA.
  useEffect(() => {
    if (!canUseAi || hasRewrite || !hasEnoughTextForAuto || occ.syncStatus !== 'synced') return;
    const attemptKey = `${occ.id}:${occ.version}`;
    if (autoAttemptedRef.current.has(attemptKey)) return;
    autoAttemptedRef.current.add(attemptKey);

    let cancelled = false;
    setLoading(true);
    rewriteOccurrenceWithAi(occ.id)
      .then(async (res) => {
        if (cancelled) return;
        const o = res.occurrence;
        await db.occurrences.update(occ.id, {
          aiRewrittenDescription: o.aiRewrittenDescription ?? null,
          aiRewrittenSolution: o.aiRewrittenSolution ?? null,
          aiRewrittenAt: o.aiRewrittenAt ?? null,
          aiModel: o.aiModel ?? null,
        });
      })
      .catch(() => {
        // Falha silenciosa na tentativa automática: o texto original segue visível normalmente.
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [canUseAi, hasRewrite, hasEnoughTextForAuto, occ.id, occ.version, occ.syncStatus]);

  async function handleRewrite() {
    setError('');
    if (occ.syncStatus !== 'synced') {
      setError('Esta ocorrência ainda não foi sincronizada. Sincronize e tente novamente.');
      return;
    }
    setLoading(true);
    try {
      const res = await rewriteOccurrenceWithAi(occ.id);
      const o = res.occurrence;
      await db.occurrences.update(occ.id, {
        aiRewrittenDescription: o.aiRewrittenDescription ?? null,
        aiRewrittenSolution: o.aiRewrittenSolution ?? null,
        aiRewrittenAt: o.aiRewrittenAt ?? null,
        aiModel: o.aiModel ?? null,
      });
      setShowOriginal(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setError('Esta ocorrência ainda não chegou ao servidor. Sincronize e tente novamente.');
      } else {
        setError(err instanceof ApiError ? err.message : 'Não foi possível melhorar o texto com IA agora.');
      }
    } finally {
      setLoading(false);
    }
  }

  if (!hasOriginalText && !hasRewrite) return null;

  const descriptionToShow = showingImproved && rewrittenDescription ? rewrittenDescription : occ.description;
  const solutionToShow =
    showingImproved && rewrittenSolution ? rewrittenSolution : occ.resolutionSummary ?? '';

  return (
    <>
      {(occ.description || rewrittenDescription) && (
        <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0F172A]">Descrição</h2>
            {showingImproved && rewrittenDescription && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EAF2FC] text-[#0A58CA] text-[11px] font-semibold">
                <Sparkles className="w-3 h-3" />
                Texto aprimorado por IA
              </span>
            )}
            {hasRewrite && showOriginal && (
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                Texto original
              </span>
            )}
          </div>
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
            {descriptionToShow || 'Sem descrição'}
          </p>
          {!occ.resolutionSummary && !rewrittenSolution && (
            <AiTextFooter
              hasRewrite={hasRewrite}
              showOriginal={showOriginal}
              onToggle={() => setShowOriginal((v) => !v)}
              canUseAi={canUseAi}
              loading={loading}
              onRewrite={() => void handleRewrite()}
              isOnline={isOnline}
              error={error}
            />
          )}
        </section>
      )}

      {(occ.resolutionSummary || rewrittenSolution) && (
        <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0F172A]">Resultado registrado</h2>
            {showingImproved && rewrittenSolution && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EAF2FC] text-[#0A58CA] text-[11px] font-semibold">
                <Sparkles className="w-3 h-3" />
                Texto aprimorado por IA
              </span>
            )}
            {hasRewrite && showOriginal && (
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                Texto original
              </span>
            )}
          </div>
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
            {solutionToShow || 'Sem solução registrada'}
          </p>
          <AiTextFooter
            hasRewrite={hasRewrite}
            showOriginal={showOriginal}
            onToggle={() => setShowOriginal((v) => !v)}
            canUseAi={canUseAi}
            loading={loading}
            onRewrite={() => void handleRewrite()}
            isOnline={isOnline}
            error={error}
          />
        </section>
      )}
    </>
  );
}

function AiTextFooter(props: {
  hasRewrite: boolean;
  showOriginal: boolean;
  onToggle: () => void;
  canUseAi: boolean;
  loading: boolean;
  onRewrite: () => void;
  isOnline: boolean;
  error: string;
}) {
  const { hasRewrite, showOriginal, onToggle, canUseAi, loading, onRewrite, isOnline, error } = props;
  return (
    <div className="pt-2 border-t border-slate-100 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {hasRewrite && (
          <button
            type="button"
            onClick={onToggle}
            className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#102A4C] cursor-pointer"
          >
            {showOriginal ? <Sparkles className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showOriginal ? 'Ver versão aprimorada' : 'Ver texto original'}
          </button>
        )}
        {canUseAi ? (
          <button
            type="button"
            onClick={onRewrite}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg bg-[#EAF2FC] hover:bg-[#dbe9fb] disabled:opacity-60 text-xs font-semibold text-[#0A58CA] cursor-pointer"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {loading ? 'Melhorando texto...' : hasRewrite ? 'Gerar nova versão com IA' : 'Melhorar texto com IA'}
          </button>
        ) : !hasRewrite && !isOnline ? (
          <span className="text-xs text-slate-500">Conecte-se à internet para melhorar o texto com IA.</span>
        ) : null}
      </div>
      {hasRewrite && showOriginal && (
        <p className="text-[11px] text-slate-400 flex items-center gap-1">
          <EyeOff className="w-3 h-3" />
          Exibindo exatamente o texto escrito por quem registrou a ocorrência.
        </p>
      )}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
