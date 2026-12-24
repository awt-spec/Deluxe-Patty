"use client";

import type { Casa } from "@/lib/crm/casas";
import { cerrada, datosCortos, enFicha, medidasCortas, nombreEstado, TONO_ESTADO, type Atender, type Hoy } from "@/lib/crm/lista-casas";
import { IconoCamara, IconoMas } from "../../iconos";
import { Miniatura } from "../../miniatura";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { Chip } from "../../ui/piezas";
import { seguirEnLoNuevo } from "../../ui/ver-mas";
import { useAccionesDeCasa } from "./acciones-casa";

// Las casas en fichas: la foto con su estado, en cuánto está, qué pasa con ella y tres números. En el teléfono, la misma ficha acostada:
// cuatro a la vista. Tocar en cualquier parte abre la casa; los tres puntos hacen lo demás.

/** `cuantas` se ven y `alVerMas` van en la dirección: al volver de una casa la lista sigue igual de larga. */
export function Fichas({ casas, hoy, atendiendo, cuantas, alVerMas, className }: { casas: Casa[]; hoy: Hoy; atendiendo: Atender | ""; cuantas: number; alVerMas: () => void; className?: string }) {
  return (
    <div className={className}>
      <ul className="u-casas-fichas">
        {casas.slice(0, cuantas).map((c) => (
          <Ficha key={c.id} c={c} hoy={hoy} atendiendo={atendiendo} />
        ))}
      </ul>
      {casas.length > cuantas && (
        <div className="u-tabla-pie">
          <span className="u-tabla-van">
            Se ven {cuantas} de {casas.length}
          </span>
          <button
            type="button"
            className="u-boton"
            data-tamano="chico"
            onClick={(e) => {
              seguirEnLoNuevo(e);
              alVerMas();
            }}
          >
            Ver más
          </button>
        </div>
      )}
    </div>
  );
}

function Ficha({ c, hoy, atendiendo }: { c: Casa; hoy: Hoy; atendiendo: Atender | "" }) {
  const { precio, lista, linea, numeros } = enFicha(c, hoy, atendiendo);
  const { cuartos, metros } = medidasCortas(c);
  return (
    <li className="u-casas-ficha">
      <span className="u-casas-ficha-foto">
        <FotoDeCasa c={c} ancho={560} />
        {/* En la foto chica del teléfono, solo si no está disponible: es lo que no se da por hecho. */}
        <span className={["u-casas-ficha-estado", c.estado === "activa" && "u-solo-pc"].filter(Boolean).join(" ")}>
          <Chip tono={TONO_ESTADO[c.estado]}>{nombreEstado(c.estado)}</Chip>
        </span>
      </span>
      <div className="u-casas-ficha-cuerpo">
        <p className="u-casas-ficha-precio" data-sin={precio ? undefined : "si"}>
          {precio?.monto ?? `Sin precio${c.operacion === "alquiler" ? ", en alquiler" : ""}`}
          {precio?.alMes && <small> al mes</small>}
          {lista && <small className="u-casas-ficha-lista">De lista {lista}</small>}
        </p>
        <EnlaceRapido href={`/panel/propiedades/${c.id}`} className="u-casas-ficha-titulo" title={c.titulo}>
          {c.titulo}
        </EnlaceRapido>
        <p className="u-casas-ficha-datos">
          <span className="u-casas-ficha-renglon u-solo-pc">
            {c.zona ?? c.canton ?? "Sin zona"} · {c.codigo}
          </span>
          <span className="u-casas-ficha-renglon u-solo-pc">{[cuartos, metros].filter(Boolean).join(" · ")}</span>
          <span className="u-solo-tel">{datosCortos(c)}</span>
        </p>
        <p className="u-casas-ficha-linea" data-tono={linea.tono}>
          {linea.texto}
        </p>
        <ul className="u-casas-numeros">
          {numeros.map((n) => (
            <li key={n.nombre} className={["u-casas-numero", n.tel === null && "u-solo-pc"].filter(Boolean).join(" ")}>
              <span className="u-casas-numero-pc u-solo-pc">
                <strong>{n.valor}</strong>
                <small>{n.nombre}</small>
              </span>
              <span className="u-solo-tel">{n.tel}</span>
            </li>
          ))}
        </ul>
        <LoQueToca c={c} />
      </div>
      <TresPuntos c={c} className="u-casas-ficha-mas" />
    </li>
  );
}

/** Lo único que se hace desde la ficha sin abrir nada más: anotar una venta que falta o volver a ofrecer una pausada. */
function LoQueToca({ c }: { c: Casa }) {
  if (cerrada(c) && !c.cierre && !c.cerroOtro) return <AnotarVenta c={c} />;
  return c.estado === "inactiva" ? <VolverAOfrecer c={c} /> : null;
}

export function AnotarVenta({ c }: { c: Casa }) {
  const { abrir } = useAccionesDeCasa();
  return (
    <button type="button" className="u-boton u-casas-toca" data-tipo="suave" data-tamano="chico" onClick={() => abrir("vender", c)}>
      {c.operacion === "alquiler" ? "Anotar el alquiler" : "Anotar la venta"}
      <span className="u-oculto"> de {c.titulo}</span>
    </button>
  );
}

export function VolverAOfrecer({ c }: { c: Casa }) {
  const { reactivar, ocupado } = useAccionesDeCasa();
  return (
    <button type="button" className="u-boton u-casas-toca" data-tamano="chico" disabled={ocupado} onClick={() => reactivar(c)}>
      Volver a ofrecerla
      <span className="u-oculto">: {c.titulo}</span>
    </button>
  );
}

export function TresPuntos({ c, className }: { c: Casa; className?: string }) {
  const { menu } = useAccionesDeCasa();
  return (
    <button type="button" className={["u-boton-icono", className].filter(Boolean).join(" ")} aria-haspopup="dialog" aria-label={`Qué hacer con ${c.titulo}`} title="Qué hacer" onClick={(e) => menu(c, e.currentTarget)}>
      <IconoMas tamano={20} />
    </button>
  );
}

/** La portada (la mejorada, si la hay). Sin fotos, el hueco lo dice. */
export function FotoDeCasa({ c, ancho }: { c: Casa; ancho: number }) {
  return c.portada ? (
    <Miniatura src={c.portada} ancho={ancho} className="u-casas-foto" loading="lazy" decoding="async" />
  ) : (
    <span className="u-casas-foto" data-sin="si">
      <IconoCamara tamano={ancho > 200 ? 26 : 20} />
      <span className="u-casas-foto-texto">Sin fotos</span>
    </span>
  );
}
