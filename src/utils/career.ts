import type { CareerEntry, CareerRole } from '@/data/career';

interface YearMonth {
    year: number;
    month: number;
}

function parseYearMonth(value: string): YearMonth {
    const match = /^(\d{4})-(\d{2})$/.exec(value);
    const month = Number(match?.[2]);
    if (!match?.[1] || month < 1 || month > 12) {
        throw new Error(`Expected a YYYY-MM date, got "${value}"`);
    }
    return { year: Number(match[1]), month };
}

function toYearMonth(date: Date): string {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function monthStartDate(value: string): Date {
    const { year, month } = parseYearMonth(value);
    return new Date(Date.UTC(year, month - 1, 1));
}

export function monthEndDate(value: string): Date {
    const { year, month } = parseYearMonth(value);
    return new Date(Date.UTC(year, month, 0));
}

export function formatYearMonth(
    value: string,
    month: 'short' | 'long' = 'short',
): string {
    return monthStartDate(value).toLocaleDateString('en-US', {
        month,
        year: 'numeric',
        timeZone: 'UTC',
    });
}

/** Counts both the start and end month, like LinkedIn (Oct–Dec is 3 months). */
export function formatDuration(
    start: string,
    end: string | undefined,
    now: Date = new Date(),
): string {
    const from = parseYearMonth(start);
    const to = parseYearMonth(end ?? toYearMonth(now));
    const months = (to.year - from.year) * 12 + (to.month - from.month) + 1;
    if (months < 1)
        throw new Error(`${start} to ${end ?? 'now'} is under a month`);
    const years = Math.floor(months / 12);
    const rest = months % 12;
    const parts = [];
    if (years) parts.push(`${years} ${years === 1 ? 'year' : 'years'}`);
    if (rest) parts.push(`${rest} ${rest === 1 ? 'month' : 'months'}`);
    return parts.join(' ');
}

/** The one role with no `end` date. */
export function getCurrentRole(career: CareerEntry[]): CareerRole {
    const current = career.flatMap((entry) =>
        entry.roles.filter((role) => !role.end),
    );
    const [role] = current;
    if (!role || current.length > 1) {
        throw new Error(
            `career.ts needs exactly one current role (no end), found ${current.length}`,
        );
    }
    return role;
}

export function getEntrySpan(entry: CareerEntry): {
    start: string;
    end: string | undefined;
} {
    const starts = entry.roles.map((role) => role.start).sort();
    const ends = entry.roles.map((role) => role.end);
    const start = starts[0];
    if (!start) throw new Error(`${entry.company} has no roles`);
    const end = ends.includes(undefined)
        ? undefined
        : (ends as string[]).sort().at(-1);
    return { start, end };
}

export function getCaseStudySlugs(career: CareerEntry[]): string[] {
    return career.flatMap((entry) =>
        entry.roles.flatMap((role) => role.caseStudies ?? []),
    );
}

export interface CaseStudyCareerFacts {
    slug: string;
    company: string;
    year: string;
}

/** Throws unless each case study is linked from exactly one role of its own company, with its `year` inside that company's span. */
export function assertCaseStudiesMatchCareer(
    career: CareerEntry[],
    caseStudies: CaseStudyCareerFacts[],
    now: Date = new Date(),
): void {
    const linkedFrom = new Map<string, CareerEntry[]>();
    for (const entry of career) {
        for (const slug of getCaseStudySlugs([entry])) {
            linkedFrom.set(slug, [...(linkedFrom.get(slug) ?? []), entry]);
        }
    }
    for (const { slug, company, year } of caseStudies) {
        const entries = linkedFrom.get(slug) ?? [];
        const [entry] = entries;
        if (!entry || entries.length > 1) {
            throw new Error(
                `Case study "${slug}" must appear in exactly one career.ts role's caseStudies, found ${entries.length}`,
            );
        }
        if (entry.company !== company) {
            throw new Error(
                `Case study "${slug}" has company "${company}", but career.ts links it from "${entry.company}"`,
            );
        }
        const { start, end } = getEntrySpan(entry);
        const firstYear = parseYearMonth(start).year;
        const lastYear = parseYearMonth(end ?? toYearMonth(now)).year;
        const [from, to = from] = year.split('–').map(Number);
        if (!from || !to || from < firstYear || to > lastYear) {
            const span =
                firstYear === lastYear ? firstYear : `${firstYear}–${lastYear}`;
            throw new Error(
                `Case study "${slug}" has year "${year}", outside ${company}'s ${span} in career.ts`,
            );
        }
    }
}
