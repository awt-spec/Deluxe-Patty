"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { IconoAlerta, IconoCamara, IconoInfo } from "@/app/panel/iconos";
import { BotonCompartir, BotonCopiar, usePuedeCompartir } from "@/app/panel/redes/copiar-compartir";
import { porQueNoSalio } from "@/app/panel/redes/pedido";
import { avisar } from "@/app/panel/ui/aviso-flotante";
import { Enlace, Nota, Tarjeta } from "@/app/panel/ui/piezas";
import { miles } from "@/lib/panel/formato-panel";
import { direccionImagen, motivoTitulo } from "@/lib/redes/ajustes-imagen";
import { sugerenciasDe, type TurnoChat } from "@/lib/redes/chat";
import { corregirConFicha, fraseDiferencia } from "@/lib/redes/comparar-ficha";
import { nombreDeArchivo } from "@/lib/redes/compartir";
import { LETRAS_A_LA_VISTA, inicioDelTexto } from "@/lib/redes/texto";
import { MAX_TEXTO_REDES, MODOS_TEXTO, cambioElTexto, type ModoTexto } from "@/lib/redes/texto-ia";
import { mejorarTextoRedes, pedirTextoRedes } from "./acciones";
import { useDeshacer } from "./deshacer";
import { useImagen, type Imagenes } from "./imagenes";
import { Pieza, type AjustesFoto } from "./panel-imagen";
import { PideseloAPatty, type RespuestaChat } from "./pideselo";
import type { DatosEstudio } from "./tipos";

// Texto: cómo se ve publicado (la imagen y lo que se lee antes de «más») y, al lado, el texto para cambiarlo a mano o con IA. Si
// la ficha cambió desde que se escribió, o si dice otro precio, otros cuartos u otros metros, se dice y se arregla de un toque.

