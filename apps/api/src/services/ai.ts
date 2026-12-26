/**
 * Serviço de IA do SOS Igreja — Google Gemini (plano gratuito) via REST.
 * A chave é enviada somente no cabeçalho x-goog-api-key (nunca na URL).
 */

export type AiFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface AiServiceOptions {
  apiKey: string;
  model?: string;
  fetchImpl?: AiFetch;
  timeoutMs?: number;
}

export type AiFailureReason =
  | 'not_configured'
  | 'rate_limited'
  | 'timeout'
  | 'model_unavailable'
  | 'invalid_response'
  | 'error';

export class AiServiceError extends Error {
  constructor(
    public readonly reason: AiFailureReason,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'AiServiceError';
  }
}

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
/** Modelos usados quando o modelo configurado não está mais disponível (404). */
export const GEMINI_FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'];

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

let fetchOverride: AiFetch | null = null;

/** Permite injetar um fetch falso nos testes automatizados (sem acesso à internet). */
export function setAiFetchForTests(fn: AiFetch | null): void {
  fetchOverride = fn;
}

export function isAiFetchOverrideSet(): boolean {
  return fetchOverride !== null;
}

export interface HistoryCase {
  sectorName: string | null;
  title: string;
  description: string;
  solution: string | null;
}

/** Caso da base de conhecimento curada (problema real com solução confirmada). */
export interface CuratedPromptCase {
  sectorSlug: string;
  title: string;
  problemSummary: string;
  steps: string[];
  tips: string[];
  sourceName: string;
}

function formatCuratedCases(cases: CuratedPromptCase[] | undefined): string[] {
  if (!cases || cases.length === 0) return [];
  return [
    '',
    'BASE DE CONHECIMENTO CURADA (problemas reais relatados por outras equipes técnicas, com solução confirmada):',
    ...cases.map((c, i) => {
      const steps = c.steps.slice(0, 5).map((st, j) => `     ${j + 1}) ${st}`).join('\n');
      const tip = c.tips.length > 0 ? `\n     Dica: ${c.tips[0]}` : '';
      return `${i + 1}. [Setor: ${c.sectorSlug}] ${c.title}\n   Sintomas: ${c.problemSummary}\n   Solução confirmada:\n${steps}${tip}\n   Fonte: ${c.sourceName}`;
    }),
  ];
}

export interface TroubleshootingSuggestion {
  summary: string;
  immediateSteps: string[];
  caution: string | null;
}


export interface CatalogProblemCandidate {
  problemId: string;
  procedureId: string | null;
  title: string;
  description: string;
  sectorId: string;
  sectorName: string;
}

export interface AiMatchedProblemItem {
  problemId: string;
  reason: string;
  confidence: 'alta' | 'media' | 'baixa';
}

export interface AiProblemMatchResult {
  matchedProblems: AiMatchedProblemItem[];
  summary: string;
  immediateSteps: string[];
  caution: string | null;
}

export interface OccurrenceRewrite {
  rewrittenDescription: string;
  rewrittenSolution: string | null;
}

