import { destino, enlaceMaps, enlaceWaze } from "@/lib/agenda/mapas";
import { accionesDe, accionPrincipal, cuandoVence, direccionDe, ESTADO_ANUNCIO, publicadoHace, seLlegoAPublicar, type AccionAnuncio } from "@/lib/anuncios/pantalla";
import { accionDeSigue, cifrasDeLaCasa, cuandoDeVisita, estadosDeLaCasa, filaDeInteresado, historiaDeLaCasa, horaEntera, loQueDijo, SITUACION_VISITA } from "@/lib/crm/casa-ficha";
import type { VisitaDeCasa } from "@/lib/crm/casas-detalle";
import { liquidacionCierre } from "@/lib/crm/contable";
import { cerrada, datosEnUnaLinea, diaDe, fechaChica, haceCuanto, hoyEn, nombreEstado, precioDe, tipoDe } from "@/lib/crm/lista-casas";
import { telefonoBonito } from "@/lib/crm/perfil";
import { fechaCorta } from "@/lib/formato";
import { MAX_VARIANTES } from "@/lib/fotos/variantes";
import { porAnotar, type VisitaPorAnotar } from "@/lib/panel/como-te-fue";
import { paraAbrir } from "../../anuncios/piezas";
import type { AnuncioAbierto } from "../../anuncios/ventanas";
import type { Leido } from "./leer";

// De lo que se leyó de la base a lo que se ve: textos ya escritos en su zona horaria, para que el servidor y el navegador digan lo mismo.

export interface VisitaEnPantalla {
  clave: string;
  id: string | null;
  clienteId: string;
  cliente: string;
  cuando: string;
  situacion: VisitaDeCasa["situacion"];
  estado: { nombre: string; tono: (typeof SITUACION_VISITA)[keyof typeof SITUACION_VISITA]["tono"] };
  textos: { texto: string; clave: string }[];
  aviso: string | null;
  /** Falta que el cliente diga que sí va. */
  porConfirmar: boolean;
  /** Para contar cómo le fue; null si todavía no toca. */
  anotar: VisitaPorAnotar | null;
}

export interface AnuncioEnPantalla {
  abierto: AnuncioAbierto;
  estado: { nombre: string; tono: "verde" | "azul" | "rojo" | "gris" };
  vence: { texto: string; tono: "ambar" | "rojo" | null };
  publicado: string | null;
  principal: AccionAnuncio | null;
  acciones: AccionAnuncio[];
}

/** Primero lo que viene, de la más cercana a la más lejana; después las que faltan de anotar y, al final, lo pasado desde lo más nuevo. */
const TURNO: Record<VisitaDeCasa["situacion"], number> = { por_venir: 0, sin_anotar: 1, hecha: 2, no_llego: 2, cancelada: 2 };
const enOrden = (visitas: VisitaDeCasa[]) =>
  [...visitas].sort((a, b) => TURNO[a.situacion] - TURNO[b.situacion] || (a.situacion === "por_venir" ? 1 : -1) * a.inicio.localeCompare(b.inicio));

