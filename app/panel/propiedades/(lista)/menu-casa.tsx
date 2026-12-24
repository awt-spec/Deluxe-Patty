"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Casa } from "@/lib/crm/casas";
import { cerrada, nombreEstado, precioDe, rutaDelAnuncio } from "@/lib/crm/lista-casas";
import { plural } from "@/lib/formato";
import {
  IconoAnuncio,
  IconoCandado,
  IconoCasa,
  IconoDocumento,
  IconoEnviar,
  IconoLapiz,
  IconoLlave,
  IconoMegafono,
  IconoPersonas,
  IconoReloj,
  IconoSelector,
  IconoTablero,
} from "../../iconos";
import { fichaDeCasaPatty } from "../../patty-herramientas-acciones";
import { avisar, avisarFalla } from "../../ui/aviso-flotante";
import { OpcionMenu } from "../../ui/menu";
import { MenuDeLista } from "../../ui/menu-lista";
import type { useAccionesDeCasa } from "./acciones-casa";

export interface MenuAbierto {
  casa: Casa;
  boton: HTMLElement;
}
type Acciones = ReturnType<typeof useAccionesDeCasa>;

/** El «⋯» de cada casa. */
export function MenuCasa({ abierto, alCerrar, acciones }: { abierto: MenuAbierto | null; alCerrar: () => void; acciones: Acciones }) {
  const c = abierto?.casa;
  const precio = c && precioDe(c);
  return (
    <MenuDeLista
      boton={abierto?.boton ?? null}
      etiqueta={c && `Qué hacer con ${c.titulo}`}
      quien={c?.titulo}
      detalle={c && [c.codigo, nombreEstado(c.estado), precio && `${precio.monto}${precio.alMes ? " al mes" : ""}`].filter(Boolean).join(" · ")}
      alCerrar={alCerrar}
    >
      {c && <Opciones key={c.id} c={c} acciones={acciones} alCerrar={alCerrar} />}
    </MenuDeLista>
  );
}

const Raya = () => <span className="u-menu-raya" role="separator" />;

