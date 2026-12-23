import "server-only";
import { Document, Image, Page, Text, View, renderToBuffer, type DocumentProps, type TextProps } from "@react-pdf/renderer";
import type { PropsWithChildren, ReactElement, ReactNode } from "react";
import { diaLargo } from "../agenda/formato";
import { porcentaje } from "../crm/contable";
import { montoExacto, type Moneda, type Montos } from "../crm/dinero";
import type { FilaCierre } from "../crm/resultados";
import { prepararLetras } from "../fichas/letras";
import { marcaNeutra, type Marca } from "../fichas/marca";
import { EncabezadoDelgado, FilaCifras, LETRA, MARGEN_PAGINA as M, mezclar, PieDePagina, tipografiaDe } from "../fichas/piezas-pdf";
import { rutaDeMarca } from "../marcas/archivo";
import type { DatosResultados } from "./resultados-datos";
import {
  avisoDeCasa,
  cambioDeCierres,
  cambiosDeGanado,
  contraLoQuePide,
  cuantos,
  detalleDelTotal,
  diaCorto,
  diasHastaCerrar,
  dineroEnFrase,
  dondeSePerdieron,
  fraseCierres,
  fraseMeses,
  fraseOrigenes,
  frasePasos,
  frasePerdidos,
  fraseTrimestre,
  lineasDeDinero,
  mayuscula,
  monedasCon,
  montoCorto,
  nombreDe,
  NOMBRE_MONEDA,
  nombreOrigen,
  partesDeOferta,
  periodoEnPalabras,
  sePerdieron,
  siCierran,
  sigueNegociando,
  totalesDeCierres,
  trimestreEnPalabras,
} from "./resultados-reglas";

// "Resultados" en papel, con la marca del corredor. Son las mismas cuentas de la pantalla, con el mismo periodo y el mismo filtro. No
// lleva tabla para las gráficas: cada barra dice su monto.

interface Tema {
  c: Marca["colores"];
  serif: { fontFamily: string[]; fontWeight: number };
  suave: string;
  linea: string;
}
const TINTA = "#1f2a30";
const APOYO = "#5b6870";
const BLANCO = "#ffffff";
const SIN = "—";

// --- Piezas -------------------------------------------------------------------------------------------------------

/** Un nombre pegado, sin espacios, taparía la columna de al lado: solo una palabra así de larga se puede cortar. */
const PALABRA_LARGA = /\S{20,}/;
const enTrozos = (palabra: string): string[] => palabra.match(/.{1,8}/gu) ?? [palabra];

/** El signo ₡ viene en otro archivo de letra y react-pdf parte el renglón justo ahí, con un guion: el castigo de 10.000 se lo prohíbe. */
const Texto = ({ children, ...p }: PropsWithChildren<TextProps>) => (
  <Text {...(typeof children === "string" && PALABRA_LARGA.test(children) ? { hyphenationCallback: enTrozos } : { hyphenationPenalty: 10_000 })} {...p}>
    {children}
  </Text>
);

/** `largo`: puede seguir en otra página. Las demás van enteras, con su título. */
function Seccion({ tema, titulo, apoyo, largo, children }: { tema: Tema; titulo: string; apoyo?: string; largo?: boolean; children: ReactNode }) {
  const cabeza = (
    <View minPresenceAhead={90} style={{ marginTop: 15, marginBottom: 8 }}>
      <Texto style={{ ...tema.serif, fontSize: 15, lineHeight: 1.25, color: tema.c.profundo }}>{titulo}</Texto>
      <View style={{ width: 32, height: 1.2, backgroundColor: tema.c.principal, marginTop: 5 }} />
      {apoyo && <Texto style={{ fontSize: 8.8, lineHeight: 1.4, color: APOYO, marginTop: 6 }}>{apoyo}</Texto>}
    </View>
  );
  // Sin caja alrededor: `minPresenceAhead` solo mira a los hermanos.
  return largo ? (
    <>
      {cabeza}
      {children}
    </>
  ) : (
    <View wrap={false}>
      {cabeza}
      {children}
    </View>
  );
}

