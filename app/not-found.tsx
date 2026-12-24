import type { Metadata } from "next";
import { Aparte } from "./aparte";
import { IconoBuscar } from "./panel/iconos";

// Página que no existe (fuera del panel), en español en vez de la de Next en inglés.

export const metadata: Metadata = { title: "No encontré esa página" };

export default function NoEncontrado() {
  return (
    <Aparte
      icono={<IconoBuscar tamano={24} />}
      titulo="No encontré esa página"
      accion={
        <a href="/panel" className="u-aparte-boton" data-tipo="primario">
          Ir al inicio
        </a>
      }
    >
      Puede que ya no exista o que el enlace esté incompleto.
    </Aparte>
  );
}
