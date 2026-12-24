"use client";

import { useMemo, useState } from "react";
import { cuandoDicho } from "@/lib/panel/ajustes-estado";
import { almacenLocal, leerAlmacen } from "@/lib/panel/almacen";
import { NOMBRE_ESPACIO, resumirFotos, type FotoAnalizada, type ResumenFotos } from "@/lib/redes/analisis-fotos";
import { claveEstratega, guardarEnNavegador } from "@/lib/redes/en-navegador";
import { fotosGuardadas, type FotosGuardadas } from "@/lib/redes/guardado-estratega";
import type { Pieza } from "@/lib/redes/material";
import { HACER_PIEZA, rutaPieza } from "@/lib/redes/rutas";
import { IconoAlerta, IconoCamara, IconoInfo } from "../iconos";
import { Miniatura } from "../miniatura";
import { BotonEnlace, Chip, Columna, Medidor, Nota, Rejilla, Tarjeta, Vacio, type Tono } from "../ui/piezas";
import { analizarFotos } from "./acciones";
import { IconoVarita } from "./iconos";
import { useEnNavegador } from "./navegador";
import { usePedido } from "./pedido";
import type { CasaElegida } from "./tipos";

// Analizar fotos: qué tan buena es la galería, con cuál abrir, cuáles mejorar, qué espacios faltan y en qué orden ponerlas. La IA pone
// las notas de cada foto; la portada, los faltantes y el orden salen del código.

interface Props {
  casa: CasaElegida;
  corredorId: string;
  zona: string;
}

export function AnalizarFotos(p: Props) {
  if (!useEnNavegador()) return <span className="u-hueso u-redes-espera" role="status" aria-label="Cargando" />;
  return <FotosDeCasa key={p.casa.id} {...p} />;
}

/** La foto en el estudio, elegida para el post o la historia. */
const conFoto = (casaId: string, pieza: Pieza, url: string) => `${rutaPieza(casaId, pieza)}&img=${encodeURIComponent(url)}`;

