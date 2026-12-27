// Danças de comemoração de gol (versão 2D pixel art).
// Extraído do antigo módulo 3D para o app não depender mais do Three.js.
export type GoalDanceId = 'samba' | 'siuuu' | 'backflip' | 'knee_slide' | 'passinho';

export const GOAL_DANCES: Array<{ id: GoalDanceId; label: string }> = [
  { id: 'samba', label: 'Samba' },
  { id: 'siuuu', label: 'SIUUU' },
  { id: 'backflip', label: 'Mortal' },
  { id: 'knee_slide', label: 'Joelho' },
  { id: 'passinho', label: 'Passinho' },
];
