import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

interface VentaOrigen {
  idOrigen: number;
  numero: string | null;
  fecha: string;
  cliente: string;
  empleado: string | null;
  valorFactura: number;
  montoInicialPagado: number;
  balanceFactura: number;
}

export default function CrmVentasOrigen() {
  const [ventas, setVentas] = useState<VentaOrigen[]>([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    setError('');
    fetch(`/api/admin/crm/ventas-origen?pagina=${pagina}`)
      .then(async respuesta => {
        if (!respuesta.ok) throw new Error('No se pudieron cargar las ventas de CreditosTorresWin.');
        return respuesta.json();
      })
      .then(datos => { if (vigente) { setVentas(datos.ventas); setTotal(datos.total); } })
      .catch(e => { if (vigente) setError(e.message); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [pagina]);

  const dinero = (valor: number) => new Intl.NumberFormat('es-CO', {
    style: 'currency', currency: 'COP', maximumFractionDigits: 0,
  }).format(valor);

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">Ventas de CreditosTorresWin</h1>
        <p className="text-sm text-slate-600">Consulta de solo lectura. Estas ventas no afectan la nomina.</p>
      </div>
      <Link to="/crm/cartera" className="text-sm text-teal-700 underline">Volver a cartera</Link>
    </div>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {cargando ? <p>Cargando ventas...</p> : <>
      <p className="text-sm text-slate-600">{total} ventas sincronizadas</p>
      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600"><tr>
            <th className="p-3">Venta</th><th className="p-3">Fecha</th><th className="p-3">Cliente</th>
            <th className="p-3">Vendedor</th><th className="p-3 text-right">Valor</th><th className="p-3 text-right">Inicial</th><th className="p-3 text-right">Saldo</th>
          </tr></thead>
          <tbody className="divide-y">
            {ventas.map(v => <tr key={v.idOrigen}>
              <td className="p-3">{v.numero || v.idOrigen}</td>
              <td className="p-3">{v.fecha.slice(0, 10)}</td>
              <td className="p-3">{v.cliente}</td>
              <td className="p-3">{v.empleado || '—'}</td>
              <td className="p-3 text-right">{dinero(v.valorFactura)}</td>
              <td className="p-3 text-right">{dinero(v.montoInicialPagado)}</td>
              <td className="p-3 text-right">{dinero(v.balanceFactura)}</td>
            </tr>)}
          </tbody>
        </table>
        {ventas.length === 0 && <p className="p-5 text-center text-slate-500">Aun no hay ventas sincronizadas.</p>}
      </div>
      {total > 50 && <div className="flex items-center justify-end gap-3">
        <button type="button" disabled={pagina === 1} onClick={() => setPagina(p => p - 1)} className="rounded border px-3 py-1 disabled:opacity-50">Anterior</button>
        <span className="text-sm">Pagina {pagina} de {Math.ceil(total / 50)}</span>
        <button type="button" disabled={pagina * 50 >= total} onClick={() => setPagina(p => p + 1)} className="rounded border px-3 py-1 disabled:opacity-50">Siguiente</button>
      </div>}
    </>}
  </div>;
}
