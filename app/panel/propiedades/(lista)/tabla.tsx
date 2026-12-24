"use client";

import type { Casa } from "@/lib/crm/casas";
import {
  anuncioCorto,
  cerrada,
  clavesDeOrden,
  contraLaLista,
  diaDe,
  diasDe,
  faltaCorta,
  fechaChica,
  haceCuanto,
  interesDe,
  lineaDe,
  medidasCortas,
  motivoDePausa,
  nombreEstado,
  precioDe,
  quedoAbierto,
  rebajaEnTexto,
  rutaDelAnuncio,
  TONO_ESTADO,
  visitasDe,
  type Atender,
  type Hoy,
  type VerCasas,
} from "@/lib/crm/lista-casas";
import { montoClaro } from "@/lib/crm/contable";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { Chip } from "../../ui/piezas";
import { Tabla, type ColumnaTabla, type FilaTabla } from "../../ui/tabla";
import { useAccionesDeCasa } from "./acciones-casa";
import { AnotarVenta, FotoDeCasa, TresPuntos, VolverAOfrecer } from "./fichas";

// La tabla de Mis casas, para la computadora: una fila por casa con todo lo suyo, y cada pestaña con sus columnas. Cada celda lleva a lo
// que dice (la visita, el anuncio, quién ofreció); el resto de la fila abre la casa. En el teléfono salen las fichas.

/** Los anchos van en casas.css: cambian con el espacio que haya. «Más» se lee en voz alta pero no se ve. */
const COLUMNAS: Record<VerCasas, ColumnaTabla[]> = {
  oferta: [
    { clave: "casa", titulo: "Casa", orden: "asc" },
    { clave: "precio", titulo: "Precio", orden: "desc", lado: "derecha" },
    { clave: "medidas", titulo: "Medidas", orden: "desc" },
    { clave: "estado", titulo: "Estado", orden: "asc" },
    { clave: "dias", titulo: "Días", orden: "desc" },
    { clave: "interesados", titulo: "Interesados", orden: "desc" },
    { clave: "visitas", titulo: "Visitas", orden: "asc" },
    { clave: "oferta", titulo: "Mejor oferta", orden: "desc" },
    { clave: "anuncio", titulo: "Anuncio", orden: "asc" },
    { clave: "falta", titulo: "Le falta", orden: "desc" },
    { clave: "mas", titulo: "Más" },
  ],
  cerradas: [
    { clave: "casa", titulo: "Casa", orden: "asc" },
    { clave: "cliente", titulo: "A quién", orden: "asc" },
    { clave: "precio", titulo: "Precio de lista", orden: "desc", lado: "derecha" },
    { clave: "final", titulo: "Precio final", orden: "desc", lado: "derecha" },
    { clave: "comision", titulo: "Tu comisión", orden: "desc", lado: "derecha" },
    { clave: "cerro", titulo: "Cerró", orden: "desc" },
    { clave: "tardo", titulo: "Tardó", orden: "asc" },
    { clave: "mas", titulo: "Más" },
  ],
  pausadas: [
    { clave: "casa", titulo: "Casa", orden: "asc" },
    { clave: "precio", titulo: "Precio", orden: "desc", lado: "derecha" },
    { clave: "pausa", titulo: "Por qué", orden: "asc" },
    { clave: "desde", titulo: "Desde", orden: "desc" },
    { clave: "abierto", titulo: "Quedó abierto" },
    { clave: "falta", titulo: "Le falta", orden: "desc" },
    { clave: "reactivar", titulo: "Volver a ofrecerla" },
    { clave: "mas", titulo: "Más" },
  ],
  todas: [
    { clave: "casa", titulo: "Casa", orden: "asc" },
    { clave: "precio", titulo: "Precio", orden: "desc", lado: "derecha" },
    { clave: "medidas", titulo: "Medidas", orden: "desc" },
    { clave: "estado", titulo: "Estado", orden: "asc" },
    { clave: "situacion", titulo: "Qué pasa con ella" },
    { clave: "dias", titulo: "Días", orden: "desc" },
    { clave: "mas", titulo: "Más" },
  ],
};

/** `atendiendo`: lo que se tocó en «Por atender»; su columna se queda a la vista aunque haya poco espacio (casas.css). */
export function TablaCasas({ casas, cuales, atendiendo, hoy }: { casas: Casa[]; cuales: VerCasas; atendiendo: Atender | ""; hoy: Hoy }) {
  return (
    <div className="u-casas-tabla" data-cuales={cuales} data-atiende={atendiendo || undefined}>
      {/* Con otras columnas es otra tabla: el orden que se había elegido ya no aplica. */}
      <Tabla key={cuales} columnas={COLUMNAS[cuales]} filas={casas.map((c) => aFila(c, cuales, atendiendo, hoy))} unidad={["casa", "casas"]} etiqueta="Casas" prefijo="t-" />
    </div>
  );
}

