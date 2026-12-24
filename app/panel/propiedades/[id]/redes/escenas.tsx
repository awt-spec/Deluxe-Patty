"use client";

import { useEffect, useRef, useState } from "react";
import { IconoAbajo, IconoAlerta, IconoArriba, IconoCamara, IconoCerrar, IconoDocumento, IconoEstrella, IconoMas } from "@/app/panel/iconos";
import { Miniatura } from "@/app/panel/miniatura";
import { IconoMover } from "@/app/panel/redes/iconos";
import { Menu, OpcionMenu } from "@/app/panel/ui/menu";
import { Chip } from "@/app/panel/ui/piezas";
import { cifrasFueraDeFicha } from "@/lib/redes/estilo-video";
import { DURACION_MAX, DURACION_MIN, MAX_TEXTO_ESCENA, TOTAL_MAX, duracionTotal, lugarAlSoltar, lugarLibre, type DatosVideo, type Escena } from "@/lib/redes/video";

// Las escenas del video en orden: se arrastran con la agarradera o se mueven con las flechas, y cada una tiene su texto y cuánto
// dura. La portada va siempre primero y el cierre al final.

const AYUDA: Record<Escena["tipo"], string> = {
  portada: "Título (el precio y la zona los pone la ficha)",
  foto: "Texto sobre la foto (opcional)",
  datos: "Encabezado (los datos salen de la ficha)",
  cierre: "Invitación (abajo va tu WhatsApp)",
};

export const segundos = (n: number) => `${String(n).replace(".", ",")} s`;

interface Arrastre {
  desde: number;
  hasta: number;
  dy: number;
  /** Lo que ocupa la fila arrastrada, con su espacio: cuánto se corren las demás. */
  paso: number;
}

/** Cerca del borde de la pantalla, la página se corre sola mientras se arrastra. */
const BORDE = 110;

