"use client";

import { Fragment, useMemo, type ReactNode } from "react";
import { etiquetaHorario } from "@/lib/agenda/formato";
import type { TipoActividad } from "@/lib/crm/actividades";
import type { MensajeChat } from "@/lib/panel/chat";
import { aQuien, type Autor, type Cuerpo, type Entrega, type Persona } from "@/lib/panel/chat-reglas";
import { hora } from "@/lib/panel/formato-panel";
import { mayuscula } from "@/lib/panel/visita-reglas";
import { IconoAgenda, IconoAlerta, IconoAsistente, IconoCamara, IconoCheck, IconoDobleCheck, IconoDocumento, IconoEstrella, IconoFlecha, IconoMicrofono, IconoReloj } from "../iconos";
import { Miniatura } from "../miniatura";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { ENVIANDO } from "./caja-reglas";
import { armarHilo, partesDeTexto, type Marca, type Parte, type Pieza } from "./hilo";
import "./chats.css";

// Las burbujas de una conversación. Con `compacta`, solo lo dicho: para leer de qué se habla antes de contestar (Revisar).

interface Props {
  mensajes: MensajeChat[];
  cliente: Persona;
  asistente: string;
  zona: string;
  /** La hora del servidor (ISO): así «Hoy» dice lo mismo allá y aquí. */
  ahora: string;
  /** Solo la lista: sin marcas, sin acciones y sin las respuestas que no salieron. */
  compacta?: boolean;
  /** Lo que pasó entre los mensajes (`marcasDe`). */
  marcas?: Marca[];
  /** Lo que se ofrece debajo de un mensaje que no llegó. */
  siFalla?: (m: MensajeChat) => ReactNode;
  /** El mensaje que se buscaba. */
  resaltado?: string | null;
  /** Mientras se traen los anteriores, para que el lector de pantalla no los lea como si acabaran de llegar. */
  enSilencio?: boolean;
}

const DE: Record<Autor, "cliente" | "patty" | "tu" | "sistema"> = { cliente: "cliente", asistente: "patty", corredor: "tu", sistema: "sistema" };

const ENTREGA: Record<Entrega, { dice: string; Icono: typeof IconoCheck }> = {
  enviado: { dice: "Enviado", Icono: IconoCheck },
  entregado: { dice: "Le llegó", Icono: IconoDobleCheck },
  leido: { dice: "Lo leyó", Icono: IconoDobleCheck },
  fallido: { dice: "No le llegó", Icono: IconoAlerta },
};

const ICONO_MARCA: Partial<Record<TipoActividad, typeof IconoCheck>> = { visita: IconoAgenda, oferta: IconoEstrella, cierre: IconoCheck, etapa: IconoFlecha };

function Partes({ partes }: { partes: Parte[] }): ReactNode {
  return partes.map((p, i) => {
    if (p.tipo === "texto") return <Fragment key={i}>{p.texto}</Fragment>;
    if (p.tipo === "enlace")
      return (
        <a key={i} className="u-chat-enlace" href={p.href} target="_blank" rel="noreferrer">
          {p.href.replace(/^https:\/\/(www\.)?/i, "")}
        </a>
      );
    const Signo = p.tipo === "negrita" ? "strong" : p.tipo === "cursiva" ? "em" : "s";
    return (
      <Signo key={i} className="u-chat-marcado">
        <Partes partes={p.partes} />
      </Signo>
    );
  });
}

/** Lo que escribió, como se ve en WhatsApp. En lo del cliente solo se abren los enlaces de Encuentra24. */
export function TextoDeChat({ texto, suyo }: { texto: string; suyo: boolean }) {
  return (
    <p className="u-chat-texto">
      <Partes partes={partesDeTexto(texto, suyo ? "anuncios" : "todos")} />
    </p>
  );
}

function Foto({ url, pie, persona }: { url: string; pie: string | null; persona: string }) {
  return (
    <a className="u-chat-foto" href={url} target="_blank" rel="noreferrer" aria-label={pie ? `Abrir la foto: ${pie}` : `Abrir la foto que se le mandó a ${persona}`}>
      <Miniatura src={url} ancho={640} alt="" loading="lazy" className="u-chat-foto-imagen" />
    </a>
  );
}

