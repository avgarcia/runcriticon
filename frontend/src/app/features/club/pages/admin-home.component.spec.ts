import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ClubHealthService } from '../../../core/club-health.service';
import { ClubService } from '../../../core/club.service';
import { CoachAccount, CoachService, CoachWorkload } from '../../../core/coach.service';
import { GroupService, GroupSummary } from '../../../core/group.service';
import { PermissionsService } from '../../../core/permissions.service';
import { Session, SessionService } from '../../../core/session.service';
import { StudentService, StudentSummary } from '../../../core/student.service';
import { Taxonomy, TaxonomyService } from '../../../core/taxonomy.service';
import { AdminHomeComponent } from './admin-home.component';

describe('AdminHomeComponent', () => {
  const session = signal<Session | null>({
    userId: 'u-1',
    clubId: 'club-1',
    role: 'ADMIN',
    nombre: 'Laura Gómez',
  });
  const club = signal<{ id: string; nombre: string; slug: null } | undefined>({
    id: 'club-1',
    nombre: 'Club Atletismo Pinares',
    slug: null,
  });
  const coaches = signal<CoachWorkload[] | undefined>(undefined);
  const students = signal<StudentSummary[] | undefined>(undefined);
  const groups = signal<GroupSummary[] | undefined>(undefined);
  const taxonomy = signal<Taxonomy | undefined>(undefined);

  const coachMock = { coaches, load: jest.fn(), listAccounts: jest.fn() };
  const studentMock = { students, load: jest.fn() };
  const groupMock = { groups, load: jest.fn(), loadMergeSuggestions: jest.fn() };
  const taxonomyMock = { taxonomy, load: jest.fn() };
  const clubHealthMock = { getGroupActivity: jest.fn() };
  const permissionsMock = { can: jest.fn() };

  let fixture: ComponentFixture<AdminHomeComponent>;
  let component: AdminHomeComponent;

  /** Mock de `load()` que, como el servicio real, publica en su signal lo que devuelve. */
  function loads<T>(target: { set(v: T): void }, value: T) {
    return () => {
      target.set(value);
      return of(value);
    };
  }

  const coach = (o: Partial<CoachWorkload> = {}): CoachWorkload => ({
    id: 'c-1',
    nombre: 'Carlos Ferrer',
    email: 'carlos@club.local',
    estado: 'ACTIVO',
    grupos: [],
    totalAlumnos: 0,
    ...o,
  });
  const account = (o: Partial<CoachAccount> = {}): CoachAccount => ({
    id: 'c-1',
    nombre: 'Carlos Ferrer',
    email: 'carlos@club.local',
    estado: 'ACTIVO',
    ...o,
  });
  const student = (o: Partial<StudentSummary> = {}): StudentSummary => ({
    id: 's-1',
    nombre: 'Ana Ruiz',
    email: 'ana@club.local',
    estado: 'ACTIVO',
    valores: [],
    ...o,
  });
  const group = (o: Partial<GroupSummary> = {}): GroupSummary => ({
    id: 'g-1',
    nombre: 'Trail finde',
    valores: [],
    totalAlumnos: 6,
    tieneEntrenador: true,
    ...o,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-12-14T10:00:00'));
    coaches.set(undefined);
    students.set(undefined);
    groups.set(undefined);
    taxonomy.set(undefined);
    permissionsMock.can.mockReturnValue(true);
    coachMock.load.mockImplementation(loads(coaches, [coach()]));
    studentMock.load.mockImplementation(loads(students, [student()]));
    groupMock.load.mockImplementation(loads(groups, [group()]));
    coachMock.listAccounts.mockReturnValue(of([account()]));
    groupMock.loadMergeSuggestions.mockReturnValue(of([]));
    taxonomyMock.load.mockImplementation(loads(taxonomy, { tags: [] }));
    clubHealthMock.getGroupActivity.mockReturnValue(of([]));
  });

  afterEach(() => jest.useRealTimers());

  async function crear(): Promise<void> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [AdminHomeComponent],
      providers: [
        provideRouter([]),
        { provide: SessionService, useValue: { session } },
        { provide: ClubService, useValue: { club } },
        { provide: CoachService, useValue: coachMock },
        { provide: StudentService, useValue: studentMock },
        { provide: GroupService, useValue: groupMock },
        { provide: TaxonomyService, useValue: taxonomyMock },
        { provide: ClubHealthService, useValue: clubHealthMock },
        { provide: PermissionsService, useValue: permissionsMock },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminHomeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  it('saluda por el nombre y dice qué club gestiona y con qué rol', async () => {
    await crear();

    expect(text()).toContain('Hola, Laura');
    expect(text()).toContain('Club Atletismo Pinares');
    expect(text()).toContain('Administración');
  });

  it('las píldoras de alcance y los accesos rápidos siguen a los permisos', async () => {
    permissionsMock.can.mockImplementation(
      (r: string, a: string) => r === 'COACH' && a === 'INVITE',
    );
    await crear();

    expect(component.scopes()).toEqual(['Invitar entrenadores']);
    expect(component.allowedShortcuts().map((s) => s.link)).toEqual(['/coaches']);
    expect(text()).not.toContain('Editar taxonomía');
  });

  it('resume entrenadores, alumnos y grupos con lo que tienen pendiente', async () => {
    coachMock.load.mockImplementation(
      loads(coaches, [coach(), coach({ id: 'c-2', nombre: 'Pablo Martín', estado: 'INVITADO' })]),
    );
    studentMock.load.mockImplementation(
      loads(students, [student(), student({ id: 's-2', estado: 'INVITADO' })]),
    );
    groupMock.load.mockImplementation(
      loads(groups, [group(), group({ id: 'g-2', nombre: 'Iniciación', tieneEntrenador: false })]),
    );
    await crear();

    const kpi = (id: string) =>
      (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`)?.textContent;
    expect(kpi('kpi-coaches')).toContain('2');
    expect(kpi('kpi-coaches')).toContain('1 invitación sin aceptar');
    expect(kpi('kpi-students')).toContain('1 sin activar la cuenta');
    expect(kpi('kpi-groups')).toContain('1 sin entrenador');
    expect(component.attentionCount()).toBe(2);
    expect(text()).toContain('Iniciación');
  });

  it('las invitaciones sin aceptar dicen cuánto lleva la más antigua', async () => {
    coachMock.listAccounts.mockReturnValue(
      of([
        account({
          id: 'c-2',
          nombre: 'Pablo Martín',
          estado: 'INVITADO',
          invitacionEnviadaEn: '2026-12-05T09:00:00Z',
        }),
        account({
          id: 'c-3',
          nombre: 'Eva Soler',
          estado: 'INVITADO',
          invitacionEnviadaEn: '2026-12-13T09:00:00Z',
        }),
      ]),
    );
    await crear();

    expect(text()).toContain('2 entrenadores no han aceptado la invitación');
    expect(component.invitationsDetail()).toBe(
      'Pablo Martín · Eva Soler · la más antigua enviada hace 9 días',
    );
  });

  it('una sola invitación dice su antigüedad sin más', async () => {
    coachMock.listAccounts.mockReturnValue(
      of([
        account({
          nombre: 'Pablo Martín',
          estado: 'INVITADO',
          invitacionEnviadaEn: '2026-12-13T09:00:00Z',
        }),
      ]),
    );
    await crear();

    expect(component.invitationsDetail()).toBe('Pablo Martín · enviada ayer');
  });

  it('las bajas en gracia dicen cuándo se suprime la primera', async () => {
    coachMock.listAccounts.mockReturnValue(
      of([account({ nombre: 'Sergio Lara', estado: 'BAJA', supresionEn: '2027-01-10T09:00:00Z' })]),
    );
    await crear();

    expect(text()).toContain('1 baja en periodo de gracia');
    expect(component.deletionsDetail()).toBe('Sergio Lara · se elimina el 10 ene');
  });

  it('las sugerencias de fusión se cuentan y llevan a Grupos', async () => {
    groupMock.loadMergeSuggestions.mockReturnValue(
      of([
        {
          tipo: 'MICRO',
          grupoIdA: 'g-1',
          grupoNombreA: 'Trail finde',
          grupoIdB: 'g-1',
          grupoNombreB: 'Trail finde',
          calculadoEn: '2026-12-14T08:00:00Z',
        },
      ]),
    );
    await crear();

    expect(text()).toContain('1 sugerencia de fusión de grupos');
    expect(component.attentionCount()).toBe(1);
  });

  it('sin pendientes dice que todo está en orden', async () => {
    await crear();

    expect(component.attentionCount()).toBe(0);
    expect(text()).toContain('Todo en orden');
  });

  it('si falla una fuente, su bloque ofrece reintentar y el resto sigue visible', async () => {
    coachMock.load.mockReturnValue(throwError(() => new Error('500')));
    await crear();

    expect(component.coachesFailed()).toBe(true);
    expect(text()).toContain('No se pudo cargar.');
    expect(text()).toContain('Alumnos');

    coachMock.load.mockImplementation(loads(coaches, [coach()]));
    component.loadCoaches();
    fixture.detectChanges();

    expect(component.coachesFailed()).toBe(false);
    expect(text()).not.toContain('No se pudo cargar.');
  });

  it('si fallan las cuentas de entrenadores, no dice que todo está en orden', async () => {
    coachMock.listAccounts.mockReturnValue(throwError(() => new Error('500')));
    await crear();

    expect(component.accountsFailed()).toBe(true);
    expect(text()).not.toContain('Todo en orden');
    expect(text()).toContain('Parte de los pendientes no se ha podido cargar');
  });

  it('ordena la actividad poniendo primero los grupos sin actividad y luego los más antiguos', async () => {
    groupMock.load.mockImplementation(
      loads(groups, [
        group({ id: 'g-1', nombre: 'Reciente' }),
        group({ id: 'g-2', nombre: 'Antiguo' }),
        group({ id: 'g-3', nombre: 'Nunca' }),
      ]),
    );
    clubHealthMock.getGroupActivity.mockReturnValue(
      of([
        { grupoId: 'g-1', ultimaActividadEn: '2026-12-14T08:00:00Z' },
        { grupoId: 'g-2', ultimaActividadEn: '2026-12-11T08:00:00Z' },
      ]),
    );
    await crear();

    expect(component.activityRows()?.map((r) => r.nombre)).toEqual([
      'Nunca',
      'Antiguo',
      'Reciente',
    ]);
    expect(text()).toContain('Sin actividad');
  });

  it('muestra la próxima carrera del catálogo con los días que faltan', async () => {
    taxonomyMock.load.mockImplementation(
      loads(taxonomy, {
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
      } as Taxonomy),
    );
    await crear();

    const kpi = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="kpi-next-race"]',
    )?.textContent;
    expect(kpi).toContain('Medio Maratón Castellón');
    expect(kpi).toContain('24 ene');
    expect(kpi).toContain('faltan 41 días');
  });

  it('sin carreras futuras lo dice en vez de dejar la tarjeta vacía', async () => {
    await crear();

    expect(text()).toContain('No hay carreras próximas en el catálogo.');
  });
});
