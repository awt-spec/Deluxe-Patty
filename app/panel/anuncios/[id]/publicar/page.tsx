import type { Metadata } from "next";
import { notFound } from "next/navigation";
import manifiesto from "@/extension/manifest.json";
import { comoSeCerro } from "@/lib/anuncios/casa-cerrada";
import { textoDeAnuncio } from "@/lib/anuncios/datos";
import { direccionDe, plazosDeRenovar, type AccionAnuncio } from "@/lib/anuncios/pantalla";
import type { RendimientoAnuncio } from "@/lib/anuncios/rendimiento";
import { conSuFecha, MAX_DIAS_ADELANTE, MAX_DIAS_ATRAS, sumarDiasIso, vigencia } from "@/lib/anuncios/vigencia";
import { diaEn } from "@/lib/formato";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { clavePasos } from "@/lib/panel/pasos";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { tituloCorto } from "@/lib/redes/video";
import { Aviso } from "../../../aviso";
import { estadoDelServidor } from "../../../duenos/estado-servidor";
import { IconoAlerta } from "../../../iconos";
import { AsistentePasos, type PasoGuia } from "../../../pasos/asistente-pasos";
import { IlusFormularioE24, IlusLeerAnuncio } from "../../../pasos/ilustraciones";
import { BotonEnlace, Cabecera, Enlace, Nota, Pagina, Tarjeta } from "../../../ui/piezas";
import { BotonAnuncio } from "../../botones";
import { CopiarAnuncio } from "../../copiar";
import { OrdenDeFotos, Vence } from "../../piezas";
import { VentanasAnuncios } from "../../ventanas";
import { AlVolver, Comprobar } from "./piezas";
import "../../anuncios.css";

// Publicar un anuncio en Encuentra24 paso a paso: copiar cada parte, publicarlo y leerlo con la extensión. Pasa sola al final cuando
// el anuncio deja de estar por publicar (anuncios_e24.estado), que es lo que hace «Leer este anuncio».

export const metadata: Metadata = { title: "Publicar en Encuentra24" };

/** Cuando ya no está por publicar: qué pasó y lo que se puede hacer con él sin salir de aquí. */
const DESPUES: Record<Exclude<RendimientoAnuncio["estado"], "borrador">, { texto: string; accion?: AccionAnuncio }> = {
  activo: { texto: "Cada cliente que escriba por su enlace queda contado en Anuncios, y en su ficha verás por cuál anuncio llegó.", accion: "fecha" },
  vencido: { texto: "Está vencido: nadie lo ve hasta que lo renueves.", accion: "renovar" },
  pausado: { texto: "Está pausado: nadie lo ve hasta que lo reactives.", accion: "reactivar" },
  eliminado: { texto: "Lo quitaste de tus anuncios." },
};

