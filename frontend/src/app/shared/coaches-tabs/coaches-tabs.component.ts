import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

/**
 * Pestañas de la entrada «Entrenadores» del menú lateral: las cuentas (`/coaches`, módulo
 * identidad: invitar, revocar sesiones, desactivar) y la carga (`/club/entrenadores`, proyección
 * de club: grupos y alumnos por entrenador). Son dos pantallas con datos de módulos distintos;
 * las pestañas las presentan como una sola sección sin fusionarlas.
 */
@Component({
  selector: 'rc-coaches-tabs',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="mb-5 flex gap-1 border-b border-border" aria-label="Entrenadores" i18n-aria-label>
      @for (tab of tabs; track tab.link) {
        <a
          class="-mb-px border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground hover:text-foreground"
          [routerLink]="tab.link"
          routerLinkActive="!border-primary font-semibold !text-primary"
          [ariaCurrentWhenActive]="'page'"
          >{{ tab.label }}</a
        >
      }
    </nav>
  `,
})
export class CoachesTabsComponent {
  readonly tabs = [
    { link: '/coaches', label: $localize`Cuentas` },
    { link: '/club/entrenadores', label: $localize`Carga` },
  ];
}
