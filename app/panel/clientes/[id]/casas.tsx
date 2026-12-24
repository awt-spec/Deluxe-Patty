"use client";

import Link from "next/link";
import { useState } from "react";
import { IconoAgenda, IconoCasa, IconoCerrar, IconoEstrella, IconoMas } from "../../iconos";
import { Miniatura } from "../../miniatura";
import { descartarPropuesta, deshacerPropuesta } from "../../propuestas-acciones";
import { Menu, OpcionMenu } from "../../ui/menu";
import { Chip, Tarjeta } from "../../ui/piezas";
import { seguirEnLoNuevo } from "../../ui/ver-mas";
import { marcarInteres } from "../acciones";
import type { Ficha } from "./armar";
import { useFicha } from "./contexto";
import { MINIMO } from "./reglas/comparar";
import type { CasaConCliente } from "./reglas/casas";
import { sinPuntoSuelto } from "./reglas/palabras";

const A_LA_VISTA = 4;

type DeLasCasas = Pick<Ficha, "id" | "alias" | "activo" | "casas" | "quiere"> & { /** Cuántas se pueden poner lado a lado. */ comparables: number };

/** Todas las casas que tienen que ver con él, cada una con lo que ha pasado entre los dos. */
export function Casas({ f }: { f: DeLasCasas }) {
  const { abrir, irA } = useFicha();
  const [todas, setTodas] = useState(false);
  const { suyas, sirven, masSirven, no } = f.casas;
  const cuantas = suyas.length + sirven.length;
  if (!f.activo && cuantas + no.length === 0) return null;
  const aLaVista = todas ? sirven : sirven.slice(0, A_LA_VISTA);
  return (
    <Tarjeta
      id="casas"
      titulo="Casas de este cliente"
      sinRelleno
      accion={
        f.comparables >= MINIMO && (
          <button type="button" className="u-enlace" onClick={() => abrir("comparar")}>
            Comparar
          </button>
        )
      }
    >
      {suyas.length > 0 && (
        <ul className="u-cliente-casas">
          {suyas.map((c) => (
            <Casa key={c.id} c={c} f={f} />
          ))}
        </ul>
      )}
      {sirven.length > 0 && (
        <>
          <h3 className="u-cliente-casas-titulo">
            {sirven.length + masSirven === 1 ? "Otra que le sirve" : `Le sirven ${sirven.length + masSirven}`}
            <span className="u-suave"> y no conoce</span>
          </h3>
          <ul className="u-cliente-casas">
            {aLaVista.map((c) => (
              <Casa key={c.id} c={c} f={f} />
            ))}
          </ul>
          {sirven.length > aLaVista.length && (
            <button
              type="button"
              className="u-enlace u-cliente-ver"
              onClick={(e) => {
                seguirEnLoNuevo(e);
                setTodas(true);
              }}
            >
              Ver {sirven.length - aLaVista.length} más
            </button>
          )}
          {todas && masSirven > 0 && <p className="u-suave u-cliente-nada">Y {masSirven} más. Con más datos de lo que busca, la lista se acorta.</p>}
        </>
      )}
      {f.activo && sirven.length === 0 && (
        <p className="u-suave u-cliente-nada">
          {f.quiere ? "Ninguna de las otras casas que tienes le sirve. Cuando entre una, sale aquí." : "Cuando sepas qué busca, aquí salen las casas que le sirven."}{" "}
          {!f.quiere && (
            <button type="button" className="u-enlace" onClick={() => irA("busca")}>
              Anotar lo que busca
            </button>
          )}
        </p>
      )}
      {no.length > 0 && (
        <details className="u-cliente-no">
          <summary className="u-enlace u-cliente-ver">
            {no.length === 1 ? "Una que no le gustó" : `${no.length} que no le gustaron`}
          </summary>
          <ul className="u-cliente-casas">
            {no.map((c) => (
              <Casa key={c.id} c={c} f={f} />
            ))}
          </ul>
        </details>
      )}
    </Tarjeta>
  );
}

function Casa({ c, f }: { c: CasaConCliente; f: DeLasCasas }) {
  const { hacer, mandar, mandando, ocupado } = useFicha();
  const casa = `/panel/propiedades/${c.id}`;
  const par = { contacto: f.id, casa: c.id };
  const descartada = c.relacion === "no";
  // Sin nada más que hacer con ella, el menú solo diría «Ver la casa», y para eso está su nombre.
  const conMenu = !descartada && (c.activa || (!c.suya && c.relacion !== "va"));
  return (
    <li className="u-cliente-casa">
      <Link href={casa} className="u-miniatura u-cliente-casa-foto" tabIndex={-1} aria-hidden>
        {c.foto ? <Miniatura src={c.foto} ancho={240} alt="" loading="lazy" /> : <IconoCasa tamano={22} />}
      </Link>
      <div className="u-cliente-casa-texto">
        <Link href={casa} className="u-cliente-casa-titulo">
          {c.titulo}
        </Link>
        <p className="u-cliente-chips">
          {c.relacion !== "sirve" && (
            <Chip tono={c.chip.tono} punto>
              {c.chip.nombre}
            </Chip>
          )}
          {c.aviso && <Chip tono="ambar">{c.aviso}</Chip>}
        </p>
        <p className="u-chico">
          <span className="u-num">{c.precio ?? "Sin precio"}</span>
          {c.zona && sinPuntoSuelto(` · ${c.zona}`)}
        </p>
        {c.detalle && <p className="u-suave u-chico">{sinPuntoSuelto(c.detalle)}</p>}
        {c.dijo && <p className="u-cliente-casa-dijo">{c.dijo}</p>}
      </div>
      {f.activo && (descartada || conMenu) && (
        <div className="u-cliente-casa-botones">
          {descartada ? (
            <button type="button" className="u-boton" data-tamano="chico" disabled={ocupado} onClick={() => hacer(deshacerPropuesta, { ...par, marca: "no" })}>
              Volver a ofrecérsela<span className="u-oculto">: {c.titulo}</span>
            </button>
          ) : (
            c.activa && (
              <button type="button" className="u-boton" data-tamano="chico" disabled={!!mandando} onClick={() => mandar(c.id)}>
                {mandando?.casa === c.id ? "Abriendo…" : c.relacion === "propuesta" ? "Mandársela otra vez" : "Mandársela"}
                <span className="u-oculto">: {c.titulo}</span>
              </button>
            )
          )}
          {conMenu && (
            <Menu boton={<IconoMas tamano={18} />} etiqueta={`Más de ${c.titulo}`} className="u-boton-icono">
              {c.activa && (
                <OpcionMenu Icono={IconoAgenda} href={`/panel/agenda/nueva?cliente=${f.id}&casa=${c.id}`}>
                  Agendar visita
                </OpcionMenu>
              )}
              {!c.suya && (
                <OpcionMenu Icono={IconoEstrella} detalle="La que está en juego" alTocar={() => hacer(marcarInteres, { casa: c.id })}>
                  Es la que le interesa
                </OpcionMenu>
              )}
              <OpcionMenu Icono={IconoCasa} href={casa}>
                Ver la casa
              </OpcionMenu>
              {!c.suya && c.relacion !== "va" && (
                <OpcionMenu Icono={IconoCerrar} detalle={`Ya no se le ofrece a ${f.alias}`} alTocar={() => hacer(descartarPropuesta, par, { alDeshacer: deshacerPropuesta })}>
                  No le gustó
                </OpcionMenu>
              )}
            </Menu>
          )}
        </div>
      )}
    </li>
  );
}
