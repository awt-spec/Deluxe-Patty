"use client";

import { EnlaceWhatsApp } from "../../conversaciones/enlace-whatsapp";
import { IconoChats, IconoDocumento, IconoTelefono } from "../../iconos";
import { BotonEnlace, Enlace, Tarjeta } from "../../ui/piezas";
import { useFicha } from "./contexto";

/** De quién es la casa, si llegó por Dueños directos, y el informe para contarle cómo va. */
export function Dueno() {
  const { f, abrir } = useFicha();
  const { dueno } = f;
  return (
    <Tarjeta id="dueno" titulo="Dueño" accion={dueno && <Enlace href={dueno.href}>Ver su tarjeta</Enlace>}>
      <div className="u-casa-dueno">
        {dueno ? (
          <>
            <p className="u-casa-persona-nombre">{dueno.nombre ?? "Sin nombre anotado"}</p>
            {dueno.bonito && <p className="u-num">{dueno.bonito}</p>}
            {dueno.notas && <p className="u-casa-dijo">{dueno.notas}</p>}
            {dueno.telefono && (
              <div className="u-casa-botones">
                <BotonEnlace href={`tel:${dueno.telefono}`} chico Icono={IconoTelefono} etiqueta="Llamar al dueño">
                  Llamar
                </BotonEnlace>
                <EnlaceWhatsApp telefono={dueno.telefono} texto="" className="u-boton u-casa-chico" title="Se abre tu WhatsApp">
                  <IconoChats tamano={18} />
                  WhatsApp
                </EnlaceWhatsApp>
              </div>
            )}
          </>
        ) : (
          <p className="u-suave">Esta casa no llegó por Dueños directos, así que no hay un dueño anotado.</p>
        )}
        {/* En el teléfono, el de una cerrada ya está en la barra de abajo. */}
        <div className={f.anotada ? "u-casa-informe u-solo-pc" : "u-casa-informe"}>
          <p className="u-suave">{f.cerrada ? "Cuéntale cómo le fue a la casa, sin nombres ni teléfonos de los compradores." : "Cuéntale cómo va: visitas, qué dijeron y qué sigue, sin nombres ni teléfonos de los compradores."}</p>
          <button type="button" className="u-boton" data-tipo="suave" onClick={() => abrir("informe")}>
            <IconoDocumento tamano={18} />
            Informe para el dueño
          </button>
        </div>
      </div>
    </Tarjeta>
  );
}