function Frase({ tema, children }: { tema: Tema; children: string | null }) {
  if (!children) return null;
  return (
    <View wrap={false} style={{ marginTop: 9, backgroundColor: tema.suave, borderLeftWidth: 3, borderLeftColor: tema.c.principal, borderRadius: 3, paddingVertical: 7, paddingHorizontal: 11 }}>
      <Texto style={{ fontSize: 9.5, lineHeight: 1.4, color: tema.c.profundo }}>{children}</Texto>
    </View>
  );
}

/** Más filas que esto y la tabla puede seguir en otra página. */
const LARGA = 8;

const Nada = ({ children }: { children: string }) => <Texto style={{ fontSize: 9.5, lineHeight: 1.4, color: APOYO }}>{children}</Texto>;

interface Columna {
  /** Sin títulos, la tabla sale sin encabezado. */
  titulo?: string;
  /** % del ancho. */
  ancho: number;
  lado?: "right";
}
/** El dato y, debajo y más chico, lo que lo explica. */
type Celda = string | { dato: string; abajo?: string | null };

function Tabla({ tema, columnas, filas, total }: { tema: Tema; columnas: Columna[]; filas: Celda[][]; total?: Celda[] }) {
  const larga = filas.length > LARGA;
  const celda = (j: number) => ({ width: `${columnas[j]!.ancho}%`, paddingVertical: 4.5, paddingHorizontal: 6 });
  const renglon = (f: Celda[], clave: string | number, estilo: { fondo: string; raya: number; peso?: number }) => (
    <View key={clave} wrap={false} style={{ flexDirection: "row", backgroundColor: estilo.fondo, borderTopWidth: estilo.raya, borderTopColor: tema.linea }}>
      {f.map((x, j) => {
        const { dato, abajo } = typeof x === "string" ? { dato: x, abajo: null } : x;
        return (
          <View key={j} style={celda(j)}>
            <Texto style={{ fontSize: 8.6, lineHeight: 1.3, color: TINTA, fontWeight: estilo.peso ?? (j === 0 ? 500 : 400), textAlign: columnas[j]!.lado ?? "left" }}>{dato}</Texto>
            {!!abajo && <Texto style={{ fontSize: 7.4, lineHeight: 1.3, color: APOYO, textAlign: columnas[j]!.lado ?? "left" }}>{abajo}</Texto>}
          </View>
        );
      })}
    </View>
  );
  return (
    // Una tabla corta no se parte; una larga se parte entre filas y repite su encabezado. Sin orillas: seguirían hasta el pie de la página.
    <View wrap={larga} style={larga ? { borderBottomWidth: 0.75, borderBottomColor: tema.linea } : { borderRadius: 4, borderWidth: 0.75, borderColor: tema.linea }}>
      {columnas[0]!.titulo && (
        <View fixed minPresenceAhead={30} style={{ flexDirection: "row", backgroundColor: tema.c.profundo }}>
          {columnas.map((k, j) => (
            <Texto key={j} style={{ ...celda(j), fontSize: 8, lineHeight: 1.3, fontWeight: 600, color: BLANCO, textAlign: k.lado ?? "left" }}>
              {k.titulo}
            </Texto>
          ))}
        </View>
      )}
      {filas.map((f, i) => renglon(f, i, { fondo: i % 2 ? tema.suave : BLANCO, raya: i ? 0.5 : 0 }))}
      {total && renglon(total, "total", { fondo: BLANCO, raya: 1, peso: 600 })}
    </View>
  );
}

