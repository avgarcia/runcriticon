package com.runcriticon.identidad.infrastructure.rest

import arrow.core.left
import arrow.core.right
import com.runcriticon.identidad.application.usecases.account.ActivateAccountCommand
import com.runcriticon.identidad.application.usecases.invitation.InvitationDetails
import com.runcriticon.identidad.application.usecases.invitation.ResolveInvitationQuery
import com.runcriticon.identidad.application.usecases.session.StartedSession
import com.runcriticon.identidad.domain.errors.IdentidadError
import com.runcriticon.identidad.infrastructure.ratelimit.ClientIpResolver
import com.runcriticon.shared.api.rest.ActivationRequest
import com.runcriticon.shared.api.rest.ActivationResponse
import com.runcriticon.shared.api.rest.DetalleInvitacion
import com.runcriticon.shared.api.rest.ErrorResponse
import com.runcriticon.shared.autorizacion.model.Principal
import com.runcriticon.shared.autorizacion.model.Role
import com.runcriticon.shared.autorizacion.spring.SecuritySessionManager
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import io.mockk.clearMocks
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * Test unitario de [ActivationController]: verifica el mapeo `Either`→`ResponseEntity` y el auto-login
 * sin contexto Spring. El flujo real (CSRF, enrutado, sesión persistida) se cubre en integración.
 */
class ActivationControllerTest :
    FunSpec({
        val activateAccount = mockk<ActivateAccountCommand>()
        val resolveInvitation = mockk<ResolveInvitationQuery>()
        val sessionManager = mockk<SecuritySessionManager>(relaxed = true)
        val clientIpResolver = mockk<ClientIpResolver>(relaxed = true)
        val controller = ActivationController(activateAccount, resolveInvitation, sessionManager, clientIpResolver)
        val request = mockk<HttpServletRequest>(relaxed = true)
        val response = mockk<HttpServletResponse>(relaxed = true)

        val principal =
            Principal(
                userId = UUID.fromString("11111111-1111-1111-1111-111111111111"),
                clubId = UUID.fromString("00000000-0000-0000-0000-000000000002"),
                role = Role.ALUMNO,
            )
        val session = StartedSession(principal = principal, name = "Marta Pinares", email = "marta@club.local")

        beforeEach {
            clearMocks(activateAccount, sessionManager)
        }

        test("200 con ActivationResponse e inicia sesión cuando el caso de uso devuelve Right") {
            every { activateAccount.execute(any(), any(), any(), any(), any(), any()) } returns session.right()

            val resp =
                controller.activate(
                    ActivationRequest(token = "tok", password = "clave-clave-clave"),
                    request,
                    response,
                )

            resp.statusCode shouldBe HttpStatus.OK
            (resp.body as ActivationResponse).userId shouldBe principal.userId
            (resp.body as ActivationResponse).nombre shouldBe "Marta Pinares"
            verify { sessionManager.startSession(principal, request, response) }
        }

        test("400 cuando InvalidInput y NO inicia sesión") {
            every { activateAccount.execute(any(), any(), any(), any(), any(), any()) } returns
                IdentidadError.InvalidInput("token", "mismatch").left()

            val resp = controller.activate(ActivationRequest(token = "tok", password = "x"), request, response)

            resp.statusCode shouldBe HttpStatus.BAD_REQUEST
            (resp.body as ErrorResponse).code shouldBe "INVALID_INPUT"
            verify(exactly = 0) { sessionManager.startSession(any(), any(), any()) }
        }

        test("409 cuando Conflict") {
            every { activateAccount.execute(any(), any(), any(), any(), any(), any()) } returns
                IdentidadError.Conflict("la cuenta ya está activa").left()

            val resp = controller.activate(ActivationRequest(token = "tok", password = "x"), request, response)

            resp.statusCode shouldBe HttpStatus.CONFLICT
            (resp.body as ErrorResponse).code shouldBe "CONFLICT"
        }

        test("GET 200 con DetalleInvitacion cuando el caso de uso devuelve Right") {
            val details =
                InvitationDetails(
                    name = "Andrea",
                    club = "Club Atletismo Pinares",
                    role = Role.ALUMNO,
                    invitedBy = "Ana Pinares",
                )
            every { resolveInvitation.execute(any(), any()) } returns details.right()

            val resp = controller.resolveInvitation("tok", request)

            resp.statusCode shouldBe HttpStatus.OK
            val body = resp.body as DetalleInvitacion
            body.nombre shouldBe "Andrea"
            body.club shouldBe "Club Atletismo Pinares"
            body.rol shouldBe DetalleInvitacion.Rol.ALUMNO
            body.invitadoPor shouldBe "Ana Pinares"
        }

        test("GET 400 cuando InvalidInput") {
            every { resolveInvitation.execute(any(), any()) } returns
                IdentidadError.InvalidInput("token", "mismatch").left()

            val resp = controller.resolveInvitation("tok", request)

            resp.statusCode shouldBe HttpStatus.BAD_REQUEST
            (resp.body as ErrorResponse).code shouldBe "INVALID_INPUT"
        }

        test("GET 409 cuando la invitación ya fue consumida") {
            every { resolveInvitation.execute(any(), any()) } returns
                IdentidadError.Conflict("la invitación ya fue consumida").left()

            val resp = controller.resolveInvitation("tok", request)

            resp.statusCode shouldBe HttpStatus.CONFLICT
        }
    })
