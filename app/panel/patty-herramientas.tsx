"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  NOMBRE_HERRAMIENTA,
  casaNombrada,
  filtrarCasas,
  queTraer,
  rutaEstudio,
  rutaImagenRedes,
  type CasaHerramienta,
  type Herramienta,
} from "@/lib/panel/herramientas-patty";
import { IconoDocumento } from "./iconos";
import { Miniatura } from "./miniatura";
import { porQueFallo } from "./patty-falla";
import { casasParaPatty, fichaDeCasaPatty, fotosDeCasaPatty } from "./patty-herramientas-acciones";
import { MarcoTarjeta, RenglonCasa, SinCasas } from "./patty-tarjeta";
import { mejorarFotoRedes } from "./propiedades/[id]/redes/acciones";
import { BotonEnlace, Nota } from "./ui/piezas";

// Las herramientas de una casa dentro de la conversación: se elige la casa (o se toma la que nombró el mensaje) y el
// resultado queda ahí mismo: fotos para descargar o reenviar, post e historia con la marca, ficha PDF o el video.

type Resultado = { tipo: "fotos"; fotos: string[] } | { tipo: "ficha"; url: string; nombre: string };
/** Cómo va una foto que se mandó a mejorar: en camino, lista, o por qué no se pudo. */
type Mejora = { url?: string; falla?: string };

const SIN_RED = "No se pudo. Revisa la conexión e inténtalo de nuevo.";
const VER_CASAS = 30;

