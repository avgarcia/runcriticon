package com.runcriticon.identidad.application.usecases.password

import arrow.core.Either
import arrow.core.raise.either
import arrow.core.raise.ensure
import arrow.core.raise.ensureNotNull
import com.runcriticon.identidad.application.PasswordPolicy
import com.runcriticon.identidad.application.ports.outbound.observability.AuditTrail
import com.runcriticon.identidad.application.ports.outbound.persistence.PasswordHistory
import com.runcriticon.identidad.application.ports.outbound.persistence.UserRepository
import com.runcriticon.identidad.application.ports.outbound.security.PasswordHasher
import com.runcriticon.identidad.domain.audit.AuditEntry
import com.runcriticon.identidad.domain.audit.AuditEventType
import com.runcriticon.identidad.domain.errors.IdentidadError
import com.runcriticon.identidad.domain.user.UserId
import com.runcriticon.shared.application.annotations.ApplicationService
import com.runcriticon.shared.autorizacion.SessionRevoker
import com.runcriticon.shared.autorizacion.annotations.AuthenticatedOnly
import com.runcriticon.shared.autorizacion.model.Principal
import com.runcriticon.shared.tenancy.ClubId
import org.springframework.transaction.annotation.Transactional
import java.time.Instant

/**
 * `POST /api/me/contrasena`: cambio voluntario de la propia contraseña desde una sesión abierta; cualquier rol. Es el
 * complemento de [ChangeExpiredPasswordCommand], que atiende solo la caducidad y no tiene principal.
 *
 * Revalida con la contraseña actual: sin ella, quien robe una sesión podría fijar una contraseña nueva y dejar fuera
 * al titular. Una contraseña actual incorrecta es [IdentidadError.InvalidInput] sobre `currentPassword` y no
 * [IdentidadError.InvalidCredentials]: la sesión sigue siendo válida y un 401 llevaría al cliente al login.
 *
 * Después aplica lo mismo que el cambio forzado: [PasswordPolicy], hash nuevo, reloj de caducidad reiniciado,
 * histórico y asiento [AuditEventType.PASSWORD_CAMBIADA]. Revoca las **demás** sesiones del usuario
 * ([SessionRevoker.revokeAllButCurrent]) y conserva la de la petición. Todo en una transacción.
 */
@ApplicationService
@AuthenticatedOnly("Cambia la contraseña del propio llamador; no hay recurso de terceros que autorizar")
class ChangeMyPasswordCommand(
    private val userRepository: UserRepository,
    private val passwordHasher: PasswordHasher,
    private val passwordPolicy: PasswordPolicy,
    private val passwordHistory: PasswordHistory,
    private val sessionRevoker: SessionRevoker,
    private val auditTrail: AuditTrail,
) {
    @Transactional
    fun execute(
        actor: Principal,
        currentPassword: String,
        newPassword: String,
    ): Either<IdentidadError, Unit> =
        either {
            val user = userRepository.findById(ClubId.of(actor.clubId), UserId.of(actor.userId))
            ensureNotNull(user) { IdentidadError.InvalidCredentials }
            ensure(user.isActive()) { IdentidadError.AccountNotActive }
            val storedHash = user.passwordHash
            ensure(storedHash != null && passwordHasher.matches(currentPassword, storedHash)) {
                IdentidadError.InvalidInput(CURRENT_PASSWORD_FIELD, "incorrect")
            }

            passwordPolicy.validate(newPassword, user).bind()

            val now = Instant.now()
            val newHash = passwordHasher.encode(newPassword)
            val updated = user.changePassword(newHash, now)
            userRepository.save(updated)
            passwordHistory.record(updated.id, updated.clubId, newHash, now)

            sessionRevoker.revokeAllButCurrent(updated.id.value)

            auditTrail.record(
                AuditEntry(
                    type = AuditEventType.PASSWORD_CAMBIADA,
                    actorId = updated.id,
                    subjectId = updated.id,
                    occurredAt = now,
                ),
            )
        }

    companion object {
        /** Campo del contrato que señala la contraseña actual incorrecta; la capa REST lo usa para el backoff. */
        const val CURRENT_PASSWORD_FIELD = "currentPassword"
    }
}
