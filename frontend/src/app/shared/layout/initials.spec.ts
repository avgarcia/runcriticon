import { initialsOf } from './initials';

describe('initialsOf', () => {
  it('toma la inicial de las dos primeras palabras', () => {
    expect(initialsOf('Laura Gómez Pinares')).toBe('LG');
  });

  it('con una sola palabra devuelve una inicial', () => {
    expect(initialsOf('laura')).toBe('L');
  });

  it('ignora espacios sobrantes', () => {
    expect(initialsOf('  Ana   Ruiz ')).toBe('AR');
  });

  it('sin nombre devuelve un marcador neutro', () => {
    expect(initialsOf(undefined)).toBe('·');
    expect(initialsOf('   ')).toBe('·');
  });
});
