/**
 * `"2026-09-10T09:00:00Z"` → `"hace 2 h"`. Sin depender de `DatePipe`/locale (ADR-0012 D9: sin
 * `registerLocaleData` en el proyecto), igual que `date-format-es.ts` de seguimiento — pero la
 * feature de club no importa de esa feature (frontera entre features), así que vive aquí.
 */
export function formatRelativeShortEs(iso: string): string {
  const elapsedMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(elapsedMs / 60_000);
  if (minutes < 1) return 'hace un momento';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return `hace ${days} d`;
}
