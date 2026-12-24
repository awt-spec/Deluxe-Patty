"use client";

import Link from "next/link";
import { telefonoBonito } from "@/lib/crm/perfil";
import { ETAPAS_DUENO, haceCuanto, medidorConfianza, nombreEtapa, type AccionDueno } from "@/lib/panel/duenos";
import { aQuien, otrasEtapas, quieto, SIN_TITULO, textoCorto, type DuenoVista } from "@/lib/panel/duenos-lista";
import { telefonoE164 } from "@/lib/whatsapp/telefono";
import { IconoAlerta, IconoAtras, IconoCasa, IconoCerrar, IconoCheck, IconoDocumento, IconoEnlace, IconoFlecha, IconoLlave, IconoMas, IconoTelefono } from "../iconos";
import { Menu, OpcionMenu } from "../ui/menu";
import { Chip, type Tono } from "../ui/piezas";
import { useDuenos } from "./contexto";

// Lo que se repite de un dueño en la lista, el tablero y su ficha.

export const nombrePropio = (d: DuenoVista) => d.nombre?.trim() || d.titulo?.trim() || SIN_TITULO;
export const tituloDe = (d: DuenoVista) => d.titulo?.trim() || SIN_TITULO;

export const TONO_ETAPA_DUENO: Record<DuenoVista["estado"], Tono> = {
  nuevo: "azul",
  contactado: "gris",
  respondio: "verde",
  visitada: "morado",
  captado: "verde",
  publicada: "verde",
  descartado: "gris",
};

export function ChipDueno({ d }: { d: DuenoVista }) {
  return (
    <Chip tono={TONO_ETAPA_DUENO[d.estado]} punto>
      {d.estado !== "descartado" ? nombreEtapa(d.estado) : d.esDueno ? "Descartado" : "Es corredor"}
    </Chip>
  );
}

/** Desde cuándo está en su etapa; los días quietos se marcan. */
export function DesdeCuando({ d }: { d: DuenoVista }) {
  const { ahora, zona } = useDuenos();
  const cuando = haceCuanto(d.estadoAt, ahora, zona);
  if (!cuando) return null;
  const dias = quieto(d, ahora, zona);
  return (
    <span className="u-duenos-desde" data-quieto={dias === null ? undefined : "si"} title={dias === null ? undefined : `${dias} días sin cambiar de etapa`}>
      {cuando}
    </span>
  );
}

/** "Muy probable" con su color. El porcentaje va en la ficha. */
export function ChipConfianza({ d }: { d: DuenoVista }) {
  const m = medidorConfianza(d.puntaje, d.esDueno);
  return (
    <Chip tono={m.tono} punto>
      {m.etiqueta}
    </Chip>
  );
}

