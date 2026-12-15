package com.runcriticon.identidad.application.usecases
import com.runcriticon.identidad.application.ports.outbound.persistence.InvitationRepository
import com.runcriticon.identidad.application.ports.outbound.persistence.UserRepository
import com.runcriticon.identidad.application.usecases.coach.ListCoachesQuery
import com.runcriticon.identidad.domain.errors.IdentidadError
import com.runcriticon.identidad.domain.user.Email
import com.runcriticon.identidad.domain.user.User
import com.runcriticon.identidad.domain.user.UserId
import com.runcriticon.identidad.domain.user.UserStatus
import com.runcriticon.shared.autorizacion.model.Principal
import com.runcriticon.shared.autorizacion.model.Role
import com.runcriticon.shared.tenancy.ClubId
import io.kotest.assertions.arrow.core.shouldBeLeft
import io.kotest.assertions.arrow.core.shouldBeRight
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.shouldBe
import io.mockk.clearMocks
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import java.time.Instant
import java.util.UUID

class ListCoachesTest :
    FunSpec({
        val club = ClubId.of(UUID.fromString("00000000-0000-0000-0000-000000000001"))
        val admin = Principal(userId = UUID.randomUUID(), clubId = club.value, role = Role.ADMIN)
        val coach =
            User(
                id = UserId.new(),
                clubId = club,
                email = Email.of("ana@club.local"),
                name = "Ana",
                role = Role.ENTRENADOR,
                passwordHash = "hash",
                status = UserStatus.ACTIVO,
            )
        val invited = coach.copy(id = UserId.new(), email = Email.of("pablo@club.local"), status = UserStatus.INVITADO)
        val markedAt = Instant.parse("2026-12-11T09:00:00Z")
        val leaving =
            coach.copy(
                id = UserId.new(),
                email = Email.of("sergio@club.local"),
                status = UserStatus.BAJA,
                markedForDeletionAt = markedAt,
                statusBeforeDeletion = UserStatus.ACTIVO,
            )
        val sentAt = Instant.parse("2026-12-05T09:30:00Z")

        val userRepository = mockk<UserRepository>(relaxed = true)
        val invitationRepository = mockk<InvitationRepository>(relaxed = true)
        val useCase = ListCoachesQuery(userRepository, invitationRepository, mockk(relaxed = true))

        beforeTest {
            clearMocks(userRepository, invitationRepository)
            every { userRepository.listByClubAndRole(club, Role.ENTRENADOR) } returns listOf(coach)
            every { invitationRepository.findLatestIssuedAtByUserIds(club, any()) } returns emptyMap()
        }

        test("admin lista: devuelve un CoachSummary por entrenador del club") {
            val result = useCase.execute(admin).shouldBeRight()

            result.size shouldBe 1
            val summary = result.first()
            summary.id shouldBe coach.id.value
            summary.name shouldBe coach.name
            summary.email shouldBe coach.email.value
            summary.status shouldBe UserStatus.ACTIVO
            summary.invitationSentAt.shouldBeNull()
            summary.deletionDueAt.shouldBeNull()
        }

        test("la fecha de invitación solo se pide y se da para los INVITADO, en una consulta") {
            every { userRepository.listByClubAndRole(club, Role.ENTRENADOR) } returns listOf(coach, invited)
            every {
                invitationRepository.findLatestIssuedAtByUserIds(club, listOf(invited.id))
            } returns mapOf(invited.id to sentAt)

            val result = useCase.execute(admin).shouldBeRight()

            result.single { it.id == invited.id.value }.invitationSentAt shouldBe sentAt
            result.single { it.id == coach.id.value }.invitationSentAt.shouldBeNull()
            verify(exactly = 1) { invitationRepository.findLatestIssuedAtByUserIds(club, listOf(invited.id)) }
        }

        test("una cuenta en BAJA trae cuándo se suprime: 30 días después de marcarla") {
            every { userRepository.listByClubAndRole(club, Role.ENTRENADOR) } returns listOf(leaving)

            val result = useCase.execute(admin).shouldBeRight()

            result.single().deletionDueAt shouldBe Instant.parse("2027-01-10T09:00:00Z")
        }

        test("actor sin rol ADMIN devuelve Forbidden y no consulta el repositorio") {
            val coachActor = Principal(userId = UUID.randomUUID(), clubId = club.value, role = Role.ENTRENADOR)

            useCase.execute(coachActor).shouldBeLeft(IdentidadError.Forbidden)

            verify(exactly = 0) { userRepository.listByClubAndRole(any(), any()) }
        }
    })
