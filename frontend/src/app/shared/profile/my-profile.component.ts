import { HttpErrorResponse } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { PasswordStrengthComponent } from '../password-strength/password-strength.component';
import { ClubService } from '../../core/club.service';
import { PermissionsService } from '../../core/permissions.service';
import { SessionService } from '../../core/session.service';
import { ToastService } from '../../core/toast.service';
import { fieldOf, messageForError } from '../../core/api/error-codes';

/** Rechaza los nombres compuestos solo de espacios (el backend los trata como vacíos). */
function notBlank(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && control.value.trim().length === 0
    ? { required: true }
    : null;
}

/** Validador de grupo: la repetición debe coincidir con la contraseña nueva. */
function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const password = group.get('newPassword')?.value;
  const repeat = group.get('repeat')?.value;
  return !repeat || password === repeat ? null : { mismatch: true };
}

/**
 * «Mi perfil» (maqueta `docs/diseno/navegacion-y-perfil.html`): datos de la persona de la sesión y
 * cambio de su contraseña. Es la página `/mi-perfil` de ADMIN y ENTRENADOR, y la «Mi cuenta» del
 * alumno la incrusta sin título (`showTitle = false`) encima de su consentimiento: así los tres roles
 * ven las mismas tarjetas. Vive en `shared/` porque la usan dos features.
 *
 * - **Nombre**: editable solo con `PROFILE:UPDATE` (hoy, el ADMIN). Al entrenador se le muestra de
 *   solo lectura: su nombre está replicado en otros módulos y no hay evento que propague el cambio.
 *   Al guardar, el servicio refresca la sesión y la barra superior lo muestra sin recargar.
 * - **Email**: solo lectura; es la identidad de acceso.
 * - **Rol y club**: desplegables deshabilitados que enseñan los valores posibles con el actual
 *   seleccionado; no hay operación para cambiarlos.
 * - **Contraseña**: cualquier rol. El backend cierra las demás sesiones y deja abierta esta. Una
 *   contraseña actual incorrecta vuelve como 400 sobre `currentPassword` (no 401, que llevaría al
 *   login) y se pinta bajo su campo.
 */
