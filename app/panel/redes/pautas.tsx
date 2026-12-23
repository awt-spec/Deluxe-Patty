"use client";

import { useId, useMemo, useState } from "react";
import { montoExacto } from "@/lib/crm/dinero";
import { almacenLocal, almacenSesion, esObjeto, esTexto, leerAlmacen } from "@/lib/panel/almacen";
import { cuandoDicho } from "@/lib/panel/ajustes-estado";
import { miles } from "@/lib/panel/formato-panel";
import {
  MAX_DIAS,
  OBJETIVOS,
  UBICACIONES,
  calcularPauta,
  campanasDe,
  conY,
  contraComision,
  pasosAdsManager,
  pasosInstagram,
  presupuestoSugerido,
  usd,
  type Calculo,
  type Pauta,
} from "@/lib/redes/estratega";
import { claveEstratega, guardarEnNavegador, pautaGuardada, type PautaGuardada } from "@/lib/redes/guardado-estratega";
import { rutaPieza } from "@/lib/redes/rutas";
import { IconoAlerta, IconoIdea, IconoInfo } from "../iconos";
import { BotonEnlace, Chip, Dato, Datos, Enlace, Nota, Rejilla, Tarjeta, Vacio } from "../ui/piezas";
import { recomendarPauta } from "./acciones";
import { BotonCopiar } from "./copiar-compartir";
import { IconoVarita } from "./iconos";
import { useEnNavegador } from "./navegador";
import { usePedido } from "./pedido";
import type { CasaElegida } from "./tipos";

// La pauta de una casa, en el orden en que se decide: cuánto invertir y si vale la pena, a quién mostrársela, con qué anuncio y cómo
// lanzarla. El dinero, los rangos y los pasos son del código; de la IA, el público y el creativo. Desde aquí no se paga nada.

interface Props {
  casa: CasaElegida;
  corredorId: string;
  zona: string;
  comisionPct: number | null;
}

export function Pautas(p: Props) {
  if (!useEnNavegador()) return <span className="u-hueso u-redes-espera" role="status" aria-label="Cargando" />;
  return <PautaDeCasa key={p.casa.id} {...p} />;
}

const gastoGuardado = (v: unknown) => (esObjeto(v) && esTexto(v.diario) && esTexto(v.dias) ? { diario: v.diario.slice(0, 12), dias: v.dias.slice(0, 4) } : null);

