import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';

/** Facturas comerciales de CreditosTorresWin. No participan en nomina. */
export const ventasOrigenTorres = sqliteTable('ventas_origen_torres', {
  idOrigen: integer('id_origen').primaryKey(),
  numero: text('numero'),
  fecha: text('fecha').notNull(),
  idClienteOrigen: integer('id_cliente_origen'),
  cliente: text('cliente').notNull(),
  empleado: text('empleado'),
  coddoc: text('coddoc'),
  cuotas: integer('cuotas').notNull(),
  frecuenciaPago: integer('frecuencia_pago').notNull(),
  montoCuota: real('monto_cuota').notNull(),
  valorFactura: real('valor_factura').notNull(),
  montoInicialPagado: real('monto_inicial_pagado').notNull(),
  balanceFactura: real('balance_factura').notNull(),
  actualizadoEn: text('actualizado_en').notNull(),
}, tabla => [index('idx_ventas_origen_fecha').on(tabla.fecha)]);
