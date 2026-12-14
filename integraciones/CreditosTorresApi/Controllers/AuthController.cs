using CreditosTorresApi.Data;
using CreditosTorresApi.Dtos;
using CreditosTorresApi.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text;

namespace CreditosTorresApi.Controllers
{
    /// <summary>
    /// Autenticacion contra la tabla Empleados. Devuelve un JWT que el frontend
    /// envia luego en el header Authorization: Bearer.
    /// </summary>
    [ApiController]
    [Route("api/[controller]")]
    public class AuthController : ControllerBase
    {
        private readonly AppDbContext _db;
        private readonly TokenService _tokens;
        private readonly IConfiguration _config;

        public AuthController(AppDbContext db, TokenService tokens, IConfiguration config)
        {
            _db = db;
            _tokens = tokens;
            _config = config;
        }

        public class IntegracionRequest
        {
            public string ApiKey { get; set; }
        }

        [HttpPost("integracion")]
        public IActionResult Integracion([FromBody] IntegracionRequest req)
        {
            var configurada = _config["CREDITOS_TORRES_INTEGRATION_KEY"];
            if (string.IsNullOrWhiteSpace(configurada))
                return StatusCode(503, new { message = "La integracion no esta configurada." });
            if (string.IsNullOrWhiteSpace(req?.ApiKey)) return Unauthorized();
            var recibido = SHA256.HashData(Encoding.UTF8.GetBytes(req.ApiKey));
            var esperado = SHA256.HashData(Encoding.UTF8.GetBytes(configurada));
            if (!CryptographicOperations.FixedTimeEquals(recibido, esperado)) return Unauthorized();
            var (token, expira) = _tokens.CrearIntegracion();
            return Ok(new { token, expira });
        }

        [HttpPost("login")]
        public async Task<ActionResult<LoginResponse>> Login([FromBody] LoginRequest req)
        {
            if (string.IsNullOrWhiteSpace(req?.Usuario) || string.IsNullOrWhiteSpace(req?.Clave))
                return BadRequest(new { message = "Usuario y clave son requeridos." });

            var empleado = await _db.Empleados
                .FirstOrDefaultAsync(e => e.Usuario == req.Usuario && e.Activo);

            if (empleado == null || !PasswordCodec.Verificar(req.Clave, empleado.Clave))
                return Unauthorized(new { message = "Credenciales invalidas." });

            var (token, expira) = _tokens.Crear(empleado);

            return Ok(new LoginResponse
            {
                Token = token,
                Expira = expira,
                IdEmpleado = empleado.Id,
                Empleado = empleado.Empleado,
                IdSucursal = empleado.IdSucursal,
                IdRol = empleado.IdRol
            });
        }
    }
}
