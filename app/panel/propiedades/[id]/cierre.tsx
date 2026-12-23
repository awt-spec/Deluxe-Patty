"use client";

import { Cuenta } from "../../clientes/[id]/cuenta";
import { BotonEnlace, Dato, Datos, Enlace, Tarjeta } from "../../ui/piezas";
import { useFicha } from "./contexto";

/** Cómo terminó: a quién, en cuánto y en cuánto tiempo. */
export function Cierre() {
  const { f, abrir } = useFicha();
  const { cierre, casa } = f;
  const alquiler = casa.operacion === "alquiler";
  const titulo = alquiler ? "Se alquiló" : "Se vendió";
  if (!cierre)
    return (
      <Tarjeta id="cierre" titulo={titulo}>
        {casa.cerroOtro ? (
          <p className="u-suave">La cerró otro corredor: no cuenta en tus comisiones.</p>
        ) : (
          <div className="u-casa-dueno">
            <p className="u-casa-texto">Falta anotar a quién y en cuánto. Con eso queda tu comisión en Resultados y el cliente pasa a Cerró.</p>
            <div className="u-casa-botones">
              <button type="button" className="u-boton" data-tipo="primario" onClick={() => abrir("vender")}>
                {alquiler ? "Anotar el alquiler" : "Anotar la venta"}
              </button>
            </div>
          </div>
        )}
      </Tarjeta>
    );
  return (
    <Tarjeta id="cierre" titulo={titulo} apoyo={cierre.cuando} accion={<Enlace href={`/panel/clientes/${cierre.clienteId}#cierre`}>Cambiar el cierre</Enlace>}>
      <Datos columnas={3}>
        <Dato nombre={alquiler ? "Inquilino" : "Comprador"}>
          <Enlace href={`/panel/clientes/${cierre.clienteId}`}>{cierre.cliente}</Enlace>
        </Dato>
        <Dato nombre="Tardó">{cierre.dias === 1 ? "1 día" : `${cierre.dias} días`}</Dato>
        <Dato nombre="Visitas">{cierre.visitas}</Dato>
      </Datos>
      {cierre.cuenta ? (
        <Cuenta filas={cierre.cuenta.filas} moneda={cierre.cuenta.moneda} />
      ) : (
        <div className="u-casa-dueno">
          <p className="u-casa-texto">Falta anotar en cuánto {alquiler ? "se alquiló" : "se vendió"}.</p>
          <div className="u-casa-botones">
            <BotonEnlace href={`/panel/clientes/${cierre.clienteId}#cierre`} chico>
              Anotarlo
            </BotonEnlace>
          </div>
        </div>
      )}
    </Tarjeta>
  );
}
