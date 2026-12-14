using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using CreditosTorresWin.Models;
using Microsoft.IdentityModel.Tokens;

namespace CreditosTorresApi.Services
{
    /// <summary>
    /// Emite tokens JWT firmados a partir de un empleado autenticado.
    /// Los claims (IdEmpleado, IdSucursal, IdEmpresa, IdRol) permiten que los
    /// controllers filtren datos por empresa/sucursal del usuario.
    /// </summary>
    public class TokenService
    {
        private readonly IConfiguration _config;

        public TokenService(IConfiguration config)
        {
            _config = config;
        }

        public (string token, DateTime expira) Crear(Empleados empleado)
        {
            var jwt = _config.GetSection("Jwt");
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt["Key"]));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
            var expira = DateTime.UtcNow.AddHours(int.TryParse(jwt["ExpireHours"], out var h) ? h : 8);

            var claims = new List<Claim>
            {
                new(JwtRegisteredClaimNames.Sub, empleado.Id.ToString()),
                new("IdEmpleado", empleado.Id.ToString()),
                new(ClaimTypes.Name, empleado.Usuario ?? string.Empty),
                new("Empleado", empleado.Empleado ?? string.Empty),
            };
            if (empleado.IdSucursal.HasValue)
                claims.Add(new Claim("IdSucursal", empleado.IdSucursal.Value.ToString()));
            if (empleado.IdRol.HasValue)
                claims.Add(new Claim("IdRol", empleado.IdRol.Value.ToString()));

            var token = new JwtSecurityToken(
                issuer: jwt["Issuer"],
                audience: jwt["Audience"],
                claims: claims,
                expires: expira,
                signingCredentials: creds);

            return (new JwtSecurityTokenHandler().WriteToken(token), expira);
        }

        /// <summary>Token corto exclusivo de la integracion de lectura del CRM.</summary>
        public (string token, DateTime expira) CrearIntegracion()
        {
            var jwt = _config.GetSection("Jwt");
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt["Key"]));
            var expira = DateTime.UtcNow.AddMinutes(15);
            var token = new JwtSecurityToken(
                issuer: jwt["Issuer"],
                audience: jwt["Audience"],
                claims: new[] { new Claim(JwtRegisteredClaimNames.Sub, "crm-sync"), new Claim("scope", "crm-sync") },
                expires: expira,
                signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));
            return (new JwtSecurityTokenHandler().WriteToken(token), expira);
        }
    }
}
