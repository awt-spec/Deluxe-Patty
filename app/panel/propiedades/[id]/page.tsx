import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { casasParaPreparar, plazosDeRenovar } from "@/lib/anuncios/pantalla";
import { MAX_DIAS_ADELANTE, MAX_DIAS_ATRAS, sumarDiasIso } from "@/lib/anuncios/vigencia";
import { VentanasAnuncios } from "../../anuncios/ventanas";
import { Aviso } from "../../aviso";
import { Columna, Pagina, Rejilla } from "../../ui/piezas";
import { PreguntaUbicacion } from "../pregunta-ubicacion";
import { Anuncio } from "./anuncio";
import { armarFicha } from "./armar";
import { Preguntas, TraidaDeAnuncio, VieneDelSitio } from "./avisos";
import { BarraFija, Encabezado } from "./cabecera";
import { Cierre } from "./cierre";
import { CifrasDeCasa } from "./cifras";
import { FichaDeCasa } from "./contexto";
import { DatosDeCasa } from "./datos";
import { Dueno } from "./dueno";
import { Fotos } from "./fotos";
import { Interesados } from "./interesados";
import { Comparacion, LeSirveA } from "./lateral";
import { leerFicha, sitioDeLaCasa } from "./leer";
import { Pestanas, Seccion } from "./pestanas";
import { Promocion } from "./promocion";
import { QueSigue } from "./sigue";
import { Historia, Visitas } from "./visitas";
import "../../anuncios/anuncios.css";
import "./casa.css";

// La ficha de una casa: qué casa es y cómo está (siempre arriba), sus cifras, lo que conviene hacer y cuatro pestañas (`?ver=`): quién la
// quiere y qué ha pasado, sus datos, sus fotos y con qué se ofrece. Se lee en leer.ts y se pone en palabras en armar.ts.

// Mejorar o amueblar una foto con IA tarda un minuto o más.
export const maxDuration = 300;

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const leido = await leerFicha((await params).id);
  return { title: leido?.completa.casa.titulo ?? "Casa" };
}

export default async function CasaDelPanel({ params, searchParams }: Props) {
  const [{ id }, { aviso }] = await Promise.all([params, searchParams]);
  const leido = await leerFicha(id);
  if (!leido) notFound();
  const { corredor, completa } = leido;
  const { anuncios, casas, hoy } = leido.anuncios;
  const f = armarFicha(leido);
  return (
    <VentanasAnuncios
      asistente={f.asistente}
      plazos={plazosDeRenovar(hoy)}
      fechas={{ minimo: sumarDiasIso(hoy, -MAX_DIAS_ATRAS), tope: sumarDiasIso(hoy, MAX_DIAS_ADELANTE) }}
      casas={casasParaPreparar(casas, anuncios)}
    >
      <FichaDeCasa f={f} sitio={f.casa.delSitio ? sitioDeLaCasa(corredor, completa.casa) : null}>
        <Pagina className="u-casa">
          <Encabezado />
          <Aviso texto={aviso} />
          <VieneDelSitio />
          {f.porUbicar && <PreguntaUbicacion casa={f.porUbicar} nombre={f.asistente} volverA="ficha" />}
          <TraidaDeAnuncio />
          <CifrasDeCasa />
          <QueSigue />
          <Pestanas />
          <Seccion tab="va">
            <Rejilla columnas="lateral">
              <Columna>
                {f.cerrada && <Cierre />}
                <Interesados />
                <Visitas />
                <Historia />
              </Columna>
              <Columna>
                <LeSirveA />
                {!f.cerrada && <Anuncio id="anuncio" />}
                <Comparacion />
                <Dueno />
              </Columna>
            </Rejilla>
          </Seccion>
          <Seccion tab="datos">
            <DatosDeCasa />
          </Seccion>
          <Seccion tab="fotos">
            <Fotos />
          </Seccion>
          <Seccion tab="promocion">
            <Promocion />
          </Seccion>
          <Preguntas />
          <BarraFija />
        </Pagina>
      </FichaDeCasa>
    </VentanasAnuncios>
  );
}
