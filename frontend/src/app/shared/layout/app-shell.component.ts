import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { ClubService } from '../../core/club.service';
import { CoachService } from '../../core/coach.service';
import { GroupService } from '../../core/group.service';
import { PermissionsService } from '../../core/permissions.service';
import { SessionService } from '../../core/session.service';
import { StudentService } from '../../core/student.service';
import { TaxonomyService } from '../../core/taxonomy.service';
import { initialsOf } from './initials';

/**
 * Shell de la app autenticada (maqueta `docs/diseno/editor-taxonomia.html`): barra superior con
 * marca, nombre del club y avatar, más navegación lateral. Envuelve como ruta padre a todas las
 * pantallas con sesión; las de acceso (login, activación, magic link, reseteo) quedan fuera y por
 * eso no lo ven.
 *
 * Qué se oculta y con qué criterio: «Taxonomía» y «Ajustes del club» van por permiso
 * (`TAXONOMY:MANAGE` y `CLUB:UPDATE`), que son claves que expone la matriz — para la taxonomía se
 * usa `MANAGE` y no `LIST` porque el entrenador también tiene `LIST` y esta pantalla es el editor
 * del admin. «Alumnos» va igual, por `STUDENT:LIST`. «Entrenadores» sigue yendo por rol
 * (`isAdmin()`): no hay ninguna clave de la matriz para gestionar entrenadores (revocar sesiones,
 * desactivar cuenta), es una pantalla exclusiva del admin por diseño, no por permiso. «Carga de
 * entrenadores» es una pantalla distinta (la vista de club sobre la proyección local, con
 * grupos asignados) y sí va por permiso (`COACH:LIST`), que ya existe en la matriz solo para el
 * admin. «Salud del club» va por permiso (`CLUB_HEALTH:LIST`), solo ADMIN. En todos los casos es
 * ayuda de UX: la ruta la protege su guard y el backend re-autoriza.
 */
@Component({
  selector: 'rc-app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, HlmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-h-screen flex-col">
      <a
        href="#contenido-principal"
        class="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-20 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:shadow"
        (click)="$event.preventDefault(); main.focus()"
        i18n
      >
        Saltar al contenido
      </a>
      <header
        class="sticky top-0 z-10 flex h-[52px] items-center gap-2.5 border-b border-muted bg-card px-4"
      >
        <div class="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.2px]">
          <img src="logo-mark.svg" alt="" class="size-6" />
          <span i18n>Runcriticon</span>
        </div>

        <div class="flex flex-1 items-center justify-end gap-4">
          @if (club(); as c) {
            <span class="border-r border-border pr-4 text-[13px] text-muted-foreground">{{
              c.nombre
            }}</span>
          }
          <div
            class="flex items-center gap-2.5"
            role="group"
            [attr.aria-label]="sessionAriaLabel()"
          >
            <div class="hidden flex-col items-end leading-tight sm:flex" aria-hidden="true">
              <span class="text-[13px] font-semibold">{{ session()?.nombre }}</span>
              <span class="text-[11.5px] text-muted-foreground">{{ roleLabel() }}</span>
            </div>
            <div
              class="flex size-8 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary"
              aria-hidden="true"
            >
              {{ initials() }}
            </div>
          </div>
          <button hlmBtn variant="ghost" size="sm" (click)="close()">
            <span i18n>Cerrar sesión</span>
          </button>
        </div>
      </header>

      <div
        class="mx-auto grid w-full max-w-[1280px] gap-7 px-6 pb-12 pt-6 lg:grid-cols-[240px_1fr]"
      >
        <!--
          En pantallas estrechas la navegación pasa a fila desplazable en vez de ocultarse: la
          maqueta la esconde con display:none, pero es la única navegación de la app y dejarla
          inalcanzable en móvil incumpliría WCAG 2.1 AA.
        -->
        <nav
          class="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible lg:pt-2"
          aria-label="Principal"
          i18n-aria-label
        >
          @if (isAdmin()) {
            <a
              class="whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-muted"
              routerLink="/inicio"
              routerLinkActive="bg-primary-soft font-semibold text-primary"
              #inicioLink="routerLinkActive"
              [attr.aria-current]="inicioLink.isActive ? 'page' : null"
              i18n
              >Inicio</a
            >
          }
          <div
            class="hidden px-3 pb-1.5 pt-3.5 text-[11px] font-semibold uppercase tracking-[0.8px] text-muted-foreground lg:block"
            i18n
          >
            Administración
          </div>

          @if (permissions.can('CLUB_HEALTH', 'LIST')) {
            <a
              class="whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-muted"
              routerLink="/club/salud"
              routerLinkActive="bg-primary-soft font-semibold text-primary"
              #saludLink="routerLinkActive"
              [attr.aria-current]="saludLink.isActive ? 'page' : null"
              i18n
              >Salud del club</a
            >
          }
          @if (permissions.can('COACH_ALERT', 'LIST')) {
            <a
              class="whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-muted"
              routerLink="/alertas"
              routerLinkActive="bg-primary-soft font-semibold text-primary"
              #alertasLink="routerLinkActive"
              [attr.aria-current]="alertasLink.isActive ? 'page' : null"
              i18n
              >Alertas</a
            >
          }
          @if (isAdmin()) {
            <a
              class="whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-muted"
              routerLink="/coaches"
              routerLinkActive="bg-primary-soft font-semibold text-primary"
              #coachesLink="routerLinkActive"
              [attr.aria-current]="coachesLink.isActive ? 'page' : null"
              i18n
              >Entrenadores</a
            >
          }
          @if (permissions.can('STUDENT', 'LIST')) {
            <a
              class="whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-muted"
              routerLink="/alumnos"
              routerLinkActive="bg-primary-soft font-semibold text-primary"
              #alumnosLink="routerLinkActive"
              [attr.aria-current]="alumnosLink.isActive ? 'page' : null"
              i18n
              >Alumnos</a
            >
          }
          @if (permissions.can('GROUP', 'LIST')) {
            <a
              class="whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-muted"
              routerLink="/club/grupos"
              routerLinkActive="bg-primary-soft font-semibold text-primary"
              #gruposLink="routerLinkActive"
              [attr.aria-current]="gruposLink.isActive ? 'page' : null"
              i18n
              >Grupos</a
            >
          }
          @if (permissions.can('COACH', 'LIST')) {
            <a
              class="whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-muted"
              routerLink="/club/entrenadores"
              routerLinkActive="bg-primary-soft font-semibold text-primary"
              #cargaEntrenadoresLink="routerLinkActive"
              [attr.aria-current]="cargaEntrenadoresLink.isActive ? 'page' : null"
              i18n
              >Carga de entrenadores</a
            >
          }
          @if (permissions.can('TAXONOMY', 'MANAGE')) {
            <a
              class="whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-muted"
              routerLink="/club/taxonomia"
              routerLinkActive="bg-primary-soft font-semibold text-primary"
              #taxonomiaLink="routerLinkActive"
              [attr.aria-current]="taxonomiaLink.isActive ? 'page' : null"
              i18n
              >Taxonomía</a
            >
          }
          @if (permissions.can('CLUB', 'UPDATE')) {
            <a
              class="whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-muted"
              routerLink="/club/ajustes"
              routerLinkActive="bg-primary-soft font-semibold text-primary"
              #ajustesLink="routerLinkActive"
              [attr.aria-current]="ajustesLink.isActive ? 'page' : null"
              i18n
              >Ajustes del club</a
            >
          }
        </nav>

        <main #main id="contenido-principal" tabindex="-1" class="min-w-0 outline-none">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
})
export class AppShellComponent implements OnInit {
  private readonly sessionService = inject(SessionService);
  private readonly clubService = inject(ClubService);
  private readonly taxonomyService = inject(TaxonomyService);
  private readonly groupService = inject(GroupService);
  private readonly studentService = inject(StudentService);
  private readonly coachService = inject(CoachService);
  private readonly router = inject(Router);
  protected readonly permissions = inject(PermissionsService);

