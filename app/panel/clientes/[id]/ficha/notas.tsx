import { deshacerCambio, guardarContacto, guardarNotas } from "../../acciones";
import { FormularioAlPie } from "../../formulario-al-pie";
import { SeccionPlegable } from "../movil";
import { resumenNotas } from "./reglas";
import { BotonEnviar } from "../../../boton-enviar";

/** Notas (#fc-notas) y el nombre del cliente: cada uno se guarda por su lado. */
export function Notas({ id, nombre, notas }: { id: string; nombre: string | null; notas: string | null }) {
  return (
    <SeccionPlegable id="fc-notas" className="tarjeta fc-bloque" resumen={resumenNotas(notas)}>
      <div className="fc-bloque-cabeza">
        <h2 data-patty="cliente-notas">Notas</h2>
      </div>
      <p className={notas ? "fc-notas" : "suave"}>{notas ?? "Sin notas todavía."}</p>
      <details className="fc-editar">
        <summary>{notas ? "Editar" : "Escribir notas"}</summary>
        <FormularioAlPie accion={guardarContacto} alDeshacer={deshacerCambio} className="fc-form">
          <input type="hidden" name="cliente" value={id} />
          <label htmlFor="nombre">Nombre</label>
          <input id="nombre" name="nombre" type="text" defaultValue={nombre ?? ""} />
          <BotonEnviar texto="Guardar el nombre" pendiente="Guardando…" />
        </FormularioAlPie>
        <FormularioAlPie accion={guardarNotas} alDeshacer={deshacerCambio} className="fc-form">
          <input type="hidden" name="cliente" value={id} />
          <label htmlFor="notas">Lo que quieras recordar</label>
          <textarea id="notas" name="notas" maxLength={4000} defaultValue={notas ?? ""} placeholder="Tiene dos hijos, busca colegio cerca, viene de Estados Unidos…" />
          <BotonEnviar texto="Guardar" pendiente="Guardando…" className="primario" />
        </FormularioAlPie>
      </details>
    </SeccionPlegable>
  );
}
