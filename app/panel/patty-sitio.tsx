"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { clasificarFalla } from "@/lib/panel/fallas";
import {
  filtrarCasas,
  moverFotoEnvio,
  pedidoDeEnvio,
  portadaDe,
  proponerCasa,
  quitarFotoEnvio,
  resumenEnvio,
  textoResultado,
  type CasaDelSitio,
  type EnvioSitio,
  type FotoEnvio,
} from "@/lib/panel/sitio-fotos";
import { IconoAbajo, IconoArriba } from "./iconos";
import { Miniatura } from "./miniatura";
import { achicar } from "./patty-casa";
import { porQueFallo } from "./patty-falla";
import { casasDelSitio, mejorarFotoSitio, prepararFotosSitio, subirFotosAlSitio } from "./patty-sitio-acciones";
import { MarcoTarjeta, RenglonCasa } from "./patty-tarjeta";
import { BotonEnlace, Nota } from "./ui/piezas";

// Tarjeta de la conversación para subir fotos al sitio web: ¿a qué casa? → ¿mejorarlas con IA? → orden y portada →
// "¿Las subo?" → resultado. Los archivos viven solo en memoria mientras la tarjeta está abierta; nada sale al sitio
// hasta "Sí, subir al sitio". Reglas puras en lib/panel/sitio-fotos.ts; acciones en patty-sitio-acciones.ts.

export const MAX_FOTOS_SITIO = 12;

export type FinEnvioSitio = { texto: string; sitio?: { fotos: string[]; url: string | null } };

const VER_CASAS = 30;
/** Mientras sube o mejora no se cierra: lo que va en camino quedaría sin decir cómo salió. */
const TRABAJANDO = new Set<EnvioSitio["paso"]>(["subiendo", "mejorando", "enviando"]);

