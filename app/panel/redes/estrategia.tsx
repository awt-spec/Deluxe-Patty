"use client";

import { useEffect, useState } from "react";
import { cuandoDicho } from "@/lib/panel/ajustes-estado";
import { diaEn } from "@/lib/formato";
import { almacenLocal, leerAlmacen } from "@/lib/panel/almacen";
import { calendarioConFechas, diaCorto, queToca, type DiaCalendario } from "@/lib/redes/calendario";
import { calendarioDe, seccionesDe } from "@/lib/redes/estratega";
import { claveEstratega, estrategiaGuardada, guardarEnNavegador, type EstrategiaGuardada } from "@/lib/redes/guardado-estratega";
import { hacerFormato, rutaRedes } from "@/lib/redes/rutas";
import { ordenarParaWhatsApp } from "@/lib/whatsapp/formato";
import { IconoAlerta, IconoDocumento, IconoIdea, IconoInfo } from "../iconos";
import { avisar } from "../ui/aviso-flotante";
import { BotonEnlace, Chip, Columna, Medidor, Nota, Plegable, Rejilla, Tarjeta, Vacio, type Tono } from "../ui/piezas";
import { armarEstrategia, pdfEstrategia } from "./acciones";
import { BotonCompartir, BotonCopiar, usePuedeCompartir } from "./copiar-compartir";
import { Documento } from "./documento";
import { IconoVarita } from "./iconos";
import { useEnNavegador } from "./navegador";
import { usePedido } from "./pedido";
import type { CasaElegida } from "./tipos";

// La estrategia de una casa, para trabajarla y no solo leerla: el calendario con fechas, cada publicación con el botón para hacerla y
// para marcarla, y al lado qué decir, a quién y cuánto pagar. Queda en este navegador; el PDF es la copia para llevar.

interface Props {
  casa: CasaElegida;
  corredorId: string;
  zona: string;
  asistente: string;
}

export function Estrategia(p: Props) {
  if (!useEnNavegador()) return <span className="u-hueso u-redes-espera" role="status" aria-label="Cargando" />;
  return <EstrategiaDeCasa key={p.casa.id} {...p} />;
}

