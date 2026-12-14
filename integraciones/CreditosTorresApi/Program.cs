using System.Text;
using CreditosTorresApi.Data;
using CreditosTorresApi.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

var builder = WebApplication.CreateBuilder(args);

// --- Base de datos (misma BD SQL Server que la app WinForms) ---
// La BD corre en SQL Server 2008 R2 (compatibility level 100), que NO soporta la
// sintaxis OFFSET/FETCH que EF Core usa por defecto para paginar. Fijamos el
// nivel de compatibilidad 100 para que EF genere paginacion con ROW_NUMBER(),
// compatible con 2008. Esto arregla todos los endpoints paginados de una vez.
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(
        builder.Configuration.GetConnectionString("CreditosTorresWinDatabase"),
        sql => sql.UseCompatibilityLevel(100)));

// --- Servicios propios ---
builder.Services.AddScoped<TokenService>();
builder.Services.AddHttpClient();
builder.Services.AddScoped<WhatsAppCobranzaService>();

// --- JWT ---
var jwt = builder.Configuration.GetSection("Jwt");
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwt["Issuer"],
            ValidAudience = jwt["Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt["Key"]))
        };
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = context =>
            {
                if (context.Principal?.HasClaim("scope", "crm-sync") == true)
                {
                    var ruta = context.HttpContext.Request.Path.Value?.ToLowerInvariant();
                    var permitida = context.HttpContext.Request.Method == "GET" &&
                        (ruta == "/api/estado-ventas" || ruta == "/api/productos" || ruta == "/api/ventas");
                    if (!permitida) context.Fail("La integracion solo puede leer cartera, productos y ventas.");
                }
                return Task.CompletedTask;
            }
        };
    });
builder.Services.AddAuthorization();

// --- CORS (restringido al origen del frontend) ---
const string CorsPolicy = "FrontendWeb";
var origenesPermitidos = builder.Configuration
    .GetSection("Cors:Origins").Get<string[]>() ?? Array.Empty<string>();
builder.Services.AddCors(options =>
{
    options.AddPolicy(CorsPolicy, policy =>
    {
        if (origenesPermitidos.Length > 0)
            policy.WithOrigins(origenesPermitidos).AllowAnyHeader().AllowAnyMethod();
    });
});

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();

// --- Swagger con soporte de Bearer para probar la API ---
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "CreditosTorres API", Version = "v1" });
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Ingresa el token JWT (sin el prefijo 'Bearer ')."
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();
app.UseCors(CorsPolicy);
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

app.Run();
