package com.runcriticon.identidad.infrastructure.rest

import com.runcriticon.identidad.application.ratelimit.ProgressiveThrottle
import com.runcriticon.identidad.application.ratelimit.RateLimitMetrics
import com.runcriticon.identidad.application.ratelimit.ThrottleProfile
import com.runcriticon.identidad.application.usecases.password.ChangeMyPasswordCommand
import com.runcriticon.identidad.application.usecases.profile.UpdateMyProfileCommand
import com.runcriticon.identidad.domain.errors.IdentidadError
import com.runcriticon.identidad.infrastructure.rest.mappers.toErrorResponse
import com.runcriticon.identidad.infrastructure.rest.mappers.toSessionResponse
import com.runcriticon.shared.api.rest.ErrorResponse
import com.runcriticon.shared.api.rest.OwnPasswordChangeRequest
import com.runcriticon.shared.api.rest.ProfilePatchRequest
import com.runcriticon.shared.autorizacion.PrincipalProvider
import com.runcriticon.shared.autorizacion.annotations.AuthenticatedOnly
import com.runcriticon.shared.autorizacion.annotations.Authorize
import com.runcriticon.shared.autorizacion.spring.SecuritySessionManager
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * Endpoints del propio perfil de la persona de la sesión. Operan siempre sobre `principal.userId`: no hay `{id}` en
 * la ruta.
 *
 * **Backoff del cambio de contraseña**: cada contraseña actual incorrecta penaliza la cuenta con el mismo perfil
 * progresivo que el login ([ThrottleProfile.LOGIN]), con clave propia. Sin él, una sesión robada serviría para probar
 * contraseñas sin límite. Un cambio correcto reinicia el backoff.
 *
 * **Rotación del id de sesión** tras un cambio correcto: el caso de uso cierra las demás sesiones, y aquí se rota la
 * de la petición ([SecuritySessionManager.startSession], la misma rotación que el login). Sin ella, quien tuviera
 * copiada la cookie de esta misma sesión seguiría dentro después del cambio.
 */
@RestController
@RequestMapping("/api/me")
class MyProfileController(
    private val updateMyProfile: UpdateMyProfileCommand,
    private val changeMyPassword: ChangeMyPasswordCommand,
    private val principalProvider: PrincipalProvider,
    private val throttle: ProgressiveThrottle,
    private val rateLimitMetrics: RateLimitMetrics,
    private val sessionManager: SecuritySessionManager,
) {
    /** PATCH /api/me/perfil — cambia el propio nombre. Solo el ADMIN. */
    @PatchMapping("/perfil")
    @Authorize("PROFILE:UPDATE")
    fun updateProfile(
        @RequestBody req: ProfilePatchRequest,
    ): ResponseEntity<*> =
        updateMyProfile.execute(principalProvider.current(), req.nombre).fold(
            { error -> error.toErrorResponse() },
            { session -> ResponseEntity.ok(session.toSessionResponse()) },
        )

    /** POST /api/me/contrasena — cambio voluntario de la propia contraseña; cualquier rol. */
    @PostMapping("/contrasena")
    @AuthenticatedOnly("Cambia la contraseña del propio llamador; no hay recurso de terceros que autorizar")
    fun changePassword(
        @RequestBody req: OwnPasswordChangeRequest,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ): ResponseEntity<*> {
        val principal = principalProvider.current()
        val accountKey = "pwd:" + principal.userId

        val wait = throttle.check(ThrottleProfile.LOGIN, accountKey)
        if (wait != null) {
            rateLimitMetrics.blocked("cambio_contrasena", "cuenta")
            return ResponseEntity
                .status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, wait.toSeconds().coerceAtLeast(1).toString())
                .body(
                    ErrorResponse(
                        code = "RATE_LIMITED",
                        field = null,
                        message = "Demasiados intentos; inténtalo de nuevo más tarde.",
                    ),
                )
        }

        return changeMyPassword
            .execute(principal, req.currentPassword, req.newPassword)
            .fold(
                { error ->
                    if (error.isWrongCurrentPassword()) throttle.penalize(ThrottleProfile.LOGIN, accountKey)
                    error.toErrorResponse()
                },
                {
                    throttle.reset(ThrottleProfile.LOGIN, accountKey)
                    sessionManager.startSession(principal, request, response)
                    ResponseEntity.noContent().build<Void>()
                },
            )
    }
}

private fun IdentidadError.isWrongCurrentPassword(): Boolean =
    this is IdentidadError.InvalidInput && field == ChangeMyPasswordCommand.CURRENT_PASSWORD_FIELD