function PautaDeCasa({ casa, corredorId, zona, comisionPct }: Props) {
  const sugerido = useMemo(() => presupuestoSugerido(casa), [casa]);
  const clave = claveEstratega(corredorId, casa.id, "pauta");
  const claveGasto = `${clave}:gasto`;
  const deFabrica = { diario: String(sugerido.diarioUsd), dias: String(sugerido.dias) };
  const [gasto, setGasto] = useState(() => leerAlmacen(almacenSesion(), claveGasto, gastoGuardado) ?? deFabrica);
  const [guardada, setGuardada] = useState<PautaGuardada | null>(() => leerAlmacen(almacenLocal(), clave, pautaGuardada));
  const pedido = usePedido();
  const calculo = calcularPauta(gasto.diario, Number(gasto.dias));
  const pauta = guardada?.pauta ?? null;

  const cambiarGasto = (nuevo: typeof gasto) => {
    setGasto(nuevo);
    guardarEnNavegador(almacenSesion(), claveGasto, nuevo);
  };
  const recomendar = () =>
    pedido.pedir(
      () => recomendarPauta(casa.id),
      "recomendar la pauta",
      (r) => {
        const nueva: PautaGuardada = { fecha: new Date().toISOString(), pauta: r.pauta, demo: r.demo };
        setGuardada(nueva);
        guardarEnNavegador(almacenLocal(), clave, nueva);
      },
    );
  const boton = (
    <button type="button" className="u-boton" data-tipo={pauta ? undefined : "primario"} data-tamano={pauta ? "chico" : undefined} onClick={recomendar} disabled={pedido.trabajando} aria-busy={pedido.trabajando} data-patty="estratega-pauta-pedir">
      <IconoVarita tamano={pauta ? 16 : 18} />
      {pedido.trabajando ? "Pensando la pauta…" : pauta ? "Volver a recomendar" : "Recomendar la pauta"}
    </button>
  );
  const avisos = (
    <>
      {pedido.error && (
        <Nota tono="rojo" Icono={IconoAlerta} rol="alert">
          {pedido.error}
        </Nota>
      )}
      {pedido.aviso && (
        <Nota tono="ambar" Icono={IconoInfo} rol="status">
          {pedido.aviso}
        </Nota>
      )}
    </>
  );

  return (
    <>
      <Tarjeta titulo="1. Cuánto invertir" dataPatty="estratega-calculadora" pie="Estimaciones de referencia para bienes raíces en Costa Rica, no una promesa: Meta te muestra su propio cálculo antes de pagar.">
        <div className="u-redes-cuanto">
          <Gasto gasto={gasto} cambiar={cambiarGasto} sugerido={sugerido} deFabrica={deFabrica} />
          <Alcance calculo={calculo} />
          <ValeLaPena calculo={calculo} casa={casa} comisionPct={comisionPct} />
        </div>
      </Tarjeta>

      {guardada && pauta ? (
        <div className="u-redes-trabajo" data-patty="estratega-pauta-resultado">
          <Rejilla columnas="2">
            <Tarjeta titulo="2. A quién mostrársela" accion={boton} pie={`Recomendada ${cuandoDicho(guardada.fecha, new Date(), zona)}. Queda guardada en este navegador.`}>
              {avisos}
              {guardada.demo && (
                <Nota tono="azul" Icono={IconoInfo}>
                  Demostración: la pauta la arma el código con los datos de la casa, sin IA de verdad.
                </Nota>
              )}
              <Publico pauta={pauta} />
            </Tarjeta>
            <Anuncio pauta={pauta} casa={casa} />
          </Rejilla>
        </div>
      ) : (
        <Tarjeta titulo="2. A quién mostrársela y con qué">
          {avisos}
          <Vacio Icono={IconoIdea} titulo="El público y el anuncio para esta casa" accion={boton}>
            Zonas, edades e intereses, dónde sale, qué foto o video usar y el texto del anuncio, con los datos de la ficha.
          </Vacio>
        </Tarjeta>
      )}

      <Lanzar numero={pauta ? 4 : 3} pauta={pauta} casa={casa} gasto={calculo.ok ? { diario: calculo.diario, dias: calculo.dias } : { diario: sugerido.diarioUsd, dias: sugerido.dias }} />
    </>
  );
}

function Gasto({
  gasto,
  cambiar,
  sugerido,
  deFabrica,
}: {
  gasto: { diario: string; dias: string };
  cambiar: (g: { diario: string; dias: string }) => void;
  sugerido: ReturnType<typeof presupuestoSugerido>;
  deFabrica: { diario: string; dias: string };
}) {
  const id = useId();
  return (
    <div className="u-redes-renglones">
      <div className="u-redes-gasto">
        <div className="u-campo">
          <label className="u-campo-nombre" htmlFor={`${id}-diario`}>
            Por día, en dólares
          </label>
          <input id={`${id}-diario`} className="u-entrada" inputMode="decimal" autoComplete="off" maxLength={12} value={gasto.diario} onChange={(e) => cambiar({ ...gasto, diario: e.target.value })} />
        </div>
        <div className="u-campo">
          <label className="u-campo-nombre" htmlFor={`${id}-dias`}>
            Días
          </label>
          <input id={`${id}-dias`} className="u-entrada" type="number" inputMode="numeric" min={1} max={MAX_DIAS} value={gasto.dias} onChange={(e) => cambiar({ ...gasto, dias: e.target.value })} />
        </div>
      </div>
      <p className="u-campo-ayuda">
        Sugerido para esta casa: {usd(sugerido.diarioUsd)} al día por {sugerido.dias} días. {sugerido.porque}
      </p>
      {(gasto.diario !== deFabrica.diario || gasto.dias !== deFabrica.dias) && (
        <button type="button" className="u-enlace" onClick={() => cambiar(deFabrica)}>
          Volver a lo sugerido
        </button>
      )}
    </div>
  );
}

