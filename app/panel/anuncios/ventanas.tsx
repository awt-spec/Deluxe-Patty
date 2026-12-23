"use client";

import { createContext, use, useCallback, useRef, useState } from "react";
import type { CasaParaPreparar } from "@/lib/anuncios/pantalla";
import { mal } from "@/lib/panel/resultado";
import { BotonEnviar } from "../boton-enviar";
import { IconoAlerta, IconoCasa, IconoDocumento } from "../iconos";
import { CampoTexto } from "../ui/campos";
import { Dialogo } from "../ui/dialogo";
import { CampoElegir } from "../ui/elegir";
import { Formulario } from "../ui/formulario";
import { Hoja } from "../ui/hoja";
import { BotonEnlace, Enlace, Nota, Vacio } from "../ui/piezas";
import { cambiarVencimiento, deshacerAnuncio, quitarAnuncio, renovarAnuncio } from "./acciones";
import { prepararAnuncioDeCasa } from "./preparar-acciones";

// Las ventanas de Anuncios, una sola vez por pantalla: las abre cualquier botón o menú con `useVentanas()`.

/** El anuncio sobre el que se abre una ventana o se hace algo. */
export interface AnuncioAbierto {
  id: string;
  nombre: string;
  /** Su dirección en Encuentra24; null si no está allá. */
  url: string | null;
  vence_en: string | null;
  /** Su casa, para prepararle otro texto. */
  casa: string | null;
}

type Ventana =
  | { ventana: "renovar" | "fecha" | "quitar" | "descartar"; anuncio: AnuncioAbierto }
  /** `casa`: la que ya viene elegida. */
  | { ventana: "preparar"; casa: string | null }
  | { ventana: "como" };

const Contexto = createContext<(v: Ventana) => void>(() => {});
/** Abre una de las ventanas de `VentanasAnuncios`. */
export const useVentanas = () => use(Contexto);

const TITULO = {
  renovar: "¿Por cuántos días lo renovaste?",
  fecha: "Cambiar la fecha",
  quitar: "¿Ya lo quitaste de Encuentra24?",
  descartar: "¿Descartar este anuncio?",
} as const;

export interface PropsVentanas {
  /** El nombre de la asistente. */
  asistente: string;
  /** Los plazos de renovar, con la fecha en que quedaría. */
  plazos: { dias: number; fecha: string }[];
  /** La primera y la última fecha que se pueden poner a mano. */
  fechas: { minimo: string; tope: string };
  casas: CasaParaPreparar[];
  /** `?preparar=`: abre de una vez «Preparar un anuncio», con esa casa. */
  preparar?: string | null;
  children: React.ReactNode;
}

export function VentanasAnuncios({ asistente, plazos, fechas, casas, preparar = null, children }: PropsVentanas) {
  const [abierta, setAbierta] = useState<Ventana | null>(preparar === null ? null : { ventana: "preparar", casa: preparar });
  const cerrar = useCallback(() => {
    setAbierta(null);
    const u = new URL(window.location.href);
    if (!u.searchParams.has("preparar")) return;
    // Para que al recargar no se vuelva a abrir. Con null, el panel también se entera: si no, la próxima acción la devolvería.
    u.searchParams.delete("preparar");
    window.history.replaceState(null, "", u);
  }, []);
  const chica = abierta && "anuncio" in abierta ? abierta : null;
  return (
    <Contexto value={setAbierta}>
      {children}
      <Dialogo abierto={!!chica} alCerrar={cerrar} titulo={chica ? TITULO[chica.ventana] : ""}>
        {chica?.ventana === "renovar" && <Renovar anuncio={chica.anuncio} plazos={plazos} cerrar={cerrar} />}
        {chica?.ventana === "fecha" && <CambiarFecha anuncio={chica.anuncio} fechas={fechas} cerrar={cerrar} />}
        {(chica?.ventana === "quitar" || chica?.ventana === "descartar") && <Quitar anuncio={chica.anuncio} descartar={chica.ventana === "descartar"} asistente={asistente} cerrar={cerrar} />}
      </Dialogo>
      <Hoja abierta={abierta?.ventana === "preparar"} alCerrar={cerrar} titulo="Preparar un anuncio">
        {abierta?.ventana === "preparar" && <Preparar casas={casas} inicial={abierta.casa} asistente={asistente} cerrar={cerrar} />}
      </Hoja>
      <Hoja abierta={abierta?.ventana === "como"} alCerrar={cerrar} titulo="Cómo funciona">
        <ComoFunciona asistente={asistente} />
      </Hoja>
    </Contexto>
  );
}

