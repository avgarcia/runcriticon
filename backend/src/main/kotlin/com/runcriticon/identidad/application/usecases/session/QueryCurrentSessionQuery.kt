package com.runcriticon.identidad.application.usecases.session

import arrow.core.Either
import arrow.core.raise.either
import arrow.core.raise.ensureNotNull
import com.runcriticon.identidad.application.ports.outbound.persistence.UserRepository
import com.runcriticon.identidad.domain.errors.IdentidadError
import com.runcriticon.identidad.domain.user.UserId
import com.runcriticon.shared.application.annotations.ApplicationService
import com.runcriticon.shared.autorizacion.PrincipalProvider
import com.runcriticon.shared.autorizacion.annotations.AuthenticatedOnly
import com.runcriticon.shared.tenancy.ClubId
import org.springframework.transaction.annotation.Transactional

/**
 * Devuelve la sesión en curso (para `GET /api/sesion/actual`): el [com.runcriticon.shared.autorizacion.model.Principal]
 * del contexto más el nombre de la persona, que se lee del usuario en cada llamada porque no se guarda en la sesión
 * (ver [StartedSession]). Requiere sesión activa, que garantiza la SecurityFilterChain; no hay regla de la
 * [com.runcriticon.shared.autorizacion.AuthorizationMatrix] que aplicar.
 *
 * Si el usuario ya no existe —eliminado con la sesión aún abierta— responde como credenciales no válidas (401) y no
 * como un error interno: la sesión ha dejado de representar a nadie.
 */
@ApplicationService
@AuthenticatedOnly("Solo devuelve la sesión en curso del propio llamador; no hay recurso que autorizar")
class QueryCurrentSessionQuery(
    private val principalProvider: PrincipalProvider,
    private val users: UserRepository,
) {
    @Transactional(readOnly = true)
    fun execute(): Either<IdentidadError, StartedSession> =
        either {
            val principal = principalProvider.current()
            val user = users.findById(ClubId.of(principal.clubId), UserId.of(principal.userId))
            ensureNotNull(user) { IdentidadError.InvalidCredentials }
            StartedSession(principal = principal, name = user.name, email = user.email.value)
        }
}