export function armarFicha({ corredor, completa, anuncios, propias, porUbicar, sinIA, ahora }: Leido) {
  const { casa, ficha } = completa;
  const x = hoyEn(ahora, corredor.zona_horaria);
  const dia = (iso: string) => fechaChica(diaDe(iso, x.zona), x.hoy);
  const alquiler = casa.operacion === "alquiler";
  const lugar = destino(casa);
  const suAnuncio = casa.anuncio.id ? anuncios.anuncios.find((a) => a.id === casa.anuncio.id) : undefined;
  // Un anuncio vencido o pausado ya no se ve: su enlace llevaría a una página que no está.
  const enE24 = ["publicado", "por_vencer", "solo_enlace"].includes(casa.anuncio.situacion) ? (casa.anuncio.url ?? casa.url_e24) : null;
  const { cierre } = casa;

  return {
    id: casa.id,
    asistente: corredor.nombre_asistente?.trim() || "Patty",
    corredorId: corredor.id,
    nombreContacto: corredor.nombre_contacto,
    zona: x.zona,
    demo: corredor.activo === false,
    casa,
    cerrada: cerrada(casa),
    /** Vendida o alquilada y con todo anotado: lo que queda es contarle al dueño. */
    anotada: cerrada(casa) && (cierre !== null || casa.cerroOtro !== null),
    /** «Casa en venta». */
    que: `${tipoDe(casa.tipo)} en ${alquiler ? "alquiler" : "venta"}`,
    linea: datosEnUnaLinea(casa),
    precio: precioDe(casa),
    estado: nombreEstado(casa.estado),
    estados: estadosDeLaCasa(casa),
    cifras: cifrasDeLaCasa(casa, x),
    sigue: casa.sigue && { texto: horaEntera(casa.sigue.texto), boton: casa.sigue.boton, urgente: casa.sigue.urgente, accion: accionDeSigue(casa) },
    ficha: { ...ficha, fotos: undefined },
    fotos: ficha.fotos,
    /** Sin fotos propias, la ficha en PDF y las redes salen sin ellas. */
    sinFotosPropias: propias.length === 0,
    propias: propias.map((f) => f.url),
    sinIA,
    /** Cuántas ilustrativas se guardan por foto: al hacer otra, sale la más vieja. */
    topeIlustrativas: MAX_VARIANTES,
    llegar: lugar && { lugar, waze: enlaceWaze(lugar), maps: enlaceMaps(lugar) },
    enE24,
    porUbicar,
    interesados: completa.interesados.map((c) => filaDeInteresado(c, x, completa.visitas)),
    tambien: completa.tambien.map((c) => filaDeInteresado(c, x, completa.visitas)),
    perdidos: completa.perdidos.map((c) => filaDeInteresado(c, x, completa.visitas)),
    visitas: enOrden(completa.visitas).map((v, i): VisitaEnPantalla => {
      const dicho = loQueDijo(v);
      const yaEmpezo = Date.parse(v.inicio) <= ahora.getTime();
      return {
        clave: v.id ?? `${v.clienteId}-${i}`,
        id: v.id,
        clienteId: v.clienteId,
        cliente: v.cliente,
        cuando: cuandoDeVisita(v.inicio, x),
        situacion: v.situacion,
        estado: SITUACION_VISITA[v.situacion],
        ...dicho,
        porConfirmar: v.situacion === "por_venir" && v.estado === "agendada" && !yaEmpezo,
        anotar:
          v.id && (yaEmpezo || v.situacion === "cancelada")
            ? porAnotar(
                { id: v.id, inicio: v.inicio, estado: v.estado, cliente: { id: v.clienteId, nombre: v.cliente }, casa: { titulo: casa.titulo }, comoFue: v.dijeron.find((d) => d.segura)?.texto ?? null },
                x.zona,
              )
            : null,
      };
    }),
    sirve: completa.sirve.map((c) => ({ ...c, propuesta: c.propuesta && `Se la propusiste ${c.propuesta.slice(0, 10) === x.hoy ? "hoy" : `el ${dia(c.propuesta)}`}` })),
    comparables: completa.comparables,
    historia: historiaDeLaCasa(completa.movimientos, x),
    llegaron: completa.llegaron.length,
    anuncio: suAnuncio
      ? ({
          abierto: paraAbrir(suAnuncio),
          estado: ESTADO_ANUNCIO[suAnuncio.estado],
          vence: cuandoVence(suAnuncio),
          publicado: publicadoHace(suAnuncio.dias),
          principal: accionPrincipal(suAnuncio),
          acciones: accionesDe(suAnuncio),
        } satisfies AnuncioEnPantalla)
      : null,
    dueno: completa.dueno && { ...completa.dueno, bonito: completa.dueno.telefono && telefonoBonito(completa.dueno.telefono) },
    cierre: cierre && {
      clienteId: cierre.clienteId,
      cliente: cierre.cliente,
      cuando: `${fechaCorta(diaDe(cierre.fecha, x.zona))}, ${haceCuanto(diaDe(cierre.fecha, x.zona), x.hoy)}`,
      dias: cierre.dias,
      visitas: casa.visitas.hechas,
      cuenta:
        cierre.precio === null
          ? null
          : {
              moneda: cierre.moneda,
              filas: liquidacionCierre({
                precioFinal: cierre.precio,
                moneda: cierre.moneda,
                comision: cierre.comision,
                comisionPct: corredor.comision_pct ?? 5,
                operacion: casa.operacion,
                lista: casa.precio === null ? null : { precio: casa.precio, moneda: casa.moneda },
              }).filas,
            },
    },
  };
}

export type Ficha = ReturnType<typeof armarFicha>;
