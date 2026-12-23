// Íconos que solo usan Redes sociales y el estudio de cada casa, con el mismo trazo que los del panel (app/panel/iconos.tsx).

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

export const IconoImagen = (p: Props) => (
  <Icono {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <circle cx="8.8" cy="9.8" r="1.6" />
    <path d="m4 17 5-4.6 3.4 3 3.4-3.6 4.2 4.2" />
  </Icono>
);

export const IconoHistoria = (p: Props) => (
  <Icono {...p}>
    <rect x="7" y="3" width="10" height="18" rx="2.5" />
    <path d="M10 6h4" />
    <path d="M9.5 16.5h5M9.5 13.5h3" />
  </Icono>
);

export const IconoVideo = (p: Props) => (
  <Icono {...p}>
    <rect x="3.5" y="5.5" width="12" height="13" rx="2.5" />
    <path d="m15.5 10.5 5-3v9l-5-3" />
  </Icono>
);

export const IconoReproducir = (p: Props) => (
  <Icono {...p}>
    <path d="M8 5.2v13.6l10.6-6.8L8 5.2Z" fill="currentColor" />
  </Icono>
);

export const IconoPausa = (p: Props) => (
  <Icono {...p}>
    <path d="M9 6v12M15 6v12" strokeWidth={3} />
  </Icono>
);

export const IconoMusica = (p: Props) => (
  <Icono {...p}>
    <path d="M9 17.5V6l10-2v11.5" />
    <circle cx="6.5" cy="17.5" r="2.5" />
    <circle cx="16.5" cy="15.5" r="2.5" />
  </Icono>
);

/** Agarradera para arrastrar. */
export const IconoMover = (p: Props) => (
  <Icono {...p}>
    <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth={2.6} />
  </Icono>
);

export const IconoCompartir = (p: Props) => (
  <Icono {...p}>
    <path d="M12 14.5V3.5M8 7l4-3.5L16 7" />
    <path d="M7 11H6a1.5 1.5 0 0 0-1.5 1.5v6A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-6A1.5 1.5 0 0 0 18 11h-1" />
  </Icono>
);

export const IconoDescargar = (p: Props) => (
  <Icono {...p}>
    <path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5" />
    <path d="M4.5 19.5h15" />
  </Icono>
);

export const IconoCopiar = (p: Props) => (
  <Icono {...p}>
    <rect x="8.5" y="8.5" width="11" height="11.5" rx="2" />
    <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
  </Icono>
);

export const IconoDeshacer = (p: Props) => (
  <Icono {...p}>
    <path d="M8.5 5 4.5 9l4 4" />
    <path d="M4.5 9H14a5.5 5.5 0 0 1 0 11h-4" />
  </Icono>
);

/** Quitar o amueblar con IA, mejorar una foto. */
export const IconoVarita = (p: Props) => (
  <Icono {...p}>
    <path d="m4.5 19.5 10-10M13 8l3 3" />
    <path d="M17.5 3.5v3M16 5h3M20 10v2.5M18.8 11.2h2.4M9.5 4v2.5M8.2 5.2h2.6" />
  </Icono>
);

export const IconoMonedas = (p: Props) => (
  <Icono {...p}>
    <circle cx="9" cy="9.5" r="5.5" />
    <path d="M16.6 9.2a5.5 5.5 0 1 1-6.3 8.6" />
    <path d="M9 7v5M7.4 8.2h2.4a1 1 0 0 1 0 2H8a1 1 0 0 0 0 2h2.6" strokeWidth={1.3} />
  </Icono>
);
