package com.runcriticon.identidad.contracts

import com.atlassian.oai.validator.OpenApiInteractionValidator
import com.atlassian.oai.validator.model.Request
import com.atlassian.oai.validator.model.SimpleResponse
import com.atlassian.oai.validator.report.ValidationReport
import com.github.f4b6a3.uuid.UuidCreator
import com.runcriticon.identidad.infrastructure.persistence.entities.UserEntity
import com.runcriticon.identidad.infrastructure.persistence.repositories.UserEntityRepository
import com.runcriticon.testing.IntegrationTestBase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.http.HttpEntity
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.http.client.ClientHttpResponse
import org.springframework.http.client.JdkClientHttpRequestFactory
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.web.client.DefaultResponseErrorHandler
import org.springframework.web.client.RestTemplate
import java.nio.file.Paths
import java.time.Instant
import java.util.UUID

/**
 * Contrato REST runtime contra `api/openapi.yaml` para el propio perfil: `PATCH /api/me/perfil` y
 * `POST /api/me/contrasena`. Mismo patrón que [UsuariosBajaOpenApiContractTest], pero con un tarro de cookies por
 * navegador: el cambio de contraseña debe cerrar las **demás** sesiones del usuario y dejar viva la que lo hace, y eso
 * solo se ve con dos sesiones reales sobre Spring Session.
 */
class MiPerfilOpenApiContractTest : IntegrationTestBase() {
    @LocalServerPort
    private var port: Int = 0

    private object LaxErrorHandler : DefaultResponseErrorHandler() {
        override fun hasError(response: ClientHttpResponse) = false
    }

    private val rest = RestTemplate(JdkClientHttpRequestFactory()).apply { errorHandler = LaxErrorHandler }

    private val validator: OpenApiInteractionValidator = buildValidator()

    @Autowired
    lateinit var usuarios: UserEntityRepository

    @Autowired
    lateinit var encoder: PasswordEncoder

    /** Cookies de un navegador: sesión y token CSRF. */
    private class Jar : MutableMap<String, String> by mutableMapOf()

    @Test
    fun `el admin cambia su nombre y el cambio de contrasena cierra solo las demas sesiones`() {
        val email = "admin-perfil-${UUID.randomUUID()}@runcriticon.local"
        sembrar(email, "ADMIN")
        val navegadorA = Jar()
        val navegadorB = Jar()
        login(navegadorA, email)
        login(navegadorB, email)

        val perfil = enviar(navegadorA, "/api/me/perfil", HttpMethod.PATCH, """{"nombre":"  Laura Gómez  "}""")
        assertEquals(HttpStatus.OK, perfil.statusCode, perfil.body.orEmpty())
        assertTrue(perfil.body.orEmpty().contains("\"Laura Gómez\""), "La sesión devuelta trae el nombre nuevo")
        assertTrue(perfil.body.orEmpty().contains("\"$email\""), "La sesión devuelta trae el email")
        assertContract(Request.Method.PATCH, "/me/perfil", HttpStatus.OK, perfil.body)

        val enBlanco = enviar(navegadorA, "/api/me/perfil", HttpMethod.PATCH, """{"nombre":"   "}""")
        assertEquals(HttpStatus.BAD_REQUEST, enBlanco.statusCode, enBlanco.body.orEmpty())
        assertContract(Request.Method.PATCH, "/me/perfil", HttpStatus.BAD_REQUEST, enBlanco.body)

        val actualMala =
            enviar(
                navegadorA,
                "/api/me/contrasena",
                HttpMethod.POST,
                """{"currentPassword":"no-es-la-mia","newPassword":"$NEW_PASSWORD"}""",
            )
        assertEquals(HttpStatus.BAD_REQUEST, actualMala.statusCode, actualMala.body.orEmpty())
        assertTrue(actualMala.body.orEmpty().contains("\"currentPassword\""), "Señala el campo de la actual")
        assertContract(Request.Method.POST, "/me/contrasena", HttpStatus.BAD_REQUEST, actualMala.body)

        val cambioCorrecto = """{"currentPassword":"$PASSWORD","newPassword":"$NEW_PASSWORD"}"""
        // El fallo anterior deja la cuenta en backoff, como el login: el reintento inmediato es 429.
        val frenado = enviar(navegadorA, "/api/me/contrasena", HttpMethod.POST, cambioCorrecto)
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, frenado.statusCode, frenado.body.orEmpty())
        assertContract(Request.Method.POST, "/me/contrasena", HttpStatus.TOO_MANY_REQUESTS, frenado.body)
        val espera = frenado.headers.getFirst(HttpHeaders.RETRY_AFTER)!!.toLong()
        Thread.sleep(espera * 1000 + 100)

