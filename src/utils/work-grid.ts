/** How many cards share a card's row from `md` up. */
export type WorkCardsPerRow = 1 | 2 | 3;

/**
 * The first card is alone in its row and the rest go three to a row, except
 * that the last two or four go two to a row when threes would leave a gap.
 */
export function getWorkCardsPerRow(
    index: number,
    cardCount: number,
): WorkCardsPerRow {
    if (index === 0) return 1;
    const remainder = (cardCount - 1) % 3;
    const pairedCards = remainder === 0 ? 0 : remainder === 2 ? 2 : 4;
    return index >= cardCount - pairedCards ? 2 : 3;
}
