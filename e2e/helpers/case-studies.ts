import { career } from '../../src/data/career';
import { getCaseStudySlugs } from '../../src/utils/career';

/** The company whose career.ts role links the case study; the build fails unless it equals the frontmatter `company` (#760). */
export function caseStudyCompany(slug: string): string {
    const entry = career.find((e) => getCaseStudySlugs([e]).includes(slug));
    if (!entry) throw new Error(`No career.ts role links case study "${slug}"`);
    return entry.company;
}

/** career.ts links every published case study exactly once (#760). */
export const caseStudyCount = getCaseStudySlugs(career).length;

/** Every company with a case study, in career.ts order. */
export const caseStudyCompanies = [
    ...new Set(
        career
            .filter((entry) => getCaseStudySlugs([entry]).length > 0)
            .map((entry) => entry.company),
    ),
];

/** Matches the work card and case-study header meta row (`Company, · year`, the comma screen-reader only). */
export function companyMetaPattern(company: string): RegExp {
    const escaped = company.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`${escaped}, · \\d{4}`);
}
