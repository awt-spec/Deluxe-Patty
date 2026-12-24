"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { IconoAlerta, IconoCamara, IconoInfo } from "@/app/panel/iconos";
import { Miniatura } from "@/app/panel/miniatura";
import { BotonCompartir, BotonCopiar, usePuedeCompartir } from "@/app/panel/redes/copiar-compartir";
import { IconoDescargar, IconoHistoria, IconoImagen, IconoVarita } from "@/app/panel/redes/iconos";
import { useMedia } from "@/app/panel/redes/navegador";
import { porQueNoSalio } from "@/app/panel/redes/pedido";
import { avisar } from "@/app/panel/ui/aviso-flotante";
import { Enlace, Nota, Tarjeta, Vacio } from "@/app/panel/ui/piezas";
import { seguirEnLoNuevo } from "@/app/panel/ui/ver-mas";
import { MAX_TITULO_IMAGEN, direccionImagen, motivoTitulo, tituloDeFicha } from "@/lib/redes/ajustes-imagen";
import { esCostosa, sugerenciasDe, type OperacionImagen, type TurnoChat } from "@/lib/redes/chat";
import { nombreDeArchivo } from "@/lib/redes/compartir";
import { gruposDeFoto, type GrupoFoto, type OpcionFoto } from "@/lib/redes/fotos";
import { MIN_FOTOS_VIDEO } from "@/lib/redes/material";
import { TAMANOS, datosCortos, etiquetaCasa, precioCasa, type Formato } from "@/lib/redes/texto";
import { editarFotoRedes, mejorarFotoRedes, pedirImagenRedes } from "./acciones";
import { AntesDespues } from "./antes-despues";
import { useDeshacer } from "./deshacer";
import { useImagen, type EstadoImagen, type Imagenes } from "./imagenes";
import { irA } from "./pestanas-estudio";
import { PideseloAPatty, type RespuestaChat } from "./pideselo";
import type { DatosEstudio } from "./tipos";

// Imagen: el post y la historia con la foto elegida, siempre a la vista, y al lado lo que se puede cambiar: cuál foto y cuál
// versión (la original o la que hizo la IA, con el antes y el después), un título más corto y si lleva el precio.

export interface AjustesFoto {
  foto: string;
  /** Vacío: el título de la ficha. */
  titulo: string;
  conPrecio: boolean;
}

const FORMATOS = Object.keys(TAMANOS) as Formato[];
const PIEZA: Record<Formato, { nombre: string; conArticulo: string; Icono: typeof IconoImagen }> = {
  cuadrado: { nombre: "Post", conArticulo: "el post", Icono: IconoImagen },
  historia: { nombre: "Historia", conArticulo: "la historia", Icono: IconoHistoria },
};
/** Con este ancho caben el post y la historia uno al lado de la otra; con menos, se ve uno y se cambia arriba. */
const LAS_DOS = "(min-width: 1180px)";
const FOTOS_A_LA_VISTA = 12;

