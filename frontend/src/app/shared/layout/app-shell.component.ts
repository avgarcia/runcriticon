import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideActivity,
  lucideBell,
  lucideHouse,
  lucideLayers,
  lucideSettings,
  lucideTag,
  lucideUserCheck,
  lucideUsers,
} from '@ng-icons/lucide';
import { filter, map } from 'rxjs';
import { ClubService } from '../../core/club.service';
import { CoachService } from '../../core/coach.service';
import { GroupService } from '../../core/group.service';
import { PermissionsService } from '../../core/permissions.service';
import { SessionService } from '../../core/session.service';
import { StudentService } from '../../core/student.service';
import { TaxonomyService } from '../../core/taxonomy.service';
import { AppHeaderComponent, UserMenuLink } from './app-header.component';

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
 * **Cabecera**: `AppHeaderComponent`, la misma que el shell del alumno; aquí solo se decide que el
 * menú de usuario lleve a «Mi perfil» y qué cachés se vacían al cerrar sesión.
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
  imports: [RouterOutlet, RouterLink, NgIcon, AppHeaderComponent],
  providers: [
    provideIcons({
      lucideActivity,
      lucideBell,
      lucideHouse,
      lucideLayers,
      lucideSettings,
      lucideTag,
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
      <rc-app-header [menuLinks]="userMenuLinks" (signOut)="close()" />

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

  readonly isAdmin = computed(() => this.session()?.role === 'ADMIN');

  readonly userMenuLinks: readonly UserMenuLink[] = [
    { label: $localize`Mi perfil`, link: '/mi-perfil', icon: 'lucideUser' },
  ];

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

  ngOnInit(): void {
    // El shell carga los permisos y las pantallas hijas solo leen el signal (la ficha del club la
    // carga la cabecera). Hasta que responda /me/permissions, «Ajustes del club» no aparece
    // (fail-closed); es un parpadeo asumido, preferible a bloquear el render de la navegación.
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
