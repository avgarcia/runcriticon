import { HttpErrorResponse } from '@angular/common/http';
import { ERROR_MESSAGES, fieldOf, messageForError } from './error-codes';

describe('error-codes', () => {
  describe('messageForError', () => {
    it('traduce un código conocido al mensaje del catálogo', () => {
      const err = new HttpErrorResponse({ status: 400, error: { code: 'INVALID_INPUT' } });
      expect(messageForError(err)).toBe('Revisa los datos introducidos.');
    });

    it('nunca devuelve el message crudo del backend', () => {
      const err = new HttpErrorResponse({
        status: 400,
        error: { code: 'INVALID_INPUT', message: 'texto interno del backend' },
      });
      expect(messageForError(err)).not.toBe('texto interno del backend');
    });

    it('lee el cuerpo de error que llega como texto JSON (operaciones 204, responseType text)', () => {
      const err = new HttpErrorResponse({
        status: 400,
        error: JSON.stringify({
          code: 'INVALID_INPUT',
          field: 'currentPassword',
          message: 'incorrect',
        }),
      });
      expect(messageForError(err)).toBe('La contraseña actual no es correcta.');
      expect(fieldOf(err)).toBe('currentPassword');
    });

    it('un cuerpo de texto que no es JSON cae al fallback', () => {
      const err = new HttpErrorResponse({ status: 502, error: '<html>Bad Gateway</html>' });
      expect(messageForError(err)).toBe(
        'No se ha podido completar la operación. Inténtalo de nuevo.',
      );
    });

    it('cae al mensaje de fallback ante un código desconocido', () => {
      const err = new HttpErrorResponse({ status: 418, error: { code: 'SOY_UNA_TETERA' } });
      expect(messageForError(err)).toBe(
        'No se ha podido completar la operación. Inténtalo de nuevo.',
      );
    });

    it('cae al mensaje de fallback si el error no es un HttpErrorResponse', () => {
      expect(messageForError(new Error('boom'))).toBe(
        'No se ha podido completar la operación. Inténtalo de nuevo.',
      );
    });
  });

  describe('códigos de la taxonomía', () => {
    // El backend los emite en `clubtaxonomia/infrastructure/rest/mappers/ErrorMapper.kt`. Si uno se
    // queda fuera del catálogo, el usuario ve el mensaje de fallback en vez del específico.
    it.each([
      'TAG_KEY_NOT_FOUND',
      'TAG_VALUE_NOT_FOUND',
      'TAG_VALUE_NOT_ASSIGNABLE',
      'TAG_KEY_ARCHIVED',
      'DUPLICATE_LABEL',
      'LABEL_BLANK',
      'LABEL_TOO_LONG',
    ])('%s tiene mensaje propio, no el de fallback', (code) => {
      const err = new HttpErrorResponse({ status: 409, error: { code } });
      expect(ERROR_MESSAGES[code]).toBeDefined();
      expect(messageForError(err)).toBe(ERROR_MESSAGES[code]);
    });

    it('DUPLICATE_LABEL conserva el campo que lo originó', () => {
      const err = new HttpErrorResponse({
        status: 409,
        error: { code: 'DUPLICATE_LABEL', field: 'nombre' },
      });
      expect(fieldOf(err)).toBe('nombre');
    });
  });

  describe('resolución en cascada por motivo', () => {
    it('usa la clave específica `code:field:message` cuando existe', () => {
      const err = new HttpErrorResponse({
        status: 400,
        error: { code: 'INVALID_INPUT', field: 'nombre', message: 'too_long' },
      });
      expect(messageForError(err)).toBe('El nombre del club no puede pasar de 200 caracteres.');
    });

    it('cae a la clave `code:message` sin campo cuando no hay una específica de campo', () => {
      const err = new HttpErrorResponse({
        status: 400,
        error: { code: 'INVALID_INPUT', field: 'otroCampo', message: 'too_long' },
      });
      expect(messageForError(err)).toBe('El valor es demasiado largo.');
    });

    it('un motivo distinto para el mismo campo produce un mensaje distinto', () => {
      const err = new HttpErrorResponse({
        status: 400,
        error: { code: 'INVALID_INPUT', field: 'nombre', message: 'blank' },
      });
      expect(messageForError(err)).toBe('El nombre del club no puede quedar vacío.');
    });

    it('cae al `code` genérico cuando el motivo es desconocido, sin romper nada', () => {
      const err = new HttpErrorResponse({
        status: 400,
        error: { code: 'INVALID_INPUT', field: 'nombre', message: 'motivo_nuevo_sin_traducir' },
      });
      expect(messageForError(err)).toBe('Revisa los datos introducidos.');
    });
  });

  describe('fieldOf', () => {
    it('devuelve el campo cuando el backend lo indica', () => {
      const err = new HttpErrorResponse({
        status: 400,
        error: { code: 'INVALID_INPUT', field: 'email' },
      });
      expect(fieldOf(err)).toBe('email');
    });

    it('devuelve null cuando no hay campo', () => {
      const err = new HttpErrorResponse({ status: 403, error: { code: 'FORBIDDEN' } });
      expect(fieldOf(err)).toBeNull();
    });
  });
});
