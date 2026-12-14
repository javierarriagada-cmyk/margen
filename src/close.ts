// Qué hacer al cerrar la ventana de Margen. Vive aparte de Electron para poder probarlo.

export type CloseChoice = 'save' | 'discard' | 'cancel'

// Botones del diálogo nativo, en orden; Cancelar es el predeterminado y el de Esc.
export const closeDialog = {
  type: 'warning' as const,
  title: 'Cambios sin guardar',
  message: 'Hay cambios sin guardar en este episodio.',
  detail: '¿Quieres guardarlos antes de cerrar Margen?',
  buttons: ['Guardar', 'No guardar', 'Cancelar'],
  defaultId: 2,
  cancelId: 2,
}

export function closeChoice(response: number): CloseChoice {
  return response === 0 ? 'save' : response === 1 ? 'discard' : 'cancel'
}

// Devuelve si la ventana se puede cerrar. Sin cambios no pregunta. Con cambios sale antes del modo grabación,
// pregunta y, si se elige Guardar, cierra solo si el guardado funcionó.
export async function confirmClose(options: {
  dirty: boolean
  leaveRecording?: () => void
  ask: () => Promise<CloseChoice>
  save: () => Promise<boolean>
}): Promise<boolean> {
  if (!options.dirty) return true
  options.leaveRecording?.()
  const choice = await options.ask()
  if (choice === 'discard') return true
  if (choice !== 'save') return false
  try { return (await options.save()) === true } catch { return false }
}
