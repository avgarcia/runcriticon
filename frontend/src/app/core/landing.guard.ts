import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { Session, SessionService } from './session.service';

/**
 * Reparte a cada rol a su pantalla de inicio desde `/`: el ALUMNO a `/mi-plan` y el ADMIN a
 * `/inicio`, su panel del club. El ENTRENADOR sigue viendo `HomeComponent` (el placeholder de H0)
 * hasta que tenga inicio propio.
 *
 * Va en la ruta hija `path: ''` del shell, no en el `path: ''` padre: `authGuard` ya garantiza sesión
 * cargada antes de llegar aquí, así que `session()` nunca es `null` en este punto. Si aun así la carga
 * fallara, se manda a `/login` en vez de dejar la navegación colgada con un error sin capturar.
 */
export const landingGuard: CanActivateFn = () => {
  const session = inject(SessionService);
  const router = inject(Router);
  const route = (s: Session): true | UrlTree => {
    switch (s.role) {
      case 'ALUMNO':
        return router.createUrlTree(['/mi-plan']);
      case 'ADMIN':
        return router.createUrlTree(['/inicio']);
      default:
        return true;
    }
  };
  const s = session.session();
  if (s !== null) {
    return route(s);
  }
  return session.loadCurrent().pipe(
    map(route),
    catchError(() => of(router.createUrlTree(['/login']))),
  );
};