function Contenido({ cuerpo: c, suyo, persona }: { cuerpo: Cuerpo; suyo: boolean; persona: string }) {
  if (c.tipo === "texto") return <TextoDeChat texto={c.texto} suyo={suyo} />;
  if (c.tipo === "otro") return <p className="u-chat-adjunto-nombre">{c.nombre}</p>;
  if (c.tipo === "voz")
    return (
      <div className="u-chat-adjunto">
        <p className="u-chat-adjunto-nombre">
          <IconoMicrofono tamano={17} />
          Nota de voz{c.duracion && ` (${c.duracion})`}
        </p>
        {c.texto ? <TextoDeChat texto={c.texto} suyo={suyo} /> : suyo && <p className="u-chat-detalle">No se pudo escuchar. Óyela en tu WhatsApp.</p>}
      </div>
    );
  const Icono = c.tipo === "foto" ? IconoCamara : IconoDocumento;
  if (c.url && c.tipo === "pdf")
    return (
      <>
        <a className="u-chat-pdf" href={c.url} target="_blank" rel="noreferrer">
          <Icono tamano={24} />
          <span className="u-chat-pdf-nombre">{c.nombre?.replace(/\.pdf$/i, "") || "Documento"}</span>
          <span className="u-chat-detalle">PDF · toca para abrirlo</span>
        </a>
        {c.pie && <TextoDeChat texto={c.pie} suyo={suyo} />}
      </>
    );
  if (c.url)
    return (
      <>
        <div className="u-chat-fotos">
          <Foto url={c.url} pie={c.pie} persona={persona} />
        </div>
        {c.pie && <TextoDeChat texto={c.pie} suyo={suyo} />}
      </>
    );
  // Lo que manda el cliente no se guarda aquí: se dice qué es, lo que se ve en ella y dónde abrirla.
  return (
    <div className="u-chat-adjunto">
      <p className="u-chat-adjunto-nombre">
        <Icono tamano={17} />
        {c.tipo === "foto" ? "Foto" : "Documento"}
      </p>
      {c.pie && <TextoDeChat texto={c.pie} suyo={suyo} />}
      {c.visto && <p className="u-chat-detalle">Se ve: {c.visto}</p>}
      {suyo && <p className="u-chat-detalle">{c.tipo === "foto" ? "Ábrela" : "Ábrelo"} en tu WhatsApp.</p>}
    </div>
  );
}

function Pie({ m, zona }: { m: MensajeChat; zona: string }) {
  const e = m.entrega && ENTREGA[m.entrega];
  return (
    <p className="u-chat-pie">
      {m.corregido && <span className="u-chat-corregido">corregido por ti</span>}
      <time className="u-chat-hora" dateTime={m.cuando} title={etiquetaHorario(new Date(m.cuando), zona)}>
        {hora(m.cuando, zona)}
      </time>
      {e && (
        <span className="u-chat-entrega" data-entrega={m.entrega} role="img" aria-label={e.dice} title={e.dice}>
          <e.Icono tamano={17} />
        </span>
      )}
      {m.id.startsWith(ENVIANDO) && (
        <span className="u-chat-entrega" role="img" aria-label="Enviando" title="Enviando">
          <IconoReloj tamano={15} />
        </span>
      )}
    </p>
  );
}

