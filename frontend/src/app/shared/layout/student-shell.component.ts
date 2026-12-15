import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { ClubService } from '../../core/club.service';
import { SessionService } from '../../core/session.service';
import { AppHeaderComponent, UserMenuLink } from './app-header.component';

/**
 * Shell del alumno: la misma cabecera que el resto de roles (`AppHeaderComponent`) y sin
 * navegación lateral, mobile-first (`max-width` la fija cada pantalla hija, plantilla
 * `vista-hoy-alumno.html`). Sus pantallas —plan, marcas y cuenta— cuelgan del menú de usuario.
 * Deliberadamente distinto de `AppShellComponent` en el cuerpo: aquel es desktop-first
 * (`lg:grid-cols-[240px_1fr]`) con toda su navegación detrás de permisos de ADMIN/ENTRENADOR.
 *
 * Cuelga de su propia ruta de nivel raíz (`/mi-plan`), no de `path: ''` del shell de gestión: dos
 * rutas raíz con `path: ''` compitiendo rompía `authGuard` (ver `app.routes.ts`), así que este shell
 * vive fuera de ese árbol con su propio `studentGuard`.
 */
@Component({
  selector: 'rc-student-shell',
  standalone: true,
  imports: [RouterOutlet, AppHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-h-screen flex-col bg-background">
      <a
        href="#contenido-principal"
        class="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-20 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:shadow"
        (click)="$event.preventDefault(); main.focus()"
        i18n
      >
        Saltar al contenido
      </a>
      <rc-app-header [menuLinks]="userMenuLinks" (signOut)="close()" />

      <main #main id="contenido-principal" tabindex="-1" class="flex-1 px-4 py-6 outline-none">
        <router-outlet />
      </main>
    </div>
  `,
})
export class StudentShellComponent {
  private readonly sessionService = inject(SessionService);
  private readonly clubService = inject(ClubService);
  private readonly router = inject(Router);

  readonly userMenuLinks: readonly UserMenuLink[] = [
    { label: $localize`Mi plan`, link: '/mi-plan', icon: 'lucideCalendarDays' },
    { label: $localize`Mis marcas`, link: '/mis-marcas', icon: 'lucideTrophy' },
    { label: $localize`Mi cuenta`, link: '/mi-cuenta', icon: 'lucideUser' },
  ];

  close(): void {
    // La ficha del club la carga la cabecera; se vacía para que otra persona que entre en este
    // navegador no herede la de la sesión anterior.
    this.clubService.reset();
    this.sessionService.close().subscribe({
      next: () => void this.router.navigate(['/login']),
      error: () => void this.router.navigate(['/login']),
    });
  }
}