const fichaDe = (c: Casa) => `/panel/propiedades/${c.id}`;

function aFila(c: Casa, cuales: VerCasas, atendiendo: Atender | "", hoy: Hoy): FilaTabla {
  const medidas = medidasCortas(c);
  const comunes = {
    casa: <LaCasa c={c} pausa={cuales === "pausadas" ? motivoDePausa(c) : null} />,
    precio: <Precio c={c} />,
    falta: <Falta c={c} todo={atendiendo === "falta"} />,
    mas: <TresPuntos c={c} />,
  };
  const propias = (): Record<string, React.ReactNode> => {
    if (cuales === "cerradas") return deCerrada(c, hoy);
    if (cuales === "pausadas")
      return {
        pausa: <PorQue c={c} />,
        desde: c.pausa?.desde ? (
          <span className="u-casas-linea">
            {fechaChica(c.pausa.desde, hoy.hoy)}
            <small>{haceCuanto(c.pausa.desde, hoy.hoy)}</small>
          </span>
        ) : (
          <span className="u-suave">Sin anotar</span>
        ),
        abierto: quedoAbierto(c) ?? <span className="u-suave">Nada</span>,
        reactivar: <VolverAOfrecer c={c} />,
      };
    return {
      medidas: medidas.cuartos || medidas.metros ? (
        <span className="u-casas-linea">
          {medidas.cuartos ?? medidas.metros}
          {medidas.cuartos && medidas.metros && <small>{medidas.metros}</small>}
        </span>
      ) : null,
      estado: <Estado c={c} conQuien={cuales === "oferta"} />,
      dias: <Dias c={c} />,
      ...(cuales === "todas"
        ? { situacion: <LoQuePasa c={c} hoy={hoy} /> }
        : { interesados: <Interesados c={c} />, visitas: <Visitas c={c} hoy={hoy} />, oferta: <MejorOferta c={c} />, anuncio: <Anuncio c={c} hoy={hoy} /> }),
    };
  };
  return { id: c.id, href: fichaDe(c), celdas: { ...comunes, ...propias() }, orden: clavesDeOrden(c) };
}

function deCerrada(c: Casa, hoy: Hoy): Record<string, React.ReactNode> {
  const { cierre } = c;
  if (!cierre) {
    const cliente = c.cerroOtro ? <span className="u-suave">{c.operacion === "alquiler" ? "La alquiló" : "La vendió"} otro corredor</span> : <AnotarVenta c={c} />;
    return { cliente, cerro: c.cerroOtro && fechaChica(c.cerroOtro.desde, hoy.hoy) };
  }
  const rebaja = rebajaEnTexto(cierre.rebaja);
  return {
    cliente: (
      <EnlaceRapido href={`/panel/clientes/${cierre.clienteId}`} className="u-casas-enlace" title={cierre.cliente}>
        {cierre.cliente}
      </EnlaceRapido>
    ),
    final:
      cierre.precio === null ? (
        <Anotar c={c} texto="Anotarlo" de="el precio" />
      ) : (
        <span className="u-casas-linea">
          <Monto fuerte>{montoClaro(cierre.precio, cierre.moneda)}</Monto>
          {c.operacion === "alquiler" && <small>al mes</small>}
          {rebaja && <small>{rebaja}</small>}
        </span>
      ),
    comision: cierre.comision !== null ? <Monto>{montoClaro(cierre.comision, cierre.moneda)}</Monto> : <Anotar c={c} texto="Anotarla" de="la comisión" />,
    cerro: fechaChica(diaDe(cierre.fecha, hoy.zona), hoy.hoy),
    tardo: cierre.dias === 0 ? "El mismo día" : `${cierre.dias} ${cierre.dias === 1 ? "día" : "días"}`,
  };
}

// ---- Las celdas

