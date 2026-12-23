import { enlaceWhatsApp } from "@/lib/anuncios/atribucion";
import { comoSeCerro } from "@/lib/anuncios/casa-cerrada";
import { anunciosDe } from "@/lib/anuncios/datos";
import { DIAS_REPORTE } from "@/lib/anuncios/reporte";
import { sesionConCorredor } from "@/lib/panel/sesion";
import Link from "next/link";
import { deshacerAnuncio, quitarAnuncio } from "../acciones";
import { Aviso } from "../../aviso";
import { BotonEnviar } from "../../boton-enviar";
import { Formulario } from "../../ui/formulario";
import { VigenciaAnuncio } from "../vigencia";
import { IconoAnuncio, IconoCasa } from "../../iconos";
import { EncabezadoPagina, Vacio } from "../../piezas";

type Texto = {
  es?: { titulo: string; descripcion: string };
  en?: { titulo: string; descripcion: string };
  sugerencias?: string[];
};

const ESTADO: Record<string, string> = {
  borrador: "Por publicar",
  activo: "Publicado",
  vencido: "Vencido",
  pausado: "Pausado",
};

export default async function Anuncios({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  const { aviso } = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  const { anuncios, hoy } = await anunciosDe(supabase, corredor);
  // Texto preparado de los que faltan por publicar, para copiarlo a Encuentra24.
  const { data: borradores } = await supabase
    .from("anuncios_e24")
    .select("id, texto_preparado")
    .eq("corredor_id", corredor.id)
    .eq("estado", "borrador");
  const textos = new Map((borradores ?? []).map((b) => [b.id as string, (b.texto_preparado ?? {}) as Texto]));
  const conEnlace = (t: { titulo: string; descripcion: string }, referencia: string, invitacion: string) =>
    `${t.titulo}\n\n${t.descripcion}${
      corredor.whatsapp_numero ? `\n\n${invitacion}: ${enlaceWhatsApp(corredor.whatsapp_numero, referencia)}` : ""
    }`;

  return (
    <>
      <EncabezadoPagina
        titulo="Anuncios"
        apoyo={`Clientes que escribieron por cada anuncio en los últimos ${DIAS_REPORTE} días.`}
        atras={{ href: "/panel/mas", texto: "Más", soloTelefono: true }}
      />
      <Aviso texto={aviso} />
      <div className="dos-columnas">
        <div className="columna-principal pila">
      {anuncios.length === 0 && (
        <Vacio
          Icono={IconoAnuncio}
          titulo="Todavía no hay anuncios."
          accion={
            <Link href="/panel/propiedades" className="boton primario">
              <IconoCasa tamano={20} /> Ir a Mis casas
            </Link>
          }
        >
          Prepara uno desde la ficha de una casa (botón «Anuncio de Encuentra24») o escribiéndole a la asistente por WhatsApp «anuncio» y el código de la casa.
        </Vacio>
      )}
      {anuncios.map((a) => {
        return (
          <article key={a.id} className="tarjeta pila">
            <div className="fila">
              <strong>{a.nombre}</strong>
              <span className="insignia">{ESTADO[a.estado] ?? a.estado}</span>
            </div>
            <div className="fila">
              <span>
                <strong>{a.escribieron30}</strong>{" "}
                <span className="suave">
                  {a.escribieron30 === 1 ? "contacto" : "contactos"} · {a.escribieron} en total
                </span>
              </span>
            </div>
            <p className="suave">{a.diagnostico.texto}</p>
            <VigenciaAnuncio id={a.id} estado={a.estado} venceEn={a.vence_en} hoy={hoy} cerrada={!!comoSeCerro(a.casa?.estado)} />
            {a.diagnostico.tipo === "por_publicar" && (
              <Link href={`/panel/anuncios/${a.id}/publicar`} className="boton primario" data-patty="anuncios-publicar-pasos">
                Publicarlo paso a paso
              </Link>
            )}
            {a.diagnostico.tipo === "no_publicar" && (
              <Formulario accion={quitarAnuncio} alDeshacer={deshacerAnuncio}>
                <input type="hidden" name="id" value={a.id} />
                <BotonEnviar texto="Descartarlo" pendiente="Guardando…" className="boton" />
              </Formulario>
            )}
            {a.diagnostico.tipo === "por_publicar" && textos.get(a.id)?.es && (
              <details>
                <summary>Texto para publicar (ref. {a.referencia})</summary>
                <div className="pila">
                  {!corredor.whatsapp_numero && <p className="suave">Sale sin tu enlace de WhatsApp: falta el número de tu asistente. Pídeselo a soporte.</p>}
                  <label htmlFor={`es-${a.id}`}>Español: la primera línea es el título</label>
                  <textarea
                    id={`es-${a.id}`}
                    readOnly
                    rows={10}
                    defaultValue={conEnlace(textos.get(a.id)!.es!, a.referencia, "Escríbeme por WhatsApp")}
                  />
                  {textos.get(a.id)!.en && (
                    <>
                      <label htmlFor={`en-${a.id}`}>Inglés</label>
                      <textarea
                        id={`en-${a.id}`}
                        readOnly
                        rows={10}
                        defaultValue={conEnlace(textos.get(a.id)!.en!, a.referencia, "Message me on WhatsApp")}
                      />
                    </>
                  )}
                  {(textos.get(a.id)!.sugerencias ?? []).length > 0 && (
                    <ul className="suave">
                      {textos.get(a.id)!.sugerencias!.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            )}
            {a.url && (
              <a href={a.url} target="_blank" rel="noreferrer" className="suave">
                Ver en Encuentra24
              </a>
            )}
          </article>
        );
      })}
        </div>
        <aside className="columna-lateral tarjeta pila ayuda-lateral" aria-label="Cómo funcionan los anuncios">
          <h2>Cómo funciona</h2>
          <ol className="pasos-ayuda">
            <li>La asistente prepara el título y la descripción en español e inglés, con un enlace a su WhatsApp.</li>
            <li>Tú lo publicas en Encuentra24 y, ya publicado, tocas «Leer este anuncio» en la extensión de Chrome.</li>
            <li>Cada cliente que escribe por ese enlace queda contado aquí, en su anuncio.</li>
          </ol>
          <p className="suave">Quien llama o usa el formulario de Encuentra24 no se puede contar.</p>
        </aside>
      </div>
    </>
  );
}
