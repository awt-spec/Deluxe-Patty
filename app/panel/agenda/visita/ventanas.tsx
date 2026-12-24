"use client";

import type { Avisarle } from "@/lib/panel/visita-reglas";
import { BotonEnviar } from "../../boton-enviar";
import { Dialogo } from "../../ui/dialogo";
import { Formulario } from "../../ui/formulario";
import { cambiarLaVisita, deshacerVisita } from "../acciones";
import { MandarloPorFuera, MensajeAlCliente } from "./mensaje";

// Confirmar y cancelar una visita, igual desde su hoja que desde la agenda: antes de escribirle al cliente se ve qué le va a llegar, y que
// eso ya no se deshace.

interface Ventana extends Avisarle {
  id: string;
  abierta: boolean;
  alCerrar: () => void;
}

export function VentanaConfirmar({ id, abierta, alCerrar, mensaje, como, telefono, quien }: Ventana) {
  return (
    <Dialogo abierto={abierta} alCerrar={alCerrar} titulo={`Confirmar la visita de ${quien}`}>
      <Formulario accion={cambiarLaVisita} alDeshacer={deshacerVisita} alListo={alCerrar} className="u-visita-dialogo" etiqueta={`Confirmar la visita de ${quien}`}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="estado" value="confirmada" />
        <MensajeAlCliente titulo={como.puede ? `A ${quien} le llega por WhatsApp:` : `Para decírselo a ${quien}:`} texto={mensaje} />
        {como.puede ? <SinVuelta /> : <MandarloPorFuera como={como} telefono={telefono} texto={mensaje} />}
        <div className="u-dialogo-botones">
          {como.puede && <BotonEnviar texto="Sin avisarle" pendiente="Confirmando…" tipo="normal" name="callada" value="si" />}
          {como.puede ? <BotonEnviar texto="Confirmar y avisarle" pendiente="Confirmando…" tipo="primario" name="avisar" value="si" /> : <BotonEnviar texto="Confirmarla" pendiente="Confirmando…" tipo="primario" />}
        </div>
      </Formulario>
    </Dialogo>
  );
}

export function VentanaCancelar({ id, abierta, alCerrar, mensaje, como, telefono, quien }: Ventana) {
  return (
    <Dialogo abierto={abierta} alCerrar={alCerrar} titulo={`¿Cancelar la visita de ${quien}?`}>
      <Formulario accion={cambiarLaVisita} alDeshacer={deshacerVisita} alListo={alCerrar} className="u-visita-dialogo" etiqueta={`Cancelar la visita de ${quien}`}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="estado" value="cancelada" />
        <MensajeAlCliente titulo={como.puede ? `Si le avisas, a ${quien} le llega por WhatsApp:` : `Para decírselo a ${quien}:`} texto={mensaje} />
        {como.puede ? <SinVuelta /> : <MandarloPorFuera como={como} telefono={telefono} texto={mensaje} />}
        <div className="u-dialogo-botones">
          {como.puede && <BotonEnviar texto="Cancelar sin avisarle" pendiente="Cancelando…" tipo="normal" name="callada" value="si" />}
          {como.puede ? <BotonEnviar texto="Cancelar y avisarle" pendiente="Cancelando…" tipo="peligro" name="avisar" value="si" /> : <BotonEnviar texto="Sí, cancelarla" pendiente="Cancelando…" tipo="peligro" />}
        </div>
      </Formulario>
    </Dialogo>
  );
}

const SinVuelta = () => <p className="u-suave">Si le avisas, ya no se puede deshacer.</p>;
