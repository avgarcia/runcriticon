package com.runcriticon.identidad.application.usecases

import com.runcriticon.identidad.application.ports.outbound.persistence.UserRepository
import com.runcriticon.identidad.application.usecases.session.QueryCurrentSessionQuery
import com.runcriticon.identidad.domain.errors.IdentidadError
import com.runcriticon.identidad.domain.user.Email
import com.runcriticon.identidad.domain.user.User
import com.runcriticon.identidad.domain.user.UserId
import com.runcriticon.shared.autorizacion.PrincipalProvider
import com.runcriticon.shared.autorizacion.model.Principal
import com.runcriticon.shared.autorizacion.model.Role
import com.runcriticon.shared.tenancy.ClubId
import io.kotest.assertions.arrow.core.shouldBeLeft
import io.kotest.assertions.arrow.core.shouldBeRight
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import io.mockk.every
import io.mockk.mockk
import java.util.UUID

/** La sesión actual se completa con el nombre leído del usuario, sin guardarlo en la sesión. */
class QueryCurrentSessionTest :
    FunSpec({
        val club = ClubId.of(UUID.randomUUID())
        val user = User.newInvited(club, Email.of("laura@club.local"), "Laura Gómez", Role.ADMIN)
        val principal = Principal(userId = user.id.value, clubId = club.value, role = Role.ADMIN)
        val principalProvider = mockk<PrincipalProvider> { every { current() } returns principal }
        val users = mockk<UserRepository>()
        val useCase = QueryCurrentSessionQuery(principalProvider, users)

        test("devuelve el principal de la sesión con el nombre de la persona") {
            every { users.findById(club, UserId.of(principal.userId)) } returns user

            val session = useCase.execute().shouldBeRight()

            session.principal shouldBe principal
            session.name shouldBe "Laura Gómez"
        }

        test("si el usuario ya no existe responde credenciales no válidas, no un error interno") {
            every { users.findById(club, UserId.of(principal.userId)) } returns null

            useCase.execute().shouldBeLeft() shouldBe IdentidadError.InvalidCredentials
        }
    })
