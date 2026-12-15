package com.runcriticon.identidad.application.usecases

import arrow.core.left
import arrow.core.right
import com.runcriticon.identidad.application.PasswordPolicy
import com.runcriticon.identidad.application.ports.outbound.observability.AuditTrail
import com.runcriticon.identidad.application.ports.outbound.persistence.PasswordHistory
import com.runcriticon.identidad.application.ports.outbound.persistence.UserRepository
import com.runcriticon.identidad.application.ports.outbound.security.PasswordHasher
import com.runcriticon.identidad.application.usecases.password.ChangeMyPasswordCommand
import com.runcriticon.identidad.domain.audit.AuditEntry
import com.runcriticon.identidad.domain.audit.AuditEventType
import com.runcriticon.identidad.domain.errors.IdentidadError
import com.runcriticon.identidad.domain.user.Email
import com.runcriticon.identidad.domain.user.User
import com.runcriticon.identidad.domain.user.UserId
import com.runcriticon.identidad.domain.user.UserStatus
import com.runcriticon.shared.autorizacion.SessionRevoker
import com.runcriticon.shared.autorizacion.model.Principal
import com.runcriticon.shared.autorizacion.model.Role
import com.runcriticon.shared.tenancy.ClubId
import io.kotest.assertions.arrow.core.shouldBeLeft
import io.kotest.assertions.arrow.core.shouldBeRight
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import io.mockk.clearMocks
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import io.mockk.verify
import java.time.Duration
import java.time.Instant
import java.util.UUID

class ChangeMyPasswordTest :
    FunSpec({
        val club = ClubId.of(UUID.fromString("00000000-0000-0000-0000-000000000001"))
        val userId = UserId.new()
        val actor = Principal(userId = userId.value, clubId = club.value, role = Role.ENTRENADOR)
        val newPassword = "clave-nueva-larga"

        val userRepository = mockk<UserRepository>(relaxed = true)
        val passwordHasher = mockk<PasswordHasher>()
        val passwordPolicy = mockk<PasswordPolicy>()
        val passwordHistory = mockk<PasswordHistory>(relaxed = true)
        val sessionRevoker = mockk<SessionRevoker>(relaxed = true)
        val auditTrail = mockk<AuditTrail>(relaxed = true)
        val useCase =
            ChangeMyPasswordCommand(
                userRepository,
                passwordHasher,
                passwordPolicy,
                passwordHistory,
                sessionRevoker,
                auditTrail,
            )

        fun user(status: UserStatus = UserStatus.ACTIVO) =
            User(
                id = userId,
                clubId = club,
                email = Email.of("ana@club.local"),
                name = "Ana",
                role = Role.ENTRENADOR,
                passwordHash = "hash-actual",
                status = status,
                passwordUpdatedAt = Instant.now().minus(Duration.ofDays(30)),
            )

        beforeTest {
            clearMocks(userRepository, passwordHasher, passwordPolicy, passwordHistory, sessionRevoker, auditTrail)
            every { userRepository.findById(club, userId) } returns user()
            every { passwordHasher.matches("clave-actual", "hash-actual") } returns true
            every { passwordHasher.matches(neq("clave-actual"), any()) } returns false
            every { passwordPolicy.validate(any(), any()) } returns Unit.right()
            every { passwordHasher.encode(newPassword) } returns "encoded-nuevo"
        }

        test("cambio correcto: hash nuevo, reloj reiniciado, histórico, auditoría y revoca las demás sesiones") {
            val saved = slot<User>()
            val audit = slot<AuditEntry>()
            every { userRepository.save(capture(saved)) } returns Unit
            every { auditTrail.record(capture(audit)) } returns Unit

            useCase.execute(actor, "clave-actual", newPassword).shouldBeRight()

            saved.captured.passwordHash shouldBe "encoded-nuevo"
            saved.captured.passwordUpdatedAt!!.isAfter(Instant.now().minusSeconds(5)) shouldBe true
            verify { passwordHistory.record(userId, club, "encoded-nuevo", any()) }
            verify { sessionRevoker.revokeAllButCurrent(userId.value) }
            verify(exactly = 0) { sessionRevoker.revokeAll(any()) }
            audit.captured.type shouldBe AuditEventType.PASSWORD_CAMBIADA
            audit.captured.subjectId shouldBe userId
        }

        test("contraseña actual incorrecta es InvalidInput sobre currentPassword, no InvalidCredentials") {
            useCase
                .execute(actor, "mala", newPassword)
                .shouldBeLeft(IdentidadError.InvalidInput("currentPassword", "incorrect"))

            verify(exactly = 0) { userRepository.save(any()) }
            verify(exactly = 0) { sessionRevoker.revokeAllButCurrent(any()) }
        }

        test("contraseña nueva que incumple la política: error de la política y sin efectos") {
            val tooShort = IdentidadError.InvalidInput("password", "too_short")
            every { passwordPolicy.validate(newPassword, any()) } returns tooShort.left()

            useCase.execute(actor, "clave-actual", newPassword).shouldBeLeft(tooShort)

            verify(exactly = 0) { userRepository.save(any()) }
            verify(exactly = 0) { sessionRevoker.revokeAllButCurrent(any()) }
        }

        test("cuenta no activa devuelve AccountNotActive") {
            every { userRepository.findById(club, userId) } returns user(status = UserStatus.DESACTIVADO)

            useCase
                .execute(actor, "clave-actual", newPassword)
                .shouldBeLeft(IdentidadError.AccountNotActive)
        }

        test("cuenta eliminada con la sesión abierta devuelve InvalidCredentials") {
            every { userRepository.findById(club, userId) } returns null

            useCase
                .execute(actor, "clave-actual", newPassword)
                .shouldBeLeft(IdentidadError.InvalidCredentials)
        }
    })
