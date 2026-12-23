"use client";

import { ComoTeFue } from "../../agenda/como-te-fue";
import { IconoCheck, IconoIdea, IconoReloj } from "../../iconos";
import { BotonEnlace, CajaIcono } from "../../ui/piezas";
import type { Ficha } from "./armar";
import { useFicha } from "./contexto";

/**
 * Lo próximo que conviene hacer con la casa, con el botón que lo hace. Una sola cosa: la primera de las reglas (lib/crm/casas-reglas.ts).
 * En una cerrada sin nada pendiente no sale: en qué quedó ya lo dicen las cifras y el cierre.
 */
export function QueSigue() {
  const { f } = useFicha();
  const { sigue, casa } = f;
  if (f.cerrada && !sigue) return null;
  return (
    <section className="u-casa-sigue" data-urgente={sigue?.urgente ? "si" : undefined} aria-labelledby="que-sigue">
      <CajaIcono Icono={sigue?.urgente ? IconoReloj : sigue ? IconoIdea : IconoCheck} tono={sigue?.urgente ? "ambar" : "verde"} />
      <div className="u-casa-sigue-texto">
        <h2 id="que-sigue" className="u-casa-sigue-titulo">
          Qué sigue
        </h2>
        <p className="u-casa-sigue-que">{sigue ? sigue.texto : "Nada pendiente con esta casa"}</p>
        {/* Qué va primero lo dice el renglón de arriba: que el de cómo va no diga otra cosa. */}
        {casa.comoVa && <p className="u-suave">{casa.comoVa.texto.replace(/: eso primero$/, "")}</p>}
      </div>
      {sigue?.accion && <Hacerlo sigue={{ ...sigue, accion: sigue.accion }} />}
    </section>
  );
}

function Hacerlo({ sigue: { accion, boton, urgente } }: { sigue: NonNullable<Ficha["sigue"]> & { accion: NonNullable<NonNullable<Ficha["sigue"]>["accion"]> } }) {
  const { f, abrir, irA, mandar, mandando, preparar, tocarEstado, ocupado } = useFicha();
  const tipo = urgente ? "primario" : undefined;
  if (accion.que === "ir")
    return (
      <BotonEnlace href={accion.href} tipo={tipo}>
        {boton}
      </BotonEnlace>
    );
  if (accion.que === "como_te_fue") {
    const visita = f.visitas.find((v) => v.id === accion.visita)?.anotar;
    if (visita)
      return (
        <ComoTeFue visita={visita} tipo={tipo}>
          {boton}
        </ComoTeFue>
      );
  }
  const hacer = () => {
    if (accion.que === "mandar") mandar(f.sirve.find((c) => !c.propuesta)?.id);
    else if (accion.que === "ventana") {
      if (accion.ventana === "anunciar") preparar();
      // De una vez y con Deshacer: aquí ya se ve qué casa es. La pregunta queda para quien llega con un enlace.
      else if (accion.ventana === "reactivar") tocarEstado({ hace: "volver" });
      else abrir(accion.ventana);
    } else irA(accion.que === "parte" ? accion.ancla : "visitas");
  };
  return (
    <button type="button" className="u-boton" data-tipo={tipo} disabled={ocupado || (accion.que === "mandar" && mandando !== null)} onClick={hacer}>
      {accion.que === "mandar" && mandando ? "Abriendo…" : boton}
    </button>
  );
}
