"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { precio } from "@/lib/formato";
import type { DuenosRecientes, RevisionCasas } from "@/lib/panel/herramientas-datos";
import { porQueFallo } from "./patty-falla";
import { duenosPatty, revisarCasasPatty } from "./patty-herramientas-acciones";
import { MarcoTarjeta, SinCasas } from "./patty-tarjeta";
import { BotonEnlace, Nota } from "./ui/piezas";

// Las herramientas que no necesitan elegir una casa: «Revisar mis casas» (qué le falta a cada una, lo decide el código) y
// «Dueños directos» (los últimos que encontró la búsqueda, y buscar más).

type Props = {
  alTerminar: (f: { texto: string }) => void;
  noEraEso?: { nombre: string; alTocar: () => void };
};

/** Pide los datos al abrir la tarjeta; si falla, dice por qué y se puede repetir. */
function usePedido<T extends { ok: true }>(pedir: () => Promise<T | { ok: false; motivo: string }>, sinRed: string) {
  const [datos, setDatos] = useState<T | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    let vivo = true;
    pedir().then(
      (r) => {
        if (!vivo) return;
        if (r.ok) setDatos(r);
        else setAviso(r.motivo);
      },
      (e: unknown) => vivo && setAviso(porQueFallo(e, sinRed)),
    );
    return () => {
      vivo = false;
    };
  }, [pedir, sinRed, vuelta]);
  const otraVez = () => {
    setAviso(null);
    setVuelta((v) => v + 1);
  };
  return { datos, aviso, otraVez };
}

function Falla({ texto, alRepetir }: { texto: string; alRepetir: () => void }) {
  return (
    <Nota tono="rojo" rol="alert">
      {texto}{" "}
      <button type="button" className="u-enlace" onClick={alRepetir}>
        Intentar de nuevo
      </button>
    </Nota>
  );
}

const cuantas = (n: number) => `${n} ${n === 1 ? "casa" : "casas"}`;