function Opciones({ c, acciones, alCerrar }: { c: Casa; acciones: Acciones; alCerrar: () => void }) {
  const { abrir, reactivar } = acciones;
  const ficha = `/panel/propiedades/${c.id}`;
  const alquiler = c.operacion === "alquiler";
  const yaCerro = cerrada(c);
  const pausada = c.estado === "inactiva";
  const leSirve = c.sirve.sinProponer ?? 0;
  const { anuncio } = c;
  return (
    <>
      {pausada && (
        <>
          <OpcionMenu Icono={IconoCasa} detalle="Vuelve a estar en oferta" alTocar={() => reactivar(c)}>
            Volver a ofrecerla
          </OpcionMenu>
          <OpcionMenu Icono={IconoReloj} detalle={c.pausa?.motivo ?? "No está anotado"} alTocar={() => abrir("pausar", c)}>
            Por qué está pausada
          </OpcionMenu>
          <Raya />
        </>
      )}
      {yaCerro && c.cierre && (
        <OpcionMenu Icono={IconoPersonas} href={`/panel/clientes/${c.cierre.clienteId}`} detalle={c.cierre.cliente}>
          {alquiler ? "A quién se la alquilaste" : "A quién se la vendiste"}
        </OpcionMenu>
      )}
      {yaCerro && !c.cierre && (
        <OpcionMenu Icono={IconoPersonas} detalle={c.cerroOtro ? "La cerró otro corredor" : "Falta a quién y en cuánto"} alTocar={() => abrir("vender", c)}>
          {alquiler ? "Anotar el alquiler" : "Anotar la venta"}
        </OpcionMenu>
      )}
      {c.enOferta && (
        <OpcionMenu Icono={IconoEnviar} href={`${ficha}?hacer=proponer`} detalle={leSirve > 0 && `Le puede servir a ${plural(leSirve, "cliente", "clientes")}`}>
          Mandársela a un cliente
        </OpcionMenu>
      )}
      <FichaPdf casa={c.id} alCerrar={alCerrar} />
      {(c.enOferta || anuncio.id) && (
        <OpcionMenu Icono={IconoAnuncio} href={rutaDelAnuncio(c)} fuera={anuncio.situacion === "solo_enlace"} detalle={anuncio.texto}>
          {anuncio.situacion === "ninguno" ? "Preparar el anuncio" : "Anuncio"}
        </OpcionMenu>
      )}
      <OpcionMenu Icono={IconoMegafono} href={`${ficha}/redes`}>
        Imagen y video para redes
      </OpcionMenu>
      <Raya />
      {c.enOferta && (
        <OpcionMenu Icono={IconoCandado} detalle={c.reserva?.cliente && `${c.reserva.anotada ? "La reservó" : "La está negociando"} ${c.reserva.cliente}`} alTocar={() => abrir("reservar", c)}>
          {c.estado === "reservada" ? "La reserva" : "Reservar"}
        </OpcionMenu>
      )}
      {!yaCerro && (
        <OpcionMenu Icono={IconoLlave} alTocar={() => abrir("vender", c)}>
          {alquiler ? "Ya se alquiló" : "Ya se vendió"}
        </OpcionMenu>
      )}
      {c.enOferta && (
        <OpcionMenu Icono={IconoReloj} detalle="Dejar de ofrecerla un tiempo" alTocar={() => abrir("pausar", c)}>
          Pausar
        </OpcionMenu>
      )}
      {yaCerro && (
        <OpcionMenu Icono={IconoCasa} detalle={alquiler ? "Se desocupó" : "Se cayó la venta"} alTocar={() => abrir("reactivar", c)}>
          Volver a ofrecerla
        </OpcionMenu>
      )}
      <OpcionMenu Icono={IconoSelector} detalle={c.delSitio && "Lo manda tu sitio web"} alTocar={() => abrir("precio", c)}>
        {yaCerro ? "Corregir el precio de lista" : "Cambiar el precio"}
      </OpcionMenu>
      <OpcionMenu Icono={IconoLapiz} href={`${ficha}?ver=datos`} detalle={c.delSitio && "Casi todos los manda tu sitio web"}>
        Cambiar datos
      </OpcionMenu>
      <OpcionMenu Icono={IconoTablero} href={`/panel/propiedades/comparar?casas=${c.id}`}>
        Compararla con otra
      </OpcionMenu>
    </>
  );
}

/** La ficha en PDF se arma en el momento. El menú se queda abierto mientras tanto: si el navegador frena la ventana, ahí queda el enlace. */
function FichaPdf({ casa, alCerrar }: { casa: string; alCerrar: () => void }) {
  const [estado, setEstado] = useState<"nada" | "armando" | { url: string }>("nada");
  const vigente = useRef(true);
  useEffect(() => {
    vigente.current = true;
    return () => {
      vigente.current = false;
    };
  }, []);
  const armar = async () => {
    if (estado === "armando") return;
    setEstado("armando");
    try {
      const r = await fichaDeCasaPatty(casa);
      // Cerró el menú mientras se armaba: ya no la quiere.
      if (!vigente.current) return;
      if (!r.ok) {
        avisar({ texto: r.motivo, tono: "mal" });
        setEstado("nada");
        return;
      }
      setEstado({ url: r.url });
      const ventana = window.open(r.url, "_blank");
      if (!ventana) return;
      ventana.opener = null;
      alCerrar();
    } catch (e) {
      unstable_rethrow(e);
      if (!vigente.current) return;
      avisarFalla(e, "No pude armar la ficha. Revisa la conexión y vuelve a intentarlo.");
      setEstado("nada");
    }
  };
  if (typeof estado === "object")
    return (
      <OpcionMenu Icono={IconoDocumento} href={estado.url} fuera detalle="Ya está lista">
        Abrir la ficha PDF
      </OpcionMenu>
    );
  return (
    <button type="button" className="u-menu-opcion" data-sigue="" aria-disabled={estado === "armando"} aria-busy={estado === "armando"} onClick={() => void armar()}>
      <IconoDocumento tamano={19} />
      <span className="u-menu-texto">
        Ficha PDF
        <small role="status">{estado === "armando" ? "Armándola, un momento…" : "Para mandar por WhatsApp"}</small>
      </span>
    </button>
  );
}
