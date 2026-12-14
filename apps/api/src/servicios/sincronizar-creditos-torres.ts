import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/cliente.js';
import { carteraCambios, carteraClientes, importacionesCrm } from '../db/esquema/crm.js';
import { productos } from '../db/esquema/productos.js';
import { ventasOrigenTorres } from '../db/esquema/ventas-origen.js';

const creditoSchema = z.object({
  numero: z.string().trim().min(1),
  vendedor: z.string().trim().min(1),
  cliente: z.string().trim().min(1),
  cedula: z.string().trim().min(1),
  telefono: z.string().nullish(),
  municipio: z.string().nullish(),
  articulo: z.string().trim().min(1),
  fechaInicio: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  montoCuota: z.number().finite().nonnegative(),
  periodosPago: z.string().trim().min(1),
  abono: z.number().finite().nonnegative(),
  saldo: z.number().finite().nonnegative(),
  ultimaFechaAbono: z.string().nullish(),
  estado: z.string().trim().min(1),
  diasMora: z.number().int().nonnegative(),
});

const estadoVentaSchema = z.object({
  numero: z.number().int().positive(),
  idCxcmov: z.number().int().positive(),
  fecha: z.string(),
  vendedor: z.string().nullish(),
  cliente: z.string().trim().min(1),
  cedula: z.string().trim().min(1),
  telefono: z.string().nullish(),
  municipio: z.string().nullish(),
  articulo: z.string().nullish(),
  periodoPago: z.string(),
  montoCuota: z.number().finite().nonnegative(),
  total: z.number().finite().nonnegative(),
  totalAbonado: z.number().finite().nonnegative(),
  ultimoAbono: z.string().nullish(),
  diasAtrasos: z.number().int().nonnegative(),
});

const paginaSchema = z.object({
  items: z.array(estadoVentaSchema),
  total: z.number().int().nonnegative(),
  nextCursor: z.number().int().positive().nullish(),
  hasMore: z.boolean(),
});

const productoOrigenSchema = z.object({
  id: z.number().int().positive(),
  nombreProducto: z.string().trim().min(1),
  descripcion: z.string().nullish(),
  existencia: z.number().finite(),
  precioVenta: z.number().finite().nonnegative(),
  precioCredito: z.number().finite().nonnegative(),
  precioCrediContado: z.number().finite().nonnegative(),
  activo: z.boolean(),
  categoria: z.string().nullish(),
});

const ventaOrigenSchema = z.object({
  id: z.number().int().positive(),
  numero: z.string().nullish(),
  fecha: z.string(),
  idCliente: z.number().int().nullish(),
  cliente: z.string().nullish(),
  empleado: z.string().nullish(),
  coddoc: z.string().nullish(),
  // Hay una factura historica con -2 cuotas en el origen. La venta es solo
  // de consulta; conservamos el dato tal como lo entrega CreditosTorresWin.
  cuotas: z.number().int(),
  frecuenciaPago: z.number().int().nonnegative(),
  montoCuota: z.number().finite().nonnegative(),
  valorFactura: z.number().finite().nonnegative(),
  montoInicialPagado: z.number().finite().nonnegative(),
  balanceFactura: z.number().finite(),
});

type ProductoOrigen = z.infer<typeof productoOrigenSchema>;
type VentaOrigen = z.infer<typeof ventaOrigenSchema>;

export type CreditoTorres = z.infer<typeof creditoSchema>;
export const ORIGEN_CREDITOS_TORRES = 'API CreditosTorresWin';

function diaIso(valor: string): string {
  const fecha = valor.slice(0, 10);
  const comprobacion = new Date(`${fecha}T00:00:00.000Z`);
  if (!Number.isFinite(comprobacion.getTime()) || comprobacion.toISOString().slice(0, 10) !== fecha) {
    throw new Error(`Fecha invalida en la API de CreditosTorresWin: ${fecha}`);
  }
  return `${fecha}T00:00:00.000Z`;
}

async function jsonDesdeApi(url: string, init: RequestInit): Promise<unknown> {
  const respuesta = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  if (!respuesta.ok) throw new Error(`CreditosTorresWin respondio HTTP ${respuesta.status}`);
  return respuesta.json();
}

