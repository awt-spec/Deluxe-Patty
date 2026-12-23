import type { Metadata } from "next";
import Link from "next/link";
import { nombreVista, vistaAjustes, type VistaAjustes } from "@/lib/panel/ajustes-secciones";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { AvisoDeUnaVez } from "../aviso-de-una-vez";
import { IconoAtras } from "../iconos";
import { Cabecera, Nota, Pagina } from "../ui/piezas";
import { SeccionAgenda } from "./agenda";
import { Anclas } from "./anclas";
import { SeccionAsistente } from "./asistente";
import { SeccionConsumo } from "./consumo";
import { SeccionCuenta } from "./cuenta";
import { datosAjustes, type PropsSeccion } from "./datos";
import { SeccionDuenos } from "./duenos";
import { Indice } from "./indice";
import { SeccionNegocio } from "./negocio";
import { SeccionResumen } from "./resumen";
import "./ajustes.css";

// Ajustes: el índice con lo que está puesto y una sección a la vez, cada una con su dirección (`?ver=`). En la computadora van
// lado a lado y abre en el resumen; en el teléfono el índice es la pantalla y cada sección tiene su «‹ Ajustes».

type Pedido = { searchParams: Promise<{ ver?: string | string[]; aviso?: string }> };

const SECCIONES: Record<VistaAjustes, (p: PropsSeccion) => React.ReactNode> = {
  resumen: SeccionResumen,
  asistente: SeccionAsistente,
  negocio: SeccionNegocio,
  agenda: SeccionAgenda,
  duenos: SeccionDuenos,
  consumo: SeccionConsumo,
  cuenta: SeccionCuenta,
};

export async function generateMetadata({ searchParams }: Pedido): Promise<Metadata> {
  const [{ ver }, { corredor }] = await Promise.all([searchParams, sesionConCorredor()]);
  const vista = vistaAjustes(ver);
  return { title: vista ? `${nombreVista(vista, corredor.nombre_asistente ?? "Patty")} · Ajustes` : "Ajustes" };
}

export default async function Ajustes({ searchParams }: Pedido) {
  const { ver, aviso } = await searchParams;
  const sesion = await sesionConCorredor();
  const { corredor } = sesion;
  const ahora = new Date();
  const abierta = vistaAjustes(ver);
  const vista = abierta ?? "resumen";
  const Seccion = SECCIONES[vista];
  const nombre = nombreVista(vista, corredor.nombre_asistente ?? "Patty");
  const comun: PropsSeccion = { sesion, datos: datosAjustes(sesion, ahora), ahora };
  return (
    <Pagina className="u-ajustes">
      <Anclas abierta={abierta} />
      <div className={abierta ? "u-solo-pc" : undefined}>
        <Cabecera titulo="Ajustes" apoyo={corredor.nombre} />
      </div>
      {abierta && (
        <header className="u-cabecera u-solo-tel">
          <Link href="/panel/ajustes" className="u-volver">
            <IconoAtras tamano={20} />
            Ajustes
          </Link>
          <h1 className="u-cabecera-titulo">{nombre}</h1>
        </header>
      )}
      {aviso && (
        <Nota rol="status">
          {aviso}
          <AvisoDeUnaVez />
        </Nota>
      )}
      <div className="u-ajustes-marco" data-abierta={abierta ? "si" : undefined}>
        <Indice {...comun} abierta={abierta} enPantalla={vista} />
        <section className="u-ajustes-contenido" aria-label={nombre}>
          <Seccion {...comun} />
        </section>
      </div>
    </Pagina>
  );
}
