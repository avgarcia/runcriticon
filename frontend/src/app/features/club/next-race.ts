import { Taxonomy } from '../../core/taxonomy.service';
import { RaceDistance } from './race-distance-labels';

/** La próxima carrera del catálogo del club, con los días que faltan. */
export interface NextRace {
  readonly nombre: string;
  /** `YYYY-MM-DD`, tal como viene del contrato. */
  readonly fecha: string;
  readonly distancia: RaceDistance;
  readonly diasRestantes: number;
}

/** Fecha local de hoy como `YYYY-MM-DD`: la del club, no la UTC (que en España va un día por detrás de madrugada). */
export function todayLocalIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Días entre dos fechas `YYYY-MM-DD`, contados como fechas de calendario. Se construyen en UTC a
 * propósito: así ningún cambio de hora ni zona mete un día de más o de menos.
 */
export function daysBetween(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

/**
 * Busca, entre los valores vivos de los ejes de carrera vivos, el de fecha más cercana a partir de
 * hoy (incluido). `undefined` si no hay ninguna carrera futura en el catálogo.
 */
export function findNextRace(
  taxonomy: Taxonomy,
  today: string = todayLocalIso(),
): NextRace | undefined {
  const upcoming: NextRace[] = [];
  for (const tag of taxonomy.tags) {
    if (tag.tipo !== 'RACE' || tag.archivadoEn) continue;
    for (const value of tag.valores) {
      if (value.archivadoEn || value.metadata.tipo !== 'RACE') continue;
      if (value.metadata.fecha < today) continue;
      upcoming.push({
        nombre: value.valor,
        fecha: value.metadata.fecha,
        distancia: value.metadata.distancia,
        diasRestantes: daysBetween(today, value.metadata.fecha),
      });
    }
  }
  upcoming.sort((a, b) => a.fecha.localeCompare(b.fecha));
  return upcoming[0];
}