export function Escenas({
  escenas,
  datos,
  nombreFoto,
  fallidas,
  ocupado,
  alVer,
  alEscribir,
  alTerminarDeEscribir,
  alDurar,
  alMover,
  alQuitar,
  alPonerDePortada,
  alCambiarFoto,
}: {
  escenas: Escena[];
  datos: DatosVideo;
  /** "Foto 3 mejorada". */
  nombreFoto: (url: string) => string;
  /** Direcciones de las fotos que no cargaron. */
  fallidas: string[];
  ocupado: boolean;
  alVer: (i: number) => void;
  alEscribir: (i: number, texto: string) => void;
  alTerminarDeEscribir: () => void;
  alDurar: (i: number, cuanto: number) => void;
  alMover: (desde: number, hasta: number) => void;
  alQuitar: (i: number) => void;
  alPonerDePortada: (i: number) => void;
  alCambiarFoto: (i: number) => void;
}) {
  const [arrastre, setArrastre] = useState<Arrastre | null>(null);
  const [dicho, setDicho] = useState("");
  const lista = useRef<HTMLOListElement>(null);
  /** El botón que tenía el foco: al moverse la fila, el navegador lo suelta. */
  const enfocar = useRef<string | null>(null);
  const soltarTodo = useRef<(() => void) | null>(null);
  const total = duracionTotal(escenas);

  useEffect(() => () => soltarTodo.current?.(), []);
  useEffect(() => {
    if (!enfocar.current) return;
    const [id, lado] = enfocar.current.split("|");
    enfocar.current = null;
    const boton = (cual: string) => document.getElementById(`escena-${id}-${cual}`) as HTMLButtonElement | null;
    const b = boton(lado);
    (b && !b.disabled ? b : boton(lado === "sube" ? "baja" : "sube"))?.focus();
  }, [escenas]);

  const nombreDe = (e: Escena) => (e.tipo === "portada" ? "Portada" : e.tipo === "datos" ? "Datos de la casa" : e.tipo === "cierre" ? "Cierre" : e.foto ? nombreFoto(e.foto.url) : "Foto");

  const mover = (desde: number, hasta: number) => {
    if (desde === hasta) return;
    setDicho(`${nombreDe(escenas[desde])}: ahora es la escena ${hasta + 1} de ${escenas.length}.`);
    alMover(desde, hasta);
  };

  const agarrar = (ev: React.PointerEvent, desde: number) => {
    if (ocupado || ev.button !== 0 || !lista.current) return;
    ev.preventDefault();
    const { pointerId, pageY, clientY: desdeY } = ev;
    const filas = [...lista.current.children].map((li) => {
      const r = li.getBoundingClientRect();
      return { arriba: r.top + window.scrollY, alto: r.height };
    });
    const paso = filas[desde].alto + Math.max(0, filas[1].arriba - filas[0].arriba - filas[0].alto);
    let y = desdeY;
    let hasta = desde;
    let cuadro = 0;
    const seguir = () => {
      const dy = y + window.scrollY - pageY;
      hasta = lugarLibre(escenas, lugarAlSoltar(filas, desde, dy));
      setArrastre({ desde, hasta, dy, paso });
    };
    const bordes = () => {
      // Solo hacia donde se arrastra: agarrar una escena que ya está junto al borde no corre la página.
      const corre = y < Math.min(BORDE, desdeY) ? -9 : y > Math.max(window.innerHeight - BORDE, desdeY) ? 9 : 0;
      if (corre) {
        window.scrollBy(0, corre);
        seguir();
      }
      cuadro = requestAnimationFrame(bordes);
    };
    const alMoverse = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      y = e.clientY;
      seguir();
    };
    const terminar = (vale: boolean) => {
      cancelAnimationFrame(cuadro);
      window.removeEventListener("pointermove", alMoverse);
      window.removeEventListener("pointerup", alSoltar);
      window.removeEventListener("pointercancel", alCancelar);
      window.removeEventListener("keydown", tecla);
      soltarTodo.current = null;
      setArrastre(null);
      if (vale) mover(desde, hasta);
    };
    const alSoltar = (e: PointerEvent) => e.pointerId === pointerId && terminar(true);
    const alCancelar = (e: PointerEvent) => e.pointerId === pointerId && terminar(false);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && terminar(false);
    window.addEventListener("pointermove", alMoverse);
    window.addEventListener("pointerup", alSoltar);
    window.addEventListener("pointercancel", alCancelar);
    window.addEventListener("keydown", tecla);
    cuadro = requestAnimationFrame(bordes);
    soltarTodo.current = () => terminar(false);
    seguir();
  };

  const corrida = (i: number): React.CSSProperties | undefined => {
    if (!arrastre) return undefined;
    const { desde, hasta, dy, paso } = arrastre;
    if (i === desde) return { transform: `translateY(${dy}px)` };
    if (i > desde && i <= hasta) return { transform: `translateY(${-paso}px)` };
    if (i < desde && i >= hasta) return { transform: `translateY(${paso}px)` };
    return undefined;
  };

  return (
    <>
      <ol className="u-estudio-escenas" ref={lista} data-arrastrando={arrastre ? "si" : undefined} data-patty="redes-video-escenas">
        {escenas.map((e, i) => {
          const nombre = nombreDe(e);
          const fija = e.tipo === "portada" || e.tipo === "cierre";
          const ajenas = cifrasFueraDeFicha(e.texto, datos).length > 0;
          const noCargo = !!e.foto && fallidas.includes(e.foto.url);
          return (
            <li key={e.id} className="u-estudio-escena" data-agarrada={arrastre?.desde === i ? "si" : undefined} style={corrida(i)}>
              {fija ? (
                <span className="u-estudio-escena-lugar">{i + 1}</span>
              ) : (
                <span className="u-estudio-escena-lugar u-estudio-escena-agarra" onPointerDown={(ev) => agarrar(ev, i)} title="Arrástrala para cambiar el orden" aria-hidden>
                  {i + 1}
                  <IconoMover tamano={18} />
                </span>
              )}
              <button type="button" className="u-estudio-escena-ver" onClick={() => alVer(i)} disabled={ocupado} aria-label={`Ver la escena ${i + 1}, ${nombre}`}>
                {e.foto ? <Miniatura className="u-estudio-escena-foto" src={e.foto.url} ancho={160} loading="lazy" /> : e.tipo === "datos" ? <IconoDocumento tamano={20} /> : <IconoEstrella tamano={20} />}
              </button>
              <div className="u-estudio-escena-texto">
                <span className="u-estudio-escena-nombre">
                  {nombre}
                  {e.tipo === "portada" && e.foto && <span className="u-suave u-chico">{nombreFoto(e.foto.url)}</span>}
                  {e.foto?.ilustrativa && <Chip tono="morado">Ilustrativa</Chip>}
                  {noCargo && <Chip tono="ambar">No cargó</Chip>}
                </span>
                <input
                  className="u-entrada"
                  type="text"
                  value={e.texto}
                  maxLength={MAX_TEXTO_ESCENA}
                  placeholder={AYUDA[e.tipo]}
                  aria-label={`Texto de la escena ${i + 1}, ${nombre}`}
                  aria-invalid={ajenas || undefined}
                  autoComplete="off"
                  disabled={ocupado}
                  onChange={(ev) => alEscribir(i, ev.target.value)}
                  onBlur={alTerminarDeEscribir}
                />
                {ajenas && (
                  <span className="u-campo-error" role="alert">
                    Ese número no está en la ficha de la casa: este texto no saldrá en el video.
                  </span>
                )}
              </div>
              <span className="u-estudio-escena-dura" role="group" aria-label={`Cuánto dura la escena ${i + 1}`}>
                <button type="button" className="u-boton-icono" onClick={() => alDurar(i, e.duracion - 1)} disabled={ocupado || e.duracion <= DURACION_MIN} aria-label={`Menos tiempo para ${nombre}`}>
                  −
                </button>
                <span className="u-num">{segundos(e.duracion)}</span>
                <button
                  type="button"
                  className="u-boton-icono"
                  onClick={() => alDurar(i, e.duracion + 1)}
                  disabled={ocupado || e.duracion >= DURACION_MAX || total + 1 > TOTAL_MAX}
                  aria-label={`Más tiempo para ${nombre}`}
                >
                  +
                </button>
              </span>
              <span className="u-estudio-escena-mueve">
                {!fija && (
                  <>
                    <button
                      type="button"
                      id={`escena-${e.id}-sube`}
                      className="u-boton-icono"
                      onClick={() => {
                        enfocar.current = `${e.id}|sube`;
                        mover(i, i - 1);
                      }}
                      disabled={ocupado || lugarLibre(escenas, i - 1) === i}
                      aria-label={`Subir ${nombre}`}
                    >
                      <IconoArriba tamano={17} />
                    </button>
                    <button
                      type="button"
                      id={`escena-${e.id}-baja`}
                      className="u-boton-icono"
                      onClick={() => {
                        enfocar.current = `${e.id}|baja`;
                        mover(i, i + 1);
                      }}
                      disabled={ocupado || lugarLibre(escenas, i + 1) === i}
                      aria-label={`Bajar ${nombre}`}
                    >
                      <IconoAbajo tamano={17} />
                    </button>
                  </>
                )}
                {e.foto && !ocupado && (
                  <Menu boton={<IconoMas tamano={20} />} etiqueta={`Más para ${nombre}`} className="u-boton-icono">
                    <OpcionMenu Icono={IconoCamara} alTocar={() => alCambiarFoto(i)}>
                      Cambiar la foto
                    </OpcionMenu>
                    {e.tipo === "foto" && (
                      <>
                        <OpcionMenu Icono={IconoEstrella} alTocar={() => alPonerDePortada(i)}>
                          Ponerla de portada
                        </OpcionMenu>
                        <OpcionMenu Icono={IconoCerrar} tono="rojo" alTocar={() => alQuitar(i)}>
                          Quitarla del video
                        </OpcionMenu>
                      </>
                    )}
                  </Menu>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="u-oculto" role="status">
        {dicho}
      </p>
      {fallidas.length > 0 && (
        <p className="u-campo-error u-estudio-escenas-falla">
          <IconoAlerta tamano={16} />
          {fallidas.length === 1 ? "Hay una foto que no cargó" : `Hay ${fallidas.length} fotos que no cargaron`}: mira arriba cómo seguir.
        </p>
      )}
    </>
  );
}