function Mensaje({ pieza, persona, asistente, zona, siFalla, resaltado }: { pieza: Exclude<Pieza, { tipo: "marca" }>; persona: string } & Pick<Props, "asistente" | "zona" | "siFalla" | "resaltado">) {
  const todos = pieza.tipo === "fotos" ? pieza.mensajes : [pieza.mensaje];
  // En un grupo de fotos, el pie viene en la primera y la hora es la de la última.
  const m = todos[0]!;
  const ultimo = todos.at(-1)!;
  const de = DE[m.autor];
  const nombre = de === "cliente" ? mayuscula(persona) : de === "patty" ? asistente : de === "tu" ? "Tú" : "Aviso automático";
  const conFotos = pieza.tipo === "fotos" || (m.cuerpo.tipo === "foto" && !!m.cuerpo.url);

  if (m.descartado)
    return (
      <li className="u-chat-mensaje" data-de={de} id={`mensaje-${m.id}`}>
        <details className="u-chat-descartado">
          <summary className="u-chat-descartado-titulo">
            {asistente} propuso esto y no se mandó
            <span className="u-enlace">Ver</span>
          </summary>
          <Contenido cuerpo={m.cuerpo} suyo={false} persona={persona} />
        </details>
      </li>
    );
  return (
    <li
      className="u-chat-mensaje"
      data-de={de}
      data-seguido={pieza.seguido ? "si" : undefined}
      data-entrega={m.entrega ?? undefined}
      data-resaltado={todos.some((x) => x.id === resaltado) ? "si" : undefined}
      id={`mensaje-${m.id}`}
    >
      {/* Del cliente se sabe por el lado; para quien no ve la pantalla se dice siempre. */}
      <span className={pieza.seguido || de === "cliente" ? "u-oculto" : "u-chat-quien"}>
        {de === "patty" && <IconoAsistente tamano={15} />}
        {nombre}
      </span>
      <div className="u-chat-burbuja" data-fotos={conFotos ? "si" : undefined}>
        {pieza.tipo === "fotos" ? (
          <>
            <div className="u-chat-fotos">{todos.map((x) => x.cuerpo.tipo === "foto" && x.cuerpo.url && <Foto key={x.id} url={x.cuerpo.url} pie={x.cuerpo.pie} persona={persona} />)}</div>
            {m.cuerpo.tipo === "foto" && m.cuerpo.pie && <TextoDeChat texto={m.cuerpo.pie} suyo={false} />}
          </>
        ) : (
          <Contenido cuerpo={m.cuerpo} suyo={de === "cliente"} persona={persona} />
        )}
        <Pie m={ultimo} zona={zona} />
      </div>
      {m.entrega === "fallido" && (
        <div className="u-chat-fallo">
          No le llegó a {persona}.{siFalla?.(m)}
        </div>
      )}
    </li>
  );
}

function LoQuePaso({ marca, zona }: { marca: Marca; zona: string }) {
  const Icono = ICONO_MARCA[marca.tipo] ?? IconoCheck;
  return (
    <li className="u-chat-marca">
      <EnlaceRapido href={marca.href} className="u-chat-marca-enlace">
        <Icono tamano={16} />
        <span className="u-chat-marca-texto">{marca.texto}</span>
        <time className="u-chat-marca-hora" dateTime={marca.cuando}>
          {hora(marca.cuando, zona)}
        </time>
      </EnlaceRapido>
    </li>
  );
}

export function Mensajes({ mensajes, cliente, asistente, zona, ahora, compacta = false, marcas, siFalla, resaltado, enSilencio = false }: Props) {
  const persona = aQuien(cliente);
  const dias = useMemo(
    () => armarHilo(compacta ? mensajes.filter((m) => !m.descartado) : mensajes, compacta ? [] : (marcas ?? []), new Date(ahora), zona),
    [mensajes, marcas, ahora, zona, compacta],
  );
  const lista = (
    <ol className="u-chat-hilo" data-compacta={compacta ? "si" : undefined} aria-label={compacta ? `Lo último con ${persona}` : undefined}>
      {dias.map((d) => (
        <li className="u-chat-dia" key={d.clave}>
          <p className="u-chat-dia-nombre">{d.nombre}</p>
          <ol className="u-chat-dia-mensajes">
            {d.piezas.map((p) =>
              p.tipo === "marca" ? (
                <LoQuePaso key={p.marca.id} marca={p.marca} zona={zona} />
              ) : (
                <Mensaje
                  key={p.tipo === "fotos" ? p.mensajes[0]!.id : p.mensaje.id}
                  pieza={p}
                  persona={persona}
                  asistente={asistente}
                  zona={zona}
                  siFalla={compacta ? undefined : siFalla}
                  resaltado={resaltado}
                />
              ),
            )}
          </ol>
        </li>
      ))}
    </ol>
  );
  if (compacta) return lista;
  return (
    <div className="u-chat-registro" role="log" aria-label={`Conversación con ${persona}`} aria-live={enSilencio ? "off" : undefined}>
      {lista}
    </div>
  );
}