async function leerPaginasPorCursor<T extends { id: number }>(
  base: string, ruta: string, encabezados: Record<string, string>, esquema: z.ZodType<T>,
): Promise<T[]> {
  const pagina = z.object({ items: z.array(esquema), total: z.number().int().nonnegative(),
    nextCursor: z.number().int().positive().nullish(), hasMore: z.boolean() });
  const items: T[] = [];
  let cursor: number | null = null;
  let total: number | null = null;
  for (let indice = 0; indice < 10_000; indice++) {
    const parametros = new URLSearchParams({ pageSize: '200' });
    if (cursor !== null) parametros.set('afterId', String(cursor));
    const datos = pagina.parse(await jsonDesdeApi(`${base}${ruta}?${parametros}`, { headers: encabezados }));
    if (total === null) total = datos.total;
    if (datos.total !== total) throw new Error(`La lista ${ruta} cambio durante la lectura.`);
    items.push(...datos.items);
    if (!datos.hasMore) break;
    if (!datos.nextCursor || datos.nextCursor === cursor || (cursor !== null &&
      (ruta === '/api/ventas' ? datos.nextCursor >= cursor : datos.nextCursor <= cursor))) {
      throw new Error(`Cursor invalido en ${ruta}.`);
    }
    cursor = datos.nextCursor;
  }
  if (items.length !== total || new Set(items.map(item => item.id)).size !== items.length) {
    throw new Error(`La API devolvio una lista incompleta o duplicada en ${ruta}.`);
  }
  return items;
}