export function Razones({ d }: { d: DuenoVista }) {
  const { aFavor, enContra } = d.razones;
  if (!aFavor.length && !enContra.length) return <p className="u-suave">No quedó anotado por qué.</p>;
  const lado = (titulo: string, lista: string[], favor: boolean) =>
    lista.length > 0 && (
      <div>
        <p className="u-duenos-razones-titulo">{titulo}</p>
        <ul className="u-duenos-razones" data-lado={favor ? "favor" : "contra"}>
          {lista.map((r) => (
            <li key={r} className="u-duenos-razon">
              {favor ? <IconoCheck tamano={15} /> : <IconoAlerta tamano={15} />}
              {r}
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <>
      {lado("A favor", aFavor, true)}
      {lado("En contra o con dudas", enContra, false)}
    </>
  );
}

/** El botón de lo que sigue con un dueño. Escribirle solo abre WhatsApp o el anuncio: el mensaje lo manda el corredor. */
export function BotonDueno({
  d,
  accion,
  tipo,
  chico = false,
  corto,
}: {
  d: DuenoVista;
  accion: AccionDueno;
  tipo?: "primario" | "suave";
  chico?: boolean;
  /** El texto corto, siempre o solo donde no cabe el largo (el teléfono y una tarjeta angosta). */
  corto?: "siempre" | "angosto";
}) {
  const { guardando, mover, pasar, salioAEscribir } = useDuenos();
  if (!accion) return null;
  const breve = textoCorto(accion, d.estado);
  const texto =
    corto === "siempre" || breve === accion.texto ? (
      breve
    ) : corto === "angosto" ? (
      <>
        <span className="u-duenos-largo">{accion.texto}</span>
        <span className="u-duenos-breve">{breve}</span>
      </>
    ) : (
      accion.texto
    );
  const forma = { className: "u-boton", "data-tipo": tipo, "data-tamano": chico ? "chico" : undefined };
  if (accion.tipo === "whatsapp" || accion.tipo === "anuncio")
    return (
      <a {...forma} href={accion.href} target="_blank" rel="noopener noreferrer" onClick={() => salioAEscribir(d)} data-patty={accion.tipo === "whatsapp" ? "duenos-whatsapp" : "duenos-ver-e24"}>
        {texto}
        <span className="u-oculto"> {aQuien(d)}</span>
      </a>
    );
  if (accion.tipo === "ver_casa")
    return (
      <Link {...forma} href={`/panel/propiedades/${accion.propiedadId}`}>
        {texto}
        <span className="u-oculto">: {tituloDe(d)}</span>
      </Link>
    );
  return (
    <button {...forma} type="button" disabled={guardando.includes(d.id)} onClick={() => (accion.tipo === "etapa" ? mover(d, accion.estado) : pasar(d))}>
      {texto}
      <span className="u-oculto">: {nombrePropio(d)}</span>
    </button>
  );
}

const ORDEN = ETAPAS_DUENO.map((e) => e.clave as string);

/** Lo demás que se puede hacer con un dueño: moverlo a cualquier etapa, llamarlo, abrir su anuncio o quitarlo de la lista. */
export function MenuDueno({ d, enFicha = false, lado }: { d: DuenoVista; enFicha?: boolean; lado?: "izquierda" | "derecha" }) {
  const { abrir, mover, pasar, corredor, descartar } = useDuenos();
  const fuera = d.estado === "descartado";
  const telefono = telefonoE164(d.telefono);
  return (
    <Menu boton={<IconoMas tamano={20} />} etiqueta={`Más para ${nombrePropio(d)}`} className={enFicha ? "u-boton u-duenos-mas" : "u-boton-icono"} lado={lado}>
      <p className="u-menu-titulo">{fuera ? "Devolverlo a" : "Moverlo a"}</p>
      {otrasEtapas(d.estado).map((e) => (
        <OpcionMenu key={e.clave} Icono={!fuera && ORDEN.indexOf(e.clave) < ORDEN.indexOf(d.estado) ? IconoAtras : IconoFlecha} alTocar={() => mover(d, e.clave)}>
          {nombreEtapa(e.clave)}
        </OpcionMenu>
      ))}
      <div className="u-menu-raya" />
      {!enFicha && (
        <OpcionMenu Icono={IconoDocumento} alTocar={() => abrir(d.id)}>
          Ver su ficha
        </OpcionMenu>
      )}
      {telefono && (
        <a href={`tel:${telefono}`} className="u-menu-opcion">
          <IconoTelefono tamano={19} />
          <span className="u-menu-texto">
            Llamar
            <small>{telefonoBonito(telefono)}</small>
          </span>
        </a>
      )}
      <OpcionMenu href={d.url} fuera Icono={IconoEnlace}>
        Ver en Encuentra24
      </OpcionMenu>
      {!fuera && !d.propiedadId && (
        <OpcionMenu Icono={IconoCasa} alTocar={() => pasar(d)} detalle="Queda pausada hasta que la actives">
          Pasarla a Mis casas
        </OpcionMenu>
      )}
      {!fuera && (
        <>
          <OpcionMenu Icono={IconoLlave} alTocar={() => corredor(d)} detalle="No vuelve a salir en la búsqueda">
            Es corredor
          </OpcionMenu>
          <OpcionMenu Icono={IconoCerrar} tono="rojo" alTocar={() => descartar(d)}>
            No es para mí
          </OpcionMenu>
        </>
      )}
    </Menu>
  );
}
