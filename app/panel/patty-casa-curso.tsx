"use client";

import type { CasaEnCurso } from "@/lib/panel/patty-conversaciones";
import { IconoCasa } from "./iconos";

/** En qué va la casa que se está cargando: qué se espera de la persona ahora. */
function enQueVa(casa: CasaEnCurso): string {
  const paso = casa.conTexto?.paso;
  if (paso === "texto") return "Casa nueva: pega el texto o cuéntamela";
  if (paso === "modo") return "Casa nueva: ¿cómo dejo el texto?";
  return "Casa nueva: lo que escribas sigue con ella";
}

/**
 * El aviso fijo de la casa que se está cargando, sobre la caja de escribir. Mientras está activa, lo que se escribe es de la casa;
 * en pausa (se preguntó otra cosa, o se está en otra conversación) espera aquí a que se toque «Seguir».
 */
export function AvisoCasa({
  casa,
  activa,
  ocupada,
  fotosPerdidas,
  alElegirModo,
  alVerComoQuedo,
  alAgregarFotos,
  alPausar,
  alSeguir,
  alDejar,
}: {
  casa: CasaEnCurso;
  activa: boolean;
  ocupada: boolean;
  fotosPerdidas: number;
  alElegirModo: (modo: "mejorar" | "tal_cual") => void;
  alVerComoQuedo: () => void;
  alAgregarFotos: () => void;
  alPausar: () => void;
  alSeguir: () => void;
  alDejar: () => void;
}) {
  const ct = casa.conTexto;
  const hayFotos = (casa.fotos ?? 0) > fotosPerdidas;
  return (
    <section className="u-patty-casa" aria-label="La casa que estás cargando">
      <span className="u-patty-casa-dice">
        <IconoCasa tamano={18} />
        {activa ? enQueVa(casa) : "Tienes una casa a medias"}
      </span>
      <span className="u-patty-casa-botones">
        {activa ? (
          <>
            <button type="button" className="u-patty-accion" onClick={alAgregarFotos} disabled={ocupada}>
              {hayFotos ? "Más fotos" : "Elegir fotos"}
            </button>
            <button type="button" className="u-patty-accion" onClick={alPausar} title="Queda guardada para seguir después">
              Luego
            </button>
          </>
        ) : (
          <button type="button" className="u-patty-accion" onClick={alSeguir} disabled={ocupada}>
            Seguir
          </button>
        )}
        <button type="button" className="u-patty-accion" onClick={alDejar} disabled={ocupada}>
          Dejarla
        </button>
      </span>
      {activa && ct?.paso === "modo" && (
        <span className="u-patty-casa-fila">
          <button type="button" className="u-boton" data-tipo="primario" data-tamano="chico" onClick={() => alElegirModo("mejorar")} disabled={ocupada}>
            Mejorarlo y ordenarlo
          </button>
          <button type="button" className="u-boton" data-tamano="chico" onClick={() => alElegirModo("tal_cual")} disabled={ocupada}>
            Dejarlo tal cual
          </button>
        </span>
      )}
      {activa && ct?.puedeGuardar && !casa.tarjeta && (
        <span className="u-patty-casa-fila">
          <button type="button" className="u-boton" data-tamano="chico" onClick={alVerComoQuedo} disabled={ocupada}>
            Ver cómo quedó
          </button>
        </span>
      )}
      {activa && fotosPerdidas > 0 && (
        <span className="u-patty-casa-fila">
          {fotosPerdidas === 1 ? "La foto que mandaste ya no está" : `Las ${fotosPerdidas} fotos que mandaste ya no están`} en esta página: elígelas otra vez.
        </span>
      )}
    </section>
  );
}

/** «Así quedó. ¿Está bien?»: la ficha que se va a guardar. Solo la última se puede confirmar. */
export function ResumenCasa({
  lineas,
  confirmar,
}: {
  lineas: string[];
  confirmar: { alSitio: boolean; ocupada: boolean; guardando: boolean; alConfirmar: (publicar?: boolean) => void; alCambiar: () => void } | null;
}) {
  const [titulo, ...resto] = lineas;
  return (
    <div className="u-patty-resumen">
      <span className="u-patty-resumen-titulo">{titulo}</span>
      {resto.map((l, i) => (
        <span key={i} className="u-patty-resumen-dato">
          {l}
        </span>
      ))}
      {confirmar && (
        <span className="u-patty-tarjeta-botones">
          {confirmar.alSitio ? (
            <>
              <button type="button" className="u-boton" data-tipo="primario" onClick={() => confirmar.alConfirmar(true)} disabled={confirmar.ocupada}>
                {confirmar.guardando ? "Guardando…" : "Guardar y publicar en el sitio"}
              </button>
              <button type="button" className="u-boton" onClick={() => confirmar.alConfirmar()} disabled={confirmar.ocupada}>
                Solo en el portal
              </button>
            </>
          ) : (
            <button type="button" className="u-boton" data-tipo="primario" onClick={() => confirmar.alConfirmar()} disabled={confirmar.ocupada}>
              {confirmar.guardando ? "Guardando…" : "Sí, guardarla"}
            </button>
          )}
          <button type="button" className="u-boton" data-tipo="liso" onClick={confirmar.alCambiar} disabled={confirmar.ocupada}>
            Cambiar algo
          </button>
        </span>
      )}
    </div>
  );
}