function Tarjeta({ tema, etiqueta, lineas, notas }: { tema: Tema; etiqueta: string; lineas: string[]; notas: (string | false | null | undefined)[] }) {
  // La letra baja con el monto más largo: "₡120.000.000" tiene que caber en un cuarto de página.
  const largo = Math.max(...lineas.map((l) => l.length));
  return (
    <View style={{ flexGrow: 1, flexBasis: 0, borderWidth: 0.75, borderColor: tema.linea, borderRadius: 4, paddingVertical: 11, paddingHorizontal: 10 }}>
      <Texto style={{ fontSize: 8, lineHeight: 1.3, color: APOYO, marginBottom: 4 }}>{etiqueta}</Texto>
      {lineas.map((l) => (
        <Texto key={l} style={{ ...tema.serif, fontSize: largo > 11 ? 13 : largo > 9 ? 14.5 : 17, lineHeight: 1.25, color: tema.c.profundo }}>
          {l}
        </Texto>
      ))}
      {notas
        .filter((n): n is string => !!n)
        .map((n) => (
          <Texto key={n} style={{ fontSize: 7.6, lineHeight: 1.4, color: APOYO, marginTop: 3 }}>
            {n}
          </Texto>
        ))}
    </View>
  );
}

const ALTO_BARRA = 62;
/** Lo que el encabezado de cada página necesita arriba. */
const ARRIBA = 54;