function Renovar({ anuncio, plazos, cerrar }: { anuncio: AnuncioAbierto; plazos: PropsVentanas["plazos"]; cerrar: () => void }) {
  return (
    <Formulario accion={renovarAnuncio} alDeshacer={deshacerAnuncio} alListo={cerrar} className="u-anuncios-ventana" etiqueta="Ya lo renové">
      <input type="hidden" name="id" value={anuncio.id} />
      <p className="u-anuncios-cual">{anuncio.nombre}</p>
      <div className="u-anuncios-plazos">
        {plazos.map((p) => (
          <BotonEnviar
            key={p.dias}
            name="dias"
            value={String(p.dias)}
            tipo="normal"
            className="u-anuncios-plazo"
            pendiente="Guardando…"
            texto={
              <>
                {p.dias} días <span className="u-anuncios-hasta">hasta el {p.fecha}</span>
              </>
            }
          />
        ))}
      </div>
      <p className="u-suave">
        Aquí solo queda anotado: primero renuévalo en Encuentra24.{" "}
        {anuncio.url && (
          <Enlace href={anuncio.url} fuera>
            Abrir el anuncio
          </Enlace>
        )}
      </p>
    </Formulario>
  );
}

function CambiarFecha({ anuncio, fechas, cerrar }: { anuncio: AnuncioAbierto; fechas: PropsVentanas["fechas"]; cerrar: () => void }) {
  return (
    <Formulario accion={cambiarVencimiento} alDeshacer={deshacerAnuncio} alListo={cerrar} className="u-anuncios-ventana" etiqueta="Cambiar la fecha">
      <input type="hidden" name="id" value={anuncio.id} />
      <p className="u-anuncios-cual">{anuncio.nombre}</p>
      <CampoTexto
        nombre="vence_en"
        etiqueta="¿Qué día vence en Encuentra24?"
        tipo="date"
        obligatorio
        valor={anuncio.vence_en ?? undefined}
        minimo={fechas.minimo}
        tope={fechas.tope}
      />
      <div className="u-dialogo-botones">
        <button type="button" className="u-boton" onClick={cerrar}>
          Mejor no
        </button>
        <BotonEnviar texto="Guardar fecha" pendiente="Guardando…" tipo="primario" />
      </div>
    </Formulario>
  );
}

function Quitar({ anuncio, descartar, asistente, cerrar }: { anuncio: AnuncioAbierto; descartar: boolean; asistente: string; cerrar: () => void }) {
  return (
    <Formulario accion={quitarAnuncio} alDeshacer={deshacerAnuncio} alListo={cerrar} className="u-anuncios-ventana" etiqueta={TITULO[descartar ? "descartar" : "quitar"]}>
      <input type="hidden" name="id" value={anuncio.id} />
      <p className="u-anuncios-cual">{anuncio.nombre}</p>
      <div className="u-dialogo-texto">
        {descartar ? (
          <p>Sale de «Por publicar» con el texto que escribió {asistente}. La casa sigue igual y le puedes preparar otro cuando quieras.</p>
        ) : (
          <>
            <p>Sale de tus anuncios y de la ficha de la casa. Los clientes que trajo se quedan en Clientes.</p>
            <p>Aquí solo queda anotado: {asistente} no entra a Encuentra24.</p>
          </>
        )}
      </div>
      <div className="u-dialogo-botones">
        <button type="button" className="u-boton" onClick={cerrar}>
          Mejor no
        </button>
        <BotonEnviar texto={descartar ? "Descartarlo" : "Sí, ya lo quité"} pendiente="Guardando…" tipo="peligro" />
      </div>
    </Formulario>
  );
}

