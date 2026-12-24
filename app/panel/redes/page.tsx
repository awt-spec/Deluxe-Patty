import type { Metadata } from "next";
import type { Corredor, Foto } from "@/lib/datos/tipos";
import type { Casa } from "@/lib/crm/casas";
import { fotosPropias } from "@/lib/fotos/origen";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { casasDe } from "@/lib/panel/casas-datos";
import { ETIQUETA_ESTADO } from "@/lib/panel/formularios";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { MAX_FOTOS_ANALISIS } from "@/lib/redes/analisis-fotos";
import { fotosParaRedes, mejoresReales, opcionesDeFoto } from "@/lib/redes/fotos";
import { materialDe, quePublicarPrimero, resumenDeMaterial } from "@/lib/redes/material";
import { PARTES_REDES, parteDe, rutaRedes } from "@/lib/redes/rutas";
import { etiquetaCasa, precioCasa } from "@/lib/redes/texto";
import { esCodigoDelSitio } from "@/lib/sitio/casa-del-sitio";
import { IconoAlerta } from "../iconos";
import type { OpcionElegir } from "../ui/elegir";
import { Cabecera, Enlace, Nota, Pagina, Pestanas } from "../ui/piezas";
import { Casas } from "./casas";
import { ElegirCasa } from "./elegir-casa";
import { Estrategia } from "./estrategia";
import { AnalizarFotos } from "./fotos";
import { Pautas } from "./pautas";
import { MejorarPost } from "./post";
import type { CasaElegida, CasaLista } from "./tipos";
import "./redes.css";

// Redes sociales: qué casa conviene publicar, qué se puede sacar ya de cada una y las cuatro herramientas de la estratega (mejorar un
// post, la pauta, la estrategia y las fotos). Solo casas en oferta o pausadas; se lee con la sesión del corredor.

export const metadata: Metadata = { title: "Redes sociales" };

const COLUMNAS = "id, codigo, titulo, tipo, operacion, precio, moneda, zona, canton, habitaciones, banos, m2_construccion, m2_terreno, amenidades, fotos";
/** Cuántas casas se ofrecen para empezar cuando todavía no se ha elegido una. */
const PARA_EMPEZAR = 6;
const SIN_ELEGIR = {
  pautas: { titulo: "Elige la casa y te digo cómo pautarla", texto: "Cuánto invertir, a quién mostrársela y con qué anuncio, con los datos de su ficha. Desde aquí no se paga nada." },
  estrategia: { titulo: "Elige la casa y te armo su plan de dos semanas", texto: "Qué decir de ella y a quién, qué publicar cada día, cuánto pagar y qué medir." },
  fotos: { titulo: "Elige la casa y reviso sus fotos", texto: "Con cuál abrir, cuáles mejorar, qué espacios faltan y en qué orden ponerlas." },
};

const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const TONO_ANUNCIO: Partial<Record<Casa["anuncio"]["situacion"], "ambar" | "rojo">> = { por_vencer: "ambar", vencido: "rojo" };

/** De la casa, solo lo que se ve en la lista: nada de clientes ni de dueños llega al navegador. */
const paraLista = (c: Casa): CasaLista => ({
  id: c.id,
  codigo: c.codigo,
  titulo: c.titulo,
  estado: c.estado as CasaLista["estado"],
  operacion: c.operacion as CasaLista["operacion"],
  etiqueta: etiquetaCasa(c),
  precio: precioCasa(c),
  portada: c.portada,
  fotos: c.fotos,
  ...materialDe(c),
  movimiento: { dias: c.movimiento.dias, texto: c.movimiento.texto },
  anuncio: { texto: c.anuncio.texto, tono: TONO_ANUNCIO[c.anuncio.situacion] ?? null },
});

async function casaElegida(s: Awaited<ReturnType<typeof sesionConCorredor>>, id: string): Promise<CasaElegida | null> {
  const { data, error } = await s.supabase.from("propiedades").select(COLUMNAS).eq("corredor_id", s.corredor.id).eq("id", id).maybeSingle();
  if (error) throw new ErrorDatos("leer casa para redes", error.code, "");
  if (!data) return null;
  const { fotos, ...casa } = data as unknown as Omit<CasaElegida, "fotos"> & { fotos: Foto[] | null };
  const suyas = fotosParaRedes(fotos ?? [], s.corredor as Corredor, fotosPropias);
  return {
    ...casa,
    amenidades: casa.amenidades ?? [],
    delSitio: esCodigoDelSitio(casa.codigo),
    etiqueta: etiquetaCasa(casa),
    precioTexto: precioCasa(casa),
    totalFotos: fotos?.length ?? 0,
    // Las mismas que analiza el servidor, en el mismo orden.
    fotos: mejoresReales(opcionesDeFoto(suyas))
      .slice(0, MAX_FOTOS_ANALISIS)
      .map((o, i) => ({ id: `F${i + 1}`, url: o.url, nombre: o.nombre, ancho: null, alto: null, mejorada: o.tipo === "mejorada", original: o.original })),
  };
}

