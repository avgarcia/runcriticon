import { test, expect, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * E2E del inicio del ADMIN (maqueta `docs/diseno/inicio-admin.html`). Intercepta la API como los
 * demás: sin backend en CI no hay sesión y el `authGuard` mandaría a /login.
 *
 * La pantalla lee cinco fuentes por separado; cada bloque carga y falla por su cuenta.
 */

const CLUB = { id: 'club-1', nombre: 'Club Atletismo Pinares', slug: null };

const PERMISOS_ADMIN = {
  COACH: ['INVITE'],
  STUDENT: ['INVITE'],
  GROUP: ['CREATE', 'LIST'],
  TAXONOMY: ['MANAGE'],
  CLUB: ['UPDATE'],
  CLUB_HEALTH: ['LIST'],
};

/** Hora fija del navegador: «faltan N días» y «hace N d» no dependen del reloj de quien ejecuta. */
const AHORA = new Date('2026-12-14T10:00:00');

const ENTRENADORES = [
  {
    id: 'c-1',
    nombre: 'Carlos Ferrer',
    email: 'carlos@club.local',
    estado: 'ACTIVO',
    grupos: [],
    totalAlumnos: 0,
  },
  {
    id: 'c-2',
    nombre: 'Pablo Martín',
    email: 'pablo@club.local',
    estado: 'INVITADO',
    grupos: [],
    totalAlumnos: 0,
  },
];

/** `/entrenadores`: las cuentas, con la fecha de invitación y la de supresión. */
const CUENTAS = [
  { id: 'c-1', nombre: 'Carlos Ferrer', email: 'carlos@club.local', estado: 'ACTIVO' },
  {
    id: 'c-2',
    nombre: 'Pablo Martín',
    email: 'pablo@club.local',
    estado: 'INVITADO',
    invitacionEnviadaEn: '2026-12-05T09:00:00Z',
  },
  {
    id: 'c-3',
    nombre: 'Sergio Lara',
    email: 'sergio@club.local',
    estado: 'BAJA',
    supresionEn: '2027-01-10T09:00:00Z',
  },
];

const SUGERENCIAS = [
  {
    tipo: 'DUPLICADO',
    grupoIdA: 'g-1',
    grupoNombreA: 'Maratón Valencia',
    grupoIdB: 'g-2',
    grupoNombreB: 'Trail finde',
    calculadoEn: '2026-12-14T08:00:00Z',
  },
];

const ALUMNOS = [
  { id: 's-1', nombre: 'Ana Ruiz', email: 'ana@club.local', estado: 'ACTIVO', valores: [] },
];

const GRUPOS = [
  { id: 'g-1', nombre: 'Maratón Valencia', valores: [], totalAlumnos: 12, tieneEntrenador: true },
  { id: 'g-2', nombre: 'Trail finde', valores: [], totalAlumnos: 6, tieneEntrenador: false },
];

const TAXONOMIA = {
  tags: [
    {
      id: 't-1',
      nombre: 'objetivo',
      tipo: 'RACE',
      valores: [
        {
          id: 'v-1',
          valor: 'Medio Maratón Castellón',
          metadata: { tipo: 'RACE', fecha: '2027-01-24', distancia: '21K' },
        },
      ],
    },
  ],
};

async function mockApi(page: Page, opciones: { entrenadoresFallan?: boolean } = {}): Promise<void> {
  await page.clock.setFixedTime(AHORA);
  await page.route('**/api/sesion/actual', (route) =>
    route.fulfill({
      json: { userId: 'u-1', clubId: CLUB.id, role: 'ADMIN', nombre: 'Laura Gómez' },
    }),
  );
  await page.route('**/api/me/permissions', (route) => route.fulfill({ json: PERMISOS_ADMIN }));
  await page.route('**/api/club', (route) => route.fulfill({ json: CLUB }));
  await page.route('**/api/entrenadores/resumen', (route) =>
    opciones.entrenadoresFallan
      ? route.fulfill({ status: 500, json: { code: 'INTERNAL', message: 'boom' } })
      : route.fulfill({ json: { entrenadores: ENTRENADORES } }),
  );
  await page.route('**/api/alumnos**', (route) => route.fulfill({ json: { alumnos: ALUMNOS } }));
  await page.route('**/api/entrenadores', (route) => route.fulfill({ json: CUENTAS }));
  await page.route('**/api/grupos', (route) => route.fulfill({ json: { grupos: GRUPOS } }));
  await page.route('**/api/grupos/sugerencias-fusion', (route) =>
    route.fulfill({ json: { sugerencias: SUGERENCIAS } }),
  );
  await page.route('**/api/taxonomia', (route) => route.fulfill({ json: TAXONOMIA }));
  await page.route('**/api/salud-del-club/actividad', (route) =>
    route.fulfill({
      json: { grupos: [{ grupoId: 'g-1', ultimaActividadEn: '2026-12-11T10:00:00Z' }] },
    }),
  );
}

test.describe('Inicio del admin', () => {
  test('el admin que entra en la raíz aterriza en su inicio y ve quién es y qué tiene pendiente', async ({
    page,
  }) => {
    await mockApi(page);
    await page.goto('/');

    await expect(page).toHaveURL(/\/inicio$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Hola, Laura' })).toBeVisible();
    await expect(page.getByText('Club Atletismo Pinares').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Inicio' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await expect(page.getByTestId('kpi-coaches')).toContainText('1 invitación sin aceptar');
    await expect(page.getByTestId('kpi-groups')).toContainText('1 sin entrenador');
    await expect(page.getByTestId('kpi-next-race')).toContainText('faltan 41 días');

    const pendientes = page.getByRole('region', { name: /Necesitan tu atención/ });
    await expect(pendientes).toContainText('Trail finde');
    await expect(pendientes).toContainText('Pablo Martín · enviada hace 9 días');
    await expect(pendientes).toContainText('1 sugerencia de fusión de grupos');
    await expect(pendientes).toContainText('Sergio Lara · se elimina el 10 ene');
    await expect(page.getByRole('link', { name: 'Invitar entrenador' })).toBeVisible();
  });

  test('si falla una fuente, su bloque ofrece reintentar y el resto se pinta', async ({ page }) => {
    await mockApi(page, { entrenadoresFallan: true });
    await page.goto('/inicio');

    await expect(page.getByTestId('kpi-coaches')).toContainText('No se pudo cargar.');
    await expect(page.getByTestId('kpi-groups')).toContainText('1 sin entrenador');
  });

  test('no tiene violaciones de accesibilidad WCAG 2.1 AA', async ({ page }) => {
    await mockApi(page);
    await page.goto('/inicio');
    await expect(page.getByTestId('kpi-next-race')).toContainText('Medio Maratón Castellón');

    const resultados = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(resultados.violations).toEqual([]);
  });
});
