import type { WorkCardsPerRow } from '@/utils/work-grid';

// Sizing for case-study prose figures (CaseStudyLayout.astro's max-w-3xl
// px-6 container). Below 768px the container is fluid, not capped-width.
// Constants are px at the default 16px font size; anything that is rem in the
// layout goes into `sizes` via toEm(), so it scales with the browser font size (#550).

const CONTAINER_CAP_PX = 720;
const CONTAINER_CAP_BREAKPOINT = 768;
const CONTAINER_PADDING_PX = 48;
const GRID_GAP_PX = 16;

interface FigureSizing {
    width: number;
    sizes: string;
    widths: number[];
    /** Astro `<Image>` layout mode — see the `full-width` vs `constrained` bullet in CLAUDE.md. */
    layout: 'full-width' | 'constrained';
}

interface SizeTier {
    minWidth: number;
    expr: string;
    /** Emit the condition in px, not em: only for a breakpoint set by a px-wide slot. */
    pxCondition?: boolean;
}

// In `sizes` (as in media queries) em is relative to the browser's default font size.
function toEm(px: number): string {
    return `${px / 16}em`;
}

// 1x/2x/3x of `base`, unclamped — Astro's own getSrcSet() already clamps `widths`
// to the source's native width, so there's nothing to clamp against here.
function widthLadder(base: number): number[] {
    return [base, base * 2, base * 3];
}

function columnWidth(columns: number): number {
    return Math.round(
        (CONTAINER_CAP_PX - (columns - 1) * GRID_GAP_PX) / columns,
    );
}

function columnFluidExpr(columns: number): string {
    const gutter = CONTAINER_PADDING_PX + (columns - 1) * GRID_GAP_PX;
    return columns === 1
        ? `calc(100vw - ${toEm(gutter)})`
        : `calc((100vw - ${toEm(gutter)}) / ${columns})`;
}

// Sorts by minWidth descending before joining — `sizes` matches its first
// satisfied condition, so a wrong order silently picks the wrong value.
function buildSizesAttr(tiers: SizeTier[], fallbackExpr: string): string {
    // The sort compares 16px-font values, which mixed px/em conditions don't keep in order.
    if (new Set(tiers.map((tier) => Boolean(tier.pxCondition))).size > 1) {
        throw new Error(
            'buildSizesAttr tiers must not mix px and em conditions',
        );
    }
    const sorted = [...tiers].sort((a, b) => b.minWidth - a.minWidth);
    return [
        ...sorted.map((tier) => {
            const condition = tier.pxCondition
                ? `${tier.minWidth}px`
                : toEm(tier.minWidth);
            return `(min-width: ${condition}) ${tier.expr}`;
        }),
        fallbackExpr,
    ].join(', ');
}

// Drops a candidate within `threshold` px of another, to avoid a separate
// build-time encode for two srcset widths a browser would never tell apart.
// Keeps the larger of a close pair: Chrome picks the smallest candidate that
// covers the need, so dropping the larger one jumps a whole ladder rung (#345).
function mergeCloseWidths(widths: number[], threshold = 24): number[] {
    const sorted = [...widths].sort((a, b) => b - a);
    const merged: number[] = [];
    for (const width of sorted) {
        const last = merged[merged.length - 1];
        if (last === undefined || last - width > threshold) {
            merged.push(width);
        }
    }
    return merged.reverse();
}

// Tiers for responsiveGridFigureSizing. A named export rather than a `Parameters<typeof ...>`
// derivation at the call site — MDX's body parser reads `<` as a JSX tag and chokes on generics.
export type ResponsiveGridTiers = [
    { minWidth: number; columns: number },
    ...{ minWidth: number; columns: number }[],
    { columns: number },
];

type RealTier = { minWidth: number; columns: number };

function splitTiers(tiers: ResponsiveGridTiers): {
    realTiers: RealTier[];
    fallback: { columns: number };
} {
    // ResponsiveGridTiers' own shape ([A, ...A[], B]) guarantees a last
    // element, but the type checker can't see that through a computed index.
    const fallback = tiers[tiers.length - 1];
    if (!fallback) {
        throw new Error('ResponsiveGridTiers must include a fallback tier');
    }
    const realTiers = tiers.filter(
        (tier): tier is RealTier => 'minWidth' in tier,
    );
    return { realTiers, fallback };
}

