import Link from "next/link";
import manifiesto from "@/extension/manifest.json";
import { precio } from "@/lib/formato";
import { leerSenales } from "@/lib/encuentra24/senales";
import { accionesDueno, diasQuieto, ETAPAS_DUENO, etapaElegida, haceCuanto, razonesDueno } from "@/lib/panel/duenos";
import { duenosDe } from "@/lib/panel/duenos-datos";
import { duenosDeLaUltima } from "@/lib/panel/extension-hero";
import { energiaDelCorredor } from "@/lib/panel/energia";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { Aviso } from "../aviso";
import { IconoLlave } from "../iconos";
import { EncabezadoPagina, Vacio } from "../piezas";
import { Formulario } from "../ui/formulario";
import { crearMensajesDueno, descartarDueno, desconectarExtension, deshacerDueno, esCorredor, moverDueno, pasarAMisCasas } from "./acciones";
import { EstadoExtensionDuenos } from "./estado-extension";
import { estadoDelServidor } from "./estado-servidor";
import { InstagramDueno, type MarcaTarjeta } from "./fotos-dueno";
import { MensajePatty } from "./mensaje-patty";
import { EmbudoDuenos, TarjetaDueno, type DuenoVista, type FormulariosDueno } from "./vistas";
import "./extension/extension.css";
import "./duenos.css";

// Dueños directos: arriba la extensión (cómo está y lo único que sigue, o la búsqueda en vivo), después el embudo de
// captación (Encontrados → Les escribí → Respondieron → Visité la casa → Firmaron → Publicadas) con cuántos llegan a
// cada etapa, y los dueños de la etapa elegida, cada uno con una acción principal. La asistente nunca les escribe:
// "Escribirle por WhatsApp" abre WhatsApp del corredor con un mensaje amable listo para que lo mande él.

const VACIO_ETAPA: Record<string, string> = {
  nuevo: "No hay dueños nuevos por escribir. La próxima búsqueda trae más.",
  contactado: "Cuando le escribas a un dueño, toca «Ya le escribí» y pasa aquí.",
  respondio: "Aquí llegan los dueños que te contestaron.",
  visitada: "Aquí van las casas que ya fuiste a ver.",
  captado: "Cuando un dueño firme contigo, aparece aquí para pasarlo a Mis casas.",
  publicada: "Las casas de dueños que ya están en Mis casas.",
};

