ALTER TABLE cartera_clientes ADD COLUMN sincronizado_torres integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE productos ADD COLUMN id_origen_torres integer;
--> statement-breakpoint
CREATE UNIQUE INDEX uq_productos_id_origen_torres ON productos(id_origen_torres);
--> statement-breakpoint
CREATE TABLE ventas_origen_torres (
  id_origen integer PRIMARY KEY NOT NULL,
  numero text,
  fecha text NOT NULL,
  id_cliente_origen integer,
  cliente text NOT NULL,
  empleado text,
  coddoc text,
  cuotas integer NOT NULL,
  frecuencia_pago integer NOT NULL,
  monto_cuota real NOT NULL,
  valor_factura real NOT NULL,
  monto_inicial_pagado real NOT NULL,
  balance_factura real NOT NULL,
  actualizado_en text NOT NULL
);
--> statement-breakpoint
CREATE INDEX idx_ventas_origen_fecha ON ventas_origen_torres(fecha);
