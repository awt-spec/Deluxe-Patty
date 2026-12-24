"use client";

import { useState } from "react";
import { BotonCopiar } from "../pasos/asistente-pasos";

interface Texto {
  titulo: string;
  descripcion: string;
}

/** El título y la descripción listos para pegar, en español o en inglés. `guia`: con los nombres que usa la asistente para señalarlos. */
export function CopiarAnuncio({ es, en, fotos, guia = false }: { es: Texto; en: Texto | null; /** El orden de las fotos, en texto. */ fotos?: string; guia?: boolean }) {
  const [idioma, setIdioma] = useState<"es" | "en">("es");
  const enIngles = idioma === "en" && !!en;
  const t = enIngles ? en : es;
  const patty = (lugar: string) => (guia ? `anuncio-${lugar}` : undefined);
  const lang = enIngles ? "en" : undefined;
  return (
    <div className="u-anuncios-textos">
      {en && (
        <div className="u-segmento u-anuncios-idioma" role="group" aria-label="Idioma del anuncio">
          <button type="button" className="u-segmento-opcion" aria-pressed={!enIngles} onClick={() => setIdioma("es")} data-patty={patty("espanol")}>
            Español
          </button>
          <button type="button" className="u-segmento-opcion" aria-pressed={enIngles} onClick={() => setIdioma("en")} data-patty={patty("ingles")}>
            Inglés
          </button>
        </div>
      )}
      <div className="u-anuncios-parte">
        <h3 className="u-anuncios-parte-nombre">Título</h3>
        <BotonCopiar key={idioma} texto={t.titulo} etiqueta="Copiar el título" patty={patty("copiar-titulo")} principal />
        <p className="u-anuncios-texto" lang={lang}>
          {t.titulo}
        </p>
      </div>
      <div className="u-anuncios-parte">
        <h3 className="u-anuncios-parte-nombre">Descripción</h3>
        <BotonCopiar key={idioma} texto={t.descripcion} etiqueta="Copiar la descripción" patty={patty("copiar-descripcion")} principal />
        <Largo key={`${idioma}-texto`} texto={t.descripcion} lang={lang} />
      </div>
      {fotos && (
        <div className="u-anuncios-parte">
          <h3 className="u-anuncios-parte-nombre">Orden de las fotos</h3>
          <BotonCopiar texto={fotos} etiqueta="Copiar el orden" patty={patty("copiar-fotos")} />
        </div>
      )}
    </div>
  );
}

/** Un texto de muchos renglones: se ven los primeros y se abre entero. */
function Largo({ texto, lang }: { texto: string; lang?: string }) {
  const [entero, setEntero] = useState(false);
  const cabe = texto.length < 420 && texto.split("\n").length <= 6;
  return (
    <>
      <p className="u-anuncios-texto" data-corto={cabe || entero ? undefined : "si"} lang={lang}>
        {texto}
      </p>
      {!cabe && (
        <button type="button" className="u-enlace u-anuncios-mas" aria-expanded={entero} onClick={() => setEntero((x) => !x)}>
          {entero ? "Ver menos" : "Ver todo el texto"}
        </button>
      )}
    </>
  );
}
