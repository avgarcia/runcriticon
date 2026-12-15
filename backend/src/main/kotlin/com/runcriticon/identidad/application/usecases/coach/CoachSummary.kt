package com.runcriticon.identidad.application.usecases.coach

import com.runcriticon.identidad.domain.user.UserStatus
import java.time.Instant
import java.util.UUID

/**
 * Vista de lectura de un entrenador para el listado admin. DTO de la capa `application`: expone lo justo que la UI
 * necesita (id, nombre, email, estado y las dos fechas que el admin vigila) sin filtrar el agregado completo (nunca el
 * hash de contraseña). El controlador lo mapea al cuerpo del contrato (`CoachSummary`).
 */
data class CoachSummary(
    val id: UUID,
    val name: String,
    val email: String,
    val status: UserStatus,
    /** Última invitación enviada; solo en `INVITADO`, que es cuando la invitación sigue pendiente. */
    val invitationSentAt: Instant? = null,
    /** Fin de la gracia de la baja; solo en `BAJA`. */
    val deletionDueAt: Instant? = null,
)
