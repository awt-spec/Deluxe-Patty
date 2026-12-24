import { redirect } from "next/navigation";
import { encaja, resumenBusca, telefonoBonito, type Busca } from "@/lib/crm/perfil";
import type { Foto, Propiedad } from "@/lib/datos/tipos";
import { todas } from "@/lib/datos/todas";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { ordenarFotos } from "@/lib/panel/formularios";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { enPalabras, esencialesQueFaltan, resumenBloque } from "@/lib/propiedades/datos-casa";
import { BotonAccion } from "../../conversaciones/boton-accion";
import { IconoAgregar, IconoAlerta, IconoMegafono, IconoPersonas } from "../../iconos";
import { IconoImagen } from "../../redes/iconos";
import { BotonEnlace, Cabecera, CajaIcono, Chip, Columna, Fila, FotoRedonda, Lista, Nota, Pagina, Rejilla, Tarjeta } from "../../ui/piezas";
import { deshacerCiclo, reactivarCasa } from "../ciclo-acciones";
import { SubirFotos } from "../subir-fotos";
import { FichaGuardada } from "./ficha-viva";
import { CompletarCasa, FichaEnPdf } from "./lo-que-sigue";

const ES_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const COLUMNAS =
  "id, codigo, titulo, tipo, operacion, precio, moneda, provincia, canton, distrito, zona, habitaciones, banos, m2_construccion, m2_terreno, descripcion, amenidades, url_e24, estado, fotos";
const A_LA_VISTA = 5;

type ClienteQueBusca = { id: string; nombre: string | null; telefono: string; busca: Busca | null };

