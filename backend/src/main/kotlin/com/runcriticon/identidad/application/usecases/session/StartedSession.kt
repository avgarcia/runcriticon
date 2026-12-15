package com.runcriticon.identidad.application.usecases.session

import com.runcriticon.identidad.domain.user.User
import com.runcriticon.shared.autorizacion.model.Principal

/**
 * Resultado de los casos de uso que abren o consultan una sesión: el [principal] que se guarda en la sesión, y el
 * nombre y el email de la persona, que solo viajan en la respuesta para que la interfaz muestre quién está
 * dentro.
 *
 * Ninguno de los dos va dentro de [Principal] a propósito: el principal se serializa en las sesiones que persiste
 * Spring Session, así que un campo nuevo rompería la deserialización de las ya abiertas, el dato quedaría desfasado
 * si cambia, y ese dato personal acabaría en tablas que no cubre el borrado por derecho de supresión (ADR-0014).
 */
data class StartedSession(
    val principal: Principal,
    val name: String,
    val email: String,
) {
    companion object {
        fun of(user: User): StartedSession =
            StartedSession(
                principal = Principal(userId = user.id.value, clubId = user.clubId.value, role = user.role),
                name = user.name,
                email = user.email.value,
            )
    }
}
