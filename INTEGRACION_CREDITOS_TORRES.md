# Integración con CreditosTorresWin

El CRM puede leer la API .NET que acompaña la instalación activa de
`CreditosTorresWin`. La aplicación de escritorio usa SQL Server como fuente;
este proyecto conserva una copia local para búsquedas, gestiones de cobro y
trabajo diario. La conexión es de lectura desde la API .NET.

## Datos sincronizados

- `GET /api/estado-ventas`: créditos con saldo pendiente, cliente, vendedor,
  artículo, cuota, saldo, abonos y mora. La clave en el CRM es el número de la
  venta. El importador lee desde 1900 hasta el día actual, no solo los 60 días
  que muestra por defecto el reporte de escritorio.
- `GET /api/productos`: nombre, categoría y precios. Los productos activos
  nuevos se publican en el catálogo. Las fotos, inicial, cuota semanal,
  etiquetas y visibilidad de productos ya existentes se conservan.
- `GET /api/ventas`: facturas comerciales. Se muestran en
  `/crm/ventas-origen` como consulta de solo lectura y no afectan nómina.

Primero se leen y validan todas las páginas. Si una llamada falla o la lista
está incompleta, no se actualiza ninguna tabla. Los registros se comparan por
su identificador de origen; los créditos que desaparecen de la lista de
pendientes se marcan como cancelados solo si antes fueron vinculados con la
API. Otros créditos locales no se tocan. No se borran gestiones, promesas ni contactos.

## Conexión

La API .NET debe estar publicada de forma que el VPS pueda alcanzarla por
HTTPS. En desarrollo se permite `localhost`. En el `.env` del servidor web:

```dotenv
CREDITOS_TORRES_API_URL=https://api.tu-dominio.com
CREDITOS_TORRES_API_KEY=clave-aleatoria-compartida
```

El botón **Sincronizar ahora** está en CRM → Cartera. Con las variables
configuradas, el servidor también sincroniza una vez al día después de las
02:00, hora de Colombia. La carga de Excel sigue disponible como alternativa.
La API .NET recibe la misma clave en la variable de entorno
`CREDITOS_TORRES_INTEGRATION_KEY`. Su token solo autoriza consultas GET a
`/api/estado-ventas`, `/api/productos` y `/api/ventas`.

La API de la instalación activa está en
`C:\Documentos\CATALOGOS 2020\CreditosTorresWin\CreditosTorresApi`. Al momento
de preparar esta integración, el acceso directo del escritorio apuntaba a
esa instalación. Se añadió allí el endpoint `POST /api/auth/integracion`,
con un token limitado a lectura de cartera, productos y ventas. Los tres
archivos .NET modificados están copiados en `integraciones/CreditosTorresApi/`.
Son una referencia para aplicar en la instalación activa de la API .NET; no
incluyen `appsettings.json` ni la clave. El script `deploy.sh` de este
repositorio despliega solo Appcreditorres. Para conectar el VPS todavía hace
falta publicar la API .NET por HTTPS y configurar la URL y la clave compartida
en ambos servidores.

## Prueba local

La integración se verificó con una copia SQLite independiente. La primera
sincronización leyó 1.279 créditos pendientes, 158 productos de origen y
17.328 ventas. Se repitió sin duplicados. Cuatro productos de origen quedaron
para revisión por nombres repetidos (`NO HAY` y `MESITA DE NOCHE`); no se
asignó un ID de origen ambiguo a un producto local. La base SQLite original
no se modificó durante esta prueba.