        val cookieAntes = Jar().apply { putAll(navegadorA) }
        val cambio = enviar(navegadorA, "/api/me/contrasena", HttpMethod.POST, cambioCorrecto)
        assertEquals(HttpStatus.NO_CONTENT, cambio.statusCode, cambio.body.orEmpty())
        assertContract(Request.Method.POST, "/me/contrasena", HttpStatus.NO_CONTENT, cambio.body)

        assertEquals(HttpStatus.OK, enviar(navegadorA, "/api/sesion/actual", HttpMethod.GET).statusCode)
        assertEquals(HttpStatus.UNAUTHORIZED, enviar(navegadorB, "/api/sesion/actual", HttpMethod.GET).statusCode)
        // El id de la sesión que hizo el cambio rota: una copia de su cookie anterior ya no entra.
        assertEquals(HttpStatus.UNAUTHORIZED, enviar(cookieAntes, "/api/sesion/actual", HttpMethod.GET).statusCode)

        login(Jar(), email, NEW_PASSWORD)
    }

    @Test
    fun `un entrenador no puede cambiar su nombre`() {
        val email = "entrenador-perfil-${UUID.randomUUID()}@runcriticon.local"
        sembrar(email, "ENTRENADOR")
        val navegador = Jar()
        login(navegador, email)

        val perfil = enviar(navegador, "/api/me/perfil", HttpMethod.PATCH, """{"nombre":"Otro"}""")
        assertEquals(HttpStatus.FORBIDDEN, perfil.statusCode, perfil.body.orEmpty())
        assertContract(Request.Method.PATCH, "/me/perfil", HttpStatus.FORBIDDEN, perfil.body)
    }

    private fun login(
        jar: Jar,
        email: String,
        password: String = PASSWORD,
    ) {
        enviar(jar, "/api/sesion/actual", HttpMethod.GET) // handshake CSRF
        val login = enviar(jar, "/api/sesion", HttpMethod.POST, """{"email":"$email","password":"$password"}""")
        assertEquals(HttpStatus.OK, login.statusCode, login.body.orEmpty())
    }

    private fun sembrar(
        email: String,
        rol: String,
    ) {
        val ahora = Instant.now()
        usuarios.save(
            UserEntity(
                id = UuidCreator.getTimeOrderedEpoch(),
                clubId = clubId,
                email = email,
                normalizedEmail = email,
                name = "Contrato Perfil",
                role = rol,
                passwordHash = encoder.encode(PASSWORD),
                status = "ACTIVO",
                createdAt = ahora,
                modifiedAt = ahora,
            ),
        )
    }

    private fun assertContract(
        method: Request.Method,
        specPath: String,
        status: HttpStatus,
        body: String?,
    ) {
        val builder = SimpleResponse.Builder(status.value())
        if (!body.isNullOrEmpty()) {
            builder.withBody(body).withHeader(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
        }
        val report = validator.validateResponse(specPath, method, builder.build())
        val errores = report.messages.filter { it.level == ValidationReport.Level.ERROR }
        assertTrue(
            errores.isEmpty(),
            "Respuesta $method $specPath ($status) no cumple api/openapi.yaml:\n" +
                errores.joinToString("\n") { "- ${it.message}" },
        )
    }

    private fun enviar(
        jar: Jar,
        ruta: String,
        metodo: HttpMethod,
        cuerpo: String? = null,
    ): ResponseEntity<String> {
        val headers = HttpHeaders()
        if (jar.isNotEmpty()) {
            headers[HttpHeaders.COOKIE] = jar.entries.joinToString("; ") { (nombre, valor) -> "$nombre=$valor" }
        }
        if (metodo != HttpMethod.GET) {
            headers.contentType = MediaType.APPLICATION_JSON
            jar["XSRF-TOKEN"]?.let { headers["X-XSRF-TOKEN"] = it }
        }
        val respuesta =
            rest.exchange("http://localhost:$port$ruta", metodo, HttpEntity(cuerpo, headers), String::class.java)
        respuesta.headers[HttpHeaders.SET_COOKIE]?.forEach { setCookie ->
            val par = setCookie.substringBefore(";")
            val nombre = par.substringBefore("=")
            val valor = par.substringAfter("=")
            if (valor.isBlank()) jar.remove(nombre) else jar[nombre] = valor
        }
        return respuesta
    }

    companion object {
        private val clubId = UUID.fromString("00000000-0000-0000-0000-000000000001")
        private const val PASSWORD = "contract-test-password-12345"
        private const val NEW_PASSWORD = "otra-clave-segura-98765"

        private fun buildValidator(): OpenApiInteractionValidator {
            val specPath = Paths.get("../api/openapi.yaml").toAbsolutePath().normalize()
            return OpenApiInteractionValidator.createFor(specPath.toString()).build()
        }
    }
}
