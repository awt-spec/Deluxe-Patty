"use client";

import { useState } from "react";
import { TONO_ESTADO } from "@/lib/crm/lista-casas";
import {
  IconoAnuncio,
  IconoCamara,
  IconoCasa,
  IconoCheck,
  IconoDesplegar,
  IconoDocumento,
  IconoEnlace,
  IconoFlecha,
  IconoLapiz,
  IconoMas,
  IconoMegafono,
  IconoPantalla,
  IconoPersonas,
} from "../../iconos";
import { Miniatura } from "../../miniatura";
import { Menu, OpcionMenu } from "../../ui/menu";
import { AccionesFijas, Chip } from "../../ui/piezas";
import { EnlaceMiga, VolverA } from "../../ui/rastro";
import { useFicha } from "./contexto";
import { Precio } from "./precio";

// Qué casa es, cómo está y qué se puede hacer con ella, siempre a la vista: arriba en la computadora (se queda al bajar) y, en el
// teléfono, sus fotos arriba y las acciones en la barra de abajo.

export function Encabezado() {
  const { f, fotos, verFoto, irA } = useFicha();
  const { casa } = f;
  const [portada] = fotos;
  return (
    <>
      <nav className="u-migas u-casa-migas" aria-label="Dónde estás">
        <span className="u-miga">
          <EnlaceMiga href="/panel/propiedades">Mis casas</EnlaceMiga>
        </span>
        <span className="u-miga">
          <IconoFlecha tamano={13} />
          <span className="u-corto">{casa.titulo}</span>
        </span>
      </nav>
      <header className="u-casa-cabeza">
        <Deslizar />
        <VolverA href="/panel/propiedades" texto="Mis casas" className="u-casa-volver u-solo-tel" soloFlecha />
        <button type="button" className="u-casa-mini u-solo-pc" aria-label={portada ? "Ver sus fotos en grande" : "Subirle fotos"} onClick={() => (portada ? verFoto(portada.url) : irA("fotos"))}>
          {portada ? <Miniatura src={portada.url} ancho={240} /> : <IconoCamara tamano={22} />}
        </button>
        <h1 className="u-casa-nombre u-corto" title={casa.titulo}>
          {casa.titulo}
        </h1>
        <div className="u-casa-apoyo">
          <Precio />
          <MenuEstado />
          <p className="u-casa-linea u-solo-pc">
            {[casa.codigo, f.que, casa.zona ?? "Sin zona"].map((d) => (
              <span key={d} className="u-casa-linea-dato">
                {d}
              </span>
            ))}
          </p>
          <p className="u-casa-linea u-solo-tel">
            <span className="u-casa-linea-todo">{f.linea}</span>
            <span className="u-casa-linea-todo">{[f.que, casa.codigo].filter(Boolean).join(" · ")}</span>
          </p>
        </div>
        <div className="u-casa-acciones u-solo-pc">
          <Principal />
          {casa.estado === "activa" && <Promocionar />}
          <MenuMas />
        </div>
      </header>
    </>
  );
}

/** Las fotos en el teléfono: se pasan con el dedo y al tocar una se ve en grande. */
function Deslizar() {
  const { f, fotos, verFoto, irA } = useFicha();
  const [cual, setCual] = useState(0);
  if (fotos.length === 0)
    return (
      <div className="u-casa-sin-fotos u-solo-tel">
        <IconoCamara tamano={24} />
        <span>Sin fotos todavía</span>
        {!f.cerrada && (
          <button type="button" className="u-boton" data-tamano="chico" onClick={() => irA("fotos")}>
            Subirle fotos
          </button>
        )}
      </div>
    );
  return (
    <div className="u-casa-deslizar u-solo-tel">
      <div
        className="u-casa-deslizar-fila"
        onScroll={(e) => {
          const { scrollLeft, clientWidth } = e.currentTarget;
          setCual(Math.round(scrollLeft / Math.max(1, clientWidth)));
        }}
      >
        {fotos.map((foto, i) => (
          <button key={foto.url} type="button" className="u-casa-deslizar-foto" aria-label={`Ver en grande la foto ${i + 1}`} onClick={() => verFoto(foto.url)}>
            <Miniatura src={foto.url} ancho={1080} loading="lazy" />
          </button>
        ))}
      </div>
      {fotos.length > 1 && (
        <span className="u-casa-deslizar-cual u-num" aria-hidden>
          {Math.min(cual + 1, fotos.length)} de {fotos.length}
        </span>
      )}
    </div>
  );
}

