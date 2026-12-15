import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { MyProfileComponent } from './my-profile.component';
import { Club, ClubService } from '../../../core/club.service';
import { PermissionsService } from '../../../core/permissions.service';
import { Session, SessionService } from '../../../core/session.service';
import { ToastService } from '../../../core/toast.service';

function badRequest(field: string, message: string): HttpErrorResponse {
  return new HttpErrorResponse({
    status: 400,
    error: { code: 'INVALID_INPUT', field, message },
  });
}

describe('MyProfileComponent', () => {
  let fixture: ComponentFixture<MyProfileComponent>;
  let root: HTMLElement;

  const session = signal<Session | null>(null);
  const club = signal<Club | null | undefined>({
    id: 'club-1',
    nombre: 'Club Atletismo Pinares',
    slug: null,
  });
  const sessionMock = {
    session,
    updateMyName: jest.fn(),
    changeMyPassword: jest.fn(),
  };
  const permissionsMock = { can: jest.fn() };
  const toastMock = { success: jest.fn(), error: jest.fn() };

  async function crear(role: 'ADMIN' | 'ENTRENADOR' = 'ADMIN'): Promise<void> {
    session.set({
      userId: 'u-1',
      clubId: 'club-1',
      role,
      nombre: 'Laura Gómez',
      email: 'laura@club.local',
    });
    permissionsMock.can.mockImplementation(
      (resource: string, action: string) =>
        role === 'ADMIN' && resource === 'PROFILE' && action === 'UPDATE',
    );
    await TestBed.configureTestingModule({
      imports: [MyProfileComponent],
      providers: [
        { provide: SessionService, useValue: sessionMock },
        { provide: ClubService, useValue: { club } },
        { provide: PermissionsService, useValue: permissionsMock },
        { provide: ToastService, useValue: toastMock },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(MyProfileComponent);
    fixture.detectChanges();
    root = fixture.nativeElement;
  }

  function input(id: string): HTMLInputElement {
    return root.querySelector(`#${id}`) as HTMLInputElement;
  }

  function type(id: string, value: string): void {
    const el = input(id);
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function submit(testId: string): void {
    root.querySelector(`[data-testid="${testId}"] form`)!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  function fillPassword(): void {
    type('pwd-actual', 'actual-123456');
    type('pwd-nueva', 'una-clave-bien-larga');
    type('pwd-repite', 'una-clave-bien-larga');
  }

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.resetTestingModule();
  });

  it('muestra nombre, email, rol y club de la sesión', async () => {
    await crear();

    expect(input('nombre').value).toBe('Laura Gómez');
    expect(input('email').value).toBe('laura@club.local');
    expect(input('email').readOnly).toBe(true);
    const rol = root.querySelector('#rol') as HTMLButtonElement;
    const clubSelect = root.querySelector('#club') as HTMLButtonElement;
    expect(rol.textContent?.trim()).toBe('Administración del club');
    expect(rol.disabled).toBe(true);
    expect(clubSelect.textContent?.trim()).toBe('Club Atletismo Pinares');
    expect(clubSelect.disabled).toBe(true);
  });

  it('el admin guarda su nombre y se avisa con un toast', async () => {
    await crear();
    sessionMock.updateMyName.mockReturnValue(of(session()));

    type('nombre', 'Laura Gómez Pinto');
    submit('profile-data');

    expect(sessionMock.updateMyName).toHaveBeenCalledWith('Laura Gómez Pinto');
    expect(toastMock.success).toHaveBeenCalledWith('Nombre actualizado.');
  });

  it('el entrenador ve su nombre de solo lectura y sin botón de guardar', async () => {
    await crear('ENTRENADOR');

    expect(input('nombre').readOnly).toBe(true);
    expect(root.textContent).toContain('Para cambiarlo, pídeselo a la administración del club.');
    expect(root.textContent).not.toContain('Guardar cambios');
    expect(root.textContent).toContain('Cambiar contraseña');
  });

  it('cambia la contraseña, vacía el formulario y avisa del cierre de otras sesiones', async () => {
    await crear();
    sessionMock.changeMyPassword.mockReturnValue(of(undefined));

    fillPassword();
    submit('profile-password');

    expect(sessionMock.changeMyPassword).toHaveBeenCalledWith(
      'actual-123456',
      'una-clave-bien-larga',
    );
    expect(toastMock.success).toHaveBeenCalledWith(
      'Contraseña cambiada. Tus otras sesiones se han cerrado.',
    );
    expect(input('pwd-actual').value).toBe('');
  });

  it('una contraseña actual incorrecta se pinta bajo su campo', async () => {
    await crear();
    sessionMock.changeMyPassword.mockReturnValue(
      throwError(() => badRequest('currentPassword', 'incorrect')),
    );

    fillPassword();
    submit('profile-password');

    expect(root.querySelector('#pwd-actual-error')?.textContent?.trim()).toBe(
      'La contraseña actual no es correcta.',
    );
    expect(input('pwd-actual').getAttribute('aria-invalid')).toBe('true');
  });

  it('un rechazo de la política se pinta bajo la contraseña nueva', async () => {
    await crear();
    sessionMock.changeMyPassword.mockReturnValue(
      throwError(() => badRequest('password', 'reused')),
    );

    fillPassword();
    submit('profile-password');

    expect(root.querySelector('#pwd-nueva-error')?.textContent?.trim()).toBe(
      'No puedes reutilizar una de tus últimas contraseñas.',
    );
  });

  it('muestra el medidor de requisitos y no deja enviar sin cumplirlos', async () => {
    await crear();

    type('pwd-nueva', 'corta');
    type('pwd-repite', 'otra');

    expect(root.querySelector('rc-password-strength')?.textContent).toContain(
      'Al menos 12 caracteres',
    );
    const boton = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Cambiar contraseña'),
    );
    expect(boton?.disabled).toBe(true);
  });
});
