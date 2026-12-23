"use client";

import { useState } from "react";
import { leerCorredoresConocidos } from "@/lib/panel/formularios";
import { BotonEnviar } from "../../boton-enviar";
import { CampoArea } from "../../ui/campos";
import { Formulario } from "../../ui/formulario";
import { TarjetaPlegable } from "../../ui/tarjeta-plegable";
import { agregarCorredores, deshacerConocido } from "./acciones";

/** Agregar conocidos, uno por línea. Las líneas que no se entendieron se quedan en el campo, para corregirlas. */
export function AgregarConocidos({ primeros }: { /** La lista está vacía. */ primeros: boolean }) {
  const [quedan, setQuedan] = useState<string[]>([]);
  const agregar = async (f: FormData) => {
    const r = await agregarCorredores(f);
    if (r.ok) setQuedan(leerCorredoresConocidos(String(f.get("lista") ?? "")).ignoradas);
    return r;
  };
  return (
    <TarjetaPlegable
      titulo="Agregar corredores"
      resumen="Con su nombre, su teléfono o ambos"
      className={["u-duenos-conocidos-agregar", primeros && "u-duenos-conocidos-primeros", quedan.length > 0 && "u-duenos-conocidos-quedan"].filter(Boolean).join(" ")}
    >
      <Formulario accion={agregar} alDeshacer={deshacerConocido} limpiar className="u-campos" etiqueta="Agregar corredores conocidos">
        <CampoArea
          nombre="lista"
          etiqueta="Uno por línea, con su nombre, su teléfono o ambos"
          renglones={5}
          valor={quedan.join("\n")}
          marcador={"María Solís, 8888-1234, RE/MAX\n7000-1111\nInmobiliaria del Oeste"}
          ayuda={quedan.length > 0 && `${quedan.length === 1 ? "Esta línea quedó" : `Estas ${quedan.length} líneas quedaron`} sin agregar: revisa que el teléfono tenga 8 dígitos.`}
        />
        <div className="u-campos-pie">
          <BotonEnviar texto="Agregar" pendiente="Agregando…" tipo="primario" />
        </div>
      </Formulario>
    </TarjetaPlegable>
  );
}
