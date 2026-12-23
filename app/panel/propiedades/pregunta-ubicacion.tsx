"use client";

import { useId, useState } from "react";
import { ZONAS_CONOCIDAS } from "@/lib/agenda/zonas";
import { zonasQueQuizas } from "@/lib/propiedades/datos-casa";
import { BotonEnviar } from "../boton-enviar";
import { CampoTexto } from "../ui/campos";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { Formulario } from "../ui/formulario";
import { confirmarDondeQueda, deshacerDondeQueda } from "./(lista)/acciones";
import type { CasaPorUbicar } from "./ubicacion";
import "./ubicacion.css";

/** «¿Dónde queda esta casa?»: se contesta con un toque, o escribiendo otra zona. Guarda sin salir de la pantalla y se puede deshacer. */
export function PreguntaUbicacion({
  casa,
  nombre,
  volverA,
  resto = 0,
  siguiente,
}: {
  casa: CasaPorUbicar;
  /** Cómo se llama la asistente. */
  nombre: string;
  /** Dónde se pregunta: en la lista hay que decir de cuál se trata. */
  volverA: "lista" | "ficha";
  /** Cuántas más quedan por confirmar (en la lista). */
  resto?: number;
  /** Para dejar esta y pasar a la siguiente. */
  siguiente?: { href: string; onClick?: (e: React.MouseEvent) => void };
}) {
  const id = useId();
  const probables = casa.opciones.length ? casa.opciones : casa.zona ? [casa.zona] : [];
  const [otra, setOtra] = useState(probables.length === 0);
  // Lo que usa mientras tanto, si no es ya una de las que se ofrecen.
  const mientras = casa.zona && !probables.includes(casa.zona) ? casa.zona : null;
  return (
    <section className="u-ubicacion" data-patty="pregunta-ubicacion" aria-labelledby={id}>
      <div className="u-ubicacion-texto">
        <h2 className="u-ubicacion-titulo" id={id}>
          ¿Dónde queda {volverA === "lista" ? <EnlaceRapido href={`/panel/propiedades/${casa.id}`} className="u-ubicacion-casa">{casa.titulo}</EnlaceRapido> : "esta casa"}?
        </h2>
        <p className="u-ubicacion-porque">
          {casa.codigo} · El sitio dice «{casa.sitio}»{mientras && ` y por ahora está en ${mientras}`}. Con la zona clara, {nombre} calcula bien el traslado de las visitas.
        </p>
      </div>
      <div className="u-ubicacion-botones">
        {probables.length > 0 && (
          <Formulario accion={confirmarDondeQueda} alDeshacer={deshacerDondeQueda} className="u-ubicacion-zonas" etiqueta="Zonas probables">
            <input type="hidden" name="casa" value={casa.id} />
            {probables.map((z) => (
              <BotonEnviar key={z} name="zona" value={z} texto={z} pendiente="Guardando…" tipo="normal" ariaLabel={`Queda en ${z}`} />
            ))}
          </Formulario>
        )}
        {!otra && (
          <button type="button" className="u-boton" data-tipo="liso" onClick={() => setOtra(true)}>
            Otra zona
          </button>
        )}
        {siguiente && resto > 0 && (
          <a className="u-boton" data-tipo="liso" {...siguiente}>
            Después ({resto} más)
          </a>
        )}
      </div>
      {otra && <OtraZona casa={casa.id} etiqueta={probables.length ? "Otra zona" : "Zona"} />}
    </section>
  );
}

/** Escribir una que no se ofreció, con las conocidas para escoger. También vale una que no esté en la lista: antes de guardarla se pregunta. */
function OtraZona({ casa, etiqueta }: { casa: string; etiqueta: string }) {
  const [escrita, setEscrita] = useState("");
  const quizas = escrita.trim().length > 2 ? zonasQueQuizas(escrita) : [];
  return (
    <Formulario accion={confirmarDondeQueda} alDeshacer={deshacerDondeQueda} className="u-ubicacion-otra" etiqueta="Escribir otra zona">
      <input type="hidden" name="casa" value={casa} />
      <CampoTexto nombre="zona" etiqueta={etiqueta} opciones={ZONAS_CONOCIDAS} marcador="Escribe la zona" maximo={80} alCambiar={setEscrita} />
      <BotonEnviar texto="Guardar la zona" pendiente="Guardando…" tipo="primario" />
      {quizas.length > 0 && (
        <p className="u-ubicacion-quizas">
          ¿Quisiste decir…?
          {/* Van después de la caja: la última zona que se manda es la que vale. */}
          {quizas.map((z) => (
            <BotonEnviar key={z} name="zona" value={z} texto={z} pendiente="Guardando…" tipo="normal" ariaLabel={`Queda en ${z}`} />
          ))}
        </p>
      )}
    </Formulario>
  );
}