/** Foto, título y dónde queda. Con menos espacio, sus medidas, su estado y por qué está pausada bajan aquí en vez de apretarse en su columna. */
function LaCasa({ c, pausa }: { c: Casa; pausa: string | null }) {
  const { corta } = medidasCortas(c);
  return (
    <span className="u-tabla-principal">
      <FotoDeCasa c={c} ancho={160} />
      <span className="u-fila-texto">
        <EnlaceRapido href={fichaDe(c)} className="u-tabla-principal-enlace" title={c.titulo}>
          <span className="u-casas-dos">{c.titulo}</span>
        </EnlaceRapido>
        <span className="u-fila-detalle u-casas-partes">
          <span>{c.zona ?? c.canton ?? "Sin zona"}</span>
          <span>{c.codigo}</span>
        </span>
        {corta && (
          <span className="u-fila-detalle u-casas-partes u-casas-medidas-aqui">
            {corta.split(" · ").map((parte) => (
              <span key={parte}>{parte}</span>
            ))}
          </span>
        )}
        {pausa && <span className="u-fila-detalle u-casas-pausa-aqui">{pausa}</span>}
        {!c.enOferta || c.estado === "reservada" ? (
          <span className="u-casas-estado-aqui">
            <Chip tono={TONO_ESTADO[c.estado]}>{nombreEstado(c.estado)}</Chip>
          </span>
        ) : null}
      </span>
    </span>
  );
}

const Monto = ({ children, fuerte = false }: { children: string; fuerte?: boolean }) => (
  <span className="u-casas-monto" data-fuerte={fuerte ? "si" : undefined}>
    {children}
  </span>
);

function Precio({ c }: { c: Casa }) {
  const { abrir } = useAccionesDeCasa();
  const precio = precioDe(c);
  const mejor = c.enOferta ? c.mejoresOfertas[0] : undefined;
  if (!precio) {
    // En una del sitio el precio se pone allá: la ventana lo explica.
    if (cerrada(c)) return <span className="u-suave">Sin precio</span>;
    return (
      <button type="button" className="u-enlace" onClick={() => abrir("precio", c)}>
        Ponerle precio
        <span className="u-oculto"> a {c.titulo}</span>
      </button>
    );
  }
  return (
    <span className="u-casas-linea">
      <Monto fuerte={!cerrada(c)}>{precio.monto}</Monto>
      {precio.alMes && <small>al mes</small>}
      {!precio.alMes && !cerrada(c) && c.porM2.texto && <small title={c.porM2.comparacion?.texto}>{c.porM2.texto.replace("por m²", "por\u00a0m²")}</small>}
      {mejor && (
        <small className="u-casas-oferta-aqui u-casas-ojo">
          Ofrecen <Monto>{montoClaro(mejor.monto, mejor.moneda)}</Monto>
        </small>
      )}
    </span>
  );
}

function Estado({ c, conQuien }: { c: Casa; conQuien: boolean }) {
  return (
    <span className="u-casas-linea">
      <Chip tono={TONO_ESTADO[c.estado]}>{nombreEstado(c.estado)}</Chip>
      {conQuien && c.reserva?.cliente && (
        <small className="u-casas-dos" title={c.reserva.cliente}>
          {c.reserva.anotada ? "por" : "negocia"} {c.reserva.cliente}
        </small>
      )}
    </span>
  );
}

function LoQuePasa({ c, hoy }: { c: Casa; hoy: Hoy }) {
  const { texto, tono } = lineaDe(c, hoy);
  return (
    <span className="u-casas-situacion" data-tono={tono}>
      {texto}
    </span>
  );
}

function Dias({ c }: { c: Casa }) {
  const dias = diasDe(c);
  if (!dias) return <span className="u-suave">Sin anotar</span>;
  return (
    <span className="u-casas-linea" title={cerrada(c) ? undefined : c.publicada.texto}>
      <span className={c.ritmo === "fria" ? "u-casas-ojo" : undefined}>
        {dias.n} {dias.n === 1 ? "día" : "días"}
      </span>
      <small>{dias.de}</small>
    </span>
  );
}

function Interesados({ c }: { c: Casa }) {
  const { n, quienes, todos, leSirve } = interesDe(c);
  if (n > 0)
    return (
      <EnlaceRapido href={`${fichaDe(c)}#interesados`} className="u-casas-celda" title={todos ?? undefined}>
        <span>{n}</span>
        <small className="u-casas-dos">{quienes}</small>
      </EnlaceRapido>
    );
  if (leSirve > 0)
    return (
      <EnlaceRapido href={`${fichaDe(c)}?hacer=proponer`} className="u-casas-celda">
        <span className="u-suave">Ninguno</span>
        <small className="u-casas-verde">Le sirve a {leSirve}</small>
      </EnlaceRapido>
    );
  return <span className="u-suave">Ninguno</span>;
}

