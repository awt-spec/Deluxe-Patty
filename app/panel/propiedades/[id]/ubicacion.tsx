"use client";

import { ZONAS_CONOCIDAS } from "@/lib/agenda/zonas";
import { BotonEnviar } from "../../boton-enviar";
import { confirmarZona } from "../../cerebro/acciones";
import { IconoAlerta } from "../../iconos";
import { CampoElegir } from "../../ui/elegir";
import { Formulario } from "../../ui/formulario";
import { CajaIcono, Tarjeta } from "../../ui/piezas";
import { useFicha } from "./contexto";

const ZONAS = ZONAS_CONOCIDAS.map((z) => ({ valor: z, nombre: z }));

/** El sitio dejó dudas de dónde queda la casa: se contesta con un toque, o se elige de la lista. */
export function DondeQueda() {
  const { f } = useFicha();
  const { porUbicar } = f;
  if (!porUbicar) return null;
  const opciones = porUbicar.opciones.length ? porUbicar.opciones : porUbicar.zona ? [porUbicar.zona] : [];
  return (
    <Tarjeta id="ubicacion" titulo="¿Dónde queda esta casa?" dataPatty="pregunta-ubicacion">
      <div className="u-casa-ubicar">
        <CajaIcono Icono={IconoAlerta} tono="ambar" />
        <div className="u-casa-ubicar-texto">
          <p>
            Tu sitio dice «{porUbicar.sitio}» y no me queda claro. Con la zona correcta, {f.asistente} calcula bien cuánto se tarda en llegar a las visitas.
          </p>
          {opciones.length > 0 && (
            <Formulario accion={confirmarZona} className="u-casa-botones" etiqueta="Zonas probables">
              <input type="hidden" name="casa" value={f.id} />
              {opciones.map((o) => (
                <BotonEnviar key={o} name="zona" value={o} texto={o} pendiente="Guardando…" tipo="suave" ariaLabel={`Queda en ${o}`} />
              ))}
            </Formulario>
          )}
          <Formulario accion={confirmarZona} className="u-casa-otra-zona" etiqueta="Elegir otra zona">
            <input type="hidden" name="casa" value={f.id} />
            <CampoElegir nombre="zona" etiqueta={opciones.length ? "Otra zona" : "Zona"} marcador="Escribe la zona" sinResultados="No hay ninguna zona con ese nombre." opciones={ZONAS} />
            <BotonEnviar texto="Guardar la zona" pendiente="Guardando…" tipo={opciones.length ? "normal" : "primario"} />
          </Formulario>
        </div>
      </div>
    </Tarjeta>
  );
}