function EstrategiaDeCasa({ casa, corredorId, zona, asistente }: Props) {
  const clave = claveEstratega(corredorId, casa.id, "estrategia");
  const [plan, setPlan] = useState<EstrategiaGuardada | null>(() => leerAlmacen(almacenLocal(), clave, estrategiaGuardada));
  const [sinGuardar, setSinGuardar] = useState(false);
  const { trabajando, error, aviso, pedir } = usePedido();

  const poner = (nuevo: EstrategiaGuardada) => {
    setPlan(nuevo);
    setSinGuardar(!guardarEnNavegador(almacenLocal(), clave, nuevo));
  };
  const armar = () =>
    pedir(
      () => armarEstrategia(casa.id),
      "armar la estrategia",
      (r) => {
        const antes = plan;
        poner({ fecha: new Date().toISOString(), markdown: r.markdown, demo: r.demo });
        // La de antes traía fechas y publicaciones ya marcadas: se puede volver a ella.
        if (antes) avisar({ texto: "Lista la estrategia nueva.", deshacer: async () => poner(antes) });
      },
    );
  const boton = (
    <button type="button" className="u-boton" data-tipo={plan ? "liso" : "primario"} onClick={armar} disabled={trabajando} aria-busy={trabajando} data-patty="estratega-armar">
      <IconoVarita tamano={18} />
      {trabajando ? "Armando la estrategia…" : plan ? "Volver a armarla" : "Armar la estrategia"}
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

  if (!plan) {
    return (
      <Tarjeta titulo="Su estrategia">
        {avisos}
        <Vacio Icono={IconoIdea} titulo="Un plan de dos semanas para esta casa" accion={boton}>
          Qué decir de ella y a quién, qué publicar cada día, cuánto pagar y qué medir. {asistente} usa solo la ficha; lo que falte te lo marca para confirmar.
        </Vacio>
      </Tarjeta>
    );
  }

  const secciones = seccionesDe(plan.markdown);
  const parte = (titulo: string) => secciones.find((s) => s.titulo === titulo)?.cuerpo ?? null;
  const calendario = calendarioDe(plan.markdown);
  const porConfirmar = parte("Por confirmar antes de usarlo");
  const mensaje = ["Posicionamiento", "Comprador ideal", "Lo que vende esta casa"].flatMap((t) => (parte(t) ? [{ titulo: t, cuerpo: parte(t)! }] : []));
  // Lo demás, con su título: así un plan viejo guardado, con otras partes, se sigue leyendo entero.
  const demas = secciones.filter((s) => s.titulo && !["Por confirmar antes de usarlo", ...mensaje.map((m) => m.titulo), ...(calendario.length ? ["Calendario de 2 semanas", "Siguientes pasos"] : [])].includes(s.titulo));
  const siguientes = calendario.length ? parte("Siguientes pasos") : null;

  return (
    <div className="u-redes-trabajo" data-patty="estratega-estrategia-resultado">
      <Tarjeta titulo="Su estrategia" apoyo={`Armada ${cuandoDicho(plan.fecha, new Date(), zona)} · Guardada en este navegador: el PDF es tu copia para llevar`}>
        {avisos}
        {sinGuardar && (
          <Nota tono="ambar" Icono={IconoAlerta} rol="status">
            Este navegador no dejó guardarla: haz el PDF antes de salir para no perderla.
          </Nota>
        )}
        {plan.demo && (
          <Nota tono="azul" Icono={IconoInfo}>
            Demostración: este plan lo arma el código con los datos de la casa, sin IA de verdad.
          </Nota>
        )}
        <Llevar key={plan.fecha} casa={casa} markdown={plan.markdown}>
          {boton}
        </Llevar>
      </Tarjeta>
      <Rejilla columnas="ancha">
        <Columna>
          {calendario.length > 0 && (
            <Calendario
              dias={calendarioConFechas(calendario, plan.inicio ?? diaEn(zona, 0, new Date(plan.fecha)), diaEn(zona), plan.hechos)}
              inicio={plan.inicio ?? diaEn(zona, 0, new Date(plan.fecha))}
              casaId={casa.id}
              empezarEl={(inicio) => poner({ ...plan, inicio })}
              marcar={(lugar, hecho) => poner({ ...plan, hechos: hecho ? [...(plan.hechos ?? []), lugar] : (plan.hechos ?? []).filter((x) => x !== lugar) })}
            />
          )}
          {siguientes && (
            <Tarjeta titulo="Siguientes pasos">
              <Documento texto={siguientes} />
            </Tarjeta>
          )}
          {!calendario.length && demas.map((s) => <Seccion key={s.titulo} {...s} abierta />)}
        </Columna>
        <Columna>
          {porConfirmar && (
            <Tarjeta titulo="Por confirmar antes de usarlo" numero={porConfirmar.match(/^\s*[-*] /gm)?.length} tonoNumero="ambar">
              <Documento texto={porConfirmar} />
            </Tarjeta>
          )}
          {mensaje.length > 0 && (
            <Tarjeta titulo="Qué decir y a quién">
              {mensaje.map((m) => (
                <div key={m.titulo} className="u-redes-renglones">
                  <h3 className="u-redes-subtitulo">{m.titulo}</h3>
                  <Documento texto={m.cuerpo} />
                </div>
              ))}
            </Tarjeta>
          )}
          {calendario.length > 0 &&
            demas.map((s) => (
              <Seccion key={s.titulo} {...s}>
                {s.titulo === "Plan pagado" && (
                  <span>
                    <BotonEnlace href={rutaRedes("pautas", casa.id)} chico>
                      Abrir su pauta
                    </BotonEnlace>
                  </span>
                )}
              </Seccion>
            ))}
        </Columna>
      </Rejilla>
    </div>
  );
}

const Seccion = ({ titulo, cuerpo, abierta = false, children }: { titulo: string; cuerpo: string; abierta?: boolean; children?: React.ReactNode }) => (
  <Plegable titulo={titulo} abierto={abierta}>
    <Documento texto={cuerpo} />
    {children}
  </Plegable>
);

/** PDF, copiar y compartir. */
function Llevar({ casa, markdown, children }: { casa: CasaElegida; markdown: string; children: React.ReactNode }) {
  const [pdf, setPdf] = useState<{ archivo: File; url: string } | null>(null);
  const pdfPedido = usePedido();
  const puede = usePuedeCompartir("application/pdf");
  useEffect(() => () => (pdf ? URL.revokeObjectURL(pdf.url) : undefined), [pdf]);

  const hacer = () =>
    pdfPedido.pedir(
      async () => {
        const r = await pdfEstrategia(casa.id, markdown);
        return r.ok ? { ...r, demo: false, aviso: null } : r;
      },
      "hacer el PDF",
      (r) => {
        const archivo = new File([Uint8Array.from(atob(r.datos), (c) => c.charCodeAt(0))], r.nombre, { type: "application/pdf" });
        setPdf({ archivo, url: URL.createObjectURL(archivo) });
      },
    );

  return (
    <>
      <div className="u-campos-pie">
        <button type="button" className="u-boton" data-tipo="primario" onClick={hacer} disabled={pdfPedido.trabajando} aria-busy={pdfPedido.trabajando} data-patty="estratega-pdf">
          <IconoDocumento tamano={18} />
          {pdfPedido.trabajando ? "Armando el PDF…" : "Hacer PDF"}
        </button>
        <BotonCopiar texto={ordenarParaWhatsApp(markdown)}>Copiarla</BotonCopiar>
        {children}
      </div>
      {pdfPedido.error && (
        <Nota tono="rojo" Icono={IconoAlerta} rol="alert">
          {pdfPedido.error}
        </Nota>
      )}
      {pdf && (
        <Nota tono="verde" Icono={IconoDocumento} rol="status">
          <span className="u-redes-renglones">
            <strong>El PDF está listo.</strong>
            <span className="u-campos-pie">
              <a href={pdf.url} target="_blank" rel="noreferrer" className="u-boton" data-tamano="chico">
                Abrirlo
              </a>
              <a href={pdf.url} download={pdf.archivo.name} className="u-boton" data-tamano="chico">
                Descargarlo
              </a>
              {puede && <BotonCompartir que={pdf.archivo} chico alternativa="Usa «Descargarlo»." etiqueta="Compartir el PDF" />}
            </span>
          </span>
        </Nota>
      )}
    </>
  );
}

const FORMATO: Record<DiaCalendario["formato"], { nombre: string; tono: Tono }> = {
  reel: { nombre: "Reel", tono: "ambar" },
  carrusel: { nombre: "Carrusel", tono: "azul" },
  post: { nombre: "Post", tono: "verde" },
  historia: { nombre: "Historia", tono: "morado" },
};

function Calendario({
  dias,
  inicio,
  casaId,
  empezarEl,
  marcar,
}: {
  dias: DiaCalendario[];
  inicio: string;
  casaId: string;
  empezarEl: (fecha: string) => void;
  marcar: (lugar: number, hecho: boolean) => void;
}) {
  const hechas = dias.filter((d) => d.hecho).length;
  const toca = queToca(dias);
  const cuando = (d: DiaCalendario) => (d.faltan === 0 ? "Hoy" : d.faltan === 1 ? "Mañana" : diaCorto(d.fecha));
  return (
    <Tarjeta
      titulo="Calendario de 2 semanas"
      accion={
        <label className="u-redes-inicio">
          <span className="u-suave u-chico">Empieza el</span>
          <input className="u-entrada" type="date" value={inicio} onChange={(e) => e.target.value && empezarEl(e.target.value)} />
        </label>
      }
    >
      <div className="u-redes-avance">
        <Medidor pct={dias.length ? (hechas / dias.length) * 100 : 0} etiqueta="Publicaciones hechas" />
        <span className="u-suave u-chico">
          {hechas === dias.length ? "Todo publicado." : `${hechas} de ${dias.length} publicadas.`} {toca && `Sigue: ${toca.tema} (${cuando(toca).toLowerCase()}).`}
        </span>
      </div>
      <ol className="u-redes-dias">
        {dias.map((d) => {
          const hacer = hacerFormato(casaId, d.formato);
          return (
            <li key={d.lugar} className="u-redes-dia" data-toca={d === toca ? "si" : undefined} data-hecho={d.hecho ? "si" : undefined}>
              <label className="u-redes-dia-marca">
                <input type="checkbox" className="u-casilla-marca" checked={d.hecho} onChange={(e) => marcar(d.lugar, e.target.checked)} />
                <span className="u-oculto">Ya publiqué: {d.tema}</span>
              </label>
              <span className="u-redes-dia-cuando">
                {cuando(d)}
                {!d.hecho && d.faltan < 0 && <span className="u-redes-dia-atras">Pendiente</span>}
              </span>
              <span className="u-redes-dia-formato">
                <Chip tono={FORMATO[d.formato].tono}>{FORMATO[d.formato].nombre}</Chip>
              </span>
              <span className="u-redes-dia-dicho">
                <span className="u-redes-dia-tema">{d.tema}</span>
                {d.gancho && <span className="u-suave u-chico">«{d.gancho.replace(/^[«"]|[»"]$/g, "")}»</span>}
              </span>
              {!d.hecho && (
                <BotonEnlace href={hacer.href} chico etiqueta={`${hacer.texto}: ${d.tema}`} className="u-redes-dia-hacer">
                  {hacer.texto}
                </BotonEnlace>
              )}
            </li>
          );
        })}
      </ol>
    </Tarjeta>
  );
}
