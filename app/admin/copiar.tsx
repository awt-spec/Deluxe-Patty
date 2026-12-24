"use client";

import { useState } from "react";

// Botón "Copiar" junto a un texto (la dirección del webhook). Si el navegador no deja copiar, lo dice: el texto está a la vista.
const DICE = { listo: "Copiar", hecho: "Copiada", mal: "Cópiala a mano" };

export function Copiar({ texto }: { texto: string }) {
  const [paso, setPaso] = useState<keyof typeof DICE>("listo");
  return (
    <button
      type="button"
      className="ad-boton chico"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setPaso("hecho");
          setTimeout(() => setPaso("listo"), 2000);
        } catch {
          setPaso("mal"); // Sin permiso para el portapapeles.
        }
      }}
    >
      <span aria-live="polite">{DICE[paso]}</span>
    </button>
  );
}
