"use client";

import Link from "next/link";
import { marcarInteres } from "../acciones";
import { IconoAlerta, IconoCasa } from "../../iconos";
import { Miniatura } from "../../miniatura";
import { Chip, Enlace, Nota, Tarjeta } from "../../ui/piezas";
import type { Juego } from "./armar";
import { useFicha } from "./contexto";
import { sinPuntoSuelto } from "./reglas/palabras";

/** La casa que quiere y la ida y vuelta del precio: lo que piden, lo que ofrece y lo que se gana ella. */
export function EnJuego({ f }: { f: { juego: Juego } }) {
  const { abrir, mover, hacer, ocupado } = useFicha();
  const { alMes, casa, segura, yaCerrada, oferta, comision, antes, otros } = f.juego;
  if (!casa && !oferta)
    return (
      <Tarjeta id="juego" titulo="Lo que está en juego" dataPatty="cliente-oportunidad">
        <p className="u-suave">Todavía no hay una casa. Cuando le interese una, elígela y verás cuánto piden, cuánto ofrece y cuánto ganarías.</p>
        <div className="u-cliente-botones">
          <button type="button" className="u-boton" data-tamano="chico" onClick={() => abrir("casa")}>
            Elegir la casa
          </button>
        </div>
      </Tarjeta>
    );
  return (
    <Tarjeta
      id="juego"
      titulo="Lo que está en juego"
      dataPatty="cliente-oportunidad"
      accion={
        <button type="button" className="u-enlace" onClick={() => abrir("casa")}>
          {casa ? "Cambiar la casa" : "Elegir la casa"}
        </button>
      }
    >
      {casa && (
        <div className="u-cliente-juego-casa">
          <Link href={`/panel/propiedades/${casa.id}`} className="u-miniatura u-cliente-juego-foto" tabIndex={-1} aria-hidden>
            {casa.foto ? <Miniatura src={casa.foto} ancho={320} alt="" loading="lazy" /> : <IconoCasa tamano={24} />}
          </Link>
          <div className="u-cliente-juego-texto">
            <Link href={`/panel/propiedades/${casa.id}`} className="u-cliente-casa-titulo">
              {casa.titulo}
            </Link>
            <p className="u-cliente-chips">
              <Chip tono={segura ? "verde" : "morado"}>{segura ? "Le interesa" : "La última que vio"}</Chip>
              {casa.aviso && <Chip tono={yaCerrada ? "rojo" : "ambar"}>{casa.aviso}</Chip>}
              {casa.zona && <span className="u-suave">{casa.zona}</span>}
            </p>
            {!segura && (
              <button type="button" className="u-enlace" disabled={ocupado} onClick={() => hacer(marcarInteres, { casa: casa.id })}>
                Es la que le interesa
              </button>
            )}
          </div>
        </div>
      )}

      {yaCerrada && (
        <Nota tono="ambar" Icono={IconoAlerta}>
          Esa casa ya no está en oferta, así que esta comisión no va a entrar. Búscale otra.
        </Nota>
      )}

      <div className="u-cliente-ida-marco">
        <ol className="u-cliente-ida">
          <Punto nombre="Piden" monto={casa?.pide ?? null} detalle={alMes ? "al mes" : undefined} falta={casa ? "Sin precio" : "Sin casa"} />
          <Punto nombre="Ofreció" monto={oferta?.monto ?? null} detalle={sinPuntoSuelto([alMes && "al mes", oferta?.contra, oferta?.cuando].filter(Boolean).join(" · "))} falta="Todavía nada" />
          <Punto nombre="Tu comisión" monto={comision?.monto ?? null} detalle={comision?.regla} falta={yaCerrada ? "Ya no entra" : "Falta el precio"} tuya />
        </ol>
      </div>

      {antes.length > 0 && (
        <div className="u-cliente-grupo">
          <h3 className="u-dato-nombre">Antes ofreció</h3>
          <ul className="u-cliente-renglones">
            {antes.map((o) => (
              <li key={o.clave} className="u-cliente-renglon">
                <strong className="u-num">{o.monto}</strong>
                {o.casa && o.casa !== casa?.titulo && <span className="u-cliente-renglon-medio">{o.casa}</span>}
                <span className="u-suave u-num">{o.fecha}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {otros.length > 0 && (
        <div className="u-cliente-grupo">
          <h3 className="u-dato-nombre">{otros.length === 1 ? "Otra persona quiere esta casa" : `Otras ${otros.length} personas quieren esta casa`}</h3>
          <ul className="u-cliente-renglones">
            {otros.map((o) => (
              <li key={o.id} className="u-cliente-renglon">
                <Enlace href={`/panel/clientes/${o.id}`}>{o.nombre}</Enlace>
                <span className="u-suave">{o.detalle}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="u-cliente-botones">
        <button type="button" className="u-boton" data-tipo={oferta ? "suave" : undefined} onClick={() => mover("cerrado")}>
          {alMes ? "Cerrar el alquiler" : "Cerrar la venta"}
        </button>
        <button type="button" className="u-boton" data-tipo={oferta ? undefined : "suave"} onClick={() => abrir("oferta")}>
          {oferta ? "Cambió la oferta" : "Anotar una oferta"}
        </button>
      </div>
    </Tarjeta>
  );
}

function Punto({ nombre, monto, detalle, falta, tuya = false }: { nombre: string; monto: string | null; detalle?: string; falta: string; tuya?: boolean }) {
  return (
    <li className="u-cliente-punto" data-tuya={tuya ? "si" : undefined}>
      <span className="u-dato-nombre">{nombre}</span>
      {monto ? <strong className="u-cliente-punto-monto">{monto}</strong> : <span className="u-cliente-punto-falta">{falta}</span>}
      {monto && detalle && <small className="u-cliente-punto-detalle">{detalle}</small>}
    </li>
  );
}