const rango = ([a, b]: [number, number]) => (a === b ? miles(a) : `${miles(a)} a ${miles(b)}`);

function Alcance({ calculo }: { calculo: Calculo }) {
  if (!calculo.ok) {
    return (
      <Nota tono="ambar" Icono={IconoAlerta} rol="status">
        {calculo.motivo}
      </Nota>
    );
  }
  return (
    <div className="u-redes-renglones" aria-live="polite">
      <p className="u-redes-total">
        <span className="u-suave">Total de la campaña</span>
        <strong className="u-redes-total-cifra">{usd(calculo.total)}</strong>
      </p>
      <Datos columnas={1}>
        <Dato nombre="Mensajes a WhatsApp">{rango(calculo.mensajes)}</Dato>
        <Dato nombre="Personas que la ven">{rango(calculo.alcance)}</Dato>
        <Dato nombre="Veces que sale">{rango(calculo.impresiones)}</Dato>
      </Datos>
    </div>
  );
}

function ValeLaPena({ calculo, casa, comisionPct }: { calculo: Calculo; casa: CasaElegida; comisionPct: number | null }) {
  const r = calculo.ok ? contraComision(calculo.total, casa, comisionPct) : null;
  const cerrar = casa.operacion === "alquiler" ? "la alquilas" : "la vendes";
  return (
    <div className="u-redes-renglones">
      <h3 className="u-redes-subtitulo">¿Vale la pena?</h3>
      {r ? (
        <>
          <p>
            Si {cerrar} a ese precio ganas cerca de <strong>{montoExacto(r.comision, r.moneda)}</strong> ({r.regla}).
          </p>
          <p className="u-suave">
            {r.pct === null
              ? "Tu comisión es en colones y la campaña se paga en dólares: compáralas con el cambio del día."
              : `La campaña es ${r.pct < 0.1 ? "menos del 0,1" : miles(r.pct, Number.isInteger(r.pct) ? 0 : 1)} % de esa comisión.${r.pct > 15 ? " Es mucho: baja los días o lo que pones por día." : ""}`}
          </p>
        </>
      ) : casa.precio ? (
        <p className="u-suave">Con el gasto por día y los días te digo cuánto es frente a tu comisión.</p>
      ) : (
        <p className="u-suave">
          La ficha no tiene precio: con él te digo cuánto es la campaña frente a tu comisión. {!casa.delSitio && <Enlace href={`/panel/propiedades/${casa.id}`}>Ponerle precio</Enlace>}
        </p>
      )}
      <p className="u-suave">Desde aquí no se paga nada: tú la lanzas y la pagas en Instagram o en Meta.</p>
    </div>
  );
}

function Fichas({ lista }: { lista: string[] }) {
  return (
    <span className="u-redes-fichas">
      {lista.map((x) => (
        <Chip key={x}>{x}</Chip>
      ))}
    </span>
  );
}

