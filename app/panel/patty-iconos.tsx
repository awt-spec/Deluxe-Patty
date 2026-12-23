// Los íconos que solo usa el chat con la asistente, con el mismo trazo que los del panel (iconos.tsx).

type Props = { tamano?: number };

function Trazo({ tamano = 24, children }: Props & { children: React.ReactNode }) {
  return (
    <svg width={tamano} height={tamano} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      {children}
    </svg>
  );
}

export const IconoAmpliar = (p: Props) => (
  <Trazo {...p}>
    <path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />
  </Trazo>
);
export const IconoDetener = (p: Props) => (
  <Trazo {...p}>
    <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />
  </Trazo>
);
export const IconoCopiar = (p: Props) => (
  <Trazo {...p}>
    <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.4" />
    <path d="M15.5 5.6A2.4 2.4 0 0 0 13.2 4H6.4A2.4 2.4 0 0 0 4 6.4v6.8a2.4 2.4 0 0 0 1.6 2.3" />
  </Trazo>
);
export const IconoDescargar = (p: Props) => (
  <Trazo {...p}>
    <path d="M12 4v11M7.5 11 12 15.5 16.5 11M4.5 19.5h15" />
  </Trazo>
);
export const IconoImagen = (p: Props) => (
  <Trazo {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <circle cx="8.7" cy="9.6" r="1.6" />
    <path d="m4.5 17.5 4.8-4.4 3.2 2.8 3.4-3.6 4.1 4" />
  </Trazo>
);
export const IconoHistoria = (p: Props) => (
  <Trazo {...p}>
    <rect x="7" y="3.5" width="10" height="17" rx="2.5" />
    <path d="M10.8 17.4h2.4" />
  </Trazo>
);
export const IconoVideo = (p: Props) => (
  <Trazo {...p}>
    <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
    <path d="m10.3 9.2 4.7 2.8-4.7 2.8V9.2Z" />
  </Trazo>
);
export const IconoDeshacer = (p: Props) => (
  <Trazo {...p}>
    <path d="M8.5 5 4.5 9l4 4M5 9h9a5.5 5.5 0 0 1 0 11h-3.5" />
  </Trazo>
);
export const IconoBorrar = (p: Props) => (
  <Trazo {...p}>
    <path d="M4.5 7h15M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M6.5 7l.8 11.2a1.8 1.8 0 0 0 1.8 1.8h5.8a1.8 1.8 0 0 0 1.8-1.8L17.5 7M10.3 11v5M13.7 11v5" />
  </Trazo>
);
