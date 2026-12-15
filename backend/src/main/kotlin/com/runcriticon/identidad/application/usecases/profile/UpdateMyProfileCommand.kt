package com.runcriticon.identidad.application.usecases.profile

import arrow.core.Either
import arrow.core.raise.either
import arrow.core.raise.ensure
import arrow.core.raise.ensureNotNull
import com.runcriticon.identidad.application.IdentidadAccessAuditor
import com.runcriticon.identidad.application.ports.outbound.persistence.UserRepository
import com.runcriticon.identidad.application.usecases.session.StartedSession
import com.runcriticon.identidad.domain.errors.IdentidadError
import com.runcriticon.identidad.domain.user.UserId
import com.runcriticon.shared.application.annotations.ApplicationService
import com.runcriticon.shared.autorizacion.AuthorizationMatrix
import com.runcriticon.shared.autorizacion.model.Action
import com.runcriticon.shared.autorizacion.model.Principal
import com.runcriticon.shared.autorizacion.model.Resource
import com.runcriticon.shared.tenancy.ClubId
import org.springframework.transaction.annotation.Transactional

/**
 * `PATCH /api/me/perfil`: cambia el nombre de la persona de la sesión. Solo el ADMIN (`PROFILE:UPDATE`): el nombre
 * de entrenadores y alumnos está replicado en la proyección de personas de `club_taxonomia` y no hay evento que
 * propague el cambio. Opera siempre sobre `actor.userId`, nunca sobre un id recibido del cliente.
 *
 * Devuelve la sesión con el nombre nuevo para que la interfaz lo refresque sin recargar. Si la cuenta ya no existe
 * —eliminada con la sesión aún abierta— responde como
 * [com.runcriticon.identidad.application.usecases.session.QueryCurrentSessionQuery]: credenciales no válidas.
 */
@ApplicationService
class UpdateMyProfileCommand(
    private val userRepository: UserRepository,
    private val auditor: IdentidadAccessAuditor,
) {
    @Transactional
    fun execute(
        actor: Principal,
        name: String,
    ): Either<IdentidadError, StartedSession> =
        either {
            ensure(AuthorizationMatrix.can(actor.role, Resource.PROFILE, Action.UPDATE)) {
                auditor.denegado(actor, Resource.PROFILE, Action.UPDATE)
                IdentidadError.Forbidden
            }
            val user = userRepository.findById(ClubId.of(actor.clubId), UserId.of(actor.userId))
            ensureNotNull(user) { IdentidadError.InvalidCredentials }
            val renamed = user.rename(name).bind()
            userRepository.save(renamed)
            StartedSession(principal = actor, name = renamed.name, email = renamed.email.value)
        }
}
