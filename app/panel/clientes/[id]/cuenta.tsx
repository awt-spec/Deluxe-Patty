import { textoFila, type FilaContable } from "@/lib/crm/contable";
import type { Moneda } from "@/lib/crm/dinero";
import { renglonesDeCuenta } from "./cerrar-datos";
import "./cuenta.css";

/** La cuenta de una venta, renglón por renglón: la misma en la ventana de cerrar y en la ficha de quien ya cerró. */
export function Cuenta({ filas, moneda }: { filas: FilaContable[]; moneda: Moneda }) {
  return (
    <dl className="u-cliente-cuenta">
      {renglonesDeCuenta(filas).map((f) => (
        <div key={f.concepto} className="u-cliente-cuenta-renglon" data-tipo={f.tipo} data-grupo={f.grupo}>
          <dt className="u-cliente-cuenta-concepto">
            {f.concepto}
            {f.detalle && <span className="u-cliente-cuenta-detalle">{f.detalle}</span>}
          </dt>
          <dd className="u-cliente-cuenta-monto">{textoFila(f, moneda)}</dd>
        </div>
      ))}
    </dl>
  );
}
