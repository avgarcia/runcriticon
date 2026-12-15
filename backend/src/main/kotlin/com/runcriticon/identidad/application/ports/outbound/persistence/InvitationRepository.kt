package com.runcriticon.identidad.application.ports.outbound.persistence

import com.runcriticon.identidad.domain.invitation.Invitation
import com.runcriticon.identidad.domain.invitation.TokenHash
import com.runcriticon.identidad.domain.user.UserId
import com.runcriticon.shared.tenancy.ClubId
import java.time.Instant

/**
 * Puerto de persistencia del agregado [Invitation].
 * La implementación vive en infraestructura; el dominio y los casos de uso solo conocen esta interfaz.
 */
interface InvitationRepository {
    fun save(invitation: Invitation)

    /** Busca por hash del token presentado (magic link). Devuelve null si no existe. */
    fun findByTokenHash(tokenHash: TokenHash): Invitation?

    /** Devuelve la invitación más reciente del usuario dentro de su club. */
    fun findLatestByUserId(
        clubId: ClubId,
        userId: UserId,
    ): Invitation?

    /**
     * Fecha de la última invitación emitida a cada usuario de [userIds] dentro del club, en una sola consulta (el
     * listado de entrenadores la pide para todos a la vez). Los usuarios sin invitación no aparecen en el mapa.
     */
    fun findLatestIssuedAtByUserIds(
        clubId: ClubId,
        userIds: Collection<UserId>,
    ): Map<UserId, Instant>

    /** Borra las invitaciones del usuario al ejercer el derecho de supresión. */
    fun deleteByUserId(
        clubId: ClubId,
        userId: UserId,
    )

    /**
     * Deja sin invitador las invitaciones que emitió el usuario suprimido. Son de otras personas y siguen vivas, pero
     * su `invitado_por` identifica a quien ejerce el derecho de supresión: se anula en vez de borrar la fila.
     */
    fun clearInviter(
        clubId: ClubId,
        inviterId: UserId,
    )
}
