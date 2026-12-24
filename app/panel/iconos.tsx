// Íconos de trazo, dibujados aquí para que se vean igual en todos los teléfonos (los emojis cambian
// según la marca del teléfono y el de calendario sale en inglés). Toman el color del texto.

type Props = { tamano?: number };

function Icono({ tamano = 24, children }: Props & { children: React.ReactNode }) {
  return (
    <svg
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const IconoChats = (p: Props) => (
  <Icono {...p}>
    <path d="M20 11.5a8 8 0 0 1-11.6 7.1L4 20l1.4-4.1A8 8 0 1 1 20 11.5Z" />
    <path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01" strokeWidth={2.4} />
  </Icono>
);

export const IconoAgenda = (p: Props) => (
  <Icono {...p}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
    <path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" strokeWidth={2.4} />
  </Icono>
);

export const IconoCasa = (p: Props) => (
  <Icono {...p}>
    <path d="M3.5 11 12 4l8.5 7" />
    <path d="M5.5 9.5V20h13V9.5" />
    <path d="M10 20v-5.5h4V20" />
  </Icono>
);

export const IconoMas = (p: Props) => (
  <Icono {...p}>
    <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={3} />
  </Icono>
);

export const IconoProbar = (p: Props) => (
  <Icono {...p}>
    <path d="M12 3.5 13.6 8l4.4 1.6-4.4 1.6L12 15.6l-1.6-4.4L6 9.6 10.4 8 12 3.5Z" />
    <path d="M18.5 15v4M16.5 17h4M5.5 16.5v3M4 18h3" />
  </Icono>
);

export const IconoResumen = (p: Props) => (
  <Icono {...p}>
    <path d="M6.5 3.5h8l4 4v13h-12z" />
    <path d="M14.5 3.5v4h4M9.5 12h6M9.5 15.5h6M9.5 8.5h2" />
  </Icono>
);

export const IconoLlave = (p: Props) => (
  <Icono {...p}>
    <circle cx="8" cy="15.5" r="4.5" />
    <path d="m11.2 12.3 8.3-8.3M16.5 7l2.5 2.5M14 9.5l2 2" />
  </Icono>
);

export const IconoAnuncio = (p: Props) => (
  <Icono {...p}>
    <path d="M4 10v4a1 1 0 0 0 1 1h2l6 4V5L7 9H5a1 1 0 0 0-1 1Z" />
    <path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11" />
  </Icono>
);

export const IconoReloj = (p: Props) => (
  <Icono {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Icono>
);

export const IconoAjustes = (p: Props) => (
  <Icono {...p}>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  </Icono>
);

export const IconoSalir = (p: Props) => (
  <Icono {...p}>
    <path d="M14 4.5H6.5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1H14" />
    <path d="M10.5 12h9M16.5 8.5 20 12l-3.5 3.5" />
  </Icono>
);

export const IconoFlecha = (p: Props) => (
  <Icono {...p}>
    <path d="m9.5 6 6 6-6 6" />
  </Icono>
);

/** Punta hacia abajo: lo que se abre (listas, plegados, menús). */
export const IconoDesplegar = (p: Props) => (
  <Icono {...p}>
    <path d="m6 9.5 6 6 6-6" />
  </Icono>
);

export const IconoCorreo = (p: Props) => (
  <Icono {...p}>
    <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
    <path d="m4 7 8 6 8-6" />
  </Icono>
);

export const IconoEnviar = (p: Props) => (
  <Icono {...p}>
    <path d="M4 12 20 4l-5 16-3.5-6.5L4 12Z" />
    <path d="m11.5 13.5 3-3" />
  </Icono>
);

export const IconoTelefono = (p: Props) => (
  <Icono {...p}>
    <path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5L16 14l4 1.5V19a1.5 1.5 0 0 1-1.6 1.5A16 16 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4Z" />
  </Icono>
);

export const IconoAtras = (p: Props) => (
  <Icono {...p}>
    <path d="M15 5 8 12l7 7" strokeWidth={2.2} />
  </Icono>
);

export const IconoCheck = (p: Props) => (
  <Icono {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" strokeWidth={2.2} />
  </Icono>
);

export const IconoDobleCheck = (p: Props) => (
  <Icono {...p}>
    <path d="m2.5 12.5 4 4L15 8" strokeWidth={2} />
    <path d="m11 15.5 1 1L20.5 8" strokeWidth={2} />
  </Icono>
);

export const IconoLapiz = (p: Props) => (
  <Icono {...p}>
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" />
    <path d="m13.5 6.5 4 4" />
  </Icono>
);

export const IconoDocumento = (p: Props) => (
  <Icono {...p}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
    <path d="M14 3v5h5M9 13h6M9 17h6" />
  </Icono>
);

export const IconoCamara = (p: Props) => (
  <Icono {...p}>
    <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13" r="3.5" />
  </Icono>
);

export const IconoMegafono = (p: Props) => (
  <Icono {...p}>
    <path d="M4 10v4a1 1 0 0 0 1 1h2l8 4V5L7 9H5a1 1 0 0 0-1 1Z" />
    <path d="M18 9.5a3.5 3.5 0 0 1 0 5M8 15l1.5 4.5" />
  </Icono>
);

export const IconoEstrella = (p: Props) => (
  <Icono {...p}>
    <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" />
  </Icono>
);

export const IconoArriba = (p: Props) => (
  <Icono {...p}>
    <path d="M12 19V5M6 11l6-6 6 6" strokeWidth={2} />
  </Icono>
);

export const IconoAbajo = (p: Props) => (
  <Icono {...p}>
    <path d="M12 5v14M6 13l6 6 6-6" strokeWidth={2} />
  </Icono>
);

export const IconoAgregar = (p: Props) => (
  <Icono {...p}>
    <path d="M12 5v14M5 12h14" strokeWidth={2.2} />
  </Icono>
);

export const IconoPersonas = (p: Props) => (
  <Icono {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 19.5c.6-3.3 3-5.2 6-5.2s5.4 1.9 6 5.2" />
    <path d="M15.5 5.2a3 3 0 0 1 0 5.6M17.5 14.6c1.8.6 3 2.3 3.4 4.9" />
  </Icono>
);

export const IconoMenu = (p: Props) => (
  <Icono {...p}>
    <path d="M4 7h16M4 12h16M4 17h11" />
  </Icono>
);

export const IconoCampana = (p: Props) => (
  <Icono {...p}>
    <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z" />
    <path d="M10 20.5a2 2 0 0 0 4 0" />
  </Icono>
);

export const IconoIdea = (p: Props) => (
  <Icono {...p}>
    <path d="M9 18h6M10 21h4" />
    <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z" />
  </Icono>
);

export const IconoInicio = (p: Props) => (
  <Icono {...p}>
    <rect x="4" y="4" width="7" height="7" rx="1.5" />
    <rect x="13" y="4" width="7" height="7" rx="1.5" />
    <rect x="4" y="13" width="7" height="7" rx="1.5" />
    <rect x="13" y="13" width="7" height="7" rx="1.5" />
  </Icono>
);

export const IconoMicrofono = (p: Props) => (
  <Icono {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
  </Icono>
);

export const IconoClip = (p: Props) => (
  <Icono {...p}>
    <path d="m20.5 11.5-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9" />
  </Icono>
);

/** Botón de la asistente en el menú: globo de chat con un destello. */
export const IconoAsistente = (p: Props) => (
  <Icono {...p}>
    <path d="M17.5 13.5a7 7 0 0 1-10.2 6.2L3.5 21l1.2-3.8a7 7 0 1 1 12.8-3.7Z" />
    <path d="M19 2.5 19.8 4.7 22 5.5l-2.2.8L19 8.5l-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" />
    <path d="M7.5 13.5h.01M10.5 13.5h.01M13.5 13.5h.01" strokeWidth={2.4} />
  </Icono>
);

/** Contraer el menú: chevron hacia la izquierda (rotado, hacia la derecha para abrirlo). */
export const IconoContraer = (p: Props) => (
  <Icono {...p}>
    <path d="m14.5 6-6 6 6 6" strokeWidth={2} />
  </Icono>
);

/** Abrir el menú de la cuenta: dos chevrones (arriba y abajo). */
export const IconoSelector = (p: Props) => (
  <Icono {...p}>
    <path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4" strokeWidth={1.8} />
  </Icono>
);

/** Sitio, pantalla de la asistente: ventana con un globo. */
export const IconoPantalla = (p: Props) => (
  <Icono {...p}>
    <rect x="3.5" y="4.5" width="17" height="13" rx="2" />
    <path d="M8.5 20.5h7M12 17.5v3" />
    <path d="M8 9.5h8M8 12.5h5" />
  </Icono>
);

export const IconoPulgarArriba = (p: Props) => (
  <Icono {...p}>
    <path d="M7.5 10.5v9.5H4.5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1h3Z" />
    <path d="M7.5 10.5 11 3.5a2 2 0 0 1 2.5 2.2l-.6 3.8h5.3a2 2 0 0 1 2 2.4l-1.3 6.4a2 2 0 0 1-2 1.7H7.5" />
  </Icono>
);

export const IconoPulgarAbajo = (p: Props) => (
  <Icono {...p}>
    <path d="M16.5 13.5V4h3a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1h-3Z" />
    <path d="M16.5 13.5 13 20.5a2 2 0 0 1-2.5-2.2l.6-3.8H5.8a2 2 0 0 1-2-2.4l1.3-6.4a2 2 0 0 1 2-1.7h9.4" />
  </Icono>
);

/** Batería: el relleno es proporcional a `pct` (0 a 100). El relleno toma el color del texto (currentColor). */
export function IconoBateria({ pct, tamano = 24, className }: { pct: number; tamano?: number; className?: string }) {
  const p = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  // Cuerpo útil: de x=5 a x=17.5 (12,5 de ancho); un ancho mínimo para que se vea algo con 1 %.
  const ancho = p <= 0 ? 0 : Math.max(1.2, (12.5 * p) / 100);
  return (
    <svg width={tamano} height={tamano} viewBox="0 0 24 24" aria-hidden focusable="false" className={className} data-pct={Math.round(p)}>
      <rect x="2.75" y="7" width="16.5" height="10" rx="2.4" fill="none" stroke="currentColor" strokeWidth={1.6} opacity={0.55} />
      <path d="M21.25 10.5v3" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" opacity={0.55} />
      {ancho > 0 && <rect x="4.5" y="8.75" width={ancho} height="6.5" rx="1.2" fill="currentColor" />}
    </svg>
  );
}

// Íconos de /admin (consola del superadministrador).
export const IconoEscudo = (p: Props) => (
  <Icono {...p}>
    <path d="M12 3 5 6v5.5c0 4.2 2.9 8 7 9.5 4.1-1.5 7-5.3 7-9.5V6l-7-3Z" />
    <path d="m9.2 12.2 2 2 3.8-4" />
  </Icono>
);
export const IconoAlerta = (p: Props) => (
  <Icono {...p}>
    <path d="M10.3 4.2 2.9 17.5A2 2 0 0 0 4.6 20.5h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
    <path d="M12 9.5v4.2M12 17h.01" strokeWidth={2} />
  </Icono>
);
export const IconoRayo = (p: Props) => (
  <Icono {...p}>
    <path d="M13 2.5 4.5 13.5H12l-1 8 8.5-11H12l1-8Z" />
  </Icono>
);
export const IconoBuscar = (p: Props) => (
  <Icono {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </Icono>
);
export const IconoCerrar = (p: Props) => (
  <Icono {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icono>
);
export const IconoInfo = (p: Props) => (
  <Icono {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5M12 7.8h.01" strokeWidth={2} />
  </Icono>
);
export const IconoCandado = (p: Props) => (
  <Icono {...p}>
    <rect x="5" y="10.5" width="14" height="10" rx="2.2" />
    <path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" />
  </Icono>
);
export const IconoEnlace = (p: Props) => (
  <Icono {...p}>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </Icono>
);
export const IconoTablero = (p: Props) => (
  <Icono {...p}>
    <rect x="3.5" y="3.5" width="7" height="8" rx="1.6" />
    <rect x="13.5" y="3.5" width="7" height="5" rx="1.6" />
    <rect x="3.5" y="14.5" width="7" height="6" rx="1.6" />
    <rect x="13.5" y="11.5" width="7" height="9" rx="1.6" />
  </Icono>
);