function extractJson(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^\`\`\`(?:json)?\s*/i, '')
    .replace(/\`\`\`\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new AiServiceError('invalid_response', 'A IA retornou uma resposta em formato inesperado.');
  }
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export class GeminiAiService {
  readonly apiKey: string;
  readonly model: string;
  private readonly fetchImpl?: AiFetch;
  private readonly timeoutMs: number;
  /** Modelo que funcionou por último (evita repetir chamadas 404 a cada requisição). */
  private workingModel: string | null = null;

  constructor(options: AiServiceOptions) {
    this.apiKey = (options.apiKey ?? '').trim();
    this.model = (options.model ?? '').trim() || DEFAULT_GEMINI_MODEL;
    this.fetchImpl = options.fetchImpl;
    this.timeoutMs = options.timeoutMs ?? 20000;
  }

  get enabled(): boolean {
    return this.apiKey.length > 0;
  }

  get currentModel(): string {
    return this.workingModel ?? this.model;
  }

  private async callModel(model: string, systemPrompt: string, userPrompt: string): Promise<unknown> {
    const doFetch: AiFetch = this.fetchImpl ?? fetchOverride ?? ((u, i) => fetch(u, i));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await doFetch(`${GEMINI_BASE}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.3,
            maxOutputTokens: 2048,
          },
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new AiServiceError('timeout', 'A IA demorou demais para responder.');
      }
      throw new AiServiceError('error', 'Não foi possível conectar ao serviço de IA.');
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      if (res.status === 404) {
        throw new AiServiceError('model_unavailable', `Modelo ${model} indisponível.`, 404);
      }
      if (res.status === 429) {
        throw new AiServiceError('rate_limited', 'Limite de uso gratuito da IA atingido no momento.', 429);
      }
      throw new AiServiceError('error', `O serviço de IA respondeu com erro (${res.status}).`, res.status);
    }

    let data: {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    try {
      data = (await res.json()) as typeof data;
    } catch {
      throw new AiServiceError('invalid_response', 'A IA retornou uma resposta inválida.');
    }
    const text = (data.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('')
      .trim();
    if (!text) {
      throw new AiServiceError('invalid_response', 'A IA não retornou conteúdo.');
    }
    return extractJson(text);
  }

  private async generateJson(systemPrompt: string, userPrompt: string): Promise<{ data: unknown; model: string }> {
    if (!this.enabled) {
      throw new AiServiceError('not_configured', 'A integração com a IA ainda não está configurada no servidor.');
    }
    const chain = [this.workingModel ?? this.model, ...GEMINI_FALLBACK_MODELS].filter(
      (m, i, arr) => m && arr.indexOf(m) === i,
    );
    let lastErr: unknown;
    for (const model of chain) {
      try {
        const data = await this.callModel(model, systemPrompt, userPrompt);
        this.workingModel = model;
        return { data, model };
      } catch (err) {
        lastErr = err;
        if (err instanceof AiServiceError && err.reason === 'model_unavailable') {
          if (this.workingModel === model) this.workingModel = null;
          continue;
        }
        throw err;
      }
    }
    throw lastErr instanceof Error
      ? lastErr
      : new AiServiceError('model_unavailable', 'Nenhum modelo de IA disponível.');
  }

  async generateTroubleshootingSuggestion(input: {
    sectorName: string | null;
    title: string;
    description: string;
    equipmentName?: string | null;
    ownChurchHistory: HistoryCase[];
    anonymizedCommunityHistory: HistoryCase[];
    curatedKnowledge?: CuratedPromptCase[];
  }): Promise<TroubleshootingSuggestion & { model: string }> {
    const systemPrompt = [
      'Você é o assistente técnico do SOS Igreja, que ajuda voluntários de equipes técnicas de igrejas (Som, Transmissão, Projeção, Fotografia, Iluminação, Redes) a resolver problemas durante cultos e eventos.',
      'Responda SEMPRE em português do Brasil, com linguagem simples, prática e respeitosa.',
      'Priorize soluções que funcionaram no histórico da própria igreja e, quando relevante, nos casos anônimos de outras igrejas.',
      'Use também a base de conhecimento curada (soluções confirmadas) quando ela trouxer casos parecidos, adaptando os passos ao equipamento informado.',
      'Sugira passos imediatos, seguros e ordenados, que um voluntário possa tentar agora mesmo.',
      'Quando o equipamento / dispositivo for informado, dê passos específicos para ESSE equipamento (conexões, alimentação, volume local, canal da mesa etc.) e não para outro dispositivo.',
      'Nunca invente nomes de igrejas, nomes de pessoas, e-mails ou outros dados pessoais.',
      'Não sugira abrir equipamentos energizados nem mexer na rede elétrica; se houver risco, inclua um alerta em "caution".',
      'Responda SOMENTE com um objeto JSON no formato:',
      '{"summary": "diagnóstico curto das causas prováveis", "immediateSteps": ["passo 1", "passo 2"], "caution": "alerta opcional ou null"}',
      '"immediateSteps" deve ter de 3 a 6 passos.',
    ].join('\n');

    const fmt = (c: HistoryCase, i: number) =>
      `${i + 1}. [Setor: ${c.sectorName ?? 'não informado'}] Problema: ${c.title}\n   Relato: ${c.description || '(sem descrição)'}\n   Solução registrada: ${c.solution || '(sem solução registrada)'}`;

    const userPrompt = [
      'PROBLEMA ATUAL:',
      `Setor: ${input.sectorName ?? 'não informado'}`,
      `Problema: ${input.title || '(não informado)'}`,
      `Equipamento / dispositivo: ${input.equipmentName?.trim() || '(não informado)'}`,
      `Descrição: ${input.description || '(não informada)'}`,
      '',
      'HISTÓRICO DA PRÓPRIA IGREJA (casos anteriores semelhantes):',
      input.ownChurchHistory.length > 0 ? input.ownChurchHistory.map(fmt).join('\n') : '(nenhum caso semelhante encontrado)',
      '',
      'CASOS ANÔNIMOS DE OUTRAS IGREJAS DA PLATAFORMA:',
      input.anonymizedCommunityHistory.length > 0
        ? input.anonymizedCommunityHistory.map(fmt).join('\n')
        : '(nenhum caso semelhante encontrado)',
      ...formatCuratedCases(input.curatedKnowledge),
    ].join('\n');

    const { data, model } = await this.generateJson(systemPrompt, userPrompt);
    const obj = (data ?? {}) as Record<string, unknown>;
    const summary = asString(obj.summary);
    const steps = Array.isArray(obj.immediateSteps)
      ? obj.immediateSteps.map(asString).filter(Boolean).slice(0, 6)
      : [];
    if (!summary && steps.length === 0) {
      throw new AiServiceError('invalid_response', 'A IA retornou uma sugestão vazia.');
    }
    const caution = asString(obj.caution);
    return {
      summary: summary || 'Veja os passos sugeridos abaixo.',
      immediateSteps: steps,
      caution: caution && caution.toLowerCase() !== 'null' ? caution : null,
      model,
    };
  }

  async rewriteOccurrenceText(input: {
    sectorName: string | null;
    title: string;
    description: string;
    solution: string | null;
    equipmentName?: string | null;
  }): Promise<OccurrenceRewrite & { model: string }> {
    const systemPrompt = [
      'Você revisa registros técnicos de ocorrências escritos por voluntários de igrejas para que outros voluntários entendam e reutilizem rapidamente.',
      'Reescreva em português do Brasil, de forma mais clara, organizada e informativa.',
      'Preserve 100% dos detalhes factuais do texto original.',
      'NÃO invente modelos de equipamentos, causas, ações ou resultados que o usuário não mencionou.',
      'Se houver uma solução, organize-a em passos quando fizer sentido.',
      'Responda SOMENTE com um objeto JSON no formato:',
      '{"rewrittenDescription": "versão clara da descrição do problema", "rewrittenSolution": "versão clara da solução, ou null se não houver solução"}',
    ].join('\n');

    const hasSolution = Boolean(input.solution && input.solution.trim());
    const userPrompt = [
      `Setor: ${input.sectorName ?? 'não informado'}`,
      `Problema: ${input.title || '(não informado)'}`,
      `Equipamento / dispositivo: ${input.equipmentName?.trim() || '(não informado)'}`,
      `Descrição original: ${input.description || '(sem descrição)'}`,
      `Solução original: ${hasSolution ? input.solution : '(sem solução registrada)'}`,
    ].join('\n');

    const { data, model } = await this.generateJson(systemPrompt, userPrompt);
    const obj = (data ?? {}) as Record<string, unknown>;
    const rewrittenDescription = asString(obj.rewrittenDescription);
    const rewrittenSolution = hasSolution ? asString(obj.rewrittenSolution) : '';
    if (!rewrittenDescription && !rewrittenSolution) {
      throw new AiServiceError('invalid_response', 'A IA retornou um texto vazio.');
    }
    return {
      rewrittenDescription: rewrittenDescription || input.description,
      rewrittenSolution: rewrittenSolution || null,
      model,
    };
  }

  async matchProblemsAndSuggest(input: {
    sectorName: string | null;
    description: string;
    candidates: CatalogProblemCandidate[];
    ownChurchHistory: HistoryCase[];
    anonymizedCommunityHistory: HistoryCase[];
    curatedKnowledge?: CuratedPromptCase[];
  }): Promise<AiProblemMatchResult & { model: string }> {
    const systemPrompt = [
      'Você é o assistente técnico do SOS Igreja, ajudando voluntários a identificar qual procedimento do sistema melhor corresponde ao problema relatado.',
      'Responda SEMPRE em português do Brasil, de forma simples, direta e prática.',
      'Analise o relato do usuário e escolha entre 1 e 3 problemas MAIS PARECIDOS da lista "PROBLEMAS DO CATÁLOGO" fornecida.',
      'Use EXATAMENTE os valores de "problemId" fornecidos na lista. Nunca invente um problemId.',
      'Se nenhum problema do catálogo for parecido, retorne "matchedProblems": [].',
      'Além disso, dê um diagnóstico curto e de 3 a 5 passos imediatos que o voluntário já pode testar agora.',
      'Nunca invente nomes de igrejas, pessoas ou dados pessoais.',
      'Responda SOMENTE com um objeto JSON no formato:',
      '{"matchedProblems": [{"problemId": "uuid", "reason": "por que este procedimento ajuda", "confidence": "alta" | "media" | "baixa"}], "summary": "diagnóstico curto", "immediateSteps": ["passo 1", "passo 2"], "caution": "alerta opcional ou null"}',
    ].join('\n');

    const fmtCandidate = (c: CatalogProblemCandidate, i: number) =>
      `${i + 1}. problemId=${c.problemId} | Setor: ${c.sectorName} | Título: ${c.title} | Descrição: ${c.description}`;
    const fmtHistory = (c: HistoryCase, i: number) =>
      `${i + 1}. [Setor: ${c.sectorName ?? 'não informado'}] Problema: ${c.title}\n   Relato: ${c.description || '(sem descrição)'}\n   Solução: ${c.solution || '(sem solução)'}`;

    const userPrompt = [
      `SETOR SELECIONADO: ${input.sectorName ?? 'não informado'}`,
      `RELATO DO USUÁRIO: ${input.description}`,
      '',
      'PROBLEMAS DO CATÁLOGO (escolha apenas IDs desta lista):',
      input.candidates.length > 0 ? input.candidates.map(fmtCandidate).join('\n') : '(nenhum)',
      '',
      'HISTÓRICO DA PRÓPRIA IGREJA:',
      input.ownChurchHistory.length > 0 ? input.ownChurchHistory.map(fmtHistory).join('\n') : '(nenhum)',
      '',
      'CASOS ANÔNIMOS DE OUTRAS IGREJAS:',
      input.anonymizedCommunityHistory.length > 0
        ? input.anonymizedCommunityHistory.map(fmtHistory).join('\n')
        : '(nenhum)',
      ...formatCuratedCases(input.curatedKnowledge),
    ].join('\n');

    const { data, model } = await this.generateJson(systemPrompt, userPrompt);
    const obj = (data ?? {}) as Record<string, unknown>;
    const rawMatches = Array.isArray(obj.matchedProblems) ? obj.matchedProblems : [];
    const matchedProblems: AiMatchedProblemItem[] = [];
    for (const item of rawMatches.slice(0, 3)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const problemId = asString(rec.problemId);
      if (!problemId) continue;
      const rawConf = asString(rec.confidence).toLowerCase();
      const confidence: 'alta' | 'media' | 'baixa' =
        rawConf === 'alta' ? 'alta' : rawConf === 'baixa' ? 'baixa' : 'media';
      matchedProblems.push({
        problemId,
        reason: asString(rec.reason) || 'Procedimento relacionado ao sintoma informado.',
        confidence,
      });
    }

    const summary = asString(obj.summary);
    const immediateSteps = Array.isArray(obj.immediateSteps)
      ? obj.immediateSteps.map(asString).filter(Boolean).slice(0, 5)
      : [];
    const caution = asString(obj.caution);

    return {
      matchedProblems,
      summary: summary || 'Analisamos seu relato e selecionamos os procedimentos mais parecidos.',
      immediateSteps,
      caution: caution && caution.toLowerCase() !== 'null' ? caution : null,
      model,
    };
  }
}
