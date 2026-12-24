import type { Metadata } from "next";
import { Suspense } from "react";
import { leerTipo, PERIODOS_RESULTADOS } from "@/lib/crm/resultados";
import { leerPeriodo } from "@/lib/panel/periodos";
import { resultadosDe } from "@/lib/panel/resultados-datos";
import { periodoEnPalabras, seCompara, trimestreEnPalabras } from "@/lib/panel/resultados-reglas";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { IconoAgregar, IconoPersonas } from "../iconos";
import { BotonEnlace, Cabecera, Pagina, Rejilla, Tarjeta, Vacio } from "../ui/piezas";
import { DeDondeVienen, HastaDonde, PorQueSePierden, TiempoYEsfuerzo } from "./bloques";
import { Cierres, ComisionesPorMes } from "./cierres";
import { CifrasResultados, Faltantes } from "./cifras";
import { Descargas } from "./descargas";
import { filtroEnDireccion, Filtros } from "./filtros";
import { Listas } from "./listas";
import "./resultados.css";
import { CasasConDuenos, CasasQueSeMueven, Esperando, LoQueHizo } from "./secundarios";
import { LoQuePuedeEntrar, Trimestre } from "./trimestre";

export const metadata: Metadata = { title: "Resultados" };

/**
 * Cómo va el negocio: cuánto se ganó y puede entrar, los cierres uno por uno y qué lo explica. Cada cifra abre a los que cuenta y
 * todas salen de la misma cartera que Inicio y Clientes.
 */
export default async function Resultados({ searchParams }: { searchParams: Promise<{ periodo?: string | string[]; tipo?: string | string[] }> }) {
  const [sp, { supabase, corredor }] = await Promise.all([searchParams, sesionConCorredor()]);
  const periodo = leerPeriodo(sp.periodo, PERIODOS_RESULTADOS);
  const tipo = leerTipo(sp.tipo);
  const { base, listas, anuncios } = await resultadosDe(supabase, corredor, { periodo, tipo, ahora: new Date() });
  const { r, ahora, zona } = base;

  if (!base.clientes.length) {
    return (
      <Pagina>
        <Cabecera titulo="Resultados" />
        <Tarjeta>
          <Vacio
            Icono={IconoPersonas}
            titulo="Todavía no hay nada que contar"
            accion={
              <BotonEnlace href="/panel/clientes/nuevo" tipo="primario" Icono={IconoAgregar}>
                Agregar un cliente
              </BotonEnlace>
            }
          >
            Con tus primeros clientes y cierres, aquí ves cuánto ganaste, qué puede entrar y de dónde vienen los que compran.
          </Vacio>
        </Tarjeta>
      </Pagina>
    );
  }

  const asistente = corredor.nombre_asistente ?? "Patty";
  const pedido = { supabase, corredor, base };
  return (
    <Pagina className="u-resultados">
      <Cabecera
        titulo="Resultados"
        apoyo={
          <>
            {periodoEnPalabras(r.rango, zona, base.primero)}
            {seCompara(base) && <span className="u-solo-pc u-resultados-contra">, contra {r.rango.contra}</span>}
          </>
        }
        acciones={<Descargas periodo={periodo} tipo={tipo} filtro={filtroEnDireccion(periodo, tipo)} cierres={r.cierres.filas.length} />}
      >
        <Filtros periodo={periodo} tipo={tipo} />
      </Cabecera>

      <Faltantes r={r} />
      <div className="u-resultados-arriba">
        <CifrasResultados base={base} />
        <p className="u-resultados-aclara">Ganado son las comisiones que anotaste al cerrar, no lo que ya te pagaron.</p>
      </div>

      <Rejilla columnas="ancha" igual className="u-resultados-hoy">
        <LoQuePuedeEntrar puedeEntrar={r.puedeEntrar} />
        <Trimestre trimestre={r.trimestre} meses={trimestreEnPalabras(ahora, zona)} />
      </Rejilla>
      <ComisionesPorMes base={base} />
      <Cierres base={base} />

      <Rejilla igual className="u-resultados-porque u-resultados-anchos">
        <HastaDonde r={r} sinAnotar={listas.find((l) => l.clave === "sin-anotar")?.total ?? 0} />
        <DeDondeVienen r={r} anuncios={anuncios} />
      </Rejilla>
      <Rejilla columnas="3" igual className="u-resultados-porque">
        <PorQueSePierden perdidos={r.perdidos} />
        <TiempoYEsfuerzo esfuerzo={r.esfuerzo} />
        {/* Otro periodo es otra lectura: sin la clave, quedarían las cifras del anterior mientras llega. */}
        <Suspense key={`${periodo}-${tipo}`} fallback={<Esperando titulo={`Lo que hizo ${asistente}`} />}>
          <LoQueHizo {...pedido} />
        </Suspense>
      </Rejilla>
      <Rejilla igual className="u-resultados-porque">
        <Suspense fallback={<Esperando titulo="Tus casas: las que se mueven y las quietas" />}>
          <CasasQueSeMueven {...pedido} />
        </Suspense>
        <Suspense fallback={<Esperando titulo="Casas conseguidas con dueños" />}>
          <CasasConDuenos supabase={supabase} corredor={corredor} />
        </Suspense>
      </Rejilla>
      <Listas listas={listas} />
    </Pagina>
  );
}
