import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCalendarDays,
  lucideChevronDown,
  lucideLogOut,
  lucideTrophy,
  lucideUser,
} from '@ng-icons/lucide';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { ClubService } from '../../core/club.service';
import { SessionService } from '../../core/session.service';
import { initialsOf } from './initials';

/** Enlace del menú de usuario. `icon` es un nombre de los iconos que registra este componente. */
export interface UserMenuLink {
  readonly label: string;
  readonly link: string;
  readonly icon: 'lucideUser' | 'lucideCalendarDays' | 'lucideTrophy';
}

/**
 * Barra superior común a todos los roles (maqueta `docs/diseno/navegacion-y-perfil.html`): marca,
 * nombre del club y menú de usuario. Es un componente aparte para que el shell de gestión (ADMIN y
 * ENTRENADOR) y el del alumno no vuelvan a divergir: cada shell solo decide qué enlaces van en el
 * menú y qué hace al cerrar sesión (vaciar sus cachés).
 *
 * La ficha del club la puede leer cualquier rol autenticado; se carga aquí con `loadOnce`, que no
 * repite la petición si el shell ya la pidió.
 */
@Component({
  selector: 'rc-app-header',
  standalone: true,
  imports: [RouterLink, NgIcon, HlmDropdownMenuImports],
  providers: [
    provideIcons({ lucideCalendarDays, lucideChevronDown, lucideLogOut, lucideTrophy, lucideUser }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header
      class="sticky top-0 z-10 flex h-[52px] items-center gap-2.5 border-b border-muted bg-card px-4"
    >
      <div class="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.2px]">
        <img src="logo-mark.svg" alt="" class="size-6" />
        <span i18n>Runcriticon</span>
      </div>

      <div class="flex flex-1 items-center justify-end gap-4">
        @if (club(); as c) {
          <span
            class="hidden border-r border-border pr-4 text-[13px] text-muted-foreground sm:inline"
            >{{ c.nombre }}</span
          >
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
        @for (item of menuLinks(); track item.link) {
          <a hlmDropdownMenuItem [routerLink]="item.link">
            <ng-icon
              [name]="item.icon"
              size="16"
              class="text-muted-foreground"
              aria-hidden="true"
            />
            <span>{{ item.label }}</span>
          </a>
        }
        <hlm-dropdown-menu-separator />
        <button hlmDropdownMenuItem class="text-destructive" (triggered)="signOut.emit()">
          <ng-icon name="lucideLogOut" size="16" aria-hidden="true" />
          <span i18n>Cerrar sesión</span>
        </button>
      </hlm-dropdown-menu>
    </ng-template>
  `,
})
export class AppHeaderComponent implements OnInit {
  private readonly sessionService = inject(SessionService);
  private readonly clubService = inject(ClubService);

  /** Enlaces del menú de usuario, entre la cabecera con nombre y email y «Cerrar sesión». */
  readonly menuLinks = input.required<readonly UserMenuLink[]>();
  /** «Cerrar sesión»: el shell vacía sus cachés y cierra la sesión. */
  readonly signOut = output<void>();

  readonly session = this.sessionService.session;
  readonly club = this.clubService.club;

  readonly initials = computed(() => initialsOf(this.session()?.nombre));

  /** Rol en lenguaje de la interfaz, no el enum del contrato. */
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
    this.clubService.loadOnce();
  }
}
