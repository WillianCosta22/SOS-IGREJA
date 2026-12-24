import { apiRequest } from '../services/api';
import { clearChurchScopedLocalData, db, type SosIgrejaDatabase } from '../db/local-db';
import type { AuthChurchSummary, AuthSessionResponse } from '../services/api';

/**
 * Mesma regra usada pela tela de conta após login:
 * com exatamente uma igreja e sem ocorrências locais pendentes, entra direto no app;
 * caso contrário, vai para /conta escolher, buscar ou criar a igreja.
 */
export async function shouldChooseChurch(auth: AuthSessionResponse): Promise<boolean> {
  const localOnly = await db.occurrences.filter((o) => !o.churchId && !o.deletedAt).toArray();
  return localOnly.length > 0 || auth.churches.length !== 1;
}

export async function saveAuthenticatedProfile(
  auth: AuthSessionResponse,
  targetChurch: AuthChurchSummary | null,
  updateProfile: (patch: Record<string, unknown>) => Promise<void>,
) {
  await updateProfile({
    displayName: auth.user.name,
    avatarUrl: auth.user.avatarUrl ?? null,
    churchName: targetChurch?.name ?? '',
    activeChurchLogoUrl: targetChurch?.logoUrl ?? null,
    mode: 'authenticated',
    activeChurchId: targetChurch?.id ?? null,
    activeChurchRole: targetChurch?.role ?? null,
    userId: auth.user.id,
    userEmail: auth.user.email,
    isPlatformAdmin: auth.user.isPlatformAdmin,
    onboardingCompleted: true,
  });
}

export { apiRequest };

/**
 * Antes de gravar a sessão de um login/verificação: se a conta que está entrando
 * é diferente da última conta registrada neste dispositivo (ou não havia conta),
 * apaga ocorrências, diagnósticos e fila de sincronização locais. Impede que uma
 * conta nova herde registros de outra conta e que esses registros sejam enviados
 * ("migrar dados locais") para a igreja da conta nova.
 */
export async function resetLocalDataIfDifferentUser(
  nextUserId: string,
  database: SosIgrejaDatabase = db,
): Promise<boolean> {
  const previous = await database.profile.get('current').catch(() => undefined);
  const previousUserId = previous?.userId ?? null;
  if (previousUserId && previousUserId === nextUserId) return false;
  await clearChurchScopedLocalData(database);
  return true;
}