/** Lee primero el conjunto completo. Si falla una pagina, no toca el CRM. */
export async function leerDatosCreditosTorres(): Promise<{ creditos: CreditoTorres[]; productosOrigen: ProductoOrigen[]; ventasOrigen: VentaOrigen[] }> {
  const base = process.env.CREDITOS_TORRES_API_URL?.trim().replace(/\/$/, '');
  const apiKey = process.env.CREDITOS_TORRES_API_KEY;
  const usuario = process.env.CREDITOS_TORRES_API_USUARIO?.trim();
  const clave = process.env.CREDITOS_TORRES_API_CLAVE;
  if (!base || (!apiKey && (!usuario || !clave))) {
    throw new Error('Configura CREDITOS_TORRES_API_URL y CREDITOS_TORRES_API_KEY en el servidor.');
  }
  const origen = new URL(base);
  if (origen.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(origen.hostname)) {
    throw new Error('La API de CreditosTorresWin debe usar HTTPS.');
  }

  const sesion = z.object({ token: z.string().min(1) }).parse(await jsonDesdeApi(`${base}${apiKey ? '/api/auth/integracion' : '/api/auth/login'}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(apiKey ? { apiKey } : { usuario, clave }),
  }));
  const encabezados = { authorization: `Bearer ${sesion.token}` };
  const creditos: CreditoTorres[] = [];
  let totalEsperado: number | null = null;
  let cursor: number | null = null;
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

  for (let pagina = 1; pagina <= 10_000; pagina++) {
    const parametros = new URLSearchParams({ desde: '1900-01-01', hasta: hoy, pageSize: '200' });
    if (cursor !== null) parametros.set('afterId', String(cursor));
    const datos = paginaSchema.parse(await jsonDesdeApi(`${base}/api/estado-ventas?${parametros}`, {
      headers: encabezados,
    }));
    if (totalEsperado === null) totalEsperado = datos.total;
    if (datos.total !== totalEsperado) {
      throw new Error('La cartera cambio durante la lectura. Intenta sincronizar de nuevo.');
    }
    for (const fila of datos.items) {
      creditos.push(creditoSchema.parse({
        numero: String(fila.numero),
        vendedor: fila.vendedor?.trim() || 'Sin vendedor registrado',
        cliente: fila.cliente,
        cedula: fila.cedula,
        telefono: fila.telefono,
        municipio: fila.municipio,
        articulo: fila.articulo?.trim() || 'Sin articulo registrado',
        fechaInicio: fila.fecha,
        montoCuota: fila.montoCuota,
        periodosPago: fila.periodoPago.trim() || 'NO DEFINIDO',
        abono: fila.totalAbonado,
        saldo: fila.total,
        ultimaFechaAbono: fila.ultimoAbono,
        estado: fila.diasAtrasos > 0 ? 'mora' : 'activo',
        diasMora: fila.diasAtrasos,
      }));
    }
    if (!datos.hasMore) break;
    if (!datos.nextCursor || datos.nextCursor === cursor || (cursor !== null && datos.nextCursor >= cursor)) {
      throw new Error('La API devolvio un cursor de paginacion invalido.');
    }
    cursor = datos.nextCursor;
  }

  if (creditos.length !== totalEsperado) throw new Error('La API devolvio una cartera incompleta.');
  const numeros = new Set(creditos.map(c => c.numero));
  if (numeros.size !== creditos.length) throw new Error('La API devolvio numeros de credito duplicados.');
  const [productosOrigen, ventasOrigen] = await Promise.all([
    leerPaginasPorCursor(base, '/api/productos', encabezados, productoOrigenSchema),
    leerPaginasPorCursor(base, '/api/ventas', encabezados, ventaOrigenSchema),
  ]);
  return { creditos, productosOrigen, ventasOrigen };
}

/** Sincroniza por numero de credito y conserva gestiones, promesas y contactos locales. */
async function ejecutarSincronizacionCreditosTorres(usuarioId: string) {
  const { creditos, productosOrigen, ventasOrigen } = await leerDatosCreditosTorres();
  const existentes = await db.select().from(carteraClientes);
  if (creditos.length === 0 && existentes.length > 0) {
    throw new Error('La API devolvio una cartera vacia; no se modificaron los creditos existentes.');
  }
  const porNumero = new Map(existentes.map(c => [c.numero, c]));
  const numerosOrigen = new Set(creditos.map(c => c.numero));
  const activosVinculados = existentes.filter(c => c.sincronizadoTorres && c.estado !== 'cancelado');
  const desaparecidos = activosVinculados.filter(c => !numerosOrigen.has(c.numero));
  if (activosVinculados.length >= 20 && desaparecidos.length > Math.max(5, activosVinculados.length * 0.2)) {
    throw new Error(`La API dejo de devolver ${desaparecidos.length} de ${activosVinculados.length} creditos vinculados. Revisa el origen antes de aplicar cancelaciones.`);
  }
  const productosLocales = await db.select().from(productos);
  const porIdOrigen = new Map(productosLocales.filter(p => p.idOrigenTorres !== null).map(p => [p.idOrigenTorres, p]));
  const nombresOrigen = new Map<string, number>();
  for (const producto of productosOrigen) {
    const clave = producto.nombreProducto.trim().toLocaleLowerCase('es');
    nombresOrigen.set(clave, (nombresOrigen.get(clave) ?? 0) + 1);
  }
  const porNombre = new Map<string, typeof productosLocales>();
  for (const producto of productosLocales) {
    const clave = producto.nombre.trim().toLocaleLowerCase('es');
    porNombre.set(clave, [...(porNombre.get(clave) ?? []), producto]);
  }
  let ordenProducto = productosLocales.reduce((maximo, p) => Math.max(maximo, p.orden), 0);
  const ventasLocales = await db.select().from(ventasOrigenTorres);
  const porVentaOrigen = new Map(ventasLocales.map(v => [v.idOrigen, v]));
  const ahora = new Date().toISOString();
  const fechaCorte = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  let nuevos = 0;
  let actualizados = 0;
  let sinCambios = 0;
  let cancelados = 0;
  let productosNuevos = 0;
  let productosActualizados = 0;
  let productosSinCambios = 0;
  let productosPorRevisar = 0;
  let ventasNuevas = 0;
  let ventasActualizadas = 0;

  await db.transaction(async tx => {
    const [importacion] = await tx.insert(importacionesCrm).values({
      archivo: ORIGEN_CREDITOS_TORRES, fechaCorte, usuarioId,
    }).returning();

    for (const credito of creditos) {
      const anterior = porNumero.get(credito.numero);
      const campos = {
        vendedor: credito.vendedor,
        cliente: credito.cliente,
        cedula: credito.cedula,
        telefono: credito.telefono?.trim() || null,
        municipio: credito.municipio?.trim() || null,
        articulo: credito.articulo,
        fechaInicio: diaIso(credito.fechaInicio),
        montoCuota: credito.montoCuota,
        periodosPago: credito.periodosPago,
        abono: credito.abono,
        saldo: credito.saldo,
        ultimaFechaAbono: credito.ultimaFechaAbono ? diaIso(credito.ultimaFechaAbono) : null,
        estado: credito.estado,
        diasMora: credito.diasMora,
      };
      if (!anterior) {
        const [creado] = await tx.insert(carteraClientes).values({
          numero: credito.numero, ...campos, sincronizadoTorres: true,
          fechaCorteExcel: fechaCorte, fechaCorteAbono: fechaCorte, ultimaImportacionEn: ahora,
        }).returning();
        await tx.insert(carteraCambios).values({
          carteraClienteId: creado.id, tipoOperacion: 'insert', campoModificado: 'all',
          valorAnterior: null, valorNuevo: JSON.stringify(campos), archivoOrigen: ORIGEN_CREDITOS_TORRES, usuarioId,
        });
        nuevos++;
        continue;
      }

      const cambios = Object.entries(campos).filter(([campo, nuevo]) => anterior[campo as keyof typeof campos] !== nuevo);
      if (cambios.length === 0) {
        if (!anterior.sincronizadoTorres) await tx.update(carteraClientes).set({ sincronizadoTorres: true })
          .where(eq(carteraClientes.id, anterior.id));
        sinCambios++;
        continue;
      }
      await tx.update(carteraClientes).set({
        ...campos, sincronizadoTorres: true, fechaCorteExcel: fechaCorte,
        fechaCorteAbono: anterior.abono !== credito.abono ? fechaCorte : anterior.fechaCorteAbono,
        ultimaImportacionEn: ahora, actualizadoEn: ahora,
      }).where(eq(carteraClientes.id, anterior.id));
      for (const [campo, nuevo] of cambios) {
        await tx.insert(carteraCambios).values({
          carteraClienteId: anterior.id, tipoOperacion: 'update', campoModificado: campo,
          valorAnterior: String(anterior[campo as keyof typeof campos] ?? ''),
          valorNuevo: String(nuevo ?? ''), archivoOrigen: ORIGEN_CREDITOS_TORRES, usuarioId,
        });
      }
      actualizados++;
    }
    for (const anterior of existentes) {
      if (numerosOrigen.has(anterior.numero) || anterior.estado === 'cancelado' || !anterior.sincronizadoTorres) continue;
      await tx.update(carteraClientes).set({ estado: 'cancelado', fechaCorteExcel: fechaCorte,
        ultimaImportacionEn: ahora, actualizadoEn: ahora }).where(eq(carteraClientes.id, anterior.id));
      await tx.insert(carteraCambios).values({
        carteraClienteId: anterior.id, tipoOperacion: 'update', campoModificado: 'estado',
        valorAnterior: anterior.estado, valorNuevo: 'cancelado', archivoOrigen: ORIGEN_CREDITOS_TORRES, usuarioId,
      });
      cancelados++;
    }

    for (const origen of productosOrigen) {
      const nombre = origen.nombreProducto.trim();
      const clave = nombre.toLocaleLowerCase('es');
      if ((nombresOrigen.get(clave) ?? 0) > 1) { productosPorRevisar++; continue; }
      const campos = {
        nombre,
        descripcion: origen.descripcion?.trim() || null,
        categoria: origen.categoria?.trim() || null,
        precioContado: Math.round(origen.precioVenta),
        precioCredito: Math.round(origen.precioCredito),
        precioCredicontado: Math.round(origen.precioCrediContado),
        precio: Math.round(origen.precioVenta || origen.precioCrediContado || origen.precioCredito),
        disponible: origen.activo && origen.existencia > 0,
      };
      const vinculado = porIdOrigen.get(origen.id);
      const porNombreUnico = porNombre.get(clave) ?? [];
      const local = vinculado ?? (porNombreUnico.length === 1 && porNombreUnico[0].idOrigenTorres === null ? porNombreUnico[0] : null);
      if (!local && porNombreUnico.length > 0) { productosPorRevisar++; continue; }
      if (!local) {
        ordenProducto++;
        await tx.insert(productos).values({ ...campos, idOrigenTorres: origen.id,
          visible: origen.activo, orden: ordenProducto });
        productosNuevos++;
        continue;
      }
      const cambia = local.idOrigenTorres !== origen.id || Object.entries(campos).some(([campo, valor]) => local[campo as keyof typeof campos] !== valor);
      if (!cambia) { productosSinCambios++; continue; }
      await tx.update(productos).set({ ...campos, idOrigenTorres: origen.id, actualizadoEn: ahora }).where(eq(productos.id, local.id));
      productosActualizados++;
    }

    const ventasPorInsertar: Array<typeof ventasOrigenTorres.$inferInsert> = [];
    for (const origen of ventasOrigen) {
      const campos = {
        numero: origen.numero,
        fecha: diaIso(origen.fecha),
        idClienteOrigen: origen.idCliente,
        cliente: origen.cliente?.trim() || 'Sin cliente registrado',
        empleado: origen.empleado,
        coddoc: origen.coddoc,
        cuotas: origen.cuotas,
        frecuenciaPago: origen.frecuenciaPago,
        montoCuota: origen.montoCuota,
        valorFactura: origen.valorFactura,
        montoInicialPagado: origen.montoInicialPagado,
        balanceFactura: origen.balanceFactura,
      };
      const anterior = porVentaOrigen.get(origen.id);
      if (!anterior) {
        ventasPorInsertar.push({ idOrigen: origen.id, ...campos, actualizadoEn: ahora });
        ventasNuevas++;
      } else if (Object.entries(campos).some(([campo, valor]) => anterior[campo as keyof typeof campos] !== valor)) {
        await tx.update(ventasOrigenTorres).set({ ...campos, actualizadoEn: ahora }).where(eq(ventasOrigenTorres.idOrigen, origen.id));
        ventasActualizadas++;
      }
    }
    // SQLite admite un numero limitado de parametros por sentencia.
    for (let inicio = 0; inicio < ventasPorInsertar.length; inicio += 50) {
      await tx.insert(ventasOrigenTorres).values(ventasPorInsertar.slice(inicio, inicio + 50));
    }
    await tx.update(importacionesCrm).set({
      nuevos, actualizados, sinCambios, comparados: creditos.length,
      finalizadaEn: ahora,
    }).where(eq(importacionesCrm.id, importacion.id));
  });

  return { nuevos, actualizados, sinCambios, cancelados, total: creditos.length, fechaCorte,
    productosNuevos, productosActualizados, productosSinCambios, productosPorRevisar,
    ventasNuevas, ventasActualizadas };
}

let sincronizacionEnCurso: ReturnType<typeof ejecutarSincronizacionCreditosTorres> | null = null;

export function sincronizarCreditosTorres(usuarioId: string) {
  if (sincronizacionEnCurso) return sincronizacionEnCurso;
  const tarea = ejecutarSincronizacionCreditosTorres(usuarioId);
  sincronizacionEnCurso = tarea;
  void tarea.finally(() => { if (sincronizacionEnCurso === tarea) sincronizacionEnCurso = null; }).catch(() => {});
  return tarea;
}

/** Ejecuta una vez al día después de las 02:00 de Colombia, si hay conexión configurada. */
export function iniciarSincronizacionDiaria(log: { info: (mensaje: string) => void; error: (datos: object, mensaje: string) => void }) {
  if (!process.env.CREDITOS_TORRES_API_URL || (!process.env.CREDITOS_TORRES_API_KEY &&
    (!process.env.CREDITOS_TORRES_API_USUARIO || !process.env.CREDITOS_TORRES_API_CLAVE))) {
    return () => {};
  }
  let enCurso = false;
  async function intentar() {
    if (enCurso) return;
    const partes = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date());
    const leer = (tipo: string) => partes.find(parte => parte.type === tipo)?.value ?? '';
    if (Number(leer('hour')) < 2) return;
    const hoy = `${leer('year')}-${leer('month')}-${leer('day')}`;
    enCurso = true;
    try {
      const [ultima] = await db.select({ fechaCorte: importacionesCrm.fechaCorte }).from(importacionesCrm)
        .where(and(eq(importacionesCrm.archivo, ORIGEN_CREDITOS_TORRES), isNotNull(importacionesCrm.finalizadaEn)))
        .orderBy(desc(importacionesCrm.creadoEn)).limit(1);
      if (ultima?.fechaCorte === hoy) return;
      const resultado = await sincronizarCreditosTorres('sincronizacion-automatica');
      log.info(`Cartera sincronizada desde CreditosTorresWin: ${resultado.total} creditos revisados.`);
    } catch (error) {
      log.error({ err: error }, 'Fallo la sincronizacion diaria de CreditosTorresWin');
    } finally {
      enCurso = false;
    }
  }
  // El inicio del servidor no dispara una sincronizacion imprevista.
  // El boton permite hacer la primera carga de forma controlada.
  const reloj = setInterval(() => void intentar(), 60 * 60 * 1000);
  reloj.unref();
  return () => clearInterval(reloj);
}
