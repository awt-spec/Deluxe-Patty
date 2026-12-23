"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { inicialDe } from "@/lib/panel/inicial";
import { accionAsistente } from "@/lib/panel/barra";
import { seccionDe } from "@/lib/panel/secciones";
import { abrirPatty } from "./abrir-patty";
import { Contador } from "./ui/contadores";
import { BARRA_TELEFONO, seccion } from "./ui/secciones";

/**
 * Teléfono: barra de abajo con cinco lugares, la asistente al centro. Las demás secciones están en "Todo", el ☰ de la barra de
 * arriba, a un toque desde cualquier pantalla. En computadora no se ve: va el menú de la izquierda (`menu-lateral.tsx`).
 */
export function Navegacion({ asistente = "Patty" }: { asistente?: string }) {
  const ruta = usePathname();
  const accion = accionAsistente(ruta);
  const inicial = inicialDe(asistente, "P");
  const actual = seccionDe(ruta);

  const enlace = (clave: (typeof BARRA_TELEFONO)[number]) => {
    const s = seccion(clave);
    return (
      <Link key={clave} href={s.ruta} aria-current={actual === clave ? "page" : undefined} title={s.nombre} data-patty={s.lugar}>
        <span className="icono">
          <s.Icono tamano={26} />
          {clave === "chats" && <Contador clave="chats" className="contador" />}
        </span>
        <span className="nombre">{s.nombre}</span>
      </Link>
    );
  };

  const cuerpo = (
    <>
      <span className="nav-patty-circulo" aria-hidden>
        {inicial}
      </span>
      <span className="nombre">{asistente}</span>
    </>
  );

  return (
    // Dentro de un chat, como en WhatsApp, en el teléfono abajo va la caja para escribir y no las pestañas.
    <nav className={`navegacion${ruta.startsWith("/panel/conversaciones/") ? " en-chat" : ""}`} aria-label="Secciones">
      <div className="nav-grupo">
        {BARRA_TELEFONO.slice(0, 2).map(enlace)}
        {accion === "abrir" ? (
          <button type="button" className="nav-patty" onClick={() => abrirPatty()} aria-label={`Hablar con ${asistente}`} aria-haspopup="dialog" data-patty="nav-preguntar">
            {cuerpo}
          </button>
        ) : (
          <Link href="/panel/patty" className="nav-patty" aria-label={`Hablar con ${asistente}`} aria-current={accion === "aqui" ? "page" : undefined} data-patty="nav-preguntar">
            {cuerpo}
          </Link>
        )}
        {BARRA_TELEFONO.slice(2).map(enlace)}
      </div>
    </nav>
  );
}