export default async function RedesSociales({ searchParams }: { searchParams: Promise<{ casa?: string | string[]; ver?: string | string[] }> }) {
  const q = await searchParams;
  const [pedida, ver] = [uno(q.casa), uno(q.ver)];
  const s = await sesionConCorredor();
  const { supabase, corredor } = s;
  const asistente = corredor.nombre_asistente ?? "Patty";
  const parte = parteDe(ver, pedida);

  const { casas: todas } = await casasDe(supabase, corredor);
  // Las pausadas al final, como en Mis casas; las cerradas ya no se publican.
  const casas = [...todas.filter((c) => c.enOferta), ...todas.filter((c) => c.estado === "inactiva")];
  const primero = quePublicarPrimero(casas);
  const encontrada = parte !== "casas" && pedida ? (todas.find((c) => c.id === pedida) ?? null) : null;
  const elegida = encontrada && casas.includes(encontrada) ? await casaElegida(s, encontrada.id) : null;

  return (
    <Pagina>
      <Cabecera titulo="Redes sociales" apoyo={casas.length ? resumenDeMaterial(casas) : "El post, la historia, el video y el texto de cada casa"}>
        <Pestanas
          etiqueta="Partes de Redes sociales"
          actual={parte}
          items={PARTES_REDES.map((p) => ({ id: p.id, nombre: p.nombre, href: rutaRedes(p.id, elegida?.id), dataPatty: `estratega-pestana-${p.id}` }))}
        />
      </Cabecera>
      {parte === "casas" || (!casas.length && !pedida && parte !== "post") ? (
        // Sin casas no hay para cuál armar la pauta, la estrategia ni las fotos: se dice cómo agregar una.
        <Casas casas={casas.map(paraLista)} primero={primero} corredorId={corredor.id} asistente={asistente} ahora={new Date().toISOString()} zona={corredor.zona_horaria} />
      ) : (
        <>
          {pedida && !elegida && (
            <Nota tono="ambar" Icono={IconoAlerta}>
              {encontrada ? (
                <>
                  La casa «{encontrada.titulo}» está {ETIQUETA_ESTADO[encontrada.estado as keyof typeof ETIQUETA_ESTADO].toLowerCase()}. Aquí se trabaja con las que están en oferta o pausadas.{" "}
                  <Enlace href={`/panel/propiedades/${encontrada.id}`}>Ver esa casa</Enlace>
                </>
              ) : (
                "No encontré esa casa: elige una de la lista."
              )}
            </Nota>
          )}
          <ElegirCasa
            key={parte}
            parte={parte}
            casa={elegida}
            opciones={casas.map(opcion)}
            sinElegir={parte === "post" || elegida ? null : { ...SIN_ELEGIR[parte], sugeridas: paraEmpezar(casas, primero, parte === "fotos") }}
          >
            {parte === "post" ? (
              <MejorarPost casa={elegida} corredorId={corredor.id} zona={corredor.zona_horaria} />
            ) : !elegida ? null : parte === "pautas" ? (
              <Pautas casa={elegida} corredorId={corredor.id} zona={corredor.zona_horaria} comisionPct={corredor.comision_pct ?? null} />
            ) : parte === "estrategia" ? (
              <Estrategia casa={elegida} corredorId={corredor.id} zona={corredor.zona_horaria} asistente={asistente} />
            ) : (
              <AnalizarFotos casa={elegida} corredorId={corredor.id} zona={corredor.zona_horaria} />
            )}
          </ElegirCasa>
        </>
      )}
    </Pagina>
  );
}

const opcion = (c: Casa): OpcionElegir => ({
  valor: c.id,
  nombre: c.titulo,
  detalle: [c.codigo, etiquetaCasa(c), precioCasa(c) ?? "Sin precio"].join(" · "),
  foto: c.portada,
  grupo: c.estado === "inactiva" ? "Pausadas" : "En oferta",
});

/** Primero las que conviene publicar, con su razón; luego las demás en oferta. */
function paraEmpezar(casas: Casa[], primero: ReturnType<typeof quePublicarPrimero>, conFotos: boolean) {
  const razon = new Map(primero.map((s) => [s.casaId, s.razon]));
  return casas
    .filter((c) => c.enOferta && (!conFotos || c.fotos > 0))
    .sort((a, b) => Number(razon.has(b.id)) - Number(razon.has(a.id)))
    .slice(0, PARA_EMPEZAR)
    .map((c) => ({ id: c.id, titulo: c.titulo, detalle: razon.get(c.id) ?? [etiquetaCasa(c), precioCasa(c)].filter(Boolean).join(" · "), portada: c.portada }));
}
