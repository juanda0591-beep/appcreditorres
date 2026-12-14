# Archivos de la API de CreditosTorresWin

Esta carpeta conserva los tres archivos que se modificaron en la instalación
local activa de la API .NET:

- `Program.cs`: limita los tokens de integración a las consultas GET de
  `/api/estado-ventas`, `/api/productos` y `/api/ventas`.
- `Controllers/AuthController.cs`: valida una clave compartida en
  `POST /api/auth/integracion`.
- `Services/TokenService.cs`: emite un token de lectura válido durante 15 minutos.

Estos archivos corresponden a la instalación en
`C:\Documentos\CATALOGOS 2020\CreditosTorresWin\CreditosTorresApi\CreditosTorresApi`.
No constituyen un proyecto .NET autónomo: los otros controladores y modelos
permanecen en el código de CreditosTorresWin. Al publicar la API en otro equipo,
aplica estos cambios sobre la misma versión del proyecto; no reemplaces
archivos de una versión distinta sin revisar el diff.

La API debe recibir `CREDITOS_TORRES_INTEGRATION_KEY` como variable de entorno.
Appcreditorres usa la misma clave en `CREDITOS_TORRES_API_KEY`, además de
`CREDITOS_TORRES_API_URL`. No guardes los valores reales en Git.