// Unmerged srcset candidates for one tier set. Caps the fallback ladder at the
// narrowest real tier's breakpoint, not columnWidth(1) -- below that point the
// container isn't at its cap yet.
function responsiveCandidates(tiers: ResponsiveGridTiers): number[] {
    const { realTiers, fallback } = splitTiers(tiers);
    // Math.min over every tier, not array position — ordering isn't guaranteed.
    const narrowestRealTierMinWidth = Math.min(
        ...realTiers.map((tier) => tier.minWidth),
    );
    const fallbackBase = Math.min(
        columnWidth(fallback.columns),
        narrowestRealTierMinWidth - CONTAINER_PADDING_PX,
    );
    const realBases = realTiers.map((tier) => columnWidth(tier.columns));
    const realCandidates = realBases.flatMap((base) => widthLadder(base));
    const fallbackCandidates = widthLadder(fallbackBase);

    // Bridges the gap between the two ladders with their geometric mean,
    // skipped when fallbackBase already coincides with a real base (no gap to bridge).
    const nextRealAboveFallback = Math.min(
        ...realCandidates.filter((width) => width > fallbackBase),
    );
    const bridge =
        Number.isFinite(nextRealAboveFallback) &&
        fallbackBase > 0 &&
        !realBases.includes(fallbackBase)
            ? Math.round(Math.sqrt(fallbackBase * nextRealAboveFallback))
            : undefined;

    return [...realCandidates, ...fallbackCandidates, bridge].filter(
        (width): width is number => width !== undefined,
    );
}

// Reused grid-tier shapes for MDX case studies, defined here rather than as MDX-local
// consts since `astro check` doesn't type-check expressions inside an MDX body at all.
export const TWO_COLUMN_RESPONSIVE_TIERS: ResponsiveGridTiers = [
    { minWidth: 640, columns: 2 },
    { columns: 1 },
];
export const THREE_COLUMN_RESPONSIVE_TIERS: ResponsiveGridTiers = [
    { minWidth: 1024, columns: 3 },
    { minWidth: 640, columns: 2 },
    { columns: 1 },
];
export const REGIONAL_RESPONSIVE_TIERS: ResponsiveGridTiers = [
    { minWidth: 640, columns: 3 },
    { columns: 1 },
];

// Every grid figure's srcset includes the union of all these ladders, so a screenshot
// reused across grids picks the same candidate wherever it renders at one width (#345).
const SHARED_GRID_CANDIDATES = [
    TWO_COLUMN_RESPONSIVE_TIERS,
    THREE_COLUMN_RESPONSIVE_TIERS,
    REGIONAL_RESPONSIVE_TIERS,
].flatMap(responsiveCandidates);

function gridFigureSizing(
    tiers: ResponsiveGridTiers,
    extraCandidates: number[],
): FigureSizing {
    const { realTiers, fallback } = splitTiers(tiers);
    const sizeTiers: SizeTier[] = realTiers.flatMap((tier) => {
        const width = columnWidth(tier.columns);
        // A tier's own breakpoint can fire before the container reaches its
        // 768px cap, so the range below that still needs the fluid formula.
        if (tier.minWidth >= CONTAINER_CAP_BREAKPOINT) {
            return [{ minWidth: tier.minWidth, expr: toEm(width) }];
        }
        return [
            { minWidth: CONTAINER_CAP_BREAKPOINT, expr: toEm(width) },
            { minWidth: tier.minWidth, expr: columnFluidExpr(tier.columns) },
        ];
    });
    const widths = mergeCloseWidths([
        ...responsiveCandidates(tiers),
        ...extraCandidates,
    ]);
    return {
        // full-width CSS ignores `width`; it's only the base every srcset height rounds
        // from, so it must match wherever the ladder does (#345). The largest candidate
        // keeps that rounding sub-pixel and reuses an existing encode for the fallback src.
        width: Math.max(...widths),
        sizes: buildSizesAttr(sizeTiers, columnFluidExpr(fallback.columns)),
        widths,
        layout: 'full-width',
    };
}

