import type { Metadata } from "next";
import manifiesto from "@/extension/manifest.json";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { Cabecera, Pagina } from "../../ui/piezas";
import { estadoDelServidor } from "../estado-servidor";
import { InstalarExtension } from "./asistente";
import "./extension.css";

export const metadata: Metadata = { title: "La extensión de Chrome" };

// Instalar la extensión sin la tienda de Chrome: un paso a la vez, con dibujos de lo que se ve en Chrome, y la
// conexión sola (el content script de la extensión recibe aquí un código de un solo uso). Ver asistente.tsx.
export default async function PaginaInstalar() {
  const s = await estadoDelServidor(await sesionConCorredor());
  return (
    <Pagina className="u-duenos-ext">
      <Cabecera
        titulo="La extensión de Chrome"
        migas={[{ texto: "Dueños directos", href: "/panel/duenos" }, { texto: "La extensión" }]}
        apoyo={`Encuentra24 solo deja leer sus anuncios desde tu Chrome: ahí ${s.asistente} busca los dueños por ti.`}
      />
      <InstalarExtension servidor={{ conectada: s.conectada, ultimaBusquedaDias: s.ultimaBusquedaDias }} version={manifiesto.version} demo={s.demo} corredor={s.corredor} asistente={s.asistente} />
    </Pagina>
  );
}
