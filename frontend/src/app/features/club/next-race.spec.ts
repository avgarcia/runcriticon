import { Taxonomy } from '../../core/taxonomy.service';
import { daysBetween, findNextRace, todayLocalIso } from './next-race';

describe('next-race', () => {
  const race = (id: string, fecha: string, extra: Record<string, unknown> = {}) => ({
    id,
    valor: `Carrera ${id}`,
    metadata: { tipo: 'RACE', fecha, distancia: '10K' },
    ...extra,
  });

  const taxonomy = (valores: unknown[], tagExtra: Record<string, unknown> = {}): Taxonomy =>
    ({
      tags: [{ id: 't', nombre: 'objetivo', tipo: 'RACE', valores, ...tagExtra }],
    }) as Taxonomy;

  it('elige la carrera futura más cercana, hoy incluido', () => {
    const t = taxonomy([
      race('lejana', '2027-03-01'),
      race('pasada', '2026-12-13'),
      race('hoy', '2026-12-14'),
    ]);

    expect(findNextRace(t, '2026-12-14')).toEqual({
      nombre: 'Carrera hoy',
      fecha: '2026-12-14',
      distancia: '10K',
      diasRestantes: 0,
    });
  });

  it('ignora valores y ejes archivados, y valores sin metadata de carrera', () => {
    expect(
      findNextRace(
        taxonomy([
          race('archivada', '2027-01-01', { archivadoEn: '2026-12-01T00:00:00Z' }),
          { id: 'x', valor: 'Sin carrera', metadata: { tipo: 'EMPTY' } },
        ]),
        '2026-12-14',
      ),
    ).toBeUndefined();
    expect(
      findNextRace(
        taxonomy([race('a', '2027-01-01')], { archivadoEn: '2026-12-01T00:00:00Z' }),
        '2026-12-14',
      ),
    ).toBeUndefined();
  });

  it('cuenta días de calendario sin desfases por cambio de hora', () => {
    expect(daysBetween('2026-12-14', '2027-01-24')).toBe(41);
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
  });

  it('la fecha de hoy es la local, no la UTC', () => {
    expect(todayLocalIso(new Date(2026, 11, 14, 0, 30))).toBe('2026-12-14');
  });
});