@Component({
  selector: 'rc-my-profile',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    HlmButton,
    HlmInput,
    HlmLabel,
    HlmSpinner,
    ...HlmSelectImports,
    PasswordStrengthComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-2xl">
      @if (showTitle()) {
        <div class="mb-6">
          <h1 class="text-2xl font-semibold tracking-[-0.3px]" i18n>Mi perfil</h1>
          <p class="mt-1 text-sm text-muted-foreground" i18n>Tus datos de acceso a Runcriticon.</p>
        </div>
      }

      <div class="flex flex-col gap-5">
        <section
          class="rounded-xl border border-border bg-card p-5"
          aria-labelledby="datos-title"
          data-testid="profile-data"
        >
          <h2 id="datos-title" class="text-base font-semibold" i18n>Datos personales</h2>
          <p class="text-[13px] text-muted-foreground" i18n>
            Tu nombre es el que ven los entrenadores y alumnos del club.
          </p>

          <form [formGroup]="nameForm" (ngSubmit)="saveName()" class="mt-4 flex flex-col gap-4">
            <div class="flex flex-col gap-1.5">
              <label hlmLabel for="nombre" i18n>Nombre</label>
              <input
                hlmInput
                id="nombre"
                formControlName="nombre"
                autocomplete="name"
                [readOnly]="!canEditName()"
                [attr.aria-describedby]="canEditName() ? null : 'nombre-ayuda'"
                [attr.aria-invalid]="nameError() ? true : null"
              />
              @if (nameError(); as error) {
                <p class="text-xs text-danger">{{ error }}</p>
              }
              @if (!canEditName()) {
                <p id="nombre-ayuda" class="text-xs text-muted-foreground" i18n>
                  Para cambiarlo, pídeselo a la administración del club.
                </p>
              }
            </div>

            <div class="flex flex-col gap-1.5">
              <label hlmLabel for="email" i18n>Email</label>
              <input
                hlmInput
                id="email"
                [value]="session()?.email ?? ''"
                readonly
                [attr.aria-describedby]="'email-ayuda'"
              />
              <p id="email-ayuda" class="text-xs text-muted-foreground" i18n>
                Es tu usuario de acceso y no se puede cambiar desde aquí.
              </p>
            </div>

            <!--
              Desplegables deshabilitados a propósito: enseñan los valores posibles, pero nadie
              cambia su propio rol (rol único por usuario, ADR-0003) y el club es uno solo.
            -->
            <div class="grid gap-4 sm:grid-cols-2">
              <div class="flex flex-col gap-1.5">
                <label hlmLabel for="rol" i18n>Rol</label>
                <hlm-select
                  [value]="session()?.role ?? ''"
                  [itemToString]="roleToString"
                  [disabled]="true"
                >
                  <hlm-select-trigger class="w-full" [buttonId]="'rol'">
                    <hlm-select-value />
                  </hlm-select-trigger>
                  <hlm-select-content *hlmSelectPortal label="Rol" i18n-label>
                    @for (role of roles; track role.value) {
                      <hlm-select-item [value]="role.value">{{ role.label }}</hlm-select-item>
                    }
                  </hlm-select-content>
                </hlm-select>
              </div>
              <div class="flex flex-col gap-1.5">
                <label hlmLabel for="club" i18n>Club</label>
                <hlm-select
                  [value]="club()?.id ?? ''"
                  [itemToString]="clubToString"
                  [disabled]="true"
                >
                  <hlm-select-trigger class="w-full" [buttonId]="'club'">
                    <hlm-select-value />
                  </hlm-select-trigger>
                  <hlm-select-content *hlmSelectPortal label="Club" i18n-label>
                    @if (club(); as c) {
                      <hlm-select-item [value]="c.id">{{ c.nombre }}</hlm-select-item>
                    }
                  </hlm-select-content>
                </hlm-select>
              </div>
            </div>

            @if (canEditName()) {
              <div class="flex justify-end">
                <button
                  hlmBtn
                  type="submit"
                  [disabled]="nameForm.invalid || nameForm.pristine || savingName()"
                >
                  @if (savingName()) {
                    <hlm-spinner aria-label="Guardando" i18n-aria-label />
                  }
                  <span i18n>Guardar cambios</span>
                </button>
              </div>
            }
          </form>
        </section>

        <section
          class="rounded-xl border border-border bg-card p-5"
          aria-labelledby="pwd-title"
          data-testid="profile-password"
        >
          <h2 id="pwd-title" class="text-base font-semibold" i18n>Contraseña</h2>
          <p class="text-[13px] text-muted-foreground" i18n>
            Al cambiarla se cierran tus sesiones en otros dispositivos; esta sigue abierta.
          </p>

          <form
            [formGroup]="passwordForm"
            (ngSubmit)="changePassword()"
            class="mt-4 flex flex-col gap-4"
          >
            <div class="flex flex-col gap-1.5">
              <label hlmLabel for="pwd-actual" i18n>Contraseña actual</label>
              <input
                hlmInput
                id="pwd-actual"
                type="password"
                formControlName="currentPassword"
                autocomplete="current-password"
                [attr.aria-invalid]="currentPasswordError() ? true : null"
                [attr.aria-describedby]="currentPasswordError() ? 'pwd-actual-error' : null"
              />
              @if (currentPasswordError(); as error) {
                <p id="pwd-actual-error" class="text-xs text-danger">{{ error }}</p>
              }
            </div>

            <div class="flex flex-col gap-1.5">
              <label hlmLabel for="pwd-nueva" i18n>Contraseña nueva</label>
              <input
                hlmInput
                id="pwd-nueva"
                type="password"
                formControlName="newPassword"
                autocomplete="new-password"
                [attr.aria-invalid]="newPasswordBackendError() ? true : null"
                [attr.aria-describedby]="
                  newPasswordBackendError() ? 'pwd-nueva-error' : 'pwd-ayuda'
                "
              />
              @if (newPasswordBackendError(); as error) {
                <p id="pwd-nueva-error" class="text-xs text-danger">{{ error }}</p>
              } @else {
                <p id="pwd-ayuda" class="text-xs text-muted-foreground" i18n>
                  Entre 12 y 128 caracteres. Sin tu nombre ni tu email, y distinta de las últimas
                  que has usado.
                </p>
              }
            </div>

            <div class="flex flex-col gap-1.5">
              <label hlmLabel for="pwd-repite" i18n>Repite la contraseña nueva</label>
              <input
                hlmInput
                id="pwd-repite"
                type="password"
                formControlName="repeat"
                autocomplete="new-password"
              />
            </div>

            <rc-password-strength [password]="newPasswordValue()" [confirm]="repeatValue()" />

            @if (passwordError(); as error) {
              <p class="text-sm text-danger" role="alert">{{ error }}</p>
            }

            <div class="flex justify-end">
              <button hlmBtn type="submit" [disabled]="passwordForm.invalid || savingPassword()">
                @if (savingPassword()) {
                  <hlm-spinner aria-label="Guardando" i18n-aria-label />
                }
                <span i18n>Cambiar contraseña</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  `,
})
export class MyProfileComponent {
  private readonly fb = inject(FormBuilder);
  private readonly sessionService = inject(SessionService);
  private readonly clubService = inject(ClubService);
  private readonly permissions = inject(PermissionsService);
  private readonly toast = inject(ToastService);

  /** Con `false`, quien la incrusta pone su propio título (la «Mi cuenta» del alumno). */
  readonly showTitle = input(true);

  readonly session = this.sessionService.session;
  readonly club = this.clubService.club;
  readonly canEditName = computed(() => this.permissions.can('PROFILE', 'UPDATE'));

  readonly savingName = signal(false);
  readonly nameBackendError = signal<string | null>(null);
  readonly savingPassword = signal(false);
  readonly currentPasswordError = signal<string | null>(null);
  readonly newPasswordBackendError = signal<string | null>(null);
  readonly passwordError = signal<string | null>(null);

  readonly nameForm = this.fb.nonNullable.group({
    // Espeja el contrato (`Nombre`: 1–200).
    nombre: ['', [Validators.required, notBlank, Validators.maxLength(200)]],
  });

  readonly passwordForm = this.fb.nonNullable.group(
    {
      currentPassword: ['', [Validators.required, Validators.maxLength(128)]],
      newPassword: ['', [Validators.required, Validators.minLength(12), Validators.maxLength(128)]],
      repeat: ['', [Validators.required]],
    },
    { validators: passwordsMatch },
  );

  readonly roles = [
    { value: 'ADMIN', label: $localize`Administración del club` },
    { value: 'ENTRENADOR', label: $localize`Entrenador` },
    { value: 'ALUMNO', label: $localize`Alumno` },
  ];

  readonly roleToString = (value: string) =>
    this.roles.find((role) => role.value === value)?.label ?? '';
  readonly clubToString = () => this.club()?.nombre ?? '';

  constructor() {
    // La sesión ya está cargada (la exige el guard), pero se sincroniza con un effect para recoger
    // también el nombre nuevo tras guardarlo.
    effect(() => {
      const nombre = this.session()?.nombre;
      if (nombre !== undefined) {
        this.nameForm.controls.nombre.setValue(nombre);
        this.nameForm.markAsPristine();
      }
    });
  }

  readonly nameError = computed(() => this.nameBackendError());

  /** Valores en vivo para el medidor de requisitos (mismo que activación y caducidad). */
  readonly newPasswordValue = toSignal(this.passwordForm.controls.newPassword.valueChanges, {
    initialValue: '',
  });
  readonly repeatValue = toSignal(this.passwordForm.controls.repeat.valueChanges, {
    initialValue: '',
  });

  saveName(): void {
    if (this.nameForm.invalid || !this.canEditName()) return;
    this.savingName.set(true);
    this.nameBackendError.set(null);
    this.sessionService.updateMyName(this.nameForm.getRawValue().nombre).subscribe({
      next: () => {
        this.savingName.set(false);
        this.toast.success($localize`Nombre actualizado.`);
      },
      error: (err: unknown) => {
        this.savingName.set(false);
        // El 403 ya lo avisa el interceptor global con su toast; no duplicamos el mensaje.
        if (err instanceof HttpErrorResponse && err.status === 403) return;
        this.nameBackendError.set(
          fieldOf(err) === 'nombre'
            ? $localize`Revisa el nombre: no puede quedar vacío ni pasar de 200 caracteres.`
            : messageForError(err),
        );
      },
    });
  }

  changePassword(): void {
    if (this.passwordForm.invalid) return;
    this.savingPassword.set(true);
    this.currentPasswordError.set(null);
    this.newPasswordBackendError.set(null);
    this.passwordError.set(null);
    const { currentPassword, newPassword } = this.passwordForm.getRawValue();
    this.sessionService.changeMyPassword(currentPassword, newPassword).subscribe({
      next: () => {
        this.savingPassword.set(false);
        this.passwordForm.reset();
        this.toast.success($localize`Contraseña cambiada. Tus otras sesiones se han cerrado.`);
      },
      error: (err: unknown) => {
        this.savingPassword.set(false);
        const field = fieldOf(err);
        if (field === 'currentPassword') {
          this.currentPasswordError.set(messageForError(err));
        } else if (field === 'password') {
          this.newPasswordBackendError.set(messageForError(err));
        } else {
          this.passwordError.set(messageForError(err));
        }
      },
    });
  }
}
