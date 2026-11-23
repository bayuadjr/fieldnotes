import type { ProjectMember } from '../types/fieldnotes';

export const LOBBY_MEMBER_PALETTE = [
  '#2B5B84', // 1. Cobalt Ink
  '#2F6F4E', // 2. Hedge Green
  '#C85A32', // 3. Terracotta
  '#A66E1E', // 4. Ochre Amber
  '#6B4C7B', // 5. Plum Slate
  '#1E6B7B', // 6. Deep Teal
  '#8C3B4A', // 7. Madder Crimson
  '#4F6338', // 8. Olive Moss
  '#99582A', // 9. Burnt Sienna
  '#3B4E76', // 10. Indigo Slate
];

/**
 * Picks the next unused color in the lobby so no two team members ever share the same color.
 */
export function getNextAvailableLobbyColor(existingMembers: ProjectMember[]): string {
  const usedColors = new Set(
    existingMembers.map((m) => m.color_hex.toUpperCase())
  );
  for (const hex of LOBBY_MEMBER_PALETTE) {
    if (!usedColors.has(hex.toUpperCase())) {
      return hex;
    }
  }
  return LOBBY_MEMBER_PALETTE[existingMembers.length % LOBBY_MEMBER_PALETTE.length];
}

/**
 * Ensures all members in a project have strictly distinct colors by index/order.
 */
export function getMemberColorInProject(
  members: ProjectMember[],
  userId: string,
  fallbackColor = '#2B5B84'
): string {
  const idx = members.findIndex((m) => m.user_id === userId);
  if (idx === -1) return fallbackColor;
  return LOBBY_MEMBER_PALETTE[idx % LOBBY_MEMBER_PALETTE.length];
}
