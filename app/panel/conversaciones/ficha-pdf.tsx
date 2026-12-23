"use client";

import type { CasaParaMandar } from "@/lib/crm/propuestas";
import { bien, mal, type Resultado } from "@/lib/panel/resultado";
import { BotonEnviar } from "../boton-enviar";
import { fichaDeCasaPatty } from "../patty-herramientas-acciones";
import { Dialogo } from "../ui/dialogo";
import { CampoElegir } from "../ui/elegir";
import { Formulario } from "../ui/formulario";
import { bajarArchivo } from "./adjuntos";
import { opcionesDeCasas } from "./mandar-casa";

/** «Ficha en PDF»: se elige la casa, se arma y queda en la bandeja. La manda ella, con el texto que quiera ponerle. */
export function FichaEnPdf({ abierto, alCerrar, casas, casa, alTener }: { abierto: boolean; alCerrar: () => void; casas: CasaParaMandar[] | null; /** La que ya viene elegida: la de la conversación. */ casa?: string | null; alTener: (ficha: File) => void }) {
  const armar = async (f: FormData): Promise<Resultado> => {
    const cual = String(f.get("casa") ?? "");
    if (!cual) return mal("Elige de qué casa.", "casa");
    const r = await fichaDeCasaPatty(cual);
    if (!r.ok) return mal(r.motivo);
    const ficha = await bajarArchivo(r.url, r.nombre);
    if (!ficha) return mal("La ficha quedó lista, pero no se pudo traer. Vuelve a intentarlo.");
    alTener(ficha);
    return bien();
  };
  const opciones = opcionesDeCasas(casas ?? []);
  return (
    <Dialogo abierto={abierto} alCerrar={alCerrar} titulo="Ficha en PDF">
      <Formulario accion={armar} alListo={alCerrar} className="u-chat-forma">
        <CampoElegir
          nombre="casa"
          etiqueta="¿De qué casa?"
          opciones={opciones}
          valor={opciones.some((o) => o.valor === casa) ? (casa ?? "") : ""}
          marcador="Busca por nombre, zona o código"
          sinResultados={casas === null ? "No se pudieron leer tus casas. Cierra y vuelve a intentarlo." : "No tienes una casa activa así."}
          ayuda="Tarda unos segundos. Queda abajo, lista para que la mandes."
        />
        <div className="u-dialogo-botones">
          <button type="button" className="u-boton" onClick={alCerrar}>
            Cancelar
          </button>
          <BotonEnviar tipo="primario" texto="Armar la ficha" pendiente="Armando la ficha…" />
        </div>
      </Formulario>
    </Dialogo>
  );
}