function MenuEstado() {
  const { f, tocarEstado } = useFicha();
  return (
    <span className="u-casa-estado">
      <Menu
        className="u-casa-chip"
        etiqueta={`Está ${f.estado.toLowerCase()}. Cambiarlo`}
        lado="izquierda"
        boton={
          <Chip tono={TONO_ESTADO[f.casa.estado]} punto>
            {f.estado}
            <IconoDesplegar tamano={14} />
          </Chip>
        }
      >
        <p className="u-menu-titulo">¿Cómo está esta casa?</p>
        {f.estados.map((e) => (
          <OpcionMenu key={e.estado} Icono={e.actual ? IconoCheck : IconoFlecha} detalle={e.detalle} alTocar={() => tocarEstado(e)}>
            {e.nombre}
          </OpcionMenu>
        ))}
      </Menu>
    </span>
  );
}

/** Lo que más conviene según cómo está la casa. En una cerrada con todo anotado, contarle al dueño cómo le fue. */
function Principal({ corto = false }: { corto?: boolean }) {
  const { f, abrir, mandar, mandando, tocarEstado, ocupado } = useFicha();
  const { casa } = f;
  const alquiler = casa.operacion === "alquiler";
  if (casa.estado === "activa")
    return (
      <button type="button" className="u-boton" data-tipo="primario" disabled={mandando !== null} onClick={() => mandar()}>
        <IconoPersonas tamano={18} />
        {mandando ? (
          "Abriendo…"
        ) : (
          <span>
            Mandársela{!corto && <span className="u-casa-largo"> a un cliente</span>}
          </span>
        )}
      </button>
    );
  if (casa.estado === "inactiva")
    return (
      <button type="button" className="u-boton" data-tipo="primario" disabled={ocupado} onClick={() => tocarEstado({ hace: "volver" })}>
        Volver a ofrecerla
      </button>
    );
  if (casa.estado !== "reservada" && (casa.cierre || casa.cerroOtro))
    return (
      <button type="button" className="u-boton" onClick={() => abrir("informe")}>
        <IconoDocumento tamano={18} />
        Informe para el dueño
      </button>
    );
  return (
    <button type="button" className="u-boton" data-tipo="primario" onClick={() => abrir("vender")}>
      {casa.estado === "reservada" ? (alquiler ? "Ya se alquiló" : "Ya se vendió") : alquiler ? "Anotar el alquiler" : "Anotar la venta"}
    </button>
  );
}

function Promocionar() {
  const { irA } = useFicha();
  return (
    <button type="button" className="u-boton" onClick={() => irA("promocion")}>
      <IconoMegafono tamano={18} />
      Promocionar
    </button>
  );
}

function MenuMas({ enTelefono = false }: { enTelefono?: boolean }) {
  const { f, abrir, irA } = useFicha();
  const { casa, llegar } = f;
  const enElSitio = casa.delSitio && casa.estado === "activa";
  return (
    <Menu
      etiqueta="Más para esta casa"
      boton={
        enTelefono ? (
          <IconoMas tamano={20} />
        ) : (
          <>
            Más
            <IconoDesplegar tamano={16} />
          </>
        )
      }
    >
      <OpcionMenu Icono={IconoLapiz} alTocar={() => irA("datos")}>
        Cambiar datos
      </OpcionMenu>
      {!f.cerrada && (
        <OpcionMenu Icono={IconoDocumento} detalle="En PDF, con tu marca" alTocar={() => abrir("pdf")}>
          Descargar la ficha
        </OpcionMenu>
      )}
      {enElSitio && (
        <OpcionMenu Icono={IconoEnlace} detalle="Enlace sin tus datos, para otro corredor" alTocar={() => abrir("corredor")}>
          Modo corredor
        </OpcionMenu>
      )}
      {(enElSitio || f.enE24) && <span className="u-menu-raya" role="separator" />}
      {enElSitio && (
        <OpcionMenu Icono={IconoPantalla} detalle="Sin tus datos de contacto" href={`/panel/propiedades/${f.id}/enlaces?abrir=sitio`} fuera>
          Ver en tu sitio
        </OpcionMenu>
      )}
      {f.enE24 && (
        <OpcionMenu Icono={IconoAnuncio} href={f.enE24} fuera>
          Ver en Encuentra24
        </OpcionMenu>
      )}
      {llegar && (
        <>
          <span className="u-menu-raya" role="separator" />
          <OpcionMenu Icono={IconoCasa} href={llegar.waze} fuera detalle={`Lleva al centro de ${llegar.lugar.split(",")[0]}`}>
            Cómo llegar con Waze
          </OpcionMenu>
          <OpcionMenu Icono={IconoCasa} href={llegar.maps} fuera>
            Cómo llegar con Google Maps
          </OpcionMenu>
        </>
      )}
    </Menu>
  );
}

/** Lo mismo, pegado abajo en el teléfono. */
export const BarraFija = () => (
  <AccionesFijas etiqueta="Para esta casa">
    <Principal corto />
    <PromocionarSiSeOfrece />
    <MenuMas enTelefono />
  </AccionesFijas>
);
const PromocionarSiSeOfrece = () => (useFicha().f.casa.estado === "activa" ? <Promocionar /> : null);