export function TarjetaHerramienta({
  herramienta,
  texto,
  alTerminar,
  noEraEso,
}: {
  herramienta: Herramienta;
  /** Lo que se escribió, para encontrar la casa que nombra. */
  texto: string;
  /** Lo que queda dicho en la conversación al cerrarla. */
  alTerminar: (f: { texto: string }) => void;
  noEraEso?: { nombre: string; alTocar: () => void };
}) {
  const [que, setQue] = useState<Herramienta>(herramienta);
  const [casas, setCasas] = useState<CasaHerramienta[] | null>(null);
  const [casa, setCasa] = useState<CasaHerramienta | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  /** Mejorar con IA, foto por foto: por la dirección de la original. */
  const [mejoras, setMejoras] = useState<Record<string, Mejora>>({});
  /** Cada elección lleva su número: lo que llega de una anterior (se tocó otra casa) se descarta. */
  const pedido = useRef(0);

  async function elegir(c: CasaHerramienta | null, q: Herramienta) {
    const yo = ++pedido.current;
    setCasa(c);
    setQue(q);
    setResultado(null);
    setAviso(null);
    setTrabajando(false);
    const pide = queTraer(q);
    // El post, la historia y el video los dibuja una dirección: no hay nada que traer.
    if (!c || !pide) return;
    setTrabajando(true);
    try {
      const r = pide === "fotos" ? await fotosDeCasaPatty(c.id) : await fichaDeCasaPatty(c.id);
      if (yo !== pedido.current) return;
      if (!r.ok) setAviso(r.motivo);
      else setResultado("fotos" in r ? { tipo: "fotos", fotos: r.fotos } : { tipo: "ficha", url: r.url, nombre: r.nombre });
    } catch (e) {
      if (yo === pedido.current) setAviso(porQueFallo(e, SIN_RED));
    }
    if (yo === pedido.current) setTrabajando(false);
  }

  async function traerCasas(sigue: () => boolean) {
    setAviso(null);
    try {
      const r = await casasParaPatty();
      if (!sigue()) return;
      if (!r.ok) return setAviso(r.motivo);
      setCasas(r.casas);
      const nombrada = casaNombrada(texto, r.casas);
      if (nombrada) void elegir(nombrada, herramienta);
    } catch (e) {
      if (sigue()) setAviso(porQueFallo(e, "No pude leer tus casas. Revisa la conexión."));
    }
  }

  useEffect(() => {
    let vivo = true;
    void Promise.resolve().then(() => traerCasas(() => vivo));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir la tarjeta: la casa que nombra el mensaje se elige una vez
  }, []);

  const fotos = resultado?.tipo === "fotos" ? resultado.fotos : null;
  const encontradas = useMemo(() => (casas ? filtrarCasas(casas, busqueda) : []), [casas, busqueda]);

  function cerrar() {
    if (!casa) return alTerminar({ texto: "Listo, lo dejamos. Cuando quieras, pídemelo otra vez." });
    const cual = `**${casa.titulo}** (${casa.codigo})`;
    const estudio = (ver: "imagen" | "video", nombre: string) => `[${nombre}](${rutaEstudio(casa.id, ver)})`;
    const hecho: Record<string, () => string> = {
      fotos: () => `Te mostré las fotos de ${cual}.`,
      mejorar: () => {
        // Las de esta casa, no las de otra que se haya abierto antes. Las que siguen en camino también terminan y quedan en ella.
        const n = (fotos ?? []).filter((u) => mejoras[u] && !mejoras[u].falla).length;
        if (n === 0) return `No mejoré ninguna foto de ${cual}.`;
        return n === 1
          ? `Mejoré 1 foto de ${cual}. Queda junto a la original: revísala en la casa antes de publicarla.`
          : `Mejoré ${n} fotos de ${cual}. Quedan junto a las originales: revísalas en la casa antes de publicarlas.`;
      },
      ficha: () => `Armé la ficha PDF de ${cual}.`,
      video: () => `El video de ${cual} está en el estudio.\n\n${estudio("video", "Abrir el video")}`,
      post: () => `Armé el post de ${cual}.\n\n${estudio("imagen", "Abrir el estudio")}`,
      historia: () => `Armé la historia de ${cual}.\n\n${estudio("imagen", "Abrir el estudio")}`,
    };
    const dicho = hecho[que]?.() ?? `Listo con ${cual}.`;
    alTerminar({ texto: `${dicho}${dicho.includes("\n\n") ? " " : "\n\n"}[Abrir la casa](/panel/propiedades/${casa.id})` });
  }

  /** La misma mejora de la casa (la original nunca se reemplaza); cada foto se paga una vez. */
  async function mejorarUna(url: string) {
    if (!casa || (mejoras[url] && !mejoras[url].falla)) return;
    const poner = (m: Mejora) => setMejoras((todas) => ({ ...todas, [url]: m }));
    poner({});
    try {
      const r = await mejorarFotoRedes(casa.id, url);
      poner(r.ok ? { url: r.url } : { falla: r.motivo });
    } catch (e) {
      poner({ falla: porQueFallo(e, "No pude mejorar la foto ahora. Inténtalo de nuevo en un rato.") });
    }
  }

  async function compartirFotos(urls: string[]) {
    setAviso(null);
    try {
      const archivos = await Promise.all(
        urls.map(async (u, i) => {
          const b = await (await fetch(u)).blob();
          return new File([b], `${casa?.codigo ?? "casa"}-${i + 1}.jpg`, { type: b.type || "image/jpeg" });
        }),
      );
      if (navigator.canShare?.({ files: archivos })) {
        await navigator.share({ files: archivos, title: casa?.titulo });
        return;
      }
      // Sin compartir (computadora): se descargan una por una.
      for (const f of archivos) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(f);
        a.download = f.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    } catch (e) {
      // Cerrar la ventana de compartir no es una falla.
      if ((e as Error)?.name !== "AbortError") setAviso("No pude preparar las fotos para compartir. Ábrelas una por una.");
    }
  }

  return (
    <MarcoTarjeta titulo={NOMBRE_HERRAMIENTA[que]} detalle={casa?.titulo} alCerrar={cerrar} noEraEso={noEraEso}>
      {!casa && (
        <>
          {casas?.length !== 0 && <p className="u-patty-pregunta">¿De qué casa?</p>}
          {casas === null && !aviso && <p className="u-suave">Buscando tus casas…</p>}
          {casas && casas.length > 6 && (
            <input
              type="search"
              className="u-entrada"
              placeholder="Busca por zona, título o código"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              // Con una sola que coincide, Enter la elige.
              onKeyDown={(e) => {
                if (e.key === "Enter" && encontradas.length === 1) void elegir(encontradas[0]!, que);
              }}
              aria-label="Buscar casa"
            />
          )}
          {casas?.length === 0 && <SinCasas />}
          {casas !== null && casas.length > 0 && encontradas.length === 0 && <p className="u-suave">Ninguna de tus casas coincide con «{busqueda.trim()}».</p>}
          {encontradas.length > 0 && (
            <ul className="u-patty-casas">
              {encontradas.slice(0, VER_CASAS).map((c) => (
                <li key={c.id} className="u-patty-casas-una">
                  <button type="button" className="u-fila" onClick={() => void elegir(c, que)}>
                    <RenglonCasa
                      foto={c.portada}
                      titulo={c.titulo}
                      detalle={[c.codigo, c.zona, c.fotos === 0 ? "sin fotos" : `${c.fotos} ${c.fotos === 1 ? "foto" : "fotos"}`].filter(Boolean).join(" · ")}
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {encontradas.length > VER_CASAS && <p className="u-suave">Hay {encontradas.length - VER_CASAS} más: búscala por su nombre.</p>}
        </>
      )}

      {casa && trabajando && <p className="u-suave">{que === "ficha" ? "Armando la ficha PDF…" : "Buscando las fotos…"}</p>}
      {casa && fotos?.length === 0 && <SinFotos casa={casa} texto="Esta casa no tiene fotos todavía." />}

      {casa && que === "fotos" && fotos && fotos.length > 0 && (
        <>
          <div className="u-patty-galeria">
            {fotos.map((u, i) => (
              <a key={u} href={u} target="_blank" rel="noreferrer" className="u-patty-foto" aria-label={`Abrir la foto ${i + 1} de ${fotos.length}`}>
                <Miniatura src={u} ancho={320} loading="lazy" />
              </a>
            ))}
          </div>
          <div className="u-patty-tarjeta-botones">
            <button type="button" className="u-boton" data-tipo="primario" onClick={() => void compartirFotos(fotos)}>
              {fotos.length === 1 ? "Compartir o descargar la foto" : `Compartir o descargar las ${fotos.length}`}
            </button>
          </div>
        </>
      )}

      {casa && que === "mejorar" && fotos && fotos.length > 0 && (
        <>
          <p className="u-suave">Más luz y color, sin cambiar nada de la casa. Revisa cada una antes de publicarla.</p>
          <div className="u-patty-galeria" data-ancha="si">
            {fotos.map((u, i) => {
              const m = mejoras[u];
              const lista = m?.url;
              const enCamino = m !== undefined && !lista && !m.falla;
              return (
                <figure key={u} className="u-patty-mejorar">
                  <a href={lista ?? u} target="_blank" rel="noreferrer" className="u-patty-foto" aria-label={`Abrir la foto ${i + 1}${lista ? ", mejorada" : ""}`}>
                    <Miniatura src={lista ?? u} ancho={480} loading="lazy" />
                  </a>
                  <figcaption className="u-patty-mejorar-pie">
                    {lista ? (
                      <span className="u-chip" data-tono="verde">
                        Mejorada: revísala
                      </span>
                    ) : (
                      <button type="button" className="u-boton" data-tamano="chico" onClick={() => void mejorarUna(u)} disabled={enCamino} aria-label={`Mejorar la foto ${i + 1}`}>
                        {enCamino ? "Mejorando…" : "Mejorar"}
                      </button>
                    )}
                    {m?.falla && (
                      <p className="u-campo-error" role="alert">
                        {m.falla}
                      </p>
                    )}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </>
      )}

      {resultado?.tipo === "ficha" && (
        <div className="u-patty-ficha">
          <span className="u-icono-caja" data-tono="rojo" aria-hidden>
            <IconoDocumento tamano={19} />
          </span>
          <span className="u-patty-ficha-nombre">{resultado.nombre}</span>
          <BotonEnlace href={resultado.url} fuera tipo="primario" chico>
            Abrir la ficha
          </BotonEnlace>
        </div>
      )}

      {casa && (que === "post" || que === "historia") && (casa.fotos === 0 ? <SinFotos casa={casa} texto="Sin fotos no puedo armar el diseño." /> : <Diseno key={que} casa={casa} que={que} alCambiar={(q) => void elegir(casa, q)} />)}

      {casa && que === "video" && (casa.fotos < 2 ? (
        <SinFotos casa={casa} texto="Para el video hacen falta al menos 2 fotos de la casa." />
      ) : (
        <div className="u-patty-video">
          {casa.portada && <Miniatura className="u-patty-video-foto" src={casa.portada} ancho={320} />}
          <p className="u-patty-video-texto">Se arma con las {casa.fotos} fotos de la casa, el precio y tu marca. Ábrelo, revísalo y descárgalo.</p>
          <BotonEnlace href={rutaEstudio(casa.id, "video")} tipo="primario">
            Ver y descargar el video
          </BotonEnlace>
        </div>
      ))}

      {aviso && (
        <Nota tono="rojo" rol="alert">
          {aviso}
        </Nota>
      )}
      {(casa || (aviso && casas === null)) && (
        <div className="u-patty-tarjeta-botones" data-lado="fin">
          {aviso && (
            <button type="button" className="u-patty-accion" onClick={() => void (casa ? elegir(casa, que) : traerCasas(() => true))}>
              Intentar de nuevo
            </button>
          )}
          {casa && (
            <button type="button" className="u-patty-accion" onClick={() => void elegir(null, que)}>
              Otra casa
            </button>
          )}
        </div>
      )}
    </MarcoTarjeta>
  );
}

function SinFotos({ casa, texto }: { casa: CasaHerramienta; texto: string }) {
  return (
    <div className="u-patty-sin-nada">
      <p className="u-suave">{texto}</p>
      <BotonEnlace href={`/panel/propiedades/${casa.id}#fotos`} chico>
        Ponerle fotos
      </BotonEnlace>
    </div>
  );
}

/** El post o la historia con la marca: la imagen la arma el servidor y tarda un momento. */
function Diseno({ casa, que, alCambiar }: { casa: CasaHerramienta; que: "post" | "historia"; alCambiar: (q: "post" | "historia") => void }) {
  const [estado, setEstado] = useState<"armando" | "lista" | "falla">("armando");
  const formato = que === "post" ? "cuadrado" : "historia";
  return (
    <>
      <div className="u-patty-diseno" data-formato={formato} data-estado={estado}>
        {estado === "armando" && <span className="u-suave">{que === "post" ? "Armando el post…" : "Armando la historia…"}</span>}
        {estado === "falla" ? (
          <span className="u-suave">No pude armar el diseño ahora. Inténtalo de nuevo en un momento.</span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- la arma el servidor con next/og
          <img src={rutaImagenRedes(casa.id, formato)} alt={`${NOMBRE_HERRAMIENTA[que]} de ${casa.titulo}`} onLoad={() => setEstado("lista")} onError={() => setEstado("falla")} />
        )}
      </div>
      <div className="u-patty-tarjeta-botones">
        <a href={rutaImagenRedes(casa.id, formato, true)} className="u-boton" data-tipo="primario">
          Descargar
        </a>
        <button type="button" className="u-boton" onClick={() => alCambiar(que === "post" ? "historia" : "post")}>
          Ver {que === "post" ? "la historia" : "el post"}
        </button>
        <BotonEnlace href={rutaEstudio(casa.id, "imagen")} tipo="liso">
          Cambiar foto o texto
        </BotonEnlace>
      </div>
    </>
  );
}
