import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  WritableSignal,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { Observable, tap } from 'rxjs';
import { ClubHealthService, GroupActivity } from '../../../core/club-health.service';
import { ClubService } from '../../../core/club.service';
import { CoachAccount, CoachService } from '../../../core/coach.service';
import { GroupService, MergeSuggestion } from '../../../core/group.service';
import { PermissionsService } from '../../../core/permissions.service';
import { SessionService } from '../../../core/session.service';
import { StudentService } from '../../../core/student.service';
import { TaxonomyService } from '../../../core/taxonomy.service';
import { NextRace, findNextRace } from '../next-race';
import { formatRelativeShortEs } from '../relative-time';

const MONTHS_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

/** Un instante como «10 ene» en el día local de quien mira (la gracia vence a una hora concreta). */
function formatLocalDayMonth(iso: string): string {
  const date = new Date(iso);
  return `${date.getDate()} ${MONTHS_SHORT_ES[date.getMonth()]}`;
}

/** «enviada hoy», «enviada ayer» o «enviada hace N días», en días completos desde el envío. */
function sentAgo(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days < 1) return $localize`enviada hoy`;
  if (days === 1) return $localize`enviada ayer`;
  return $localize`enviada hace ${days}:days: días`;
}

/** Un grupo con su última actividad, para el resumen de actividad (los menos activos primero). */
interface ActivityRow {
  readonly id: string;
  readonly nombre: string;
  readonly ultimaActividadEn: string | undefined;
}

/** Un acceso con permiso: las píldoras de alcance y los accesos rápidos salen de la misma lista. */
interface Shortcut {
  readonly resource: string;
  readonly action: string;
  readonly scope: string;
  readonly title: string;
  readonly hint: string;
  readonly link: string;
}

const SHORTCUTS: readonly Shortcut[] = [
  {
    resource: 'COACH',
    action: 'INVITE',
    scope: $localize`Invitar entrenadores`,
    title: $localize`Invitar entrenador`,
    hint: $localize`Recibe un enlace por email`,
    link: '/coaches',
  },
  {
    resource: 'STUDENT',
    action: 'INVITE',
    scope: $localize`Dar de alta alumnos`,
    title: $localize`Dar de alta alumnos`,
    hint: $localize`Uno a uno o en bloque`,
    link: '/alumnos',
  },
  {
    resource: 'GROUP',
    action: 'CREATE',
    scope: $localize`Gestionar grupos`,
    title: $localize`Crear grupo`,
    hint: $localize`Por tags de los alumnos`,
    link: '/club/grupos/nuevo',
  },
  {
    resource: 'TAXONOMY',
    action: 'MANAGE',
    scope: $localize`Editar la taxonomía`,
    title: $localize`Editar taxonomía`,
    hint: $localize`Tags y carreras del club`,
    link: '/club/taxonomia',
  },
];

/**
 * Pantalla de inicio del ADMIN (maqueta `docs/diseno/inicio-admin.html`): quién está dentro y qué
 * club gestiona, un resumen del club, lo que tiene pendiente, los grupos con menos actividad y
 * accesos rápidos. Sustituye para el admin al placeholder de H0; el ENTRENADOR conserva el suyo.
 *
 * Cada fuente carga y falla por separado (la maqueta lo pide: «los demás siguen visibles»), al
 * contrario que Salud del club, que es una sola tabla. Solo la actividad une dos respuestas
 * (`/grupos` y `/salud-del-club/actividad`) y se da por fallida si falla cualquiera, por el mismo
 * motivo que allí: un fallo parcial se confundiría con «sin actividad».
 *
 * Los pendientes de entrenadores (invitaciones sin aceptar y bajas en gracia) salen de
 * `/entrenadores`, que trae las fechas y el estado `BAJA`; la cifra del resumen sigue saliendo de
 * `/entrenadores/resumen`, la vista de club con la carga. Las sugerencias de fusión enlazan a Grupos,
 * donde el admin actúa sobre ellos.
 *
 * Píldoras de alcance y accesos rápidos salen de `/me/permissions` — ayuda de UX, no barrera
 * (ADR-0009): cada pantalla de destino tiene su guard y el backend re-autoriza.
 */