function Visitas({ c, hoy }: { c: Casa; hoy: Hoy }) {
  const visitas = visitasDe(c, hoy);
  if (!visitas.length) return <span className="u-suave">Sin visitas</span>;
  return visitas.map((v) => {
    // Con dos en la celda, el nombre queda al pasar por encima: lo que importa es cuándo.
    const dentro = (
      <>
        <span className="u-casas-dos">{v.texto}</span>
        {v.detalle && visitas.length === 1 && (
          <small className="u-casas-dos" title={v.detalle}>
            {v.detalle}
          </small>
        )}
      </>
    );
    return v.visita ? (
      <EnlaceRapido key={v.visita} href={`/panel/agenda/visita/${v.visita}`} className="u-casas-celda" data-tono={v.tono ?? undefined} title={v.detalle ?? undefined}>
        {dentro}
      </EnlaceRapido>
    ) : (
      <span key="ultima" className="u-casas-linea">
        {dentro}
      </span>
    );
  });
}

function MejorOferta({ c }: { c: Casa }) {
  const [mejor, enLaOtra] = c.mejoresOfertas;
  if (!mejor) return <span className="u-suave">Ninguna</span>;
  const contra = contraLaLista(mejor.pctDelPrecio);
  return (
    <EnlaceRapido href={`/panel/clientes/${mejor.clienteId}`} className="u-casas-celda" title={`${mejor.cliente}: ${mejor.texto}`}>
      <Monto fuerte>{montoClaro(mejor.monto, mejor.moneda)}</Monto>
      {contra && <small>{contra}</small>}
      {enLaOtra && <small>y {montoClaro(enLaOtra.monto, enLaOtra.moneda)}</small>}
      {mejor.pendiente && <small className="u-casas-ojo">por contestar</small>}
    </EnlaceRapido>
  );
}

const ANUNCIO = { ninguno: "Prepararlo", vencido: "Renovarlo", preparado: "Publicarlo", pausado: "Verlo" } as const;

function Anuncio({ c, hoy }: { c: Casa; hoy: Hoy }) {
  const { situacion } = c.anuncio;
  const dias = diasDe(c);
  const dentro = (
    <>
      <span className="u-casas-dos">{anuncioCorto(c, hoy)}</span>
      {situacion in ANUNCIO && <small className="u-casas-verde">{ANUNCIO[situacion as keyof typeof ANUNCIO]}</small>}
      {dias && (
        <small className="u-casas-dias-aqui">
          {dias.n} {dias.n === 1 ? "día" : "días"} {dias.de}
        </small>
      )}
    </>
  );
  // Ya estaba publicada antes de llegar al panel: no hay anuncio propio que abrir.
  if (situacion === "solo_enlace")
    return (
      <a href={rutaDelAnuncio(c)} target="_blank" rel="noreferrer" className="u-casas-celda">
        {dentro}
      </a>
    );
  return (
    <EnlaceRapido href={rutaDelAnuncio(c)} className="u-casas-celda" data-tono={situacion === "vencido" ? "rojo" : situacion === "por_vencer" ? "ambar" : undefined}>
      {dentro}
    </EnlaceRapido>
  );
}

function Falta({ c, todo }: { c: Casa; todo: boolean }) {
  const falta = faltaCorta(c);
  if (!falta) return <span className="u-suave">{c.enOferta || c.estado === "inactiva" ? "Nada" : null}</span>;
  return (
    <EnlaceRapido href={`${fichaDe(c)}${/foto/i.test(falta.primero) ? "?ver=fotos#fotos" : "?ver=datos"}`} className="u-casas-celda" title={falta.todo}>
      <span className="u-casas-dos">{falta.primero}</span>
      {todo ? falta.cada.slice(1).map((f) => <small key={f}>{f}</small>) : falta.mas && <small>{falta.mas}</small>}
    </EnlaceRapido>
  );
}

function PorQue({ c }: { c: Casa }) {
  const { abrir } = useAccionesDeCasa();
  return (
    <button type="button" className="u-casas-celda" aria-haspopup="dialog" onClick={() => abrir("pausar", c)}>
      <span className={c.pausa?.motivo ? "u-casas-dos" : "u-casas-ojo"}>{motivoDePausa(c)}</span>
      <span className="u-oculto">Cambiar por qué está pausada {c.titulo}</span>
    </button>
  );
}

/** Lo que faltó decir al cerrar se completa en la ficha de quien la compró. */
function Anotar({ c, texto, de }: { c: Casa; texto: string; de: string }) {
  return (
    <EnlaceRapido href={`/panel/clientes/${c.cierre!.clienteId}`} className="u-enlace">
      {texto}
      <span className="u-oculto">
        : {de} de {c.titulo}
      </span>
    </EnlaceRapido>
  );
}