function Publico({ pauta }: { pauta: Pauta }) {
  const { local, vivienda } = campanasDe(pauta);
  return (
    <>
      <div className="u-redes-renglones">
        <h3 className="u-redes-subtitulo">Objetivo: {OBJETIVOS[pauta.objetivo].nombre}</h3>
        {pauta.porque && <p className="u-suave">{pauta.porque}</p>}
      </div>
      <Datos columnas={2}>
        <Dato nombre="Zonas">{local.zonas.length ? <Fichas lista={local.zonas} /> : "Alrededor de la casa"}</Dato>
        <Dato nombre="Edad y radio">
          {local.edadMin} a {local.edadMax} años{local.radioKm ? `, a ${local.radioKm} km de la casa` : ""}
        </Dato>
        {local.paises.length > 0 && (
          <Dato nombre="Países">
            <Fichas lista={local.paises} />
          </Dato>
        )}
        {local.intereses.length > 0 && (
          <Dato nombre="Intereses">
            <Fichas lista={local.intereses} />
          </Dato>
        )}
        <Dato nombre="Dónde sale">
          <Fichas lista={pauta.ubicaciones.map((u) => UBICACIONES[u])} />
        </Dato>
      </Datos>
      {vivienda.length > 0 && (
        <Nota tono="azul" Icono={IconoInfo}>
          <strong>{conY(vivienda)}, en otra campaña.</strong> Ahí Meta exige marcar los anuncios de casas como «Vivienda» y no deja escoger edad ni un radio chico. Si las mezclas, puede rechazar el anuncio.
        </Nota>
      )}
    </>
  );
}

function Anuncio({ pauta, casa }: { pauta: Pauta; casa: CasaElegida }) {
  const texto = [pauta.titular, pauta.textoAnuncio].filter(Boolean).join("\n\n");
  return (
    <Tarjeta titulo="3. El anuncio">
      {pauta.creativo && (
        <div className="u-redes-renglones">
          <h3 className="u-redes-subtitulo">Qué mostrar</h3>
          <p>{pauta.creativo}</p>
          <span className="u-campos-pie">
            <BotonEnlace href={rutaPieza(casa.id, "video")} chico>
              Hacer el video
            </BotonEnlace>
            <BotonEnlace href={rutaPieza(casa.id, "historia")} chico>
              Hacer la historia
            </BotonEnlace>
          </span>
        </div>
      )}
      {texto && (
        <div className="u-redes-renglones">
          <h3 className="u-redes-subtitulo">Texto del anuncio</h3>
          <p className="u-redes-texto">{texto}</p>
          <span>
            <BotonCopiar texto={texto} chico etiqueta="Copiar el texto del anuncio" />
          </span>
        </div>
      )}
    </Tarjeta>
  );
}

type Donde = "instagram" | "administrador";

function Lanzar({ numero, pauta, casa, gasto }: { numero: number; pauta: Pauta | null; casa: CasaElegida; gasto: { diario: number; dias: number } }) {
  const [donde, setDonde] = useState<Donde>("instagram");
  const pasos = donde === "instagram" ? pasosInstagram(pauta, casa, gasto) : pasosAdsManager(pauta, casa, gasto);
  const lanzar = (
    <Tarjeta titulo={`${numero}. Lánzala`}>
      <div className="u-segmento u-redes-corto" role="group" aria-label="Desde dónde">
        <button type="button" className="u-segmento-opcion" aria-pressed={donde === "instagram"} onClick={() => setDonde("instagram")}>
          Instagram
        </button>
        <button type="button" className="u-segmento-opcion" aria-pressed={donde === "administrador"} onClick={() => setDonde("administrador")}>
          Administrador de anuncios
        </button>
      </div>
      <p className="u-suave">
        {donde === "instagram" ? "Lo más rápido: promocionar una publicación que ya subiste." : "Más control: escoges dónde sale y puedes probar varios anuncios."}
      </p>
      <ol className="u-redes-pasos">
        {pasos.map((p) => (
          <li key={p} className="u-redes-paso">
            {p}
          </li>
        ))}
      </ol>
    </Tarjeta>
  );
  if (!pauta?.consejos.length) return lanzar;
  return (
    <Rejilla columnas="ancha">
      {lanzar}
      <Tarjeta titulo="Consejos">
        <ul className="u-redes-lista" data-tono="falta">
          {pauta.consejos.map((c) => (
            <li key={c} className="u-redes-lista-punto">
              <IconoIdea tamano={16} />
              <span>{c}</span>
            </li>
          ))}
        </ul>
      </Tarjeta>
    </Rejilla>
  );
}