function FotosDeCasa({ casa, corredorId, zona }: Props) {
  const clave = claveEstratega(corredorId, casa.id, "fotos");
  const [guardadas, setGuardadas] = useState<FotosGuardadas | null>(() => leerAlmacen(almacenLocal(), clave, (v) => fotosGuardadas(v, casa.fotos)));
  const { trabajando, error, aviso, pedir } = usePedido();
  const resumen = useMemo(() => (guardadas ? resumirFotos(guardadas.analisis, casa.tipo) : null), [guardadas, casa.tipo]);
  const cuantas = casa.fotos.length;

  if (cuantas === 0) {
    return (
      <Tarjeta titulo="Sus fotos">
        <Vacio
          Icono={IconoCamara}
          titulo={casa.totalFotos ? "Las fotos de esta casa no están guardadas aquí" : "Esta casa todavía no tiene fotos"}
          accion={
            <BotonEnlace href={`/panel/propiedades/${casa.id}#fotos`} tipo="primario">
              Subir fotos
            </BotonEnlace>
          }
        >
          Súbelas a la casa y vuelve: te digo cuál va de portada, cuáles mejorar y qué espacios faltan.
        </Vacio>
      </Tarjeta>
    );
  }

  const analizar = () =>
    pedir(
      () => analizarFotos(casa.id),
      "analizar las fotos",
      (r) => {
        const nuevas: FotosGuardadas = { fecha: new Date().toISOString(), analisis: r.analisis, comentario: r.comentario, demo: r.demo };
        setGuardadas(nuevas);
        guardarEnNavegador(almacenLocal(), clave, nuevas);
      },
    );
  const boton = (
    <button type="button" className="u-boton" data-tipo={resumen ? undefined : "primario"} onClick={analizar} disabled={trabajando} aria-busy={trabajando} data-patty="estratega-analizar">
      <IconoVarita tamano={18} />
      {trabajando ? "Mirando las fotos…" : resumen ? "Volver a analizar" : cuantas === 1 ? "Analizar la foto" : `Analizar las ${cuantas} fotos`}
    </button>
  );
  const avisos = (
    <>
      {error && (
        <Nota tono="rojo" Icono={IconoAlerta} rol="alert">
          {error}
        </Nota>
      )}
      {aviso && (
        <Nota tono="ambar" Icono={IconoInfo} rol="status">
          {aviso}
        </Nota>
      )}
    </>
  );
  const cuales = casa.totalFotos > cuantas ? ` Se analizan las primeras ${cuantas} de ${casa.totalFotos}.` : "";

  if (!guardadas || !resumen) {
    return (
      <Tarjeta titulo="Sus fotos">
        <ul className="u-redes-tira" aria-label="Fotos que se analizan">
          {casa.fotos.map((f) => (
            <li key={f.id} className="u-redes-tira-foto">
              <Miniatura src={f.url} ancho={320} alt={f.nombre} className="u-redes-tira-imagen" loading="lazy" />
            </li>
          ))}
        </ul>
        <p className="u-suave u-redes-ancho">Califico la luz, el encuadre, el orden y la nitidez de cada una, y te digo con cuál abrir, cuáles mejorar, qué espacios faltan y en qué orden ponerlas.{cuales}</p>
        {avisos}
        <div className="u-campos-pie">{boton}</div>
      </Tarjeta>
    );
  }

  return (
    <div className="u-redes-trabajo" data-patty="estratega-fotos-resultado">
      <Tarjeta titulo="Sus fotos" accion={boton} pie={`Analizadas ${cuandoDicho(guardadas.fecha, new Date(), zona)} · Guardado en este navegador${cuales && `.${cuales}`}`}>
        {avisos}
        {guardadas.demo && (
          <Nota tono="azul" Icono={IconoInfo}>
            Demostración: las notas son de ejemplo, sin IA de verdad.
          </Nota>
        )}
        <div className="u-redes-galeria">
          <span className="u-redes-galeria-nota">
            <strong className="u-redes-total-cifra">{resumen.promedio}</strong>
            <span className="u-suave">de 100, la galería</span>
          </span>
          <Medidor pct={resumen.promedio} etiqueta="Calidad de la galería" tono={resumen.promedio >= 75 ? undefined : resumen.promedio >= 50 ? "ambar" : "rojo"} />
          {guardadas.comentario && <p className="u-redes-ancho">{guardadas.comentario}</p>}
        </div>
      </Tarjeta>
      <Rejilla columnas="2">
        <Portadas casaId={casa.id} resumen={resumen} />
        <PorHacer casaId={casa.id} resumen={resumen} />
      </Rejilla>
      <Tarjeta titulo="Orden del carrusel" pie="Abre con la portada, sigue con lo social y la cocina, luego lo privado y cierra con el afuera.">
        <ol className="u-redes-tira" data-patty="estratega-fotos-carrusel">
          {resumen.carrusel.map((f, i) => (
            <li key={f.id} className="u-redes-tira-foto">
              <Miniatura src={f.url} ancho={320} alt="" className="u-redes-tira-imagen" loading="lazy" />
              <span className="u-redes-tira-nombre">
                {i + 1}. {f.espacio === "otro" ? f.nombre : NOMBRE_ESPACIO[f.espacio]}
              </span>
            </li>
          ))}
        </ol>
      </Tarjeta>
      <Tarjeta titulo="Foto por foto" numero={resumen.fotos.length} apoyo="De la mejor a la que más ayuda necesita">
        <ul className="u-redes-fotos">
          {resumen.fotos.map((f) => (
            <UnaFoto key={f.id} foto={f} />
          ))}
        </ul>
      </Tarjeta>
    </div>
  );
}

/** «Foto 3 · Cocina»; si no se sabe qué espacio es, solo «Foto 3». */
const conEspacio = (f: FotoAnalizada) => (f.espacio === "otro" ? f.nombre : `${f.nombre} · ${NOMBRE_ESPACIO[f.espacio]}`);

