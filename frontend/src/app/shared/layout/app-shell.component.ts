import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideActivity,
  lucideBell,
  lucideChevronDown,
  lucideHouse,
  lucideLayers,
  lucideLogOut,
  lucideSettings,
  lucideTag,
  lucideUser,
  lucideUserCheck,
  lucideUsers,
} from '@ng-icons/lucide';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { filter, map } from 'rxjs';
import { ClubService } from '../../core/club.service';
import { CoachService } from '../../core/coach.service';
import { GroupService } from '../../core/group.service';
import { PermissionsService } from '../../core/permissions.service';
import { SessionService } from '../../core/session.service';
import { StudentService } from '../../core/student.service';
import { TaxonomyService } from '../../core/taxonomy.service';
import { initialsOf } from './initials';

/** Entrada del menú lateral. `match` son los prefijos de URL que la marcan como activa. */
interface NavItem {
  readonly label: string;
  readonly link: string;
  readonly icon: string;
  readonly match: readonly string[];
}

interface NavSection {
  readonly title: string | null;
  readonly items: readonly NavItem[];
}

/**
 * Shell de la app autenticada (maqueta `docs/diseno/navegacion-y-perfil.html`): barra superior con
 * marca, nombre del club y menú de usuario, más navegación lateral agrupada. Envuelve como ruta
 * padre a todas las pantallas con sesión de gestión; las de acceso quedan fuera y no lo ven.
 *
 * **Menú de usuario**: el bloque nombre + rol + avatar es el botón que abre el desplegable (helm
 * dropdown-menu, sobre CDK Menu: teclado y foco de serie) con «Mi perfil» y «Cerrar sesión».
 *
 * **Navegación**: secciones Seguimiento / Personas / Club; una sección sin entradas visibles para
 * el rol no se pinta. Qué se oculta y con qué criterio: «Taxonomía» y «Ajustes del club» van por
 * permiso (`TAXONOMY:MANAGE` y `CLUB:UPDATE`); para la taxonomía se usa `MANAGE` y no `LIST`
 * porque el entrenador también tiene `LIST` y esta pantalla es el editor del admin. «Alumnos» va
 * por `STUDENT:LIST`, «Grupos» por `GROUP:LIST`, «Salud del club» por `CLUB_HEALTH:LIST` y
 * «Alertas» por `COACH_ALERT:LIST`. «Entrenadores» sigue yendo por rol (`isAdmin()`): no hay
 * clave de la matriz para gestionar entrenadores, es una pantalla exclusiva del admin por diseño.
 * Agrupa las cuentas (`/coaches`) y la carga (`/club/entrenadores`), que son pestañas de la misma
 * entrada; por eso el activo se calcula por prefijo de URL y no con `routerLinkActive`. En todos
 * los casos es ayuda de UX: la ruta la protege su guard y el backend re-autoriza.
 */