function Meses({ tema, meses, moneda }: { tema: Tema; meses: DatosResultados["base"]["r"]["meses"]; moneda: Moneda }) {
  const mayor = Math.max(...meses.map((m) => m.ganado[moneda]));
  return (
    <View wrap={false} style={{ marginBottom: 10 }}>
      <Texto style={{ fontSize: 8.6, lineHeight: 1.3, fontWeight: 600, color: TINTA, marginBottom: 4 }}>En {NOMBRE_MONEDA[moneda]}</Texto>
      <View style={{ flexDirection: "row", alignItems: "flex-end", borderBottomWidth: 0.75, borderBottomColor: tema.linea }}>
        {meses.map((m) => {
          const monto = m.ganado[moneda];
          return (
            <View key={m.clave} style={{ flexGrow: 1, flexBasis: 0, height: ALTO_BARRA + 12, justifyContent: "flex-end", alignItems: "center" }}>
              {monto > 0 && <Texto style={{ fontSize: 6.8, lineHeight: 1.3, color: TINTA, marginBottom: 2 }}>{montoCorto(monto, moneda)}</Texto>}
              {monto > 0 && <View style={{ width: 16, height: Math.max(2, (monto / mayor) * (ALTO_BARRA - 2)), backgroundColor: tema.c.profundo, borderTopLeftRadius: 2.5, borderTopRightRadius: 2.5 }} />}
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", marginTop: 3 }}>
        {meses.map((m, i) => (
          <Texto key={m.clave} style={{ flexGrow: 1, flexBasis: 0, fontSize: 7, lineHeight: 1.3, color: m.enCurso ? TINTA : APOYO, fontWeight: m.enCurso ? 600 : 400, textAlign: "center" }}>
            {m.nombre.slice(0, 3)}
            {i === 0 || m.nombre === "enero" ? ` ${m.clave.slice(2, 4)}` : ""}
          </Texto>
        ))}
      </View>
    </View>
  );
}

// --- El documento -------------------------------------------------------------------------------------------------

function Informe({ d, marca, logo }: { d: DatosResultados; marca: Marca; logo: string | null }) {
  const { r, zona, ahora, tipo } = d.base;
  const c = marca.colores;
  const letra = tipografiaDe(marca);
  const tema: Tema = { c, serif: { fontFamily: letra.titulo, fontWeight: letra.pesoTitulo }, suave: mezclar(mezclar(c.base, BLANCO, 0.5), c.soporte, 0.05), linea: mezclar(c.soporte, BLANCO, 0.6) };
  const solo = tipo === "ventas" ? " · Solo ventas" : tipo === "alquileres" ? " · Solo alquileres" : "";
  const periodo = `${periodoEnPalabras(r.rango, zona, d.base.primero)}${solo}`;
  const firma = marca.firma ? `${marca.firma.nombre} · ${marca.firma.cargo}` : marca.nombre;
  const enBlanco = { ...c, base: BLANCO };

  const { ganado, puedeEntrar, cierres, terminaron, trimestre, pasos, origenes, perdidos, esfuerzo } = r;
  const llegaron = pasos[0]!.n;
  const delTrimestre = monedasCon(trimestre.total);
  const conMonto = monedasCon(r.meses.reduce<Montos>((s, m) => ({ USD: s.USD + m.ganado.USD, CRC: s.CRC + m.ganado.CRC }), { USD: 0, CRC: 0 }));
  const dia = (iso: string) => diaCorto(iso, ahora, zona);
  const dinero = (m: Montos) => (monedasCon(m).length ? lineasDeDinero(m).join("\n") : SIN);
  const parte = (m: Montos) => delTrimestre.map((k) => (m[k] > 0 ? montoExacto(m[k], k) : SIN));
  const anchoMoneda = 60 / Math.max(1, delTrimestre.length);
  const tardo = [
    { que: "Días hasta cerrar una venta", dias: diasHastaCerrar(esfuerzo.dias.ventas) },
    { que: "Días hasta cerrar un alquiler", dias: diasHastaCerrar(esfuerzo.dias.alquileres) },
  ].flatMap(({ que, dias }): Celda[][] => (dias ? [[que, [dias.valor, dias.nota.charAt(0).toLowerCase() + dias.nota.slice(1)].join(" · ")]] : []));
  const deEsfuerzo: Celda[][] = [
    ...tardo,
    ...(esfuerzo.visitas.cierres ? [["Visitas de los que cerraron", `${cuantos(esfuerzo.visitas.hechas, "visita", "visitas")} en ${cuantos(esfuerzo.visitas.cierres, "cierre", "cierres")}`]] : []),
    ...(esfuerzo.noLlegaron.de ? [["El cliente no llegó a la visita", `${esfuerzo.noLlegaron.n} de ${esfuerzo.noLlegaron.de}`]] : []),
  ];

  return (
    <Document title={`Resultados · ${periodo}`} author={marca.nombre} creator={marca.nombre} language="es">
      {/* Sin lineHeight en la página: con él, react-pdf deja de dibujar el pie fijo. Cada texto lleva el suyo. */}
      <Page size="A4" style={{ fontFamily: LETRA, fontSize: 9.5, color: TINTA, paddingTop: ARRIBA, paddingBottom: 56, paddingHorizontal: M, backgroundColor: BLANCO }}>
        <EncabezadoDelgado izquierda={marca.nombre} derecha="Resultados" colores={enBlanco} marca={marca} desdePagina={2} />
        <PieDePagina izquierda={firma} colores={enBlanco} />

        {/* La franja de la marca sube sobre el margen de arriba. */}
        <View style={{ marginTop: -ARRIBA, marginHorizontal: -M, backgroundColor: c.profundo, paddingHorizontal: M, paddingTop: 26, paddingBottom: 22, marginBottom: 20 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {logo && (
                <View style={{ width: 34, height: 34, backgroundColor: marca.fondoLogo ?? c.profundo, borderRadius: 3 }}>
                  {/* eslint-disable-next-line jsx-a11y/alt-text -- Image de react-pdf no lleva alt */}
                  <Image src={logo} style={{ width: 34, height: 34, objectFit: "contain" }} />
                </View>
              )}
              <Texto style={{ ...tema.serif, fontSize: 12.5, color: mezclar(c.principal, BLANCO, 0.25), marginLeft: logo ? 10 : 0 }}>{marca.nombre}</Texto>
            </View>
            <Texto style={{ fontSize: 8.5, color: mezclar(BLANCO, c.profundo, 0.2) }}>{mayuscula(diaLargo(ahora, zona))}</Texto>
          </View>
          <Texto style={{ ...tema.serif, fontSize: 25, lineHeight: 1.2, color: BLANCO, marginTop: 20 }}>Resultados</Texto>
          <View style={{ width: 48, height: 1.2, backgroundColor: c.principal, marginTop: 10, marginBottom: 8 }} />
          <Texto style={{ fontSize: 10, lineHeight: 1.4, color: mezclar(BLANCO, c.profundo, 0.12) }}>{periodo}</Texto>
          <Texto style={{ fontSize: 8, lineHeight: 1.4, color: mezclar(BLANCO, c.profundo, 0.3), marginTop: 3 }}>Para uso interno: lleva nombres de clientes.</Texto>
        </View>

        <FilaCifras>
          {[
            <Tarjeta key="ganado" tema={tema} etiqueta="Ganado" lineas={lineasDeDinero(ganado.montos)} notas={cambiosDeGanado(d.base).map(comparado)} />,
            <Tarjeta key="entrar" tema={tema} etiqueta="Puede entrar" lineas={lineasDeDinero(puedeEntrar.todo)} notas={[siCierran(puedeEntrar)]} />,
            <Tarjeta key="cierres" tema={tema} etiqueta="Cierres" lineas={[String(cierres.filas.length)]} notas={[comparado(cambioDeCierres(d.base)), monedasCon(cierres.vendido).length > 0 && `Vendiste ${dineroEnFrase(cierres.vendido)}`]} />,
            <Tarjeta
              key="terminan"
              tema={tema}
              etiqueta="De los que terminan, cierran"
              lineas={[terminaron.de ? `${terminaron.cerraron} de ${terminaron.de}` : SIN]}
              notas={[terminaron.de ? sePerdieron(terminaron) : "Nadie cerró ni se perdió"]}
            />,
          ]}
        </FilaCifras>
        <Texto style={{ fontSize: 8, lineHeight: 1.4, color: APOYO, marginTop: 7 }}>Ganado son las comisiones que anotaste al cerrar, no lo que ya te pagaron. Dólares y colones van siempre aparte.</Texto>

        <Seccion tema={tema} titulo="Este trimestre" apoyo={`${trimestreEnPalabras(ahora, zona)}. Es de hoy: no depende del periodo de arriba.`}>
          {delTrimestre.length ? (
            <Tabla
              tema={tema}
              columnas={[{ titulo: "Comisiones", ancho: 40 }, ...delTrimestre.map((k) => ({ titulo: `En ${NOMBRE_MONEDA[k]}`, ancho: anchoMoneda, lado: "right" as const }))]}
              filas={[
                [{ dato: "Ganado", abajo: "De lo que ya cerró" }, ...parte(trimestre.ganado)],
                [{ dato: "Casi seguro", abajo: "La casa ya está reservada" }, ...parte(trimestre.casiSeguro)],
                [{ dato: "En negociación", abajo: "Todavía nada firme" }, ...parte(trimestre.negociando)],
              ]}
              total={["Si todo cierra", ...parte(trimestre.total)]}
            />
          ) : (
            <Nada>Todavía no hay nada ganado ni en negociación en estos tres meses.</Nada>
          )}
          <Frase tema={tema}>{fraseTrimestre(trimestre)}</Frase>
        </Seccion>

        {puedeEntrar.tratos.length + puedeEntrar.casaCerrada.length > 0 && (
          <Seccion tema={tema} titulo="Lo que puede entrar" apoyo="Los que negocian hoy. Cada casa se cuenta una vez." largo={puedeEntrar.tratos.length + puedeEntrar.casaCerrada.length > LARGA}>
            {puedeEntrar.tratos.length > 0 && (
              <Tabla
                tema={tema}
                columnas={[
                  { titulo: "Cliente", ancho: 26 },
                  { titulo: "Casa", ancho: 30 },
                  { titulo: "Oferta", ancho: 27 },
                  { titulo: "Tu comisión", ancho: 17, lado: "right" },
                ]}
                filas={puedeEntrar.tratos.map((t) => [
                  { dato: nombreDe(t.cliente), abajo: t.reservada ? "Casi seguro" : "En negociación" },
                  { dato: t.casa?.titulo ?? "Falta anotarla", abajo: avisoDeCasa(t) ?? t.casa?.zona },
                  partesDeOferta(t),
                  t.cliente.comision.monto > 0 ? montoExacto(t.cliente.comision.monto, t.cliente.comision.moneda) : "Falta el precio",
                ])}
              />
            )}
            {puedeEntrar.casaCerrada.map((c) => (
              <Texto key={c.id} style={{ fontSize: 9, lineHeight: 1.4, marginTop: 6 }}>
                No suma: {nombreDe(c)} {sigueNegociando(c)}.
              </Texto>
            ))}
          </Seccion>
        )}

        <Seccion tema={tema} titulo="Comisiones por mes" apoyo={conMonto.length ? "Los últimos 12 meses. El mes en curso va en negrita." : undefined}>
          {conMonto.length ? conMonto.map((k) => <Meses key={k} tema={tema} meses={r.meses} moneda={k} />) : <Nada>Sin comisiones anotadas en los últimos 12 meses.</Nada>}
          <Frase tema={tema}>{fraseMeses(r.meses)}</Frase>
        </Seccion>

        <Seccion tema={tema} titulo="Tus cierres" apoyo={cierres.filas.length ? "«Pedía» es el precio que tiene la casa hoy." : undefined} largo={cierres.filas.length > LARGA}>
          {cierres.filas.length ? <Cierres tema={tema} filas={cierres.filas} dia={dia} /> : <Nada>Ningún cierre en este periodo.</Nada>}
          {totalesDeCierres(cierres.filas).map((t) => (
            <Texto key={t.moneda} style={{ fontSize: 9, lineHeight: 1.4, marginTop: 6 }}>
              <Texto style={{ fontWeight: 600 }}>En {NOMBRE_MONEDA[t.moneda]}: </Texto>
              {[t.comision > 0 ? `${montoExacto(t.comision, t.moneda)} en comisiones` : "Falta la comisión", ...detalleDelTotal(t)].join(" · ")}
            </Texto>
          ))}
          <Frase tema={tema}>{fraseCierres(cierres.filas)}</Frase>
        </Seccion>

        <Seccion tema={tema} titulo="Hasta dónde llegan" apoyo="Los clientes que llegaron en este periodo.">
          {llegaron ? (
            <View wrap={false}>
              {pasos.map((p) => (
                <View key={p.paso} style={{ flexDirection: "row", alignItems: "center", marginBottom: 5 }}>
                  <Texto style={{ width: 100, fontSize: 9, lineHeight: 1.3 }}>{p.nombre}</Texto>
                  <View style={{ flex: 1, height: 11, backgroundColor: tema.suave, borderRadius: 2 }}>{p.n > 0 && <View style={{ width: `${(p.n / llegaron) * 100}%`, height: 11, backgroundColor: c.profundo, borderRadius: 2 }} />}</View>
                  <Texto style={{ width: 70, fontSize: 9, lineHeight: 1.3, fontWeight: 600, textAlign: "right" }}>{p.paso === "llego" ? p.n : `${p.n} de ${llegaron}`}</Texto>
                </View>
              ))}
            </View>
          ) : (
            <Nada>Nadie llegó en este periodo.</Nada>
          )}
          <Frase tema={tema}>{frasePasos(pasos)}</Frase>
        </Seccion>

        {origenes.length > 0 && (
          <Seccion tema={tema} titulo="De dónde vienen los que cierran" apoyo="Lo que pasó en este periodo con los de cada lugar.">
            <Tabla
              tema={tema}
              columnas={[
                { titulo: "De dónde", ancho: 32 },
                { titulo: "Llegaron", ancho: 14, lado: "right" },
                { titulo: "Vieron casa", ancho: 16, lado: "right" },
                { titulo: "Cerraron", ancho: 14, lado: "right" },
                { titulo: "Tu comisión", ancho: 24, lado: "right" },
              ]}
              filas={origenes.map((o) => [o.nombre, ...[o.llegaron, o.vieron, o.cerraron].map((n) => (n ? String(n) : SIN)), dinero(o.ganado)])}
            />
            <Frase tema={tema}>{fraseOrigenes(origenes, cierres.filas)}</Frase>
          </Seccion>
        )}

        {perdidos.clientes.length > 0 && (
          <Seccion tema={tema} titulo="Por qué se pierden" apoyo="Los que diste por perdidos en este periodo.">
            <Tabla
              tema={tema}
              columnas={[
                { titulo: "Motivo", ancho: 40 },
                { titulo: "Cuántos", ancho: 16, lado: "right" },
                { titulo: "Hasta dónde habían llegado", ancho: 44 },
              ]}
              filas={perdidos.motivos.map((m) => [m.motivo ?? "Sin motivo anotado", `${m.clientes.length} de ${perdidos.clientes.length}`, dondeSePerdieron(m.enPaso)])}
            />
            <Frase tema={tema}>{frasePerdidos(perdidos)}</Frase>
          </Seccion>
        )}

        {deEsfuerzo.length > 0 && (
          <Seccion tema={tema} titulo="Tiempo y esfuerzo">
            <Tabla tema={tema} columnas={[{ ancho: 45 }, { ancho: 55 }]} filas={deEsfuerzo} />
          </Seccion>
        )}
      </Page>
    </Document>
  );
}

const comparado = (x: { texto: string; contra?: string } | null) => x && [x.texto, x.contra].filter(Boolean).join(" ");

function Cierres({ tema, filas, dia }: { tema: Tema; filas: FilaCierre[]; dia: (iso: string) => string }) {
  const monto = (n: number | null, f: FilaCierre) => (n === null ? SIN : montoExacto(n, f.moneda));
  return (
    <Tabla
      tema={tema}
      columnas={[
        { titulo: "Cerró", ancho: 12 },
        { titulo: "Cliente y casa", ancho: 29 },
        { titulo: "Pedía", ancho: 14, lado: "right" },
        { titulo: "Precio final", ancho: 14.5, lado: "right" },
        { titulo: "Tu comisión", ancho: 14.5, lado: "right" },
        { titulo: "De dónde vino", ancho: 16 },
      ]}
      filas={filas.map((f) => [
        { dato: dia(f.fecha), abajo: f.operacion === "venta" ? "Venta" : "Alquiler" },
        { dato: nombreDe(f.cliente), abajo: f.casa?.titulo ?? "Sin casa anotada" },
        monto(f.lista, f),
        { dato: monto(f.precio, f), abajo: contraLoQuePide(f.diferencia) },
        f.comision === null ? "Falta" : { dato: montoExacto(f.comision, f.moneda), abajo: f.comisionPct === null ? null : f.operacion === "alquiler" ? `${porcentaje(f.comisionPct)} de un mes` : porcentaje(f.comisionPct) },
        { dato: nombreOrigen(f.cliente), abajo: f.dias === null ? null : `Tardó ${cuantos(f.dias, "día", "días")}` },
      ])}
    />
  );
}

export async function generarInformeResultados(d: DatosResultados, corredor: { nombre: string; marca: Marca | null }): Promise<Buffer> {
  await prepararLetras();
  const marca = corredor.marca ?? marcaNeutra(corredor.nombre);
  const archivo = corredor.marca?.logoSobreProfundo || null;
  // Una dirección https tal cual o un archivo de marcas/ (solo dentro de esa carpeta).
  const logo = archivo ? (/^https:\/\//.test(archivo) ? archivo : rutaDeMarca(archivo)) : null;
  return renderToBuffer((<Informe d={d} marca={marca} logo={logo} />) as unknown as ReactElement<DocumentProps>);
}
