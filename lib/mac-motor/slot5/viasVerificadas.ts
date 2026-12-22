/**
 * lib/mac-motor/slot5/viasVerificadas.ts — trava de emissão: larguras das vias e das calçadas
 * conferidas no Cadastro Imobiliário. EXCLUSIVO do Slot 5 (pedido do Fábio, 22/12/2026). Puro.
 *
 * Vale por ANÁLISE: cada reanálise traz planta nova, que precisa ser conferida de novo.
 */
export type ViasVerificadas = {
  /** "cadastro" = abriu Via / Logradouro por esta análise · "confirmado" = clicou em "Já verifiquei". */
  como: "cadastro" | "confirmado";
  em: string;
};

export const ERRO_VIAS = "Antes de emitir, verifique as larguras das vias e das calçadas no Cadastro Imobiliário "
  + "(botão Via / Logradouro). Se a tela não mostrar o aviso, recarregue a página.";

/** Abrir a tela sem salvar nenhuma via não conta: só conta se ficou via gravada no processo. */
export function viasForamVerificadas(aceites: unknown, vias: unknown): boolean {
  const v = (aceites as { vias?: Partial<ViasVerificadas> } | null | undefined)?.vias;
  if (v?.como === "confirmado") return true;
  return v?.como === "cadastro" && Array.isArray(vias) && vias.length > 0;
}