@Component({
  selector: 'rc-admin-home',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink, HlmButton, HlmSkeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #blockError let-retry="retry">
      <div class="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-danger" role="alert">
        <span i18n>No se pudo cargar.</span>
        <button hlmBtn variant="link" size="sm" class="h-auto p-0" (click)="retry()" i18n>
          Reintentar
        </button>
      </div>
    </ng-template>

    <div class="mx-auto flex max-w-6xl flex-col gap-5">
      <!-- Bienvenida -->
      <section aria-labelledby="admin-home-title">
        <h1 id="admin-home-title" class="text-2xl font-semibold tracking-[-0.3px]">
          @if (firstName(); as name) {
            <ng-container i18n>Hola, {{ name }}</ng-container>
          } @else {
            <ng-container i18n>Hola</ng-container>
          }
        </h1>
        <p class="mt-1 text-sm text-muted-foreground">
          @if (club(); as c) {
            <ng-container i18n
              >Estás gestionando
              <strong class="font-semibold text-foreground">{{ c.nombre }}</strong> con permisos
              de</ng-container
            >
          } @else {
            <ng-container i18n>Estás dentro con permisos de</ng-container>
          }
          <span
            class="ml-1 inline-flex items-center rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary"
            i18n
            >Administración</span
          >
        </p>
        @if (scopes().length > 0) {
          <ul
            class="mt-2.5 flex flex-wrap gap-1.5"
            aria-label="Qué puedes hacer con este rol"
            i18n-aria-label
          >
            @for (s of scopes(); track s) {
              <li class="rounded-full bg-muted px-2.5 py-0.5 text-xs text-foreground">
                {{ s }}
              </li>
            }
          </ul>
        }
      </section>

      <!-- Resumen del club -->
      <section
        class="grid grid-cols-2 gap-3.5 lg:grid-cols-4"
        aria-label="Resumen del club"
        i18n-aria-label
      >
        <div
          class="flex flex-col gap-0.5 rounded-xl border border-border bg-card p-4"
          data-testid="kpi-coaches"
        >
          <span class="text-xs font-semibold uppercase tracking-wide text-muted-foreground" i18n
            >Entrenadores</span
          >
          @if (coaches(); as list) {
            <span class="mt-1 text-3xl font-semibold tracking-[-0.6px]">{{ list.length }}</span>
            @if (invitedCoaches().length > 0) {
              <span
                class="text-[13px] font-semibold text-danger"
                i18n
                >{invitedCoaches().length, plural,
                  =1 {1 invitación sin aceptar}
                  other {{{ invitedCoaches().length }} invitaciones sin aceptar}
                }</span
              >
            } @else {
              <span class="text-[13px] text-muted-foreground" i18n>Todos han aceptado</span>
            }
          } @else if (coachesFailed()) {
            <ng-container
              [ngTemplateOutlet]="blockError"
              [ngTemplateOutletContext]="{ retry: loadCoaches }"
            />
          } @else {
            <hlm-skeleton class="mt-1 h-8 w-12" />
            <hlm-skeleton class="h-4 w-3/4" />
          }
        </div>

        <div
          class="flex flex-col gap-0.5 rounded-xl border border-border bg-card p-4"
          data-testid="kpi-students"
        >
          <span class="text-xs font-semibold uppercase tracking-wide text-muted-foreground" i18n
            >Alumnos</span
          >
          @if (students(); as list) {
            <span class="mt-1 text-3xl font-semibold tracking-[-0.6px]">{{ list.length }}</span>
            @if (invitedStudents().length > 0) {
              <span
                class="text-[13px] font-semibold text-danger"
                i18n
                >{invitedStudents().length, plural,
                  =1 {1 sin activar la cuenta}
                  other {{{ invitedStudents().length }} sin activar la cuenta}
                }</span
              >
            } @else {
              <span class="text-[13px] text-muted-foreground" i18n>Todas las cuentas activas</span>
            }
          } @else if (studentsFailed()) {
            <ng-container
              [ngTemplateOutlet]="blockError"
              [ngTemplateOutletContext]="{ retry: loadStudents }"
            />
          } @else {
            <hlm-skeleton class="mt-1 h-8 w-12" />
            <hlm-skeleton class="h-4 w-3/4" />
          }
        </div>

        <div
          class="flex flex-col gap-0.5 rounded-xl border border-border bg-card p-4"
          data-testid="kpi-groups"
        >
          <span class="text-xs font-semibold uppercase tracking-wide text-muted-foreground" i18n
            >Grupos</span
          >
          @if (groups(); as list) {
            <span class="mt-1 text-3xl font-semibold tracking-[-0.6px]">{{ list.length }}</span>
            @if (groupsWithoutCoach().length > 0) {
              <span
                class="text-[13px] font-semibold text-danger"
                i18n
                >{groupsWithoutCoach().length, plural,
                  =1 {1 sin entrenador}
                  other {{{ groupsWithoutCoach().length }} sin entrenador}
                }</span
              >
            } @else {
              <span class="text-[13px] text-muted-foreground" i18n>Todos con entrenador</span>
            }
          } @else if (groupsFailed()) {
            <ng-container
              [ngTemplateOutlet]="blockError"
              [ngTemplateOutletContext]="{ retry: loadGroupsAndActivity }"
            />
          } @else {
            <hlm-skeleton class="mt-1 h-8 w-12" />
            <hlm-skeleton class="h-4 w-3/4" />
          }
        </div>

        <div
          class="flex flex-col gap-0.5 rounded-xl border border-border bg-card p-4"
          data-testid="kpi-next-race"
        >
          <span class="text-xs font-semibold uppercase tracking-wide text-muted-foreground" i18n
            >Próxima carrera</span
          >
          @if (nextRace(); as race) {
            <span class="mt-2 text-lg font-semibold leading-snug">{{ race.nombre }}</span>
            <span class="text-[13px] text-muted-foreground">
              {{ formatRaceDate(race.fecha) }} · {{ race.distancia }} ·
              @if (race.diasRestantes === 0) {
                <ng-container i18n>es hoy</ng-container>
              } @else {
                <ng-container i18n>{race.diasRestantes, plural,
                  =1 {falta 1 día}
                  other {faltan {{ race.diasRestantes }} días}
                }</ng-container>
              }
            </span>
          } @else if (nextRace() === undefined) {
            <span class="mt-2 text-[13px] text-muted-foreground" i18n
              >No hay carreras próximas en el catálogo.</span
            >
          } @else if (taxonomyFailed()) {
            <ng-container
              [ngTemplateOutlet]="blockError"
              [ngTemplateOutletContext]="{ retry: loadTaxonomy }"
            />
          } @else {
            <hlm-skeleton class="mt-2 h-6 w-3/4" />
            <hlm-skeleton class="h-4 w-1/2" />
          }
        </div>
      </section>

      <div class="grid gap-5 lg:grid-cols-[1.3fr_1fr] lg:items-start">
        <!-- Necesitan tu atención -->
        <section
          class="overflow-hidden rounded-xl border border-border bg-card"
          aria-labelledby="attention-title"
        >
          <h2 id="attention-title" class="px-5 pb-3 pt-4 text-[15px] font-semibold">
            <ng-container i18n>Necesitan tu atención</ng-container>
            @if (attentionReady() && attentionCount() > 0) {
              <span
                class="ml-1.5 inline-flex min-w-[22px] justify-center rounded-full bg-danger-soft px-1.5 text-xs font-bold text-danger"
                >{{ attentionCount() }}</span
              >
            }
          </h2>
          @if (!attentionReady()) {
            <div class="flex flex-col gap-2 px-5 pb-4">
              <hlm-skeleton class="h-10 w-full" />
              <hlm-skeleton class="h-10 w-full" />
            </div>
          } @else {
            <ul>
              @if (groupsWithoutCoach().length > 0) {
                <li class="flex items-center gap-3 border-t border-border px-5 py-3 text-sm">
                  <span
                    class="flex size-[30px] flex-none items-center justify-center rounded-lg bg-danger-soft text-danger"
                    aria-hidden="true"
                    >⚠</span
                  >
                  <span class="flex-1">
                    <ng-container i18n>{groupsWithoutCoach().length, plural,
                      =1 {1 grupo sin entrenador}
                      other {{{ groupsWithoutCoach().length }} grupos sin entrenador}
                    }</ng-container>
                    <small class="block text-[12.5px] text-muted-foreground">{{
                      names(groupsWithoutCoach())
                    }}</small>
                  </span>
                  <a
                    routerLink="/club/grupos"
                    class="whitespace-nowrap text-[13px] font-semibold text-primary hover:underline"
                    i18n
                    >Asignar</a
                  >
                </li>
              }
              @if (pendingInvitations().length > 0) {
                <li class="flex items-center gap-3 border-t border-border px-5 py-3 text-sm">
                  <span
                    class="flex size-[30px] flex-none items-center justify-center rounded-lg bg-primary-soft text-primary"
                    aria-hidden="true"
                    >✉</span
                  >
                  <span class="flex-1">
                    <ng-container i18n>{pendingInvitations().length, plural,
                      =1 {1 entrenador no ha aceptado la invitación}
                      other {
                        {{ pendingInvitations().length }} entrenadores no han aceptado la invitación
                      }
                    }</ng-container>
                    <small class="block text-[12.5px] text-muted-foreground">{{
                      invitationsDetail()
                    }}</small>
                  </span>
                  <a
                    routerLink="/coaches"
                    class="whitespace-nowrap text-[13px] font-semibold text-primary hover:underline"
                    i18n
                    >Reenviar</a
                  >
                </li>
              }
              @if (invitedStudents().length > 0) {
                <li class="flex items-center gap-3 border-t border-border px-5 py-3 text-sm">
                  <span
                    class="flex size-[30px] flex-none items-center justify-center rounded-lg bg-primary-soft text-primary"
                    aria-hidden="true"
                    >✉</span
                  >
                  <span class="flex-1">
                    <ng-container i18n>{invitedStudents().length, plural,
                      =1 {1 alumno no ha activado su cuenta}
                      other {{{ invitedStudents().length }} alumnos no han activado su cuenta}
                    }</ng-container>
                    <small class="block text-[12.5px] text-muted-foreground">{{
                      names(invitedStudents())
                    }}</small>
                  </span>
                  <a
                    routerLink="/alumnos"
                    class="whitespace-nowrap text-[13px] font-semibold text-primary hover:underline"
                    i18n
                    >Ver</a
                  >
                </li>
              }
              @if (mergeSuggestions().length > 0) {
                <li class="flex items-center gap-3 border-t border-border px-5 py-3 text-sm">
                  <span
                    class="flex size-[30px] flex-none items-center justify-center rounded-lg bg-primary-soft text-primary"
                    aria-hidden="true"
                    >⇄</span
                  >
                  <span class="flex-1">
                    <ng-container i18n>{mergeSuggestions().length, plural,
                      =1 {1 sugerencia de fusión de grupos}
                      other {{{ mergeSuggestions().length }} sugerencias de fusión de grupos}
                    }</ng-container>
                    <small class="block text-[12.5px] text-muted-foreground" i18n
                      >Grupos muy pequeños o con alumnos casi iguales</small
                    >
                  </span>
                  <a
                    routerLink="/club/grupos"
                    class="whitespace-nowrap text-[13px] font-semibold text-primary hover:underline"
                    i18n
                    >Revisar</a
                  >
                </li>
              }
              @if (pendingDeletions().length > 0) {
                <li class="flex items-center gap-3 border-t border-border px-5 py-3 text-sm">
                  <span
                    class="flex size-[30px] flex-none items-center justify-center rounded-lg bg-danger-soft text-danger"
                    aria-hidden="true"
                    >⏳</span
                  >
                  <span class="flex-1">
                    <ng-container i18n>{pendingDeletions().length, plural,
                      =1 {1 baja en periodo de gracia}
                      other {{{ pendingDeletions().length }} bajas en periodo de gracia}
                    }</ng-container>
                    <small class="block text-[12.5px] text-muted-foreground">{{
                      deletionsDetail()
                    }}</small>
                  </span>
                  <a
                    routerLink="/coaches"
                    class="whitespace-nowrap text-[13px] font-semibold text-primary hover:underline"
                    i18n
                    >Ver</a
                  >
                </li>
              }
            </ul>
            @if (attentionCount() === 0 && !anySourceFailed()) {
              <p
                class="mx-5 mb-4 rounded-xl border border-success-border bg-success-soft px-4 py-3 text-sm font-medium text-success"
                i18n
              >
                ✓ Todo en orden: no hay nada pendiente en el club.
              </p>
            } @else if (anySourceFailed()) {
              <p class="border-t border-border px-5 py-3 text-[13px] text-muted-foreground" i18n>
                Parte de los pendientes no se ha podido cargar; revisa el resumen de arriba.
              </p>
            }
          }
        </section>

        <!-- Actividad de los grupos -->
        <section
          class="overflow-hidden rounded-xl border border-border bg-card"
          aria-labelledby="activity-title"
        >
          <div class="flex items-center justify-between px-5 pb-3 pt-4">
            <h2 id="activity-title" class="text-[15px] font-semibold" i18n>
              Actividad de los grupos
            </h2>
            @if (permissions.can('CLUB_HEALTH', 'LIST')) {
              <a
                routerLink="/club/salud"
                class="text-[13px] font-semibold text-primary hover:underline"
                i18n
                >Ver salud del club →</a
              >
            }
          </div>
          @if (activityRows(); as rows) {
            @if (rows.length === 0) {
              <p class="px-5 pb-4 text-sm text-muted-foreground" i18n>Aún no hay grupos.</p>
            } @else {
              <table class="w-full border-collapse text-[13.5px]">
                <caption class="sr-only" i18n>
                  Grupos con menos actividad reciente
                </caption>
                <thead>
                  <tr class="text-left text-[11.5px] uppercase tracking-wide text-muted-foreground">
                    <th scope="col" class="px-5 py-2 font-bold" i18n>Grupo</th>
                    <th scope="col" class="px-5 py-2 font-bold" i18n>Última actividad</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of rows; track row.id) {
                    <tr class="border-t border-border">
                      <td class="px-5 py-2.5 font-semibold">{{ row.nombre }}</td>
                      <td class="px-5 py-2.5">
                        @if (row.ultimaActividadEn; as reportedAt) {
                          <span [attr.title]="reportedAt">{{ relativeTime(reportedAt) }}</span>
                        } @else {
                          <span class="text-muted-foreground" i18n>Sin actividad</span>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          } @else if (groupsFailed() || activityFailed()) {
            <div class="px-5 pb-4">
              <ng-container
                [ngTemplateOutlet]="blockError"
                [ngTemplateOutletContext]="{ retry: loadGroupsAndActivity }"
              />
            </div>
          } @else {
            <div class="flex flex-col gap-2 px-5 pb-4">
              <hlm-skeleton class="h-8 w-full" />
              <hlm-skeleton class="h-8 w-full" />
              <hlm-skeleton class="h-8 w-full" />
            </div>
          }
        </section>
      </div>

      <!-- Accesos rápidos -->
      @if (allowedShortcuts().length > 0) {
        <section class="rounded-xl border border-border bg-card" aria-labelledby="shortcuts-title">
          <h2 id="shortcuts-title" class="px-5 pb-3 pt-4 text-[15px] font-semibold" i18n>
            Accesos rápidos
          </h2>
          <div class="grid grid-cols-2 gap-3 px-5 pb-5 lg:grid-cols-4">
            @for (s of allowedShortcuts(); track s.link) {
              <a
                [routerLink]="s.link"
                class="flex flex-col gap-0.5 rounded-lg border border-border px-3.5 py-3 text-sm font-semibold hover:border-primary hover:bg-primary-soft"
              >
                {{ s.title }}
                <small class="text-[12.5px] font-normal text-muted-foreground">{{ s.hint }}</small>
              </a>
            }
          </div>
        </section>
      }
    </div>
  `,
})
export class AdminHomeComponent implements OnInit {
  private readonly sessionService = inject(SessionService);
  private readonly clubService = inject(ClubService);
  private readonly coachService = inject(CoachService);
  private readonly studentService = inject(StudentService);
  private readonly groupService = inject(GroupService);
  private readonly taxonomyService = inject(TaxonomyService);
  private readonly clubHealthService = inject(ClubHealthService);
  protected readonly permissions = inject(PermissionsService);

  readonly club = this.clubService.club;
  readonly coaches = this.coachService.coaches;
  readonly students = this.studentService.students;
  readonly groups = this.groupService.groups;

  readonly coachesFailed = signal(false);
  readonly studentsFailed = signal(false);
  readonly groupsFailed = signal(false);
  readonly taxonomyFailed = signal(false);
  readonly activityFailed = signal(false);
  private readonly activity = signal<GroupActivity[] | undefined>(undefined);
  readonly accountsFailed = signal(false);
  readonly suggestionsFailed = signal(false);
  private readonly accounts = signal<CoachAccount[] | undefined>(undefined);
  private readonly suggestions = signal<MergeSuggestion[] | undefined>(undefined);

  readonly firstName = computed(
    () => (this.sessionService.session()?.nombre ?? '').trim().split(/\s+/)[0] ?? '',
  );

  readonly allowedShortcuts = computed(() =>
    SHORTCUTS.filter((s) => this.permissions.can(s.resource, s.action)),
  );

  readonly scopes = computed(() => {
    const scopes = this.allowedShortcuts().map((s) => s.scope);
    if (this.permissions.can('CLUB', 'UPDATE')) {
      scopes.push($localize`Ajustes del club`);
    }
    return scopes;
  });

  readonly invitedCoaches = computed(() =>
    (this.coaches() ?? []).filter((c) => c.estado === 'INVITADO'),
  );
  readonly invitedStudents = computed(() =>
    (this.students() ?? []).filter((s) => s.estado === 'INVITADO'),
  );
  readonly groupsWithoutCoach = computed(() =>
    (this.groups() ?? []).filter((g) => !g.tieneEntrenador),
  );

  /** `null` mientras no hay taxonomía cargada; `undefined` si no hay ninguna carrera futura. */
  readonly nextRace = computed<NextRace | undefined | null>(() => {
    const taxonomy = this.taxonomyService.taxonomy();
    return taxonomy ? findNextRace(taxonomy) : null;
  });

  /** Invitaciones de entrenador sin aceptar, la más antigua primero (es la que más urge reenviar). */
  readonly pendingInvitations = computed(() =>
    (this.accounts() ?? [])
      .filter((c) => c.estado === 'INVITADO')
      .sort((a, b) => (a.invitacionEnviadaEn ?? '').localeCompare(b.invitacionEnviadaEn ?? '')),
  );

  /** Entrenadores en baja durante la gracia, el que antes se suprime primero. */
  readonly pendingDeletions = computed(() =>
    (this.accounts() ?? [])
      .filter((c) => c.estado === 'BAJA')
      .sort((a, b) => (a.supresionEn ?? '').localeCompare(b.supresionEn ?? '')),
  );

  /** «Pablo Martín · enviada hace 9 días»; con varias, la antigüedad es la de la más antigua. */
  readonly invitationsDetail = computed(() => {
    const pending = this.pendingInvitations();
    const oldest = pending[0]?.invitacionEnviadaEn;
    if (!oldest) return this.names(pending);
    const age = sentAgo(oldest);
    return pending.length === 1
      ? `${this.names(pending)} · ${age}`
      : `${this.names(pending)} · ${$localize`la más antigua`} ${age}`;
  });

  /** «Sergio Lara · se elimina el 10 ene»; con varias, la fecha es la de la primera que vence. */
  readonly deletionsDetail = computed(() => {
    const pending = this.pendingDeletions();
    const first = pending[0]?.supresionEn;
    if (!first) return this.names(pending);
    const date = formatLocalDayMonth(first);
    return pending.length === 1
      ? `${this.names(pending)} · ${$localize`se elimina el ${date}:date:`}`
      : `${this.names(pending)} · ${$localize`la primera se elimina el ${date}:date:`}`;
  });

  /**
   * Los pendientes se pintan cuando han respondido (bien o mal) todas sus fuentes; mientras tanto,
   * skeleton. Una fuente caída no impide pintar las otras.
   */
  readonly attentionReady = computed(
    () =>
      (this.accounts() !== undefined || this.accountsFailed()) &&
      (this.students() !== undefined || this.studentsFailed()) &&
      (this.groups() !== undefined || this.groupsFailed()) &&
      (this.suggestions() !== undefined || this.suggestionsFailed()),
  );

  readonly mergeSuggestions = computed(() => this.suggestions() ?? []);

  readonly attentionCount = computed(
    () =>
      [
        this.groupsWithoutCoach(),
        this.pendingInvitations(),
        this.invitedStudents(),
        this.mergeSuggestions(),
        this.pendingDeletions(),
      ].filter((items) => items.length > 0).length,
  );

  readonly anySourceFailed = computed(
    () =>
      this.accountsFailed() ||
      this.studentsFailed() ||
      this.groupsFailed() ||
      this.suggestionsFailed(),
  );

  /** Los cuatro grupos con la actividad más antigua; los que nunca han tenido actividad, primero. */
  readonly activityRows = computed<ActivityRow[] | undefined>(() => {
    const groups = this.groups();
    const activity = this.activity();
    if (!groups || !activity) return undefined;
    const lastByGroup = new Map(activity.map((item) => [item.grupoId, item.ultimaActividadEn]));
    return groups
      .map((g) => ({ id: g.id, nombre: g.nombre, ultimaActividadEn: lastByGroup.get(g.id) }))
      .sort((a, b) => {
        if (a.ultimaActividadEn === b.ultimaActividadEn) return a.nombre.localeCompare(b.nombre);
        if (a.ultimaActividadEn === undefined) return -1;
        if (b.ultimaActividadEn === undefined) return 1;
        return a.ultimaActividadEn.localeCompare(b.ultimaActividadEn);
      })
      .slice(0, 4);
  });

  ngOnInit(): void {
    this.loadCoaches();
    this.loadAccounts();
    this.loadStudents();
    this.loadGroupsAndActivity();
    this.loadMergeSuggestions();
    this.loadTaxonomy();
  }

  // Flechas y no métodos: se pasan como `retry` al bloque de error y tienen que conservar `this`.
  readonly loadCoaches = (): void => this.run(this.coachService.load(), this.coachesFailed);
  readonly loadAccounts = (): void =>
    this.run(
      this.coachService.listAccounts().pipe(tap((list) => this.accounts.set(list))),
      this.accountsFailed,
    );
  readonly loadMergeSuggestions = (): void =>
    this.run(
      this.groupService.loadMergeSuggestions().pipe(tap((list) => this.suggestions.set(list))),
      this.suggestionsFailed,
    );
  readonly loadStudents = (): void => this.run(this.studentService.load(), this.studentsFailed);
  readonly loadTaxonomy = (): void => this.run(this.taxonomyService.load(), this.taxonomyFailed);
  readonly loadGroupsAndActivity = (): void => {
    this.activity.set(undefined);
    this.run(this.groupService.load(), this.groupsFailed);
    this.run(
      this.clubHealthService.getGroupActivity().pipe(tap((items) => this.activity.set(items))),
      this.activityFailed,
    );
  };

  /** Nombres separados por « · », cortando a los tres primeros para no desbordar la línea. */
  names(items: readonly { nombre: string }[]): string {
    const shown = items.slice(0, 3).map((i) => i.nombre);
    const rest = items.length - shown.length;
    return rest > 0 ? `${shown.join(' · ')} · +${rest}` : shown.join(' · ');
  }

  relativeTime(iso: string): string {
    return formatRelativeShortEs(iso);
  }

  formatRaceDate(iso: string): string {
    const [, month, day] = iso.split('-').map(Number);
    return `${day} ${MONTHS_SHORT_ES[month - 1]}`;
  }

  private run(source: Observable<unknown>, failed: WritableSignal<boolean>): void {
    failed.set(false);
    source.subscribe({ error: () => failed.set(true) });
  }
}
