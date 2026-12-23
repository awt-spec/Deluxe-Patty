"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { almacenSesion } from "@/lib/panel/almacen";
import { claveBorrador } from "@/lib/panel/borrador";
import { BotonEnviar } from "../boton-enviar";
import { ConservarBorrador } from "../conservar-borrador";
import { Formulario } from "../ui/formulario";
import { archivar, deshacerCambio, responderDuda } from "./acciones";

type Props = React.ComponentProps<typeof Formulario>;

/** El formulario del panel que además recuerda lo escrito en esta pestaña hasta que se guarda. `nombre`: único por pantalla. */
export function FormularioConBorrador({ nombre, alListo, children, ...props }: Props & { nombre: string }) {
  const clave = claveBorrador(usePathname(), nombre);
  const [vez, setVez] = useState(0);
  return (
    <Formulario
      {...props}
      alListo={() => {
        try {
          almacenSesion()?.removeItem(clave);
        } catch {
          // Sin almacén no había nada guardado.
        }
        // Vuelve a empezar desde lo que quedó en el formulario.
        setVez((v) => v + 1);
        alListo?.();
      }}
    >
      {children}
      <ConservarBorrador key={vez} nombre={nombre} />
    </Formulario>
  );
}

/** Contestar o cambiar algo de lo que sabe; con el botón «quitar», se le pide olvidarlo. */
const guardarOQuitar = (f: FormData) => (f.get("que") === "quitar" ? archivar(f) : responderDuda(f));

export function FormularioDeSaber({ id, children, ...props }: Omit<Props, "accion" | "alDeshacer"> & { id: string; nombre: string }) {
  return (
    <FormularioConBorrador {...props} accion={guardarOQuitar} alDeshacer={deshacerCambio}>
      <input type="hidden" name="id" value={id} />
      {children}
    </FormularioConBorrador>
  );
}

export const BotonQuitar = ({ texto, ...props }: { texto: string } & Omit<React.ComponentProps<typeof BotonEnviar>, "texto" | "pendiente" | "name" | "value">) => (
  <BotonEnviar texto={texto} pendiente="Un momento…" name="que" value="quitar" formNoValidate {...props} />
);
