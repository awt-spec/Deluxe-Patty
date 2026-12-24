"use client";

import Link from "next/link";
import { IconoAlerta, IconoCasa, IconoChats } from "../../iconos";
import { Miniatura } from "../../miniatura";
import { Dato, Datos, Enlace, Nota, Tarjeta } from "../../ui/piezas";
import { cerrarVenta } from "../acciones";
import type { Cierre, Ficha, Perdida } from "./armar";
import { useFicha } from "./contexto";
import { Cuenta } from "./cuenta";

/** Quien ya compró o alquiló: qué casa, en cuánto y lo que ganó ella. */
export function Cerro({ f }: { f: { cierre: Cierre } }) {
  const { abrir, hacer, ocupado } = useFicha();
  const { alquiler, cuando, casa, cuenta, datos, sigueEnOferta } = f.cierre;
  return (
    <Tarjeta
      id="cierre"
      titulo={alquiler ? "Alquiló" : "Compró"}
      apoyo={`El ${cuando}`}
      dataPatty="cliente-oportunidad"
      accion={
        <button type="button" className="u-boton" data-tamano="chico" onClick={() => abrir("cerrar")}>
          {cuenta ? "Cambiar el cierre" : "Anotar en cuánto"}
        </button>
      }
    >
      {casa ? (
        <div className="u-cliente-juego-casa">
          <Link href={`/panel/propiedades/${casa.id}`} className="u-miniatura u-cliente-juego-foto" tabIndex={-1} aria-hidden>
            {casa.foto ? <Miniatura src={casa.foto} ancho={320} alt="" loading="lazy" /> : <IconoCasa tamano={24} />}
          </Link>
          <Link href={`/panel/propiedades/${casa.id}`} className="u-cliente-casa-titulo">
            {casa.titulo}
          </Link>
        </div>
      ) : (
        <p className="u-suave">No está anotada la casa.</p>
      )}
      {cuenta ? (
        <Cuenta filas={cuenta.filas} moneda={cuenta.moneda} />
      ) : (
        <Nota tono="ambar" Icono={IconoAlerta}>
          Falta anotar en cuánto {alquiler ? "alquiló" : "compró"}: sin eso, no cuenta en lo que has ganado.
        </Nota>
      )}
      {sigueEnOferta && (
        <Nota tono="ambar" Icono={IconoAlerta}>
          <p>Esa casa sigue en oferta: se la pueden ofrecer a otro.</p>
          <div className="u-cliente-botones">
            <button type="button" className="u-boton" data-tamano="chico" disabled={ocupado} onClick={() => hacer(cerrarVenta, sigueEnOferta)}>
              {alquiler ? "Marcarla alquilada" : "Marcarla vendida"}
            </button>
          </div>
        </Nota>
      )}
      {datos.length > 0 && (
        <div className="u-cliente-cierre-datos">
          <Datos>
            {datos.map((d) => (
              <Dato key={d.nombre} nombre={d.nombre}>
                {d.valor}
              </Dato>
            ))}
          </Datos>
        </div>
      )}
    </Tarjeta>
  );
}

/** Quien se perdió: por qué, y si hay una razón para volver a hablarle. */
export function SePerdio({ f }: { f: Pick<Ficha, "alias" | "chat"> & { perdida: Perdida } }) {
  const { abrir, mover, mandar, mandando, ocupado } = useFicha();
  const { motivo, cuando, casa, volvio, nuevas } = f.perdida;
  return (
    <Tarjeta
      id="cierre"
      titulo="Se perdió"
      apoyo={`El ${cuando}`}
      dataPatty="cliente-oportunidad"
      accion={
        <button type="button" className="u-boton" data-tipo={volvio || nuevas.length ? "primario" : undefined} data-tamano="chico" disabled={ocupado} onClick={() => mover("interesado")}>
          Reabrir
        </button>
      }
    >
      <Datos columnas={casa ? 2 : 1}>
        <Dato nombre="Por qué">
          {motivo ?? <span className="u-suave">No lo anotaste</span>}{" "}
          <button type="button" className="u-enlace" onClick={() => abrir("perder")}>
            {motivo ? "Cambiar" : "Anotarlo"}
          </button>
        </Dato>
        {casa && (
          <Dato nombre="La casa que miraba">
            <Enlace href={`/panel/propiedades/${casa.id}`}>{casa.titulo}</Enlace>
          </Dato>
        )}
      </Datos>
      {volvio && (
        <Nota tono="verde" Icono={IconoChats}>
          <p>Volvió a escribir {volvio}.</p>
          {f.chat && (
            <Link href={`/panel/conversaciones/${f.chat}`} className="u-enlace">
              Ver qué dijo
            </Link>
          )}
        </Nota>
      )}
      {nuevas.length > 0 && (
        <div className="u-cliente-grupo">
          <h3 className="u-dato-nombre">{nuevas.length === 1 ? "Desde entonces entró una casa que le sirve" : `Desde entonces entraron ${nuevas.length} casas que le sirven`}</h3>
          <ul className="u-cliente-renglones">
            {nuevas.map((c) => (
              <li key={c.id} className="u-cliente-renglon">
                <Link href={`/panel/propiedades/${c.id}`} className="u-cliente-renglon-medio u-enlace">
                  {c.titulo}
                </Link>
                {c.precio && <span className="u-num">{c.precio}</span>}
                <button type="button" className="u-boton" data-tamano="chico" disabled={!!mandando} onClick={() => mandar(c.id)}>
                  {mandando?.casa === c.id ? "Abriendo…" : "Mandársela"}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Tarjeta>
  );
}