export function SubirAlSitio({
  texto,
  archivos,
  nombre,
  alTerminar,
}: {
  texto: string;
  archivos: File[];
  nombre: string;
  /** Al terminar (o cancelar): la respuesta que queda en el chat. */
  alTerminar: (fin: FinEnvioSitio) => void;
}) {
  const [casas, setCasas] = useState<CasaDelSitio[] | null>(null);
  const [propuesta, setPropuesta] = useState<CasaDelSitio | null>(null);
  const [buscar, setBuscar] = useState("");
  const [nota, setNota] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState<string | null>(null);
  const envioId = useRef<string | null>(null);
  /** Se cortó mientras las mandaba: pueden haber llegado. */
  const quizaLlegaron = useRef(false);
  const [e, setE] = useState<EnvioSitio>(() => ({
    paso: "casa",
    casa: null,
    fotos: archivos.slice(0, MAX_FOTOS_SITIO).map((a, i) => ({ id: `f${i}`, mini: URL.createObjectURL(a), camino: null, mejorada: null, usar: "original" })),
    portada: null,
    demo: false,
    resultado: null,
  }));
  const minis = useRef(e.fotos.map((f) => f.mini));
  const montada = useRef(false);

  useEffect(() => {
    const lista = minis.current;
    montada.current = true;
    return () => {
      montada.current = false;
      // Solo si de verdad se quitó: en desarrollo React la desmonta y la vuelve a montar enseguida.
      setTimeout(() => {
        if (!montada.current) lista.forEach((u) => URL.revokeObjectURL(u));
      }, 0);
    };
  }, []);

  async function traerCasas(sigue: () => boolean) {
    setNota(null);
    try {
      const r = await casasDelSitio();
      if (!sigue()) return;
      if (!r.ok) return alTerminar({ texto: r.motivo });
      setCasas(r.casas);
      setPropuesta(proponerCasa(texto, r.casas));
      setE((x) => ({ ...x, demo: r.demo }));
    } catch (falla) {
      // La tarjeta no se cierra: las fotos que se eligieron siguen aquí.
      if (sigue()) setNota(porQueFallo(falla, "No pude leer tus casas del sitio. Revisa la conexión."));
    }
  }

  useEffect(() => {
    let vivo = true;
    void Promise.resolve().then(() => traerCasas(() => vivo));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir la tarjeta: la casa del mensaje se propone una vez
  }, []);

  const visibles = useMemo(() => filtrarCasas(casas ?? [], buscar).slice(0, VER_CASAS), [casas, buscar]);
  const sobran = archivos.length - e.fotos.length;

  /** Paso 2: la casa elegida; las fotos suben a la carpeta de envío (achicadas a 2400 px, sin datos ocultos). */
  async function elegir(casa: CasaDelSitio) {
    setNota(null);
    setE((x) => ({ ...x, casa, paso: "subiendo" }));
    setTrabajando("Preparando las fotos…");
    try {
      const r = await prepararFotosSitio(casa.id, e.fotos.length);
      if (!r.ok) {
        setNota(r.motivo);
        setE((x) => ({ ...x, casa: null, paso: "casa" }));
        return;
      }
      if (r.demo) {
        setE((x) => ({ ...x, paso: "mejorar" }));
        return;
      }
      const { createClient } = await import("@supabase/supabase-js");
      const almacen = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } }).storage.from("fotos");
      const listas: FotoEnvio[] = [];
      for (const [i, foto] of e.fotos.entries()) {
        setTrabajando(`Preparando foto ${i + 1} de ${e.fotos.length}…`);
        const blob = await achicar(archivos[i]);
        if (!blob) continue;
        const { camino, token } = r.subidas[i];
        const { error } = await almacen.uploadToSignedUrl(camino, token, blob, { contentType: "image/jpeg" });
        if (!error) listas.push({ ...foto, camino });
      }
      if (listas.length === 0) {
        setNota("No pude preparar las fotos. Revisa la conexión e inténtalo de nuevo.");
        setE((x) => ({ ...x, casa: null, paso: "casa" }));
        return;
      }
      const fallaron = e.fotos.length - listas.length;
      if (fallaron) setNota(`${fallaron === 1 ? "Una foto no se pudo preparar" : `${fallaron} fotos no se pudieron preparar`}: sigo con ${listas.length === 1 ? "la otra" : `las otras ${listas.length}`}.`);
      setE((x) => ({ ...x, fotos: listas, paso: "mejorar" }));
    } catch (falla) {
      setNota(porQueFallo(falla, "No pude preparar las fotos. Revisa la conexión e inténtalo de nuevo."));
      setE((x) => ({ ...x, casa: null, paso: "casa" }));
    } finally {
      setTrabajando(null);
    }
  }

  /** Paso 3: mejorar con IA una por una (cada una gasta Energía; si se acaba, el resto va original). */
  async function mejorar() {
    if (!e.casa) return;
    if (e.demo) {
      setNota("En la demo no se mejoran fotos: van las originales.");
      setE((x) => ({ ...x, paso: "orden" }));
      return;
    }
    setNota(null);
    setE((x) => ({ ...x, paso: "mejorando" }));
    let fotos = e.fotos;
    let fallas = 0;
    for (const [i, foto] of e.fotos.entries()) {
      if (!foto.camino) continue;
      setTrabajando(`Mejorando foto ${i + 1} de ${e.fotos.length}…`);
      try {
        const r = await mejorarFotoSitio(e.casa.id, foto.camino);
        if (r.ok) {
          fotos = fotos.map((f) => (f.id === foto.id ? { ...f, mejorada: { camino: r.camino, url: r.url }, usar: "mejorada" } : f));
          setE((x) => ({ ...x, fotos }));
        } else {
          fallas++;
          // Sin Energía, sin permiso o muy rápido: no se sigue intentando con las demás.
          if (!r.motivo.startsWith("No pude mejorar esa foto")) {
            setNota(r.motivo);
            break;
          }
        }
      } catch (falla) {
        fallas++;
        // Con la página vieja fallarían todas.
        if (clasificarFalla(falla) === "vieja") {
          setNota(porQueFallo(falla, ""));
          break;
        }
      }
    }
    if (fallas) setNota((n) => n ?? `${fallas === 1 ? "Una foto no se pudo mejorar" : `${fallas} fotos no se pudieron mejorar`}: van las originales.`);
    setTrabajando(null);
    setE((x) => ({ ...x, fotos, paso: "orden" }));
  }

  function aConfirmar() {
    envioId.current = crypto.randomUUID();
    setNota(null);
    setE((x) => ({ ...x, paso: "confirmar" }));
  }

  /** "Sí, subir al sitio": lo único que manda algo al sitio. */
  async function subir() {
    const pedido = pedidoDeEnvio(e);
    if (!e.casa || (!pedido && !e.demo) || e.paso === "enviando") return;
    setNota(null);
    setE((x) => ({ ...x, paso: "enviando" }));
    setTrabajando("Subiendo al sitio…");
    try {
      const r = await subirFotosAlSitio({ casaId: e.casa.id, fotos: pedido?.fotos ?? [], portada: pedido?.portada ?? 0, envio: envioId.current });
      quizaLlegaron.current = false;
      if (!r.ok) {
        setNota(r.motivo);
        setE((x) => ({ ...x, paso: "confirmar" }));
        return;
      }
      const final: EnvioSitio = { ...e, paso: "listo", resultado: { fotos: r.fotos, urlCasa: r.urlCasa }, demo: r.demo };
      setE(final);
      alTerminar({ texto: textoResultado(final), sitio: r.demo ? undefined : { fotos: r.fotos, url: r.urlCasa } });
    } catch (falla) {
      quizaLlegaron.current = clasificarFalla(falla) !== "vieja";
      setNota(porQueFallo(falla, "Se cortó mientras las subía. Revisa la conexión e inténtalo de nuevo."));
      setE((x) => ({ ...x, paso: "confirmar" }));
    } finally {
      setTrabajando(null);
    }
  }

  const cancelar = () => alTerminar({ texto: quizaLlegaron.current ? "Listo. Se cortó mientras las subía: mira en el sitio si alcanzaron a llegar." : "Listo, no subí nada al sitio." });
  const usar = (id: string, version: FotoEnvio["usar"]) => setE((x) => ({ ...x, fotos: x.fotos.map((f) => (f.id === id ? { ...f, usar: version } : f)) }));
  const verFoto = (f: FotoEnvio) => (f.usar === "mejorada" && f.mejorada ? f.mejorada.url : f.mini);
  const portada = portadaDe(e);
  const ocupada = TRABAJANDO.has(e.paso);

  return (
    <MarcoTarjeta
      titulo={`Subir ${e.fotos.length === 1 ? "1 foto" : `${e.fotos.length} fotos`} al sitio web`}
      detalle={e.demo ? "Demostración: no se manda nada" : e.paso === "casa" ? null : e.casa?.titulo}
      alCerrar={ocupada ? undefined : cancelar}
    >
      {sobran > 0 && e.paso === "casa" && <p className="u-suave">Uso las primeras {MAX_FOTOS_SITIO}: las demás súbelas en otro envío.</p>}

      {e.paso === "casa" && casas === null && !nota && <p className="u-suave">Buscando tus casas del sitio…</p>}

      {e.paso === "casa" && casas && propuesta && (
        <>
          <p className="u-patty-pregunta">¿Es esta casa?</p>
          <div className="u-patty-casa-una">
            <LaCasa casa={propuesta} />
          </div>
          <div className="u-patty-tarjeta-botones">
            <button type="button" className="u-boton" data-tipo="primario" onClick={() => void elegir(propuesta)}>
              Sí, esta
            </button>
            <button type="button" className="u-boton" onClick={() => setPropuesta(null)}>
              Otra casa
            </button>
          </div>
        </>
      )}

      {e.paso === "casa" && casas && !propuesta && (
        <>
          <p className="u-patty-pregunta">¿A qué casa del sitio?</p>
          {casas.length > 6 && (
            <input
              type="search"
              className="u-entrada"
              placeholder="Busca por zona, título o código"
              value={buscar}
              onChange={(ev) => setBuscar(ev.target.value)}
              // Con una sola que coincide, Enter la elige.
              onKeyDown={(ev) => {
                if (ev.key === "Enter" && visibles.length === 1) void elegir(visibles[0]!);
              }}
              aria-label="Buscar la casa"
            />
          )}
          {visibles.length === 0 ? (
            <p className="u-suave">Ninguna casa del sitio coincide con «{buscar.trim()}».</p>
          ) : (
            <ul className="u-patty-casas">
              {visibles.map((c) => (
                <li key={c.id} className="u-patty-casas-una">
                  <button type="button" className="u-fila" onClick={() => void elegir(c)}>
                    <LaCasa casa={c} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {(e.paso === "subiendo" || e.paso === "mejorando") && (
        <p className="u-suave" role="status">
          {trabajando ?? "Un momento…"}
        </p>
      )}

      {e.paso === "mejorar" && (
        <>
          <p className="u-patty-pregunta">¿Las mejoro con IA primero?</p>
          <p className="u-suave">Luz, color y nitidez, sin cambiar nada de la casa. La original queda guardada y eliges cuál va.</p>
          <div className="u-patty-tarjeta-botones">
            <button type="button" className="u-boton" data-tipo="primario" onClick={() => setE((x) => ({ ...x, paso: "orden" }))}>
              No, así están
            </button>
            <button type="button" className="u-boton" onClick={() => void mejorar()}>
              Sí, mejorarlas
            </button>
          </div>
        </>
      )}

      {e.paso === "orden" && (
        <>
          <p className="u-patty-pregunta">Ordénalas y elige la portada</p>
          <p className="u-suave">Van al final de la galería; la portada pasa al frente.</p>
          <ol className="u-patty-envio">
            {e.fotos.map((f, i) => (
              <li key={f.id} className="u-patty-envio-foto">
                {/* eslint-disable-next-line @next/next/no-img-element -- la foto del teléfono (blob:) o la mejorada recién hecha */}
                <img className="u-patty-envio-mini" src={verFoto(f)} alt="" />
                <span className="u-patty-envio-datos">
                  <span className="u-patty-envio-nombre">Foto {i + 1}</span>
                  {portada?.id === f.id && (
                    <span className="u-chip" data-tono="verde">
                      Portada
                    </span>
                  )}
                  {f.usar === "mejorada" && f.mejorada && (
                    <span className="u-chip" data-tono="morado">
                      Mejorada con IA
                    </span>
                  )}
                </span>
                <span className="u-patty-envio-mover">
                  <button type="button" className="u-boton-icono" aria-label={`Subir la foto ${i + 1}`} disabled={i === 0} onClick={() => setE((x) => ({ ...x, fotos: moverFotoEnvio(x.fotos, f.id, -1) }))}>
                    <IconoArriba tamano={18} />
                  </button>
                  <button
                    type="button"
                    className="u-boton-icono"
                    aria-label={`Bajar la foto ${i + 1}`}
                    disabled={i === e.fotos.length - 1}
                    onClick={() => setE((x) => ({ ...x, fotos: moverFotoEnvio(x.fotos, f.id, 1) }))}
                  >
                    <IconoAbajo tamano={18} />
                  </button>
                </span>
                {(f.mejorada || e.fotos.length > 1) && (
                  <span className="u-patty-envio-pie">
                    {f.mejorada && (
                      <span className="u-patty-version" role="group" aria-label={`Versión de la foto ${i + 1}`}>
                        <button type="button" className="u-patty-version-una" aria-pressed={f.usar === "original"} onClick={() => usar(f.id, "original")}>
                          Original
                        </button>
                        <button type="button" className="u-patty-version-una" aria-pressed={f.usar === "mejorada"} onClick={() => usar(f.id, "mejorada")}>
                          Mejorada
                        </button>
                      </span>
                    )}
                    {portada?.id !== f.id && (
                      <button type="button" className="u-patty-accion" aria-label={`Poner la foto ${i + 1} de portada`} onClick={() => setE((x) => ({ ...x, portada: f.id }))}>
                        Poner de portada
                      </button>
                    )}
                    {e.fotos.length > 1 && (
                      <button type="button" className="u-patty-accion" aria-label={`Quitar la foto ${i + 1}`} onClick={() => setE((x) => quitarFotoEnvio(x, f.id))}>
                        Quitar
                      </button>
                    )}
                  </span>
                )}
              </li>
            ))}
          </ol>
          <div className="u-patty-tarjeta-botones">
            <button type="button" className="u-boton" data-tipo="primario" onClick={aConfirmar}>
              Listo, ver cómo queda
            </button>
          </div>
        </>
      )}

      {(e.paso === "confirmar" || e.paso === "enviando") && (
        <>
          <div className="u-patty-resumen">
            {resumenEnvio(e).map((l, j) => (
              <span key={j} className={j === 0 ? "u-patty-resumen-titulo" : "u-patty-resumen-dato"}>
                {l}
              </span>
            ))}
          </div>
          <div className="u-patty-tira">
            {e.fotos.map((f, i) => (
              // eslint-disable-next-line @next/next/no-img-element -- la foto del teléfono (blob:) o la mejorada recién hecha
              <img key={f.id} className="u-patty-tira-foto" data-portada={portada?.id === f.id ? "si" : undefined} src={verFoto(f)} alt={portada?.id === f.id ? `Foto ${i + 1}, la portada` : `Foto ${i + 1}`} />
            ))}
          </div>
          <div className="u-patty-tarjeta-botones">
            <button type="button" className="u-boton" data-tipo="primario" onClick={() => void subir()} disabled={ocupada}>
              {ocupada ? "Subiendo al sitio…" : "Sí, subir al sitio"}
            </button>
            <button type="button" className="u-boton" onClick={() => setE((x) => ({ ...x, paso: "orden" }))} disabled={ocupada}>
              Cambiar algo
            </button>
          </div>
        </>
      )}

      {nota && (
        <Nota tono="ambar" rol="status">
          {nota}
        </Nota>
      )}
      {nota && casas === null && (
        <div className="u-patty-tarjeta-botones" data-lado="fin">
          <button type="button" className="u-patty-accion" onClick={() => void traerCasas(() => montada.current)}>
            Intentar de nuevo
          </button>
        </div>
      )}
      {!ocupada && casas && <p className="u-patty-chiquito">{nombre} no manda nada al sitio hasta que tocas «Sí, subir al sitio».</p>}
    </MarcoTarjeta>
  );
}

const LaCasa = ({ casa }: { casa: CasaDelSitio }) => <RenglonCasa foto={casa.foto} titulo={casa.titulo} detalle={[casa.codigo, casa.zona].filter(Boolean).join(" · ")} />;

/** Resultado que queda en la conversación: las fotos como se ven en el sitio y el enlace a la casa allá. */
export function ResultadoSitio({ fotos, url }: { fotos: string[]; url: string | null }) {
  return (
    <div className="u-patty-en-sitio">
      {fotos.length > 0 && (
        <div className="u-patty-tira">
          {fotos.map((f, i) => (
            <a key={f} href={f} target="_blank" rel="noreferrer" className="u-patty-tira-enlace" aria-label={`Abrir la foto ${i + 1} del sitio`}>
              <Miniatura className="u-patty-tira-foto" src={f} ancho={320} loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {url && (
        <BotonEnlace href={url} fuera chico>
          Ver la casa en el sitio
        </BotonEnlace>
      )}
    </div>
  );
}
