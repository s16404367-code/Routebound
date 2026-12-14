export type GameMode = 'road' | 'multimodal';

export const GAME_MODES: { id: GameMode; label: string; description: string }[] = [
  {
    id: 'road',
    label: 'Road Network',
    description: 'Build roads, manage traffic, and keep goods moving with cars and trucks.',
  },
  {
    id: 'multimodal',
    label: 'Multimodal Network',
    description: 'Roads plus railways and shipping. Connect stations and ports for bigger networks.',
  },
];

export function isGameMode(value: string): value is GameMode {
  return value === 'road' || value === 'multimodal';
}
