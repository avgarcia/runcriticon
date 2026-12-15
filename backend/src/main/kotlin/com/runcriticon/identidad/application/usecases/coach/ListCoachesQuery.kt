package com.runcriticon.identidad.application.usecases.coach

import arrow.core.Either
import arrow.core.raise.either
import arrow.core.raise.ensure
import com.runcriticon.identidad.application.IdentidadAccessAuditor
import com.runcriticon.identidad.application.ports.outbound.persistence.InvitationRepository
import com.runcriticon.identidad.application.ports.outbound.persistence.UserRepository
import com.runcriticon.identidad.domain.errors.IdentidadError
import com.runcriticon.identidad.domain.user.UserStatus
import com.runcriticon.shared.application.annotations.ApplicationService
import com.runcriticon.shared.autorizacion.AuthorizationMatrix
import com.runcriticon.shared.autorizacion.model.Action
import com.runcriticon.shared.autorizacion.model.Principal
import com.runcriticon.shared.autorizacion.model.Resource
import com.runcriticon.shared.autorizacion.model.Role
import com.runcriticon.shared.tenancy.ClubId
import org.springframework.transaction.annotation.Transactional

/**
 * Listado de los entrenadores del club. Solo el ADMIN puede ejecutarlo). Es la base de la pantalla de gestión desde la
 * que el admin revoca sesiones o desactiva cuentas. Filtra por el club del principal: nunca lista entrenadores de
 * otro club.
 */
@ApplicationService
class ListCoachesQuery(
    private val userRepository: UserRepository,
    private val invitationRepository: InvitationRepository,
    private val auditor: IdentidadAccessAuditor,
) {
    @Transactional
    fun execute(actor: Principal): Either<IdentidadError, List<CoachSummary>> =
        either {
            ensure(AuthorizationMatrix.can(actor.role, Resource.COACH, Action.LIST)) {
                auditor.denegado(actor, Resource.COACH, Action.LIST)
                IdentidadError.Forbidden
            }
            val clubId = ClubId.of(actor.clubId)
            val coaches = userRepository.listByClubAndRole(clubId, Role.ENTRENADOR)
            // Solo se buscan invitaciones de los que aún no la han aceptado, y en una consulta para todos.
            val pendingIds = coaches.filter { it.status == UserStatus.INVITADO }.map { it.id }
            val invitationSentAt = invitationRepository.findLatestIssuedAtByUserIds(clubId, pendingIds)
            coaches.map { user ->
                CoachSummary(
                    id = user.id.value,
                    name = user.name,
                    email = user.email.value,
                    status = user.status,
                    invitationSentAt = invitationSentAt[user.id],
                    deletionDueAt = user.deletionDueAt(),
                )
            }
        }
}