function Portadas({ casaId, resumen }: { casaId: string; resumen: ResumenFotos }) {
  const portadas = [
    { pieza: "post", nombre: "Para el post", medida: "4:5", foto: resumen.portadaFeed },
    { pieza: "historia", nombre: "Para historias y reels", medida: "9:16", foto: resumen.portadaHistoria },
  ] as const;
  return (
    <Tarjeta titulo="Con cuál abrir">
      <div className="u-redes-portadas" data-patty="estratega-fotos-portadas">
        {portadas.map((p) => (
          <figure key={p.pieza} className="u-redes-portada">
            <figcaption className="u-redes-portada-nombre">
              <span className="u-redes-subtitulo">
                {p.nombre} <span className="u-suave u-chico">{p.medida}</span>
              </span>
            </figcaption>
            {p.foto ? (
              <>
                <Miniatura src={p.foto.url} ancho={640} alt={p.foto.muestra || conEspacio(p.foto)} className="u-redes-portada-foto" data-formato={p.pieza} loading="lazy" />
                <span className="u-suave u-chico">
                  {conEspacio(p.foto)}
                </span>
                <BotonEnlace href={conFoto(casaId, p.pieza, p.foto.url)} chico etiqueta={`${HACER_PIEZA[p.pieza]} con esta foto`}>
                  {HACER_PIEZA[p.pieza]}
                </BotonEnlace>
              </>
            ) : (
              <p className="u-suave">Ninguna llega a portada: repite las más importantes con buena luz.</p>
            )}
          </figure>
        ))}
      </div>
    </Tarjeta>
  );
}

function PorHacer({ casaId, resumen }: { casaId: string; resumen: ResumenFotos }) {
  return (
    <Columna>
      <Tarjeta titulo="Para mejorar con IA" numero={resumen.aMejorar.length || null} sinRelleno={resumen.aMejorar.length > 0} pie={resumen.aMejorar.length > 0 ? "Solo arregla luz, color y nitidez: la original queda guardada y tú decides cuál publicar." : undefined}>
        {resumen.aMejorar.length === 0 ? (
          <p className="u-suave">Ninguna lo necesita.</p>
        ) : (
          <ul className="u-lista">
            {resumen.aMejorar.map((f) => (
              <li key={f.id} className="u-lista-item u-redes-mejorar">
                <Miniatura src={f.url} ancho={160} className="u-miniatura" loading="lazy" />
                <span className="u-fila-texto">
                  <span className="u-fila-titulo">
                    {conEspacio(f)}
                  </span>
                  <span className="u-redes-nota">{f.consejo || "Le falta luz o nitidez."}</span>
                </span>
                <BotonEnlace href={conFoto(casaId, "post", f.original)} chico etiqueta={`Mejorarla: ${f.nombre.toLowerCase()}`} dataPatty="estratega-fotos-mejorar">
                  Mejorarla
                </BotonEnlace>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>
      <Tarjeta titulo="Espacios que faltan" numero={resumen.faltan.length || null}>
        {resumen.faltan.length ? (
          <>
            <span className="u-redes-fichas">
              {resumen.faltan.map((x) => (
                <Chip key={x} tono="ambar">
                  {x}
                </Chip>
              ))}
            </span>
            <p className="u-suave">El comprador los busca: tómalos en la próxima visita a la casa.</p>
          </>
        ) : (
          <p className="u-suave">Tiene fotos de todos los espacios clave.</p>
        )}
      </Tarjeta>
    </Columna>
  );
}

const tonoPuntaje = (p: number): Tono => (p >= 75 ? "verde" : p >= 50 ? "ambar" : "rojo");
const NOTAS = [
  ["luz", "Luz"],
  ["encuadre", "Encuadre"],
  ["orden", "Orden"],
  ["nitidez", "Nitidez"],
] as const;

function UnaFoto({ foto: f }: { foto: FotoAnalizada }) {
  return (
    <li className="u-redes-foto">
      <Miniatura src={f.url} ancho={480} alt={f.muestra} className="u-redes-foto-imagen" loading="lazy" />
      <div className="u-redes-renglones">
        <span className="u-redes-foto-cabeza">
          <strong>{conEspacio(f)}</strong>
          <Chip tono={tonoPuntaje(f.puntaje)}>{f.puntaje} de 100</Chip>
        </span>
        <dl className="u-redes-notas">
          {NOTAS.map(([clave, nombre]) => (
            <div key={clave} className="u-redes-notas-una">
              <dt className="u-suave">{nombre}</dt>
              <dd className="u-num">{f.notas[clave]}/5</dd>
            </div>
          ))}
        </dl>
        {f.consejo && <p className="u-suave">{f.consejo}</p>}
      </div>
    </li>
  );
}