/** Figure in a grid whose column count changes at breakpoints. `tiers`
 * widest-first; last tier is the sub-`sm:` fallback with no `minWidth`. */
export function responsiveGridFigureSizing(
    tiers: ResponsiveGridTiers,
): FigureSizing {
    return gridFigureSizing(tiers, SHARED_GRID_CANDIDATES);
}

/** A standalone figure spanning the full prose column width. Multi-column grids use `responsiveGridFigureSizing`'s tier constants (#274). */
export function fullWidthFigureSizing(): FigureSizing {
    return gridFigureSizing(
        [{ minWidth: CONTAINER_CAP_BREAKPOINT, columns: 1 }, { columns: 1 }],
        // A 1.5x rung (1080): 360-412px phones at DPR 2.6-3 need ~936-956px, not 2x (#396).
        [Math.round(columnWidth(1) * 1.5)],
    );
}

/** Figure with an explicit width narrower than the column at every viewport. */
export function fixedWidthFigureSizing(width: number): FigureSizing {
    // The slot really is `width` CSS px. Its breakpoint stays px too: as em it would
    // fire later at a larger font size, overstating the fluid slot below it.
    const tiers: SizeTier[] = [
        {
            minWidth: width + CONTAINER_PADDING_PX,
            expr: `${width}px`,
            pxCondition: true,
        },
    ];
    return {
        width,
        sizes: buildSizesAttr(tiers, columnFluidExpr(1)),
        widths: widthLadder(width),
        // Must never stretch to fill the column, unlike the grid helpers above.
        layout: 'constrained',
    };
}

// Sizing for WorkCard.astro's cover (WorkGrid.astro's own max-w-6xl container).
// Independent of CONTAINER_CAP_* above, which is for the narrower max-w-3xl prose column.
const WORK_GRID_CAP_PX = 1104; // max-w-6xl (1152px) minus 2x px-6 (48px)
const WORK_GRID_CAP_BREAKPOINT = 1152;
const WORK_GRID_PADDING_PX = 48;
const WORK_GRID_COLUMN_BREAKPOINT = 768; // Tailwind `md`: one card per row -> two or three
const WORK_GRID_GAP_PX = 16; // gap-4

/**
 * One card per row below `md` (768px), `cardsPerRow` above, capped at the container's 1152px.
 * The wide card's cover is hidden from `md` up, so it takes the three-per-row sizing.
 */
export function workCardCoverSizing(
    cardsPerRow: WorkCardsPerRow,
): Pick<FigureSizing, 'sizes' | 'widths'> {
    const columns = cardsPerRow === 2 ? 2 : 3;
    const gapsPx = (columns - 1) * WORK_GRID_GAP_PX;
    const multiColCappedWidth = Math.round(
        (WORK_GRID_CAP_PX - gapsPx) / columns,
    );
    const multiColFluidExpr = `calc((100vw - ${toEm(WORK_GRID_PADDING_PX + gapsPx)}) / ${columns})`;
    const oneColFluidExpr = `calc(100vw - ${toEm(WORK_GRID_PADDING_PX)})`;

    const sizes = buildSizesAttr(
        [
            {
                minWidth: WORK_GRID_CAP_BREAKPOINT,
                expr: toEm(multiColCappedWidth),
            },
            { minWidth: WORK_GRID_COLUMN_BREAKPOINT, expr: multiColFluidExpr },
        ],
        oneColFluidExpr,
    );

    // One-column tier only wins below 768px (always fluid there) -- cap its
    // ladder there, not at the 1152px cap it never reaches.
    const oneColCappedWidth =
        WORK_GRID_COLUMN_BREAKPOINT - WORK_GRID_PADDING_PX;

    const widths = mergeCloseWidths([
        ...widthLadder(multiColCappedWidth),
        ...widthLadder(oneColCappedWidth),
    ]);

    return { sizes, widths };
}
