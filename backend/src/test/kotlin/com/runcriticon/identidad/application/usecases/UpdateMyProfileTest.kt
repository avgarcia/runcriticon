package com.runcriticon.identidad.application.usecases

import com.runcriticon.identidad.application.IdentidadAccessAuditor
import com.runcriticon.identidad.application.ports.outbound.persistence.UserRepository
import com.runcriticon.identidad.application.usecases.profile.UpdateMyProfileCommand
import com.runcriticon.identidad.domain.errors.IdentidadError
import com.runcriticon.identidad.domain.user.Email
import com.runcriticon.identidad.domain.user.User
import com.runcriticon.identidad.domain.user.UserId
import com.runcriticon.identidad.domain.user.UserStatus
import com.runcriticon.shared.autorizacion.model.Action
import com.runcriticon.shared.autorizacion.model.Principal
import com.runcriticon.shared.autorizacion.model.Resource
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
import java.util.UUID

class UpdateMyProfileTest :
    FunSpec({
        val club = ClubId.of(UUID.fromString("00000000-0000-0000-0000-000000000001"))
        val userId = UserId.new()
        val admin = Principal(userId = userId.value, clubId = club.value, role = Role.ADMIN)
        val user =
            User(
                id = userId,
                clubId = club,
                email = Email.of("laura@club.local"),
                name = "Laura",
                role = Role.ADMIN,
                passwordHash = "hash",
                status = UserStatus.ACTIVO,
            )

        val userRepository = mockk<UserRepository>(relaxed = true)
        val auditor = mockk<IdentidadAccessAuditor>(relaxed = true)
        val useCase = UpdateMyProfileCommand(userRepository, auditor)

        beforeTest {
            clearMocks(userRepository, auditor)
            every { userRepository.findById(club, userId) } returns user
        }

        test("el admin cambia su nombre: se guarda recortado y la sesión devuelta lo lleva") {
            val saved = slot<User>()
            every { userRepository.save(capture(saved)) } returns Unit

            val session = useCase.execute(admin, "  Laura Gómez  ").shouldBeRight()

            saved.captured.name shouldBe "Laura Gómez"
            session.name shouldBe "Laura Gómez"
            session.principal shouldBe admin
        }

        test("nombre en blanco devuelve InvalidInput y no guarda") {
            useCase.execute(admin, "   ").shouldBeLeft(IdentidadError.InvalidInput("nombre", "blank"))

            verify(exactly = 0) { userRepository.save(any()) }
        }

        test("nombre de más de 200 caracteres devuelve InvalidInput") {
            useCase.execute(admin, "a".repeat(201)).shouldBeLeft(IdentidadError.InvalidInput("nombre", "too_long"))
        }

        test("entrenador y alumno reciben Forbidden, queda constancia y no se toca la cuenta") {
            listOf(Role.ENTRENADOR, Role.ALUMNO).forEach { role ->
                val actor = Principal(userId = userId.value, clubId = club.value, role = role)

                useCase.execute(actor, "Otro").shouldBeLeft(IdentidadError.Forbidden)

                verify { auditor.denegado(actor, Resource.PROFILE, Action.UPDATE) }
            }
            verify(exactly = 0) { userRepository.findById(any(), any()) }
            verify(exactly = 0) { userRepository.save(any()) }
        }

        test("cuenta eliminada con la sesión abierta devuelve InvalidCredentials") {
            every { userRepository.findById(club, userId) } returns null

            useCase.execute(admin, "Laura").shouldBeLeft(IdentidadError.InvalidCredentials)
        }
    })