  readonly session = this.sessionService.session;
  readonly club = this.clubService.club;

  readonly isAdmin = computed(() => this.session()?.role === 'ADMIN');

  readonly initials = computed(() => initialsOf(this.session()?.nombre));

  /**
   * Rol en lenguaje de la interfaz, no el enum del contrato. Este shell solo lo ven ADMIN y
   * ENTRENADOR (el ALUMNO tiene el suyo), pero se cubre el caso por exhaustividad.
   */
  readonly roleLabel = computed(() => {
    switch (this.session()?.role) {
      case 'ADMIN':
        return $localize`Administración del club`;
      case 'ENTRENADOR':
        return $localize`Entrenador`;
      case 'ALUMNO':
        return $localize`Alumno`;
      default:
        return '';
    }
  });

  readonly sessionAriaLabel = computed(() => {
    const name = this.session()?.nombre ?? '';
    const role = this.roleLabel();
    return $localize`Sesión de ${name}:name: (${role}:role:)`;
  });

  ngOnInit(): void {
    // El shell es el único que carga estas dos: las pantallas hijas solo leen los signals.
    // Hasta que responda /me/permissions, «Ajustes del club» no aparece (fail-closed); es un
    // parpadeo asumido, preferible a bloquear el render de toda la navegación.
    this.clubService.loadOnce();
    this.permissions.loadOnce();
  }

  close(): void {
    // Las cachés se vacían aquí y no dentro de SessionService para no acoplar servicios de core
    // entre sí. Sin esto, un admin que cierra sesión y entra como alumno seguiría viendo
    // «Ajustes del club» hasta recargar la página.
    this.clubService.reset();
    this.permissions.reset();
    this.taxonomyService.reset();
    this.groupService.reset();
    this.studentService.reset();
    this.coachService.reset();
    this.sessionService.close().subscribe({
      next: () => void this.router.navigate(['/login']),
      error: () => void this.router.navigate(['/login']),
    });
  }
}