export default async function Publicar({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aviso?: string }> }) {
  const [{ id }, { aviso }] = await Promise.all([params, searchParams]);
  const { supabase, corredor } = await sesionConCorredor();
  const [{ data, error }, texto, { conectada, demo }] = await Promise.all([
    supabase.from("anuncios_e24").select("id, referencia, estado, titulo, url, vence_en, propiedad_id, propiedades(titulo, estado)").eq("corredor_id", corredor.id).eq("id", id).maybeSingle(),
    textoDeAnuncio(supabase, corredor, id),
    estadoDelServidor({ supabase, corredor }),
  ]);
  // Que la base no conteste no es que el anuncio no exista. 22P02: lo que venía en la dirección no es un id.
  if (error && error.code !== "22P02") throw new ErrorDatos("guía de publicar", error.code, error.message);
  if (!data || !texto) notFound();
  const { propiedades: casa, ...a } = data as unknown as {
    id: string;
    referencia: string;
    estado: RendimientoAnuncio["estado"];
    titulo: string | null;
    url: string | null;
    vence_en: string | null;
    propiedad_id: string | null;
    propiedades: { titulo: string; estado: string } | null;
  };
  const { es, en, enlace, falta, fotos } = texto;
  const asistente = corredor.nombre_asistente?.trim() || "Patty";
  const hoy = diaEn(corredor.zona_horaria);
  const estado = a.estado === "activo" ? conSuFecha(a.estado, a.vence_en, hoy) : a.estado;
  // Ya no está por publicar (publicado, vencido o pausado): la guía va al final.
  const hecho = estado !== "borrador";
  const nombre = a.titulo ?? casa?.titulo ?? `Anuncio ref. ${a.referencia}`;
  const ruta = `/panel/anuncios/${a.id}`;
  const detenida = falta.filter((x) => x.bloquea);
  const avisos = falta.filter((x) => !x.bloquea);

  const cabecera = (
    <>
      <Cabecera titulo="Publicar en Encuentra24" apoyo={nombre} migas={[{ texto: "Anuncios", href: "/panel/anuncios" }, { texto: tituloCorto(casa?.titulo ?? nombre), href: ruta }, { texto: "Publicarlo" }]} />
      <Aviso texto={aviso} />
    </>
  );

  if (detenida.length > 0 || (!hecho && !es)) {
    return (
      <Pagina className="u-anuncios u-anuncios-guia">
        {cabecera}
        <Tarjeta titulo="Todavía no se puede publicar">
          {detenida.map((x) => (
            <Nota key={x.clave} tono="ambar" Icono={IconoAlerta}>
              <span className="u-anuncios-consejo">
                {x.texto}
                {x.boton && (
                  // El texto se prepara en la página del anuncio, que tiene la hoja para hacerlo.
                  <BotonEnlace href={x.clave === "texto" ? `${ruta}?preparar=${a.propiedad_id ?? ""}` : x.href!} chico>
                    {x.boton}
                  </BotonEnlace>
                )}
              </span>
            </Nota>
          ))}
        </Tarjeta>
      </Pagina>
    );
  }

  const pasos: PasoGuia[] = [
    {
      id: "copiar",
      nombre: "Copiar",
      titulo: "Copia cada parte y pégala en Encuentra24",
      contenido: es && (
        <>
          <CopiarAnuncio es={es} en={en} fotos={fotos.map((o, i) => `${i + 1}. Foto ${o.numero}: ${o.muestra}`).join("\n")} guia />
          {fotos.length > 0 && <OrdenDeFotos fotos={fotos} />}
        </>
      ),
    },
    {
      id: "publicar",
      nombre: "Publicar",
      titulo: "Publícalo en Encuentra24",
      ilustracion: <IlusFormularioE24 />,
      contenido: (
        <>
          <ol className="pap-subpasos">
            <li>
              Abre Encuentra24 en Chrome de tu computadora, entra con tu cuenta y ve a <strong>Publicar anuncio</strong>.
            </li>
            <li>
              En el panel de la extensión toca <strong>Llenar con {asistente}</strong>, elige este anuncio y toca <strong>Llenar el formulario</strong>: {asistente} pone el título, la
              descripción, el precio, los datos de la casa y las fotos en orden.
            </li>
            <li>
              Revisa todo, completa lo que te diga que falta y toca <strong>Publicar</strong> tú en Encuentra24 ({asistente} nunca lo publica sola).
            </li>
          </ol>
          <p className="pap-nota">¿Sin la extensión o desde el teléfono? Usa los botones de Copiar del paso anterior y pega cada parte donde corresponde.</p>
          {enlace && (
            <p className="pap-nota pap-nota-ambar">
              <strong>No borres el enlace de WhatsApp</strong> del final de la descripción: lleva la referencia {a.referencia}, que dice por cuál anuncio llegó cada cliente.
            </p>
          )}
          <div className="pap-acciones">
            <BotonEnlace href="https://www.encuentra24.com/costa-rica-es" tipo="primario" fuera dataPatty="anuncio-abrir-e24">
              Abrir Encuentra24
            </BotonEnlace>
          </div>
          <p className="u-suave">Se abre en otra pestaña. Deja esta abierta para volver.</p>
        </>
      ),
      ayuda: [
        {
          p: "La extensión no encontró un campo",
          r: "Te dice cuáles: llénalos a mano. Encuentra24 a veces cambia su formulario; lo demás queda puesto.",
        },
        { p: "Encuentra24 no deja poner enlaces", r: "Si lo quita al publicar, edita el anuncio y pégalo otra vez al final de la descripción." },
        { p: "¿Español o inglés?", r: "Si Encuentra24 deja un solo texto, usa el español. El inglés sirve para un segundo anuncio o para redes." },
      ],
    },
    {
      id: "leer",
      nombre: "Leer",
      titulo: "Léelo con la extensión",
      ilustracion: <IlusLeerAnuncio />,
      siguiente: null,
      contenido: !enlace ? (
        <p className="pap-nota pap-nota-ambar">
          Todavía no: sin tu enlace de WhatsApp, la extensión no sabe que este anuncio es tuyo. Cuando soporte ponga el número de {asistente}, cambia la descripción en Encuentra24 por la nueva y
          vuelve aquí. Mientras tanto sigue como «Por publicar».
        </p>
      ) : (
        <>
          <ol className="pap-subpasos">
            <li>
              En Chrome de tu computadora, abre <strong>tu anuncio ya publicado</strong> en Encuentra24.
            </li>
            <li>
              Toca el ícono de <strong>Buscador de dueños</strong> arriba a la derecha (si no lo ves, está en la <strong>pieza de rompecabezas</strong>): se abre el panel de {asistente} al
              lado de la página.
            </li>
            <li>
              Ahí toca <strong>Leer este anuncio</strong>. {asistente} encuentra la referencia {a.referencia} y lo marca como publicado.
            </li>
          </ol>
          {conectada === undefined ? (
            <p className="pap-nota">
              No se pudo leer si tu extensión está conectada. Si ya la tienes, no hay que instalarla otra vez: sigue estos pasos.{" "}
              <a href="/panel/duenos/extension" data-patty="anuncio-instalar-extension">
                Ver cómo está
              </a>
              .
            </p>
          ) : conectada ? (
            <p className="pap-nota pap-nota-verde">
              Tu extensión está conectada. Si no ves el panel al lado, actualízala a la versión {manifiesto.version}:{" "}
              <a href="/panel/duenos/extension" data-patty="anuncio-instalar-extension">
                cómo actualizarla
              </a>
              .
            </p>
          ) : (
            <p className="pap-nota pap-nota-ambar">
              {demo ? "En la demo no hay extensión conectada." : "Todavía no tienes la extensión conectada."}{" "}
              <a href="/panel/duenos/extension" data-patty="anuncio-instalar-extension">
                Instálala paso a paso
              </a>{" "}
              (una sola vez, en tu computadora).
            </p>
          )}
          {!hecho && <Comprobar />}
        </>
      ),
      ayuda: [
        { p: "La extensión dice que no es un anuncio tuyo", r: `Revisa que la descripción publicada tenga el enlace de WhatsApp con la referencia ${a.referencia}.` },
        { p: "Lo publiqué desde el teléfono", r: "Está bien: después ábrelo en Chrome de tu computadora para leerlo." },
        { p: "No veo «Leer este anuncio»", r: "Aparece solo en la página de un anuncio. Si la extensión abre una ventanita en vez del panel al lado, es una versión anterior: actualízala." },
      ],
    },
  ];

  const despues = estado === "borrador" ? null : DESPUES[estado];
  // De una casa vendida o alquilada lo que toca es quitarlo, no volver a mostrarlo.
  const cerrada = despues?.accion ? comoSeCerro(casa?.estado) : null;
  const accion = cerrada ? "quitar" : despues?.accion;
  const vigente = { estado, vigencia: vigencia(a.vence_en, hoy) };
  const direccion = direccionDe(a);
  return (
    <VentanasAnuncios
      asistente={asistente}
      plazos={plazosDeRenovar(hoy)}
      fechas={{ minimo: sumarDiasIso(hoy, -MAX_DIAS_ATRAS), tope: sumarDiasIso(hoy, MAX_DIAS_ADELANTE) }}
      casas={[]}
    >
      <Pagina className="u-anuncios u-anuncios-guia">
        {cabecera}
        {!hecho && avisos.length > 0 && (
          <Nota tono="ambar">
            {avisos.map((x) => (
              <p key={x.clave}>
                {x.texto} {x.href && <Enlace href={x.href}>{x.boton}</Enlace>}
              </p>
            ))}
          </Nota>
        )}
        {!hecho && (
          <div className="u-solo-tel">
            <Nota>Los textos los puedes copiar desde el teléfono. El último paso se hace en tu computadora, con la extensión de Chrome.</Nota>
          </div>
        )}
        {!hecho && <AlVolver />}
        <AsistentePasos
          id="anuncio"
          etiqueta="Pasos para publicar el anuncio"
          pasos={pasos}
          cumplidos={hecho ? pasos.map((x) => x.id) : []}
          clave={clavePasos("anuncio", a.id)}
          final={{
            titulo: estado === "activo" ? "Listo: tu anuncio está publicado" : "Este anuncio ya no está por publicar",
            contenido: (
              <>
                <p>{cerrada ? `Esta casa ya ${cerrada}: quita el anuncio de Encuentra24.` : despues?.texto}</p>
                {accion && (
                  <p className="u-anuncios-despues">
                    {estado === "pausado" ? vigente.vigencia.texto : <Vence a={vigente} />}
                    <BotonAnuncio accion={accion} anuncio={{ id: a.id, nombre, url: direccion, vence_en: a.vence_en, casa: a.propiedad_id }} chico />
                  </p>
                )}
                <div className="pap-acciones">
                  <BotonEnlace href={ruta} tipo="primario">
                    Ver el anuncio
                  </BotonEnlace>
                  {direccion && estado !== "eliminado" && (
                    <BotonEnlace href={direccion} fuera>
                      Verlo en Encuentra24
                    </BotonEnlace>
                  )}
                </div>
              </>
            ),
          }}
        />
      </Pagina>
    </VentanasAnuncios>
  );
}
