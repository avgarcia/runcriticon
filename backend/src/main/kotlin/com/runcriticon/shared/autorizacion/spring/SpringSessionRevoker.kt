package com.runcriticon.shared.autorizacion.spring

import com.runcriticon.shared.autorizacion.SessionRevoker
import org.springframework.session.FindByIndexNameSessionRepository
import org.springframework.session.Session
import org.springframework.stereotype.Component
import org.springframework.web.context.request.RequestContextHolder
import java.util.UUID

/**
 * Adaptador de [SessionRevoker] sobre Spring Session. Borra todas las sesiones activas de un usuario en el almacén JDBC
 * (Postgres). Vive en `shared.autorizacion.spring`, único sitio autorizado a tocar seguridad/sesión (lo verifica
 * `AuthorizationArchTest`), junto a [SecuritySessionManager].
 *
 * **Casado del índice**: Spring Session indexa cada fila por `PRINCIPAL_NAME` = `Authentication.getName()`.
 * [SecuritySessionManager.startSession] guarda un `UsernamePasswordAuthenticationToken` cuyo principal es
 * [com.runcriticon.shared.autorizacion.model.Principal], que implementa `AuthenticatedPrincipal` con
 * `getName() = userId.toString()`.
 * Por eso `findByPrincipalName(userId)` encuentra —y este adaptador borra— exactamente las sesiones de ese usuario.
 */
@Component
class SpringSessionRevoker(
    private val sessionRepository: FindByIndexNameSessionRepository<out Session>,
) : SessionRevoker {
    override fun revokeAll(userId: UUID) {
        sessionRepository
            .findByPrincipalName(userId.toString())
            .keys
            .forEach(sessionRepository::deleteById)
    }

    /**
     * La sesión en curso se identifica por `RequestAttributes.sessionId`: la petición que ve el `DispatcherServlet` ya
     * viene envuelta por el filtro de Spring Session, así que ese id es el de la fila del almacén JDBC. Fuera de una
     * petición falla (`IllegalStateException`) en vez de revocarlo todo.
     */
    override fun revokeAllButCurrent(userId: UUID) {
        val currentSessionId = RequestContextHolder.currentRequestAttributes().sessionId
        sessionRepository
            .findByPrincipalName(userId.toString())
            .keys
            .filter { it != currentSessionId }
            .forEach(sessionRepository::deleteById)
    }
}