function Preparar({ casas, inicial, asistente, cerrar }: { casas: CasaParaPreparar[]; inicial: string | null; asistente: string; cerrar: () => void }) {
  const [elegida, setElegida] = useState(casas.some((c) => c.id === inicial) ? inicial! : "");
  const envio = useRef("");
  const casa = casas.find((c) => c.id === elegida);
  if (!casas.length) {
    return (
      <Vacio Icono={IconoCasa} titulo="No tienes casas en oferta" accion={<BotonEnlace href="/panel/propiedades/nueva">Agregar una casa</BotonEnlace>}>
        Los anuncios salen de las casas activas o reservadas de Mis casas.
      </Vacio>
    );
  }
  const preparar = async (f: FormData) => {
    if (!elegida) return mal("Elige la casa del anuncio.", "casa");
    // El mismo código en cada intento de esta hoja: un doble toque no lo escribe (ni lo cobra) dos veces.
    envio.current ||= window.crypto.randomUUID?.() ?? "";
    f.set("envio", envio.current);
    return prepararAnuncioDeCasa(f);
  };
  return (
    <Formulario accion={preparar} alListo={cerrar} className="u-anuncios-ventana u-anuncios-hoja" etiqueta="Preparar un anuncio">
      <p>
        {asistente} escribe el título y la descripción en español e inglés, con tu enlace de WhatsApp al final, y te dice en qué orden van las fotos. Tú lo publicas en Encuentra24.
      </p>
      <CampoElegir
        nombre="casa"
        etiqueta="¿De cuál casa?"
        valor={elegida}
        alCambiar={setElegida}
        marcador="Escribe el nombre o el código"
        sinResultados="No hay una casa en oferta con ese nombre."
        opciones={casas.map((c) => ({ valor: c.id, nombre: c.nombre, detalle: c.detalle, foto: c.foto, grupo: c.grupo }))}
      />
      {casa && !casa.foto && (
        <Nota tono="ambar" Icono={IconoAlerta}>
          Esta casa no tiene fotos y Encuentra24 no deja publicar sin al menos una. <Enlace href={`/panel/propiedades/${casa.id}?ver=fotos#fotos`}>Subir fotos</Enlace>
        </Nota>
      )}
      {casa?.tiene === "texto" && (
        <Nota tono="ambar" Icono={IconoAlerta}>
          Esta casa ya tiene un anuncio por publicar: se escribe de nuevo y el texto de ahora se pierde.
        </Nota>
      )}
      {casa?.tiene === "publicado" && (
        <Nota Icono={IconoDocumento}>El publicado no cambia: este queda aparte, por publicar. Cuando lo publiques, quita el viejo de Encuentra24.</Nota>
      )}
      <BotonEnviar texto={casa?.tiene === "texto" ? "Escribirlo de nuevo" : "Prepararlo"} pendiente={`${asistente} lo está escribiendo…`} tipo="primario" ancho="todo" />
      <p className="u-suave u-chico">Usa energía de {asistente} y puede tardar un minuto.</p>
    </Formulario>
  );
}

function ComoFunciona({ asistente }: { asistente: string }) {
  return (
    <div className="u-anuncios-hoja">
      <ol className="u-anuncios-pasos">
        <li>{asistente} escribe el título y la descripción de la casa, en español e inglés, con un enlace a su WhatsApp al final.</li>
        <li>Tú lo publicas en Encuentra24: la extensión de Chrome llena el formulario, o copias y pegas cada parte.</li>
        <li>Ya publicado, ábrelo en tu computadora y toca «Leer este anuncio» en la extensión. Ahí pasa a «Publicado» y empiezan a contar sus 30 días.</li>
        <li>Cada cliente que escribe por ese enlace queda contado aquí, en su anuncio.</li>
      </ol>
      <Nota>Quien llama o usa el formulario de Encuentra24 no se puede contar.</Nota>
      <p className="u-suave">También se prepara por WhatsApp: escríbele a {asistente} «anuncio» y el código de la casa.</p>
      <BotonEnlace href="/panel/duenos/extension">La extensión de Chrome</BotonEnlace>
    </div>
  );
}
