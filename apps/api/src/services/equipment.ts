import { and, eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { equipment, equipmentCatalog } from '../db/schema.js';

export interface EquipmentInput {
  equipmentId?: string | null;
  equipmentCatalogId?: string | null;
  equipmentName?: string | null;
  equipmentLabel?: string | null;
}

export interface ResolvedEquipment {
  equipmentId?: string | null;
  equipmentCatalogId?: string | null;
  equipmentName?: string | null;
  equipmentLabel?: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function clean(v: string | null | undefined): string | null {
  const t = (v ?? '').trim();
  return t ? t.slice(0, 160) : null;
}

/**
 * Resolve os campos de equipamento de uma ocorrência.
 * - equipmentCatalogId (ou equipmentId, quando for um id do catálogo novo) aponta para equipment_catalog;
 * - equipmentName guarda o nome legível (catálogo ou texto digitado);
 * - equipmentId legado (tabela equipment) continua aceito;
 * - ids desconhecidos nunca quebram a gravação (evita erro de chave estrangeira na sincronização).
 * Retorna apenas os campos presentes na entrada (undefined = não alterar).
 */
export async function resolveEquipmentFields(
  db: Database,
  input: EquipmentInput,
  mode: 'create' | 'update',
): Promise<ResolvedEquipment> {
  const out: ResolvedEquipment = {};
  const hasCatalogField = input.equipmentCatalogId !== undefined;
  const hasLegacyField = input.equipmentId !== undefined;
  const hasName = input.equipmentName !== undefined;
  const hasLabel = input.equipmentLabel !== undefined;

  let catalogId: string | null | undefined;
  let legacyId: string | null | undefined;
  let catalogName: string | null = null;

  const lookupCatalog = async (id: string) => {
    if (!UUID_RE.test(id)) return null;
    const rows = await db
      .select({ id: equipmentCatalog.id, name: equipmentCatalog.name })
      .from(equipmentCatalog)
      .where(eq(equipmentCatalog.id, id));
    return rows[0] ?? null;
  };

  if (hasCatalogField) {
    if (input.equipmentCatalogId) {
      const found = await lookupCatalog(input.equipmentCatalogId);
      catalogId = found ? found.id : null;
      catalogName = found?.name ?? null;
    } else {
      catalogId = null;
    }
  }

  if (hasLegacyField) {
    if (input.equipmentId) {
      const found = await lookupCatalog(input.equipmentId);
      if (found) {
        if (catalogId === undefined) {
          catalogId = found.id;
          catalogName = found.name;
        }
      } else if (UUID_RE.test(input.equipmentId)) {
        const legacy = await db
          .select({ id: equipment.id, name: equipment.name })
          .from(equipment)
          .where(and(eq(equipment.id, input.equipmentId)));
        legacyId = legacy[0] ? legacy[0].id : null;
        if (legacy[0] && !catalogName) catalogName = legacy[0].name;
      } else {
        legacyId = null;
      }
    } else {
      legacyId = null;
      if (!hasCatalogField) catalogId = null;
    }
  }

  if (catalogId !== undefined) out.equipmentCatalogId = catalogId;
  if (legacyId !== undefined) out.equipmentId = legacyId;
  if (mode === 'create' && legacyId === undefined) out.equipmentId = null;

  const explicitName = hasName ? clean(input.equipmentName) : hasLabel ? clean(input.equipmentLabel) : undefined;
  if (explicitName !== undefined) {
    out.equipmentName = explicitName ?? catalogName;
  } else if (catalogName) {
    out.equipmentName = catalogName;
  } else if (catalogId === null && (hasCatalogField || hasLegacyField) && !hasName && !hasLabel) {
    out.equipmentName = null;
  }

  if (hasLabel) {
    out.equipmentLabel = clean(input.equipmentLabel);
  } else if (out.equipmentName !== undefined && out.equipmentName !== null) {
    // Mantém o campo legado legível para versões antigas do app.
    out.equipmentLabel = out.equipmentName;
  } else if (mode === 'create' && out.equipmentName) {
    out.equipmentLabel = out.equipmentName;
  }

  return out;
}

/** Serializa uma ocorrência para a API expondo equipmentId como id do catálogo quando houver. */
export function serializeOccurrenceEquipment<T extends {
  equipmentId: string | null;
  equipmentCatalogId?: string | null;
  equipmentName?: string | null;
  equipmentLabel: string | null;
}>(row: T) {
  return {
    legacyEquipmentId: row.equipmentId,
    equipmentId: row.equipmentCatalogId ?? null,
    equipmentCatalogId: row.equipmentCatalogId ?? null,
    equipmentName: row.equipmentName ?? row.equipmentLabel ?? null,
  };
}