/** Recién guardada: sus fotos y lo que sigue, sin salir de la pantalla. */
export async function RecienAgregada({ id }: { id: string }) {
  const { supabase, corredor } = await sesionConCorredor();
  if (!ES_ID.test(id)) redirect("/panel/propiedades/nueva");
  const [deLaCasa, clientes] = await Promise.all([
    supabase.from("propiedades").select(COLUMNAS).eq("corredor_id", corredor.id).eq("id", id).maybeSingle(),
    todas<ClienteQueBusca>("leer_casa_nueva_clientes", (desde, hasta) =>
      supabase.from("contactos").select("id, nombre, telefono, busca").eq("corredor_id", corredor.id).eq("es_corredor", false).not("etapa", "in", "(cerrado,perdido)").order("id").range(desde, hasta),
    ),
  ]);
  if (deLaCasa.error) throw new ErrorDatos("leer_casa_nueva", deLaCasa.error.code, "");
  if (!deLaCasa.data) redirect("/panel/propiedades/nueva");
  const { fotos: suyas, ...casa } = deLaCasa.data as unknown as Propiedad & { fotos: Foto[] | null };
  const fotos = ordenarFotos(suyas ?? []);
  const faltan = esencialesQueFaltan(casa);
  const enOferta = casa.estado === "activa";
  const lesSirve = enOferta ? clientes.filter((c) => encaja(c.busca ?? {}, casa)) : [];
  const ficha = `/panel/propiedades/${casa.id}`;
  const asistente = corredor.nombre_asistente ?? "Patty";
  return (
    <Pagina className="u-casanueva u-casanueva-hecha">
      <Cabecera
        titulo={casa.titulo}
        junto={<Chip tono={enOferta ? "verde" : "gris"}>{resumenBloque("otros", { estado: casa.estado })}</Chip>}
        migas={[{ texto: "Mis casas", href: "/panel/propiedades" }, { texto: "Recién agregada" }]}
        apoyo={[casa.codigo, resumenBloque("tipo", casa), resumenBloque("precio", casa), resumenBloque("medidas", casa)].filter(Boolean).join(" · ")}
        acciones={
          <>
            <BotonEnlace href={ficha}>Ver la casa</BotonEnlace>
            <BotonEnlace href="/panel/propiedades/nueva" Icono={IconoAgregar}>
              Agregar otra
            </BotonEnlace>
          </>
        }
      />
      <Rejilla columnas="lateral">
        <Columna>
          {casa.estado === "inactiva" && (
            <Nota tono="ambar" Icono={IconoAlerta}>
              <div className="u-casanueva-nota">
                {faltan.length > 0 ? (
                  <>
                    <p className="u-casanueva-dice">
                      Quedó pausada: le falta {enPalabras(faltan)}. Sin eso, {asistente} no se la ofrece a nadie.
                    </p>
                    <CompletarCasa casa={casa} faltan={faltan} />
                  </>
                ) : (
                  <>
                    <p className="u-casanueva-dice">Quedó pausada: {asistente} no se la ofrece a nadie hasta que la pongas en oferta.</p>
                    <BotonAccion accion={reactivarCasa} datos={{ id: casa.id }} alDeshacer={deshacerCiclo} pendiente="Guardando…" chico dataPatty="casa-nueva-ofrecer">
                      Ponerla en oferta
                    </BotonAccion>
                  </>
                )}
              </div>
            </Nota>
          )}
          <Tarjeta titulo="Fotos" numero={fotos.length || null} apoyo="La primera es la portada" id="fotos">
            <SubirFotos propiedadId={casa.id} actuales={fotos.length} fotos={fotos.map((f) => f.url)} demo={corredor.activo === false} />
          </Tarjeta>
          <Tarjeta titulo="Así quedó" className="u-casanueva-quedo" dataPatty="casa-nueva-ficha">
            <FichaGuardada casa={casa} />
          </Tarjeta>
        </Columna>
        <Columna>
          <Tarjeta titulo="Lo que sigue" sinRelleno>
            <Lista>
              {/* De una pausada no se prepara anuncio: primero, ponerla en oferta. */}
              {enOferta && (
                <Fila href={`${ficha}?hacer=anunciar`} izquierda={<CajaIcono Icono={IconoMegafono} tono="verde" />} titulo="Preparar su anuncio" detalle="Título y descripción para Encuentra24" dataPatty="casa-nueva-anuncio" />
              )}
              <FichaEnPdf id={casa.id} />
              <Fila href={`${ficha}/redes?ver=imagen`} izquierda={<CajaIcono Icono={IconoImagen} tono="morado" />} titulo="Imagen para redes" detalle="Post e historia con su foto y su precio" dataPatty="casa-nueva-redes" />
            </Lista>
          </Tarjeta>
          <Tarjeta
            titulo={lesSirve.length ? `Le sirve a ${lesSirve.length} ${lesSirve.length === 1 ? "cliente" : "clientes"}` : "¿A quién le sirve?"}
            sinRelleno={lesSirve.length > 0}
            accion={
              lesSirve.length > 0 && (
                <BotonEnlace href={`${ficha}?hacer=proponer`} chico Icono={IconoPersonas} dataPatty="casa-nueva-proponer">
                  Proponérsela
                </BotonEnlace>
              )
            }
          >
            {lesSirve.length > 0 ? (
              <Lista>
                {lesSirve.slice(0, A_LA_VISTA).map((c) => (
                  <Fila key={c.id} href={`/panel/clientes/${c.id}`} izquierda={<FotoRedonda nombre={c.nombre} telefono={c.telefono} tamano="chico" />} titulo={c.nombre ?? telefonoBonito(c.telefono)} detalle={resumenBusca(c.busca ?? {})} />
                ))}
                {lesSirve.length > A_LA_VISTA && <Fila href={`${ficha}?hacer=proponer`} titulo={`Ver a los otros ${lesSirve.length - A_LA_VISTA}`} />}
              </Lista>
            ) : (
              <p className="u-suave">{enOferta ? "Por ahora ningún cliente tuyo busca algo así." : "Cuando esté en oferta te digo qué clientes buscan algo así."}</p>
            )}
          </Tarjeta>
        </Columna>
      </Rejilla>
    </Pagina>
  );
}
