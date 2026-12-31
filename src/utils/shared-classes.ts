// For the page headers in PageHeader.astro, CaseStudyLayout.astro and blog/[slug].astro.
// The step down below 23.4375rem keeps "Recommendations" on one line at 320px (#513, #674).
export const PAGE_H1_CLASSES =
    'mb-6 font-display text-3xl leading-tight font-bold tracking-tight break-words text-foreground min-[23.4375rem]:text-4xl md:text-5xl';

// A constant, not a component, so it works on both <a> and ExternalLink.
export const OUTLINE_BUTTON_CLASSES =
    'inline-flex min-h-11 items-center gap-2 rounded-full border border-border-strong px-5 py-2.5 text-sm font-medium text-foreground transition-colors duration-150 hover:border-accent hover:text-accent';
