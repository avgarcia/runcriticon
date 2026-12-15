import { test, expect, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * E2E del menú de usuario y de «Mi perfil» (maqueta `docs/diseno/navegacion-y-perfil.html`).
 * Intercepta la API como los demás: sin backend en CI no hay sesión y el `authGuard` mandaría a
 * /login.
 */

const CLUB = { id: 'club-1', nombre: 'Club Atletismo Pinares', slug: null };

const PERMISOS_ADMIN = {
  PROFILE: ['UPDATE'],
  STUDENT: ['LIST'],
  GROUP: ['LIST'],
  TAXONOMY: ['MANAGE'],
  CLUB: ['UPDATE'],
  CLUB_HEALTH: ['LIST'],
};

const SESION = {
  userId: 'u-1',
  clubId: CLUB.id,
  role: 'ADMIN',
  nombre: 'Laura Gómez',
  email: 'laura@club.local',
};

async function mockApi(page: Page): Promise<void> {
  await page.route('**/api/sesion/actual', (route) => route.fulfill({ json: SESION }));
  await page.route('**/api/me/permissions', (route) => route.fulfill({ json: PERMISOS_ADMIN }));
  await page.route('**/api/club', (route) => route.fulfill({ json: CLUB }));
  await page.route('**/api/sesion/cierre', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/me/perfil', (route) =>
    route.fulfill({ json: { ...SESION, nombre: 'Laura Gómez Pinto' } }),
  );
  await page.route('**/api/me/contrasena', (route) =>
    route.fulfill({
      status: 400,
      json: { code: 'INVALID_INPUT', field: 'currentPassword', message: 'incorrect' },
    }),
  );
}

test.describe('Menú de usuario y Mi perfil', () => {
  test('el menú de usuario lleva a Mi perfil y el nombre guardado aparece en la barra', async ({
    page,
  }) => {
    await mockApi(page);
    await page.goto('/mi-perfil');

    await page.getByRole('button', { name: /Menú de Laura Gómez/ }).click();
    await expect(page.getByRole('menuitem', { name: 'Mi perfil' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Cerrar sesión' })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByLabel('Nombre', { exact: true }).fill('Laura Gómez Pinto');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();

    await expect(page.getByRole('button', { name: /Menú de Laura Gómez Pinto/ })).toBeVisible();
  });

  test('una contraseña actual incorrecta se muestra bajo su campo', async ({ page }) => {
    await mockApi(page);
    await page.goto('/mi-perfil');

    await page.getByLabel('Contraseña actual').fill('equivocada-123');
    await page.getByLabel('Contraseña nueva', { exact: true }).fill('una-clave-bien-larga');
    await page.getByLabel('Repite la contraseña nueva').fill('una-clave-bien-larga');
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click();

    await expect(page.getByText('La contraseña actual no es correcta.')).toBeVisible();
    await expect(page).toHaveURL(/\/mi-perfil$/);
  });

  test('cerrar sesión desde el menú vuelve al login', async ({ page }) => {
    await mockApi(page);
    await page.goto('/mi-perfil');

    await page.getByRole('button', { name: /Menú de Laura Gómez/ }).click();
    await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();

    await expect(page).toHaveURL(/\/login$/);
  });

  test('Mi perfil y el menú abierto no tienen violaciones de accesibilidad', async ({ page }) => {
    await mockApi(page);
    await page.goto('/mi-perfil');
    await expect(page.getByRole('heading', { name: 'Mi perfil' })).toBeVisible();

    await page.getByRole('button', { name: /Menú de Laura Gómez/ }).click();
    await expect(page.getByRole('menuitem', { name: 'Mi perfil' })).toBeVisible();

    const resultados = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    expect(resultados.violations).toEqual([]);
  });
});