export function PanelImagen({
  d,
  opciones,
  sumarFoto,
  ajustes,
  cambiar,
  imagenes,
  texto,
  activa,
}: {
  d: DatosEstudio;
  opciones: OpcionFoto[];
  /** La versión que acaba de hacer la IA: se puede usar ya, sin esperar a que la página se ponga al día. */
  sumarFoto: (o: OpcionFoto) => void;
  /** null: la casa no tiene fotos. */
  ajustes: AjustesFoto | null;
  cambiar: (a: AjustesFoto) => void;
  imagenes: Imagenes;
  texto: string;
  activa: boolean;
}) {
  const router = useRouter();
  const pedido = useSearchParams().get("formato");
  const [formato, setFormato] = useState<Formato>(pedido === "historia" ? "historia" : "cuadrado");
  const lasDos = useMedia(LAS_DOS);
  const puedeCompartir = usePuedeCompartir("image/png");
  const { recordar, ultimo } = useDeshacer(cambiar);
  const grupos = useMemo(() => gruposDeFoto(opciones), [opciones]);
  const actual = useRef(ajustes);
  useEffect(() => {
    actual.current = ajustes;
  }, [ajustes]);

  // Mientras se escribe el título no se pide una imagen por letra.
  const tituloEscrito = ajustes?.titulo ?? "";
  const motivo = tituloEscrito.trim() ? motivoTitulo(tituloEscrito, d.casa) : null;
  const [tituloEnImagen, setTituloEnImagen] = useState(motivo ? "" : tituloEscrito);
  useEffect(() => {
    const t = setTimeout(() => setTituloEnImagen(motivo ? "" : tituloEscrito), 700);
    return () => clearTimeout(t);
  }, [tituloEscrito, motivo]);

  const direccion = (f: Formato, descargar = false) =>
    ajustes ? direccionImagen(d.casa.id, { formato: f, foto: ajustes.foto, titulo: tituloEnImagen, conPrecio: ajustes.conPrecio }, descargar) : null;
  const nombre = (f: Formato) => nombreDeArchivo(d.casa.codigo, f, "png");
  const cuadrado = useImagen(imagenes, lasDos || formato === "cuadrado" ? direccion("cuadrado") : null, nombre("cuadrado"));
  const historia = useImagen(imagenes, lasDos || formato === "historia" ? direccion("historia") : null, nombre("historia"));
  const armadas: Record<Formato, EstadoImagen> = { cuadrado, historia };

  const elegida = ajustes ? opciones.find((o) => o.url === ajustes.foto) : undefined;
  const grupo = elegida && grupos.find((g) => g.original === elegida.original);
  if (!ajustes || !elegida || !grupo) return <SinFotos d={d} />;

  const elegir = (foto: string) => {
    if (foto !== ajustes.foto) cambiar({ ...ajustes, foto });
  };

  /** Pone la versión nueva, si mientras tanto no se cambió de foto. Devuelve cómo volver a la de antes. */
  const ponerNueva = (o: OpcionFoto): (() => void) | undefined => {
    sumarFoto(o);
    router.refresh();
    const previo = actual.current;
    if (!previo || opciones.find((x) => x.url === previo.foto)?.original !== o.original) return undefined;
    const deshacer = recordar(previo);
    cambiar({ ...previo, foto: o.url });
    return deshacer;
  };

  /** Lo que gasta en IA de imágenes se pregunta antes. */
  const antesDeGastar = (o: OperacionImagen): RespuestaChat["confirmar"] => {
    const foto = o.nombre.toLowerCase();
    const detalle =
      o.op === "quitar_objetos"
        ? `Quitar «${o.que}» de la ${foto}. Sale como imagen ilustrativa (lo dice la imagen) y la original no se toca.`
        : o.op === "amueblar"
          ? `Poner muebles estilo ${o.estilo === "clasico" ? "clásico" : o.estilo}${o.cuarto ? ` en ${o.cuarto}` : ""} en la ${foto}. Sale como imagen ilustrativa y la original no se toca.`
          : `Mejorar la luz y el color de la ${foto}, sin cambiar nada. La original queda guardada.`;
    return {
      pregunta: "Esto usa IA de imágenes. ¿Hacerlo?",
      detalle,
      hacer: async () => {
        const r =
          o.op === "quitar_objetos"
            ? await editarFotoRedes(d.casa.id, o.url, { tipo: o.op, que: o.que })
            : o.op === "amueblar"
              ? await editarFotoRedes(d.casa.id, o.url, { tipo: o.op, estilo: o.estilo, cuarto: o.cuarto })
              : await mejorarFotoRedes(d.casa.id, o.url);
        if (!r.ok) return { texto: r.motivo, error: true };
        const tipo = o.op === "mejorar_foto" ? "mejorada" : o.op === "amueblar" ? "amueblada" : "limpia";
        const deshacer = ponerNueva({
          url: r.url,
          original: opciones.find((x) => x.url === o.url)?.original ?? o.url,
          tipo,
          ilustrativa: tipo !== "mejorada",
          nombre: `${o.nombre} ${tipo}`,
        });
        return {
          texto:
            tipo === "mejorada"
              ? "Listo, la mejoré y ya la puse. Compárala con la original: la IA a veces cambia detalles."
              : "Listo, ya la puse. Compárala con la original: es ilustrativa, y el post y la historia dicen «Imagen ilustrativa».",
          cambios: [`Puse la ${foto} ${tipo}`],
          deshacer,
        };
      },
    };
  };

  const alChat = async (dicho: string, historial: TurnoChat[]): Promise<RespuestaChat> => {
    const r = await pedirImagenRedes(d.casa.id, actual.current?.foto ?? elegida.url, dicho, historial);
    if (!r.ok) return { texto: r.motivo, error: true };
    const cambios: string[] = [];
    let deshacer: (() => void) | undefined;
    for (const o of r.ops) {
      const previo = actual.current;
      if (o.op !== "elegir_foto" || !previo || o.url === previo.foto) continue;
      deshacer = recordar(previo);
      cambiar({ ...previo, foto: o.url });
      cambios.push(`Elegí la ${o.nombre.toLowerCase()}`);
    }
    const costosa = r.ops.find(esCostosa);
    return { texto: r.bloqueo ? `${r.respuesta} ${r.bloqueo}` : r.respuesta, cambios, deshacer, ...(costosa ? { confirmar: antesDeGastar(costosa) } : {}) };
  };

  return (
    <>
      <section className="u-tarjeta u-estudio-vista" aria-label="Así queda">
        <div className="u-segmento u-estudio-formatos" role="group" aria-label="Cuál ver">
          {FORMATOS.map((f) => {
            const { nombre: cual, Icono } = PIEZA[f];
            return (
              <button key={f} type="button" className="u-segmento-opcion" aria-pressed={f === formato} onClick={() => setFormato(f)}>
                <Icono tamano={16} />
                {cual}
              </button>
            );
          })}
        </div>
        <div className="u-estudio-piezas">
          {FORMATOS.map((f) => (
            <figure key={f} className="u-estudio-pieza" data-formato={f} data-otra={f !== formato ? "si" : undefined}>
              <Pieza estado={armadas[f]} formato={f} alt={`${PIEZA[f].nombre} de ${d.casa.titulo}`} />
              <figcaption className="u-estudio-pieza-pie">
                <span className="u-estudio-pieza-nombre">
                  {PIEZA[f].nombre}
                  <small className="u-estudio-pieza-medida">
                    {TAMANOS[f].ancho} × {TAMANOS[f].alto}
                  </small>
                </span>
                <span className="u-estudio-pieza-botones">
                  {puedeCompartir && (lasDos || f === formato) && (
                    <BotonCompartir
                      que={armadas[f].cargando ? null : (armadas[f].imagen?.archivo ?? null)}
                      tipo="primario"
                      etiqueta={`Compartir ${PIEZA[f].conArticulo}`}
                      alternativa="Usa «Descargar»."
                    />
                  )}
                  {armadas[f].error ? (
                    <button type="button" className="u-boton" disabled data-patty={`redes-descargar-${f}`}>
                      <IconoDescargar tamano={18} />
                      Descargar
                    </button>
                  ) : (
                    <a
                      href={direccion(f, true) ?? undefined}
                      download
                      className="u-boton"
                      data-tipo={puedeCompartir ? undefined : "primario"}
                      aria-label={`Descargar ${PIEZA[f].conArticulo}`}
                      data-patty={`redes-descargar-${f}`}
                    >
                      <IconoDescargar tamano={18} />
                      Descargar
                    </a>
                  )}
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
        <div className="u-estudio-con-texto">
          <p className="u-estudio-con-texto-dicho">{texto}</p>
          <span className="u-estudio-con-texto-botones">
            <BotonCopiar texto={texto} chico>
              Copiar el texto
            </BotonCopiar>
            <button type="button" className="u-boton" data-tipo="liso" data-tamano="chico" onClick={() => irA("texto")}>
              Cambiarlo
            </button>
          </span>
        </div>
      </section>

      <div className="u-columna">
        <LaFoto
          d={d}
          grupos={grupos}
          grupo={grupo}
          elegida={elegida}
          elegir={elegir}
          alMejorar={(url) => ponerNueva({ url, original: elegida.original, tipo: "mejorada", ilustrativa: false, nombre: `${grupo.nombre} mejorada` })}
        />
        <LoQueDice d={d} ajustes={ajustes} motivo={motivo} cambiar={cambiar} />
        <PideseloAPatty
          casaId={d.casa.id}
          asistente={d.asistente}
          pestana="imagen"
          visible={activa}
          sugerencias={sugerenciasDe("imagen", d.casa, { fotos: grupos.length, imagenesConIA: d.demo || !d.sinMejorar, demo: d.demo })}
          ayuda={[
            grupos.length > 1 && `Dime qué foto usar, por ejemplo «${d.demo ? "la foto 2" : "la de la entrada"}».`,
            d.demo || !d.sinMejorar
              ? "Con IA quito cosas sueltas (carros, basureros, personas), pongo muebles o mejoro la luz: nunca cambio la casa ni tapo daños. Antes de gastar te pregunto."
              : d.sinMejorar,
          ]
            .filter(Boolean)
            .join(" ")}
          pedir={alChat}
          deshacer={ultimo}
        />
      </div>
    </>
  );
}

export function SinFotos({ d }: { d: DatosEstudio }) {
  return (
    <Tarjeta className="u-estudio-todo">
      <Vacio
        Icono={IconoCamara}
        titulo={d.fotosAjenas ? "Las fotos de esta casa no están guardadas aquí" : "Esta casa todavía no tiene fotos"}
        accion={
          <span className="u-campos-pie">
            <Link href={`/panel/propiedades/${d.casa.id}#fotos`} className="u-boton" data-tipo="primario">
              <IconoCamara tamano={18} />
              Subir fotos
            </Link>
            <button type="button" className="u-boton" onClick={() => irA("texto")}>
              Ver el texto
            </button>
          </span>
        }
      >
        {d.fotosAjenas
          ? "Súbelas y aquí salen el post, la historia y el video. El texto ya está listo."
          : `Con una sola foto ya salen el post y la historia, y con ${MIN_FOTOS_VIDEO}, el video. El texto ya está listo.`}
      </Vacio>
    </Tarjeta>
  );
}

/** La imagen, o por qué no está. */
export function Pieza({ estado, formato, alt }: { estado: EstadoImagen; formato: Formato; alt: string }) {
  return (
    <div className="u-estudio-pieza-caja" data-formato={formato}>
      {estado.imagen && (
        // eslint-disable-next-line @next/next/no-img-element -- es un archivo ya bajado (blob:), next/image no aporta aquí
        <img className="u-estudio-pieza-imagen" src={estado.imagen.vista} alt={alt} data-vieja={estado.cargando ? "si" : undefined} />
      )}
      {estado.error ? (
        <div className="u-estudio-pieza-aviso" role="alert">
          <IconoAlerta tamano={22} />
          <p className="u-estudio-pieza-motivo">{estado.error}</p>
          <button type="button" className="u-boton" data-tamano="chico" onClick={estado.reintentar}>
            Intentar de nuevo
          </button>
        </div>
      ) : (
        (estado.cargando || !estado.imagen) && (
          <span className="u-estudio-pieza-cargando" role="status">
            {estado.imagen ? "Poniéndola al día…" : "Armando la imagen…"}
          </span>
        )
      )}
    </div>
  );
}

function LaFoto({
  d,
  grupos,
  grupo,
  elegida,
  elegir,
  alMejorar,
}: {
  d: DatosEstudio;
  grupos: GrupoFoto[];
  grupo: GrupoFoto;
  elegida: OpcionFoto;
  elegir: (url: string) => void;
  alMejorar: (url: string) => void;
}) {
  const [todas, setTodas] = useState(false);
  /** La foto (su original) que se está mejorando. */
  const [mejorando, setMejorando] = useState<string | null>(null);
  const [error, setError] = useState<{ de: string; texto: string } | null>(null);
  // Al volver a la original, el antes y después sigue mostrando la versión que se estaba mirando.
  const [mirada, setMirada] = useState<string | null>(null);
  if (elegida.tipo !== "original" && mirada !== elegida.url) setMirada(elegida.url);

  const otras = grupo.versiones.filter((v) => v.tipo !== "original");
  const conCual = otras.find((v) => v.url === mirada) ?? otras.find((v) => v.url === grupo.mejor.url) ?? otras[0];
  const enUso = grupo.versiones.find((v) => v.url === elegida.url);
  const yaMejorada = otras.some((v) => v.tipo === "mejorada");
  // La elegida siempre se ve, aunque sea de las últimas.
  const aLaVista = todas || grupos.length <= FOTOS_A_LA_VISTA + 1 ? grupos : grupos.filter((g, i) => i < FOTOS_A_LA_VISTA || g === grupo);

  const mejorar = async () => {
    const de = grupo.original;
    setMejorando(de);
    setError(null);
    try {
      const r = await mejorarFotoRedes(d.casa.id, de);
      if (r.ok) {
        alMejorar(r.url);
        avisar({ texto: `Quedó la versión mejorada de la ${grupo.nombre.toLowerCase()}. Compárala y elige cuál usar.` });
      } else setError({ de, texto: r.motivo });
    } catch (e) {
      setError({ de, texto: porQueNoSalio(e, "mejorar la foto") });
    }
    setMejorando(null);
  };

  return (
    <Tarjeta titulo="La foto" numero={grupos.length} accion={<Enlace href={`/panel/propiedades/${d.casa.id}#fotos`}>Subir más</Enlace>}>
      <div className="u-estudio-fotos" role="group" aria-label="Fotos de la casa" data-patty="redes-fotos">
        {aLaVista.map((g) => {
          const cuantas = g.versiones.length;
          return (
            <button
              key={g.original}
              type="button"
              className="u-estudio-foto"
              aria-pressed={g === grupo}
              aria-label={`${g.nombre}${cuantas > 1 ? `, con ${cuantas} versiones` : ""}`}
              onClick={() => g !== grupo && elegir(g.mejor.url)}
            >
              <Miniatura className="u-estudio-foto-imagen" src={g === grupo ? elegida.url : g.mejor.url} ancho={240} loading="lazy" />
              {cuantas > 1 && <span className="u-estudio-foto-marca">{cuantas} versiones</span>}
            </button>
          );
        })}
      </div>
      {aLaVista.length < grupos.length && (
        <button
          type="button"
          className="u-boton"
          data-tamano="chico"
          onClick={(e) => {
            seguirEnLoNuevo(e);
            setTodas(true);
          }}
        >
          Ver las {grupos.length} fotos
        </button>
      )}

      {conCual && enUso && (
        <div className="u-estudio-versiones">
          <AntesDespues key={conCual.url} antes={grupo.original} despues={conCual.url} nombre={conCual.version} ilustrativa={conCual.ilustrativa} />
          <div className="u-estudio-usar">
            <span className="u-campo-nombre" id="estudio-usar">
              Cuál usar
            </span>
            <div className="u-segmento" role="group" aria-labelledby="estudio-usar">
              {grupo.versiones.map((v) => (
                <button key={v.url} type="button" className="u-segmento-opcion" aria-pressed={v.url === elegida.url} onClick={() => elegir(v.url)}>
                  {v.version}
                </button>
              ))}
            </div>
          </div>
          <p className="u-campo-ayuda">
            {enUso.ilustrativa
              ? "Es ilustrativa: la hizo la IA, y el post y la historia lo dicen para que nadie la tome como real."
              : enUso.tipo === "mejorada"
                ? "La IA solo arregló luz, color y nitidez, pero a veces cambia detalles: si algo no se ve igual a la casa, usa la original."
                : "Estás usando la foto como la tomaste."}
          </p>
        </div>
      )}

      {mejorando ? (
        <Nota Icono={IconoVarita} rol="status">
          Mejorando la {grupos.find((g) => g.original === mejorando)?.nombre.toLowerCase() ?? "foto"}… Tarda como un minuto; puedes seguir con lo demás.
        </Nota>
      ) : yaMejorada ? null : d.sinMejorar ? (
        <p className="u-campo-ayuda">{d.sinMejorar}</p>
      ) : (
        <button type="button" className="u-boton" onClick={() => void mejorar()} data-patty="redes-mejorar-foto">
          <IconoVarita tamano={18} />
          Mejorar esta foto con IA
        </button>
      )}
      {error && error.de === grupo.original && !mejorando && (
        <Nota tono="rojo" Icono={IconoAlerta} rol="alert">
          {error.texto}
        </Nota>
      )}
    </Tarjeta>
  );
}

/** El título y el precio, que se pueden cambiar, y lo demás, que sale de la ficha. */
function LoQueDice({ d, ajustes, motivo, cambiar }: { d: DatosEstudio; ajustes: AjustesFoto; motivo: string | null; cambiar: (a: AjustesFoto) => void }) {
  const precio = precioCasa(d.casa);
  const datos = datosCortos(d.casa);
  const quedan = MAX_TITULO_IMAGEN - ajustes.titulo.length;
  return (
    <Tarjeta titulo="Lo que dice">
      <div className="u-campo" data-error={motivo ? "si" : undefined}>
        <label className="u-campo-nombre" htmlFor="estudio-titulo">
          Título
        </label>
        <input
          id="estudio-titulo"
          className="u-entrada"
          type="text"
          value={ajustes.titulo}
          maxLength={MAX_TITULO_IMAGEN}
          placeholder={tituloDeFicha(d.casa)}
          autoComplete="off"
          aria-describedby="estudio-titulo-ayuda"
          aria-invalid={motivo ? true : undefined}
          onChange={(e) => cambiar({ ...ajustes, titulo: e.target.value })}
          data-patty="redes-titulo"
        />
        {motivo ? (
          <span className="u-campo-error" id="estudio-titulo-ayuda" role="alert">
            {motivo}
          </span>
        ) : (
          <span className="u-campo-ayuda" id="estudio-titulo-ayuda">
            {ajustes.titulo.trim() ? `Quedan ${quedan} letras. Bórralo para usar el de la ficha.` : "Sale el de la ficha. Escribe uno más corto si quieres."}
          </span>
        )}
      </div>
      <label className="u-casilla" data-forma="interruptor" data-patty="redes-precio">
        <input
          type="checkbox"
          className="u-casilla-marca"
          checked={ajustes.conPrecio && !!precio}
          disabled={!precio}
          onChange={(e) => cambiar({ ...ajustes, conPrecio: e.target.checked })}
        />
        <span className="u-casilla-texto">
          <span className="u-casilla-nombre">Mostrar el precio</span>
          <span className="u-suave u-chico">{precio ?? "La ficha no tiene precio"}</span>
        </span>
      </label>
      <Nota Icono={IconoInfo}>
        {[etiquetaCasa(d.casa), ...datos, d.contacto ? `WhatsApp ${d.contacto}` : null].filter(Boolean).join(" · ")}.{" "}
        {datos.length === 0 && "Le faltan las medidas y los cuartos. "}
        {d.delSitio ? (
          "Estos datos vienen de tu sitio web: cámbialos allá."
        ) : (
          <>
            Estos datos salen de la ficha. <Enlace href={`/panel/propiedades/${d.casa.id}`}>Abrir la ficha</Enlace>
          </>
        )}
      </Nota>
    </Tarjeta>
  );
}