export function TarjetaRevisar({ alTerminar, noEraEso }: Props) {
  const { datos, aviso, otraVez } = usePedido<RevisionCasas>(revisarCasasPatty, "No pude revisar tus casas. Revisa la conexión.");
  const faltan = datos?.pendientes.length ?? 0;

  function cerrar() {
    if (!datos) return alTerminar({ texto: "Listo. Cuando quieras, te reviso las casas otra vez." });
    const pausadas = datos.pausadas ? ` (y tienes ${datos.pausadas} ${datos.pausadas === 1 ? "pausada" : "pausadas"})` : "";
    if (faltan === 0)
      return alTerminar({ texto: datos.completas ? `Revisé tus casas: todas están completas${pausadas}.` : `No tienes casas activas para revisar${pausadas}.` });
    alTerminar({
      texto: `Revisé tus casas: ${faltan} ${faltan === 1 ? "tiene" : "tienen"} algo pendiente y ${datos.completas} ${datos.completas === 1 ? "está completa" : "están completas"}. Lo más común: ${masComun(datos.pendientes)}.`,
    });
  }

  const alDia = datos ? [datos.completas ? `${cuantas(datos.completas)} al día` : null, datos.pausadas ? `${datos.pausadas} ${datos.pausadas === 1 ? "pausada" : "pausadas"}` : null].filter(Boolean).join(" · ") : "";
  return (
    <MarcoTarjeta titulo="Revisar mis casas" detalle={faltan ? `${faltan} con algo pendiente` : datos?.completas ? "Todo al día" : null} alCerrar={cerrar} noEraEso={noEraEso}>
      {!datos && !aviso && <p className="u-suave">Revisando tus casas…</p>}
      {datos && faltan === 0 && (datos.completas ? <p className="u-patty-pregunta">Todas tus casas activas tienen fotos, precio, zona y descripción.</p> : <SinCasas />)}
      {datos && faltan > 0 && (
        <ul className="u-patty-revisar">
          {datos.pendientes.map(({ casa, problemas }) => (
            <li key={casa.id} className="u-patty-revisar-una">
              <Link href={`/panel/propiedades/${casa.id}`} className="u-patty-revisar-casa">
                <strong className="u-patty-revisar-titulo">{casa.titulo}</strong>
                <span className="u-patty-revisar-codigo">{casa.codigo}</span>
              </Link>
              <span className="u-patty-revisar-falta">
                {problemas.map((p) => (
                  <span key={p} className="u-chip" data-tono={p === "Sin fotos" || p === "Sin precio" ? "rojo" : "ambar"}>
                    {p}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {alDia && <p className="u-suave">{alDia}.</p>}
      {aviso && <Falla texto={aviso} alRepetir={otraVez} />}
    </MarcoTarjeta>
  );
}

function masComun(pendientes: { problemas: string[] }[]): string {
  const cuenta = new Map<string, number>();
  for (const { problemas } of pendientes)
    for (const p of problemas) {
      const cual = p.replace(/^Solo \d+ fotos? .*/, "Pocas fotos");
      cuenta.set(cual, (cuenta.get(cual) ?? 0) + 1);
    }
  return [...cuenta.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([p, n]) => `${p.charAt(0).toLowerCase()}${p.slice(1)} (${n})`)
    .join(" y ");
}

export function TarjetaDuenos({ alTerminar, noEraEso }: Props) {
  const { datos, aviso, otraVez } = usePedido<DuenosRecientes>(duenosPatty, "No pude leer los dueños. Revisa la conexión.");
  const cerrar = () =>
    alTerminar({
      texto: `${datos ? (datos.sinEscribir ? `Tienes ${datos.sinEscribir} ${datos.sinEscribir === 1 ? "dueño directo" : "dueños directos"} sin escribirles.` : "No hay dueños directos esperando.") : "Listo."}\n\n[Ver Dueños directos](/panel/duenos)`,
    });

  return (
    <MarcoTarjeta
      titulo="Dueños directos"
      detalle={datos ? (datos.ultimaSemana ? `${datos.ultimaSemana} ${datos.ultimaSemana === 1 ? "nuevo" : "nuevos"} esta semana` : "Ninguno nuevo esta semana") : null}
      alCerrar={cerrar}
      noEraEso={noEraEso}
    >
      {!datos && !aviso && <p className="u-suave">Buscando los dueños que encontré…</p>}
      {datos && datos.recientes.length === 0 && <p className="u-patty-pregunta">No hay dueños nuevos esperando. Puedo buscar más en Encuentra24.</p>}
      {datos && datos.recientes.length > 0 && (
        <>
          <p className="u-patty-pregunta">
            {datos.sinEscribir === 1 ? "1 espera" : `${datos.sinEscribir} esperan`} que les escribas.{datos.sinEscribir > datos.recientes.length ? " Los últimos:" : ""}
          </p>
          <ul className="u-patty-casas">
            {datos.recientes.map((d) => (
              <li key={d.id} className="u-patty-casas-una">
                <span className="u-fila">
                  {d.foto ? (
                    // eslint-disable-next-line @next/next/no-img-element -- foto del anuncio en Encuentra24: no pasa por el optimizador ni por el servidor
                    <img className="u-miniatura" src={d.foto} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="u-miniatura" aria-hidden />
                  )}
                  <span className="u-fila-texto">
                    <span className="u-fila-titulo">{d.titulo ?? "Propiedad"}</span>
                    <span className="u-fila-detalle">{[d.zona, d.precio ? precio(d.precio, d.moneda ?? "USD") : null].filter(Boolean).join(" · ") || "Sin zona ni precio"}</span>
                  </span>
                  {d.url && (
                    <a href={d.url} target="_blank" rel="noreferrer" className="u-enlace" aria-label={`Ver en Encuentra24: ${d.titulo ?? "la casa"}`}>
                      Ver
                    </a>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {datos && (
        <>
          <div className="u-patty-tarjeta-botones">
            <BotonEnlace href="/panel/duenos?buscar=1" tipo="primario">
              Buscar dueños ahora
            </BotonEnlace>
            <BotonEnlace href="/panel/duenos">{datos.recientes.length ? "Escribirles y ver todos" : "Ver Dueños directos"}</BotonEnlace>
          </div>
          <p className="u-suave">La búsqueda corre en tu Chrome con la extensión, a ritmo de persona.</p>
        </>
      )}
      {aviso && <Falla texto={aviso} alRepetir={otraVez} />}
    </MarcoTarjeta>
  );
}