export default async function Duenos({ searchParams }: { searchParams: Promise<{ etapa?: string; aviso?: string }> }) {
  const { etapa: pedida, aviso } = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  const [{ duenos, descartados, embudo, cifras }, extension, energia] = await Promise.all([
    duenosDe(supabase, corredor),
    estadoDelServidor({ supabase, corredor }),
    corredor.activo === false ? Promise.resolve(null) : energiaDelCorredor(corredor.id),
  ]);
  const elegida = etapaElegida(pedida, embudo);
  const etapa = ETAPAS_DUENO.find((e) => e.clave === elegida)!;
  const visibles = duenos.filter((l) => l.estado_contacto === elegida);
  const ahora = Date.now();
  const asistente = corredor.nombre_asistente || "Patty";
  const marca = await marcaTarjeta(supabase, corredor);

  const suyo = (d: DuenoVista) => (
    <>
      <input type="hidden" name="lead" value={d.id} />
      <input type="hidden" name="desde" value={elegida} />
    </>
  );
  const formularios: FormulariosDueno = {
    etapa: (d, estado, texto, principal) => (
      <Formulario accion={moverDueno} alDeshacer={deshacerDueno}>
        {suyo(d)}
        <button type="submit" name="estado" value={estado} className={principal ? "primario" : undefined}>
          {texto}
        </button>
      </Formulario>
    ),
    misCasas: (d) => (
      <Formulario accion={pasarAMisCasas} alDeshacer={deshacerDueno}>
        {suyo(d)}
        <button type="submit" className="primario">
          Pasarla a Mis casas
        </button>
      </Formulario>
    ),
    patty: (d, principal) => {
      const l = duenos.find((x) => x.id === d.id);
      return <MensajePatty leadId={d.id} asistente={asistente} telefono={l?.telefono ?? null} url={d.url} principal={principal} pedir={crearMensajesDueno} />;
    },
    descartar: (d) => (
      <div className="dd-mas-botones">
        <Formulario accion={esCorredor} alDeshacer={deshacerDueno}>
          {suyo(d)}
          <button type="submit" className="peligro">
            Es corredor
          </button>
        </Formulario>
        <Formulario accion={descartarDueno} alDeshacer={deshacerDueno}>
          {suyo(d)}
          <button type="submit">Ya no me interesa</button>
        </Formulario>
      </div>
    ),
  };

  return (
    <div className="dd-pagina">
      <EncabezadoPagina
        titulo="Dueños directos"
        apoyo="Casas que venden sus dueños en Encuentra24. Les escribes tú."
        atras={{ href: "/panel/mas", texto: "Más", soloTelefono: true }}
      >
        <Link href="/panel/duenos/corredores" className="boton" data-patty="duenos-corredores">
          Corredores conocidos
        </Link>
      </EncabezadoPagina>
      <Aviso texto={aviso} />

      <EstadoExtensionDuenos
        servidor={{ conectada: extension.conectada, ultimaBusquedaDias: extension.ultimaBusquedaDias }}
        version={manifiesto.version}
        demo={extension.demo}
        corredor={extension.corredor}
        asistente={extension.asistente}
        ultima={{ en: extension.ultimaBusqueda, duenos: duenosDeLaUltima([...duenos, ...descartados].map((l) => l.created_at), extension.ultimaBusqueda) }}
        energia={energia}
        ahora={ahora}
        desconectar={
          <Formulario accion={desconectarExtension}>
            <button type="submit" className="dd-enlace" data-patty="duenos-desconectar">
              Desconectar
            </button>
          </Formulario>
        }
      />

      {cifras.total === 0 ? (
        <Vacio
          Icono={IconoLlave}
          titulo="Todavía no hay dueños directos"
          accion={
            <a href="/panel/duenos/extension" className="boton dd-solo-compu">
              Ver cómo funciona
            </a>
          }
        >
          Cuando la extensión busque en Encuentra24, aquí aparecen las casas que venden sus dueños, con su precio y zona. Les escribes tú, con un toque.
        </Vacio>
      ) : (
        <>
          <h2 className="dd-titulo">Tu embudo de captación</h2>
          <EmbudoDuenos pasos={embudo} elegida={elegida} />
          <p className="dd-ayuda-etapa">
            <strong>{etapa.nombre}:</strong> {etapa.ayuda}
            {cifras.cayeron > 0 && (cifras.cayeron === 1 ? " Se cayó 1: cuenta hasta la etapa en que iba." : ` Se cayeron ${cifras.cayeron}: cuentan hasta la etapa en que iban.`)}
          </p>
          {visibles.length === 0 ? (
            <Vacio Icono={IconoLlave} compacto>
              {VACIO_ETAPA[elegida]}
            </Vacio>
          ) : (
            <div className="dd-lista">
              {visibles.map((l) => {
                const senales = leerSenales(l.senales, l.foto_url);
                const d: DuenoVista = {
                  id: l.id,
                  url: l.url,
                  titulo: l.titulo,
                  zona: l.lugar ?? l.zona,
                  precio: l.precio ? precio(l.precio, l.moneda) : null,
                  puntaje: l.puntaje,
                  esDueno: l.es_dueno,
                  razones: razonesDueno(senales.razones),
                  fotos: senales.fotos,
                  cuando: elegida === "nuevo" ? `Encontrado ${haceCuanto(l.created_at, ahora, corredor.zona_horaria) ?? ""}`.trim() : haceCuanto(l.estado_at, ahora, corredor.zona_horaria),
                  quieto: diasQuieto(l.estado_at, ahora, corredor.zona_horaria),
                  nombre: l.nombre_anunciante,
                };
                const { principal, segunda } = accionesDueno(elegida, { url: l.url, telefono: l.telefono, propiedadId: l.propiedad_id, mensaje: l.mensaje });
                const instagram = d.fotos[0] ? <InstagramDueno foto={d.fotos[0]} marca={marca} precio={d.precio} zona={d.zona} /> : null;
                return <TarjetaDueno key={l.id} d={d} etapa={elegida} principal={principal} segunda={segunda} formularios={formularios} instagram={instagram} />;
              })}
            </div>
          )}
        </>
      )}

      <details className="dd-como">
        <summary>¿Cómo busca los dueños?</summary>
        <p>
          La extensión abre Encuentra24 en una pestaña de tu Chrome, lee los anuncios de tus zonas y aquí aparecen los dueños. Busca a tu ritmo, como lo
          harías tú: lee cada página, hace pausas y no abre más de una pestaña. Si Encuentra24 te pide confirmar que eres tú, se detiene y te avisa.
        </p>
        <p>
          Busca sola una vez por semana mientras Chrome esté abierto. La puedes pausar o detener desde la pestaña, el panel de la extensión o aquí. Los
          anuncios de <Link href="/panel/duenos/corredores">corredores conocidos</Link> no aparecen.{" "}
          <a href="/panel/duenos/extension">Ver la instalación paso a paso</a>.
        </p>
      </details>
    </div>
  );
}

/** Nombre, colores y logo del corredor para la vista de Instagram (como la lámina de Patty). */
async function marcaTarjeta(
  supabase: Awaited<ReturnType<typeof sesionConCorredor>>["supabase"],
  corredor: Awaited<ReturnType<typeof sesionConCorredor>>["corredor"],
): Promise<MarcaTarjeta> {
  const marca = corredor.marca ?? null;
  let logo: string | null = null;
  const archivo = marca?.logoSobreProfundo ?? null;
  if (archivo && /^https:\/\//.test(archivo)) logo = archivo;
  else if (archivo) {
    const { data } = await supabase.from("corredores").select("slug").eq("id", corredor.id).maybeSingle();
    if (data?.slug) logo = `/marca/${data.slug as string}/logo`;
  }
  return {
    nombre: marca?.nombre ?? corredor.nombre,
    logo,
    colores: marca?.colores ?? { principal: "#008069", profundo: "#111b21", base: "#ffffff" },
  };
}
