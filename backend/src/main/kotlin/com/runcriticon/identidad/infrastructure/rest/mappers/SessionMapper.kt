package com.runcriticon.identidad.infrastructure.rest.mappers

import com.runcriticon.identidad.application.usecases.session.StartedSession
import com.runcriticon.shared.api.rest.ActivationResponse
import com.runcriticon.shared.api.rest.SessionResponse

/**
 * Respuesta común de todos los caminos que abren o consultan sesión (login, cambio de contraseña caducada, magic
 * link, reseteo y sesión actual). Un único mapper para que ninguno se quede sin un campo que el contrato exige.
 */
internal fun StartedSession.toSessionResponse(): SessionResponse =
    SessionResponse(
        userId = principal.userId,
        clubId = principal.clubId,
        role = SessionResponse.Role.forValue(principal.role.code),
        nombre = name,
        email = email,
    )

/** La activación devuelve el mismo shape que la sesión (`ActivationResponse` es un `allOf` de `SessionResponse`). */
internal fun StartedSession.toActivationResponse(): ActivationResponse =
    ActivationResponse(
        userId = principal.userId,
        clubId = principal.clubId,
        role = ActivationResponse.Role.forValue(principal.role.code),
        nombre = name,
        email = email,
    )