export function PanelTexto({
  d,
  texto,
  base,
  cambiar,
  ajustes,
  imagenes,
  activa,
}: {
  d: DatosEstudio;
  texto: string;
  /** El texto que salía de la ficha cuando se escribió este. */
  base: string;
  /** Sin `base` nueva, sigue la que tenía. */
  cambiar: (texto: string, base?: string) => void;
  ajustes: AjustesFoto | null;
  imagenes: Imagenes;
  activa: boolean;
}) {
  const { recordar, ultimo } = useDeshacer<string>((t) => cambiar(t));
  const [trabajando, setTrabajando] = useState<ModoTexto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [entero, setEntero] = useState(false);
  const puedeCompartir = usePuedeCompartir("texto");
  const imagen = useImagen(
    imagenes,
    ajustes && activa
      ? direccionImagen(d.casa.id, { formato: "cuadrado", foto: ajustes.foto, titulo: motivoTitulo(ajustes.titulo, d.casa) ? "" : ajustes.titulo, conPrecio: ajustes.conPrecio })
      : null,
    nombreDeArchivo(d.casa.codigo, "cuadrado", "png"),
  );
  const conFicha = useMemo(() => corregirConFicha(texto, d.casa), [texto, d.casa]);
  const distinto = [...conFicha.corregidas, ...conFicha.quedan];
  const fichaCambio = texto !== d.texto && !!base && base !== d.texto;
  const { inicio, hayMas } = inicioDelTexto(texto);
  /** El de ahora: mientras se espera la respuesta del chat se puede seguir escribiendo, y «Deshacer» vuelve a eso. */
  const vivo = useRef(texto);
  useEffect(() => {
    vivo.current = texto;
  }, [texto]);

  /** Un cambio que no se escribió a mano: queda con «Deshacer». */
  const cambiarCon = (nuevo: string, aviso: string, nuevaBase?: string) => {
    const deshacer = recordar(vivo.current);
    cambiar(nuevo, nuevaBase);
    setError(null);
    avisar({ texto: aviso, deshacer: async () => deshacer() });
  };

  const pedir = async (modo: ModoTexto) => {
    setTrabajando(modo);
    setError(null);
    try {
      const r = await mejorarTextoRedes(d.casa.id, texto, modo);
      if (!r.ok) setError(r.motivo);
      else if (cambioElTexto(vivo.current, r.texto)) cambiarCon(r.texto, r.aviso ?? "Listo. Léelo antes de publicarlo; puedes cambiar lo que quieras.");
      else avisar({ texto: r.aviso ?? "Quedó igual: no le encontré qué cambiar." });
    } catch (e) {
      setError(porQueNoSalio(e, "cambiar el texto"));
    }
    setTrabajando(null);
  };

  const alChat = async (pedido: string, historial: TurnoChat[]): Promise<RespuestaChat> => {
    const r = await pedirTextoRedes(d.casa.id, vivo.current, pedido, historial);
    if (!r.ok) return { texto: r.motivo, error: true };
    setError(null);
    if (!cambioElTexto(vivo.current, r.texto)) return { texto: r.respuesta };
    const deshacer = recordar(vivo.current);
    cambiar(r.texto);
    return { texto: `${r.respuesta} Léelo antes de publicarlo.`, cambios: ["Cambié el texto"], deshacer };
  };

  return (
    <>
      <section className="u-tarjeta u-estudio-vista" aria-label="Así se ve">
        <div className="u-estudio-post">
          <p className="u-estudio-post-quien">
            <span className="u-estudio-post-cara" aria-hidden>
              {d.nombre.slice(0, 1).toUpperCase()}
            </span>
            {d.nombre}
          </p>
          {ajustes ? (
            <Pieza estado={imagen} formato="cuadrado" alt={`Post de ${d.casa.titulo}`} />
          ) : (
            <span className="u-estudio-post-sin-foto">
              <IconoCamara tamano={22} />
              Sin foto todavía
            </span>
          )}
          <p className="u-estudio-post-texto">
            {entero || !hayMas ? texto.trim() || "Escribe algo para verlo aquí." : `${inicio}… `}
            {hayMas && (
              <button type="button" className="u-estudio-post-mas" onClick={() => setEntero(!entero)} aria-expanded={entero}>
                {entero ? "menos" : "más"}
              </button>
            )}
          </p>
        </div>
        <p className="u-campo-ayuda">Instagram enseña más o menos las primeras {LETRAS_A_LA_VISTA} letras y lo demás al tocar «más»: que ahí vaya lo mejor de la casa.</p>
      </section>

      <div className="u-columna">
        <Tarjeta
          titulo="El texto"
          accion={
            <span className="u-num u-suave u-chico">
              {miles(texto.length)} de {miles(MAX_TEXTO_REDES)} letras
            </span>
          }
        >
          {distinto.length > 0 ? (
            <Nota tono="ambar" Icono={IconoAlerta} rol="status">
              <span className="u-estudio-hecho">
                <span>
                  {distinto.map(fraseDiferencia).join(" ")}
                  {conFicha.corregidas.length === 0 && " Cámbialo aquí antes de publicarlo."}
                </span>
                <span className="u-campos-pie">
                  {conFicha.corregidas.length > 0 && (
                    <button type="button" className="u-boton" data-tamano="chico" onClick={() => cambiarCon(conFicha.texto, "Puse lo de la ficha en el texto.")}>
                      Poner lo de la ficha
                    </button>
                  )}
                  {!d.delSitio && <Enlace href={`/panel/propiedades/${d.casa.id}`}>Cambiar la ficha</Enlace>}
                </span>
              </span>
            </Nota>
          ) : (
            fichaCambio && (
              <Nota tono="ambar" Icono={IconoInfo} rol="status">
                <span className="u-estudio-hecho">
                  <span>La ficha de la casa cambió desde que escribiste este texto.</span>
                  <span className="u-campos-pie">
                    <button type="button" className="u-boton" data-tamano="chico" onClick={() => cambiarCon(d.texto, "Quedó el texto nuevo de la ficha.")}>
                      Usar el texto nuevo de la ficha
                    </button>
                    <button type="button" className="u-boton" data-tipo="liso" data-tamano="chico" onClick={() => cambiar(texto, d.texto)}>
                      Dejar el mío
                    </button>
                  </span>
                </span>
              </Nota>
            )
          )}
          <textarea
            className="u-entrada u-estudio-escribir"
            value={texto}
            onChange={(e) => cambiar(e.target.value)}
            maxLength={MAX_TEXTO_REDES}
            readOnly={trabajando !== null}
            aria-label="Texto para publicar"
            aria-busy={trabajando !== null}
            data-patty="redes-texto"
          />
          {error && (
            <Nota tono="rojo" Icono={IconoAlerta} rol="alert">
              {error}
            </Nota>
          )}
          <div className="u-campos-pie">
            <BotonCopiar texto={texto} tipo="primario">
              Copiar el texto
            </BotonCopiar>
            {puedeCompartir && <BotonCompartir que={texto.trim() || null} alternativa="Usa «Copiar el texto»." etiqueta="Compartir el texto" />}
            {texto !== d.texto && (
              <button type="button" className="u-boton" data-tipo="liso" disabled={trabajando !== null} onClick={() => cambiarCon(d.texto, "Volvió el texto de la ficha.")}>
                Volver al de la ficha
              </button>
            )}
          </div>
          <div className="u-estudio-con-ia" role="group" aria-labelledby="estudio-con-ia" data-patty="redes-texto-ia">
            <span className="u-campo-nombre" id="estudio-con-ia">
              Que lo cambie la IA
            </span>
            <span className="u-campos-pie">
              {(Object.keys(MODOS_TEXTO) as ModoTexto[]).map((m) => (
                <button key={m} type="button" className="u-boton" data-tamano="chico" onClick={() => void pedir(m)} disabled={trabajando !== null || !texto.trim()} aria-busy={trabajando === m}>
                  {trabajando === m ? "Escribiendo…" : MODOS_TEXTO[m].boton}
                </button>
              ))}
            </span>
            <span className="u-campo-ayuda">Usa solo los datos de la ficha: si pone un número que no está ahí, no se usa. Lo que escribes queda guardado en este navegador.</span>
          </div>
        </Tarjeta>
        <PideseloAPatty
          casaId={d.casa.id}
          asistente={d.asistente}
          pestana="texto"
          visible={activa}
          sugerencias={sugerenciasDe("texto", d.casa)}
          ayuda="Dime cómo lo quieres («más corto», «sin hashtags»). Solo uso lo que dice la ficha y lo que tú me digas; el precio, el código y tu contacto se quedan."
          pedir={alChat}
          deshacer={ultimo}
        />
      </div>
    </>
  );
}
