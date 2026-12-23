import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { demoDisponible } from "@/lib/panel/demo";
import { aDondeEntrar } from "@/lib/panel/entrada";
import { marcaDeEntrada, slugValido } from "@/lib/panel/marca";
import { esRutaInterna } from "@/lib/panel/sesion-vencida";
import { Entrada } from "./entrada";
import { PantallaEntrada } from "./pantalla";

interface Props {
  searchParams: Promise<{ aviso?: string; c?: string; volver?: string }>;
}

const marcaDe = cache((c: string | undefined) => marcaDeEntrada(slugValido(c) ? c : null));

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const marca = await marcaDe((await searchParams).c);
  return { title: marca ? `Entrar · ${marca.nombre}` : "Entrar" };
}

/** Por qué se llega aquí sin haberlo pedido. Lo demás lo dice el formulario junto a cada campo. */
const AVISOS: Record<string, { texto: string; tono: "azul" | "ambar" }> = {
  sesion: { texto: "Tu sesión se cerró. Entra de nuevo y sigues donde estabas.", tono: "azul" },
  enlace: { texto: "Ese enlace ya se usó o venció. Entra con tu contraseña o pide otro.", tono: "ambar" },
};

export default async function Entrar({ searchParams }: Props) {
  const { aviso, c, volver } = await searchParams;
  const galletas = (await cookies()).getAll().map((g) => g.name);
  const adentro = aDondeEntrar(galletas, aviso, volver);
  if (adentro) redirect(adentro);
  return (
    <PantallaEntrada marca={await marcaDe(c)}>
      <noscript>
        <p className="u-nota" data-tono="ambar">
          Para entrar hace falta JavaScript. Actívalo en el navegador (o abre esta página en Chrome o Safari) y vuelve a cargarla.
        </p>
      </noscript>
      {/* La pantalla a la que se vuelve después de entrar: solo /panel/... (nada de redirección abierta). */}
      <Entrada volver={esRutaInterna(volver) ? volver : null} demo={demoDisponible()} aviso={(aviso && AVISOS[aviso]) || null} />
    </PantallaEntrada>
  );
}
