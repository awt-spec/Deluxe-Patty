import type { Metadata } from "next";
import { PantallaEntrada } from "@/app/entrar/pantalla";
import { marcaDeEntrada } from "@/lib/panel/marca";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { esSuperadmin } from "@/lib/admin/superadmin";
import { sesionCorredor } from "@/lib/panel/sesion";
import { energiaDelCorredor } from "@/lib/panel/energia";
import { salir } from "./acciones";
import { atencionDe } from "@/lib/panel/atencion";
import { contadoresDe, type Contadores } from "@/lib/panel/secciones";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { MenuLateral } from "./menu-lateral";
import { Navegacion } from "./navegacion";
import { PattyCarga } from "./patty-carga";
import { PattyMascotaCarga } from "./patty-mascota-carga";
import { TecladoMovil } from "./teclado-movil";
import { TirasDesliza } from "./tiras";
import { BarraSuperior } from "./ui/barra-superior";
import { ProveedorContadores } from "./ui/contadores";
import { AvisosFlotantes } from "./ui/aviso-flotante";
import { MarcoCliente } from "./ui/marco-cliente";
import { Rastro } from "./ui/rastro";
import { SinSaltar } from "./ui/sin-saltar";
import "./ui/ui.css";
import "./ui/marco.css";

export const dynamic = "force-dynamic";
// Patty (chat e imágenes) corre como acción desde cualquier pantalla del panel: que ninguna la corte antes
// de lo que puede tardar una llamada a la IA (ver lib/asistente/cliente-claude.ts).
export const maxDuration = 300;

/** Cada pantalla dice su nombre en la pestaña del navegador ("Agenda · Deluxe Properties"): cada página pone su `title`. */
export async function generateMetadata(): Promise<Metadata> {
  const { corredor } = await sesionCorredor();
  const nombre = corredor?.nombre ?? "Asistente";
  return { title: { template: `%s · ${nombre}`, default: nombre } };
}

export default async function LayoutPanel({ children }: { children: React.ReactNode }) {
  const { supabase, corredor, usuario } = await sesionCorredor();
  if (!corredor) {
    // El superadministrador sin corredor propio va directo a su pantalla.
    if (await esSuperadmin(usuario)) redirect("/admin");
    return (
      <PantallaEntrada marca={await marcaDeEntrada()}>
        <h1 className="u-entrar-titulo">Todavía no tienes acceso</h1>
        <p className="u-entrar-texto">Tu correo entró bien, pero aún no está enlazado a tu cuenta. Escríbele a soporte y te lo activan.</p>
        <form action={salir}>
          <button type="submit" className="u-boton" data-ancho="todo">
            Entrar con otro correo
          </button>
        </form>
      </PantallaEntrada>
    );
  }

  // Los números del menú, de la campana y de la asistente flotante salen de la misma lista que el Inicio. No se esperan: la
  // pantalla sale de una vez y ellos llegan después (ui/contadores.tsx). Si no se pueden leer, no hay números.
  const contadores: Promise<Contadores | null> = atencionDe(supabase, corredor).then(contadoresDe, (e: unknown) => {
    console.error("contadores_menu", errorSeguro(e));
    return null;
  });
  // Tampoco se esperan estos dos: hasta que el marco no sale, la pantalla ni siquiera empieza a leer lo suyo.
  const superadmin = esSuperadmin(usuario).catch((e: unknown) => {
    console.error("menu_superadmin", errorSeguro(e));
    return false;
  });
  const energia = energiaDelCorredor(corredor.id);
  // Logo del corredor para el menú: una URL tal cual, o el archivo de marcas/ servido por /marca/<slug>/logo.
  const logoMarca = corredor.marca?.logoSobreProfundo ?? null;
  const logoPropio = !!logoMarca && /^https:\/\//.test(logoMarca);
  const logo = logoPropio ? logoMarca : logoMarca && corredor.slug ? `/marca/${corredor.slug}/logo` : null;
  const asistente = corredor.nombre_asistente ?? "Patty";

  // El panel se ve como WhatsApp (claro, con su verde): lo que la corredora ya usa todos los días, también el
  // menú de la izquierda. La marca del corredor queda en la entrada, las fichas y su logo (arriba en el menú).
  return (
    <div className="marco tema">
      <a href="#contenido" className="u-saltar">
        Saltar al contenido
      </a>
      {/* Sin JavaScript la pantalla se queda en el esqueleto de carga (el contenido llega por streaming y lo pone un
          script): se dice qué pasa en vez de "Cargando…" para siempre. */}
      <noscript>
        <p className="aviso noscript-aviso" role="alert">
          Para usar tu asistente hace falta JavaScript. Actívalo en el navegador (o abre el panel en Chrome o Safari) y vuelve a
          cargar la página.
        </p>
      </noscript>
      {corredor.activo === false && (
        <aside className="banda-demo" aria-label="Aviso de la demo">
          <span className="demo-largo">Estás en la demo: casas y clientes de prueba. Nada se manda por WhatsApp.</span>
          <span className="demo-corto">Demo: datos de prueba, nada sale por WhatsApp.</span>
        </aside>
      )}
      <ProveedorContadores promesa={contadores}>
        {/* El menú va antes que el contenido: así se recorre con el teclado en el orden en que se ve. */}
        <MenuLateral
          marca={corredor.nombre}
          logo={logo}
          fondoLogo={corredor.marca?.fondoLogo ?? corredor.marca?.colores?.profundo ?? null}
          demo={corredor.activo === false}
          correo={usuario.email ?? ""}
          nombre={corredor.nombre_contacto ?? ""}
          asistente={asistente}
          superadmin={superadmin}
          energia={energia}
        />
        <BarraSuperior />
        <main className="panel" id="contenido" tabIndex={-1}>
          {children}
        </main>
        <Navegacion asistente={asistente} />
        <PattyMascotaCarga nombre={asistente} zona={corredor.zona_horaria || "America/Costa_Rica"} />
        <PattyCarga nombre={asistente} corredor={corredor.id} />
      </ProveedorContadores>
      <MarcoCliente asistente={asistente} corredor={corredor.id} />
      <AvisosFlotantes />
      <Suspense fallback={null}>
        <Rastro />
        {/* Los números se piden otra vez cada vez que el servidor dibuja el marco: así sabe que llegó algo nuevo. */}
        <SinSaltar vez={contadores} />
      </Suspense>
      <TirasDesliza />
      <TecladoMovil />
    </div>
  );
}
