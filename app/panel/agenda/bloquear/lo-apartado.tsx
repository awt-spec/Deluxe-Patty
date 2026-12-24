import { etiquetaHorario } from "@/lib/agenda/formato";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import type { VisitaEnPie } from "@/lib/panel/horario-datos";
import { juntarApartado, visitasEncima, type GrupoApartado, type RatoApartado } from "@/lib/panel/horario-reglas";
import { BotonEnviar } from "../../boton-enviar";
import { Formulario } from "../../ui/formulario";
import { Enlace } from "../../ui/piezas";
import { quitarBloqueoAgenda, restaurarBloqueo } from "../acciones";

// Todo lo apartado en una sola lista: lo que se repite sale en un renglón y se quita de una vez. Las visitas que quedan encima no se
// cancelan solas, así que salen ahí mismo con su «Moverla».

const A_LA_VISTA = 8;

export function LoApartado({ apartado, visitas, zona }: { apartado: RatoApartado[]; visitas: VisitaEnPie[]; zona: string }) {
  const grupos = juntarApartado(apartado, zona);
  const lista = (los: GrupoApartado[]) => (
    <ul className="u-horario-apartados">
      {los.map((g) => (
        <li key={g.ids[0]} className="u-horario-apartado">
          <Formulario accion={quitarBloqueoAgenda} alDeshacer={restaurarBloqueo} className="u-horario-apartado-fila">
            <input type="hidden" name="ids" value={g.ids.join(",")} />
            <p className="u-horario-apartado-texto">
              <strong>{g.cuando}</strong>
              <span className="u-suave">{[sinPartirHora(g.horas), g.motivo].filter(Boolean).join(" · ")}</span>
            </p>
            <BotonEnviar texto="Quitar" pendiente="Quitando…" tipo="liso" chico ariaLabel={`Quitar ${g.cuando}, ${g.horas}`} />
          </Formulario>
          {visitasEncima(g.ratos, visitas).map((v) => (
            <p key={v.id} className="u-horario-choque">
              Sigue en pie la visita con {v.quien}, {sinPartirHora(etiquetaHorario(new Date(v.inicio), zona))} <Enlace href={`/panel/agenda/visita/${v.id}/mover`}>Moverla</Enlace>
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
  const demas = grupos.length - A_LA_VISTA;
  return (
    <>
      {lista(grupos.slice(0, A_LA_VISTA))}
      {demas > 0 && (
        <details>
          <summary className="u-horario-demas">{demas === 1 ? "Ver el otro" : `Ver los otros ${demas}`}</summary>
          {lista(grupos.slice(A_LA_VISTA))}
        </details>
      )}
    </>
  );
}