@Component({
  selector: 'rc-app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, NgIcon, HlmDropdownMenuImports],
  providers: [
    provideIcons({
      lucideActivity,
      lucideBell,
      lucideChevronDown,
      lucideHouse,
      lucideLayers,
      lucideLogOut,
      lucideSettings,
      lucideTag,
      lucideUser,
      lucideUserCheck,
      lucideUsers,
    }),
  ],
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
          <button
            type="button"
            class="flex items-center gap-2.5 rounded-full py-1 pl-3 pr-2 ring-border hover:ring-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-expanded:ring-1"
            [hlmDropdownMenuTrigger]="userMenu"
            [align]="'end'"
            [attr.aria-label]="sessionAriaLabel()"
            data-testid="user-menu-trigger"
          >
            <span class="hidden flex-col items-end leading-tight sm:flex" aria-hidden="true">
              <span class="text-[13px] font-semibold">{{ session()?.nombre }}</span>
              <span class="text-[11.5px] text-muted-foreground">{{ roleLabel() }}</span>
            </span>
            <span
              class="flex size-8 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary"
              aria-hidden="true"
            >
              {{ initials() }}
            </span>
            <ng-icon
              name="lucideChevronDown"
              class="text-muted-foreground"
              size="16"
              aria-hidden="true"
            />
          </button>
        </div>
      </header>

      <ng-template #userMenu>
        <hlm-dropdown-menu class="w-64">
          <div class="px-2 pb-2 pt-1.5" aria-hidden="true">
            <p class="text-sm font-semibold">{{ session()?.nombre }}</p>
            @if (session()?.email; as email) {
              <p class="truncate text-[12.5px] text-muted-foreground">{{ email }}</p>
            }
          </div>
          <hlm-dropdown-menu-separator />
          <a hlmDropdownMenuItem routerLink="/mi-perfil">
            <ng-icon name="lucideUser" size="16" class="text-muted-foreground" aria-hidden="true" />
            <span i18n>Mi perfil</span>
          </a>
          <hlm-dropdown-menu-separator />
          <button hlmDropdownMenuItem class="text-destructive" (triggered)="close()">
            <ng-icon name="lucideLogOut" size="16" aria-hidden="true" />
            <span i18n>Cerrar sesión</span>
          </button>
        </hlm-dropdown-menu>
      </ng-template>

      <div
        class="mx-auto grid w-full max-w-[1280px] gap-7 px-6 pb-12 pt-6 lg:grid-cols-[240px_1fr]"
      >
        <!--
          En pantallas estrechas la navegación pasa a fila desplazable en vez de ocultarse: es la
          única navegación de la app y dejarla inalcanzable en móvil incumpliría WCAG 2.1 AA. Los
          títulos de sección solo se ven en escritorio.
        -->
        <nav
          class="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible lg:pt-2"
          aria-label="Principal"
          i18n-aria-label
        >
          @for (section of navSections(); track $index) {
            @if (section.title; as title) {
              <div
                class="hidden px-3 pb-1.5 pt-4 text-[11px] font-semibold uppercase tracking-[0.8px] text-muted-foreground first:pt-0 lg:block"
              >
                {{ title }}
              </div>
            }
            @for (item of section.items; track item.link) {
              <a
                class="relative flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-muted"
                [class]="
                  isActive(item)
                    ? 'bg-primary-soft font-semibold text-primary lg:before:absolute lg:before:-left-2 lg:before:bottom-2 lg:before:top-2 lg:before:w-[3px] lg:before:rounded-full lg:before:bg-primary'
                    : ''
                "
                [routerLink]="item.link"
                [attr.aria-current]="isActive(item) ? 'page' : null"
              >
                <ng-icon
                  [name]="item.icon"
                  size="18"
                  [class]="isActive(item) ? 'text-primary' : 'text-muted-foreground'"
                  aria-hidden="true"
                />
                {{ item.label }}
              </a>
            }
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

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** Secciones del menú lateral para el rol y los permisos en curso; sin secciones vacías. */
  readonly navSections = computed<NavSection[]>(() => {
    const can = (resource: string, action: string) => this.permissions.can(resource, action);
    const item = (label: string, link: string, icon: string, match: string[] = [link]) => ({
      label,
      link,
      icon,
      match,
    });
    const sections: NavSection[] = [
      {
        title: null,
        items: this.isAdmin() ? [item($localize`Inicio`, '/inicio', 'lucideHouse')] : [],
      },
      {
        title: $localize`Seguimiento`,
        items: [
          ...(can('CLUB_HEALTH', 'LIST')
            ? [item($localize`Salud del club`, '/club/salud', 'lucideActivity')]
            : []),
          ...(can('COACH_ALERT', 'LIST')
            ? [item($localize`Alertas`, '/alertas', 'lucideBell')]
            : []),
        ],
      },
      {
        title: $localize`Personas`,
        items: [
          ...(this.isAdmin()
            ? [
                item($localize`Entrenadores`, '/coaches', 'lucideUserCheck', [
                  '/coaches',
                  '/club/entrenadores',
                ]),
              ]
            : []),
          ...(can('STUDENT', 'LIST') ? [item($localize`Alumnos`, '/alumnos', 'lucideUsers')] : []),
          ...(can('GROUP', 'LIST')
            ? [item($localize`Grupos`, '/club/grupos', 'lucideLayers')]
            : []),
        ],
      },
      {
        title: $localize`Club`,
        items: [
          ...(can('TAXONOMY', 'MANAGE')
            ? [item($localize`Taxonomía`, '/club/taxonomia', 'lucideTag')]
            : []),
          ...(can('CLUB', 'UPDATE')
            ? [item($localize`Ajustes del club`, '/club/ajustes', 'lucideSettings')]
            : []),
        ],
      },
    ];
    return sections.filter((section) => section.items.length > 0);
  });

  isActive(item: NavItem): boolean {
    const path = this.url().split(/[?#]/)[0];
    return item.match.some((prefix) => path === prefix || path.startsWith(prefix + '/'));
  }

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
    return $localize`Menú de ${name}:name: (${role}:role:)`;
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
