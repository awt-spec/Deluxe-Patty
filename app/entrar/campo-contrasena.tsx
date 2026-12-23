"use client";

import { use, useId, useState } from "react";
import { ContextoFormulario } from "@/app/panel/ui/formulario-contexto";

/** La contraseña, con "Mostrar" para revisar lo que se escribió: en el teléfono es fácil equivocarse. */
export function CampoContrasena({ nombre, etiqueta }: { nombre: string; etiqueta: string }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const { error } = use(ContextoFormulario);
  const malo = error?.campo === nombre ? error.texto : null;
  return (
    <div className="u-campo" data-error={malo ? "si" : undefined}>
      <label htmlFor={id} className="u-campo-nombre">
        {etiqueta}
      </label>
      <span className="u-campo-caja u-entrar-contrasena">
        <input
          id={id}
          name={nombre}
          type={visible ? "text" : "password"}
          className="u-entrada"
          autoComplete="current-password"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={malo ? true : undefined}
          aria-describedby={malo ? `${id}-error` : undefined}
        />
        <button type="button" className="u-entrar-mostrar" onClick={() => setVisible((v) => !v)} aria-label={visible ? "Ocultar la contraseña" : "Mostrar la contraseña"}>
          {visible ? "Ocultar" : "Mostrar"}
        </button>
      </span>
      {malo && (
        <p className="u-campo-error" id={`${id}-error`} role="alert">
          {malo}
        </p>
      )}
    </div>
  );
}
