/**
 * Normalize a holiday program child's name to title case.
 *
 * Applies to every word in the name, including single-word surnames:
 * "mary jane" -> "Mary Jane", "HERNANDEZ" -> "Hernandez".
 * Capitalizes after hyphens and apostrophes ("o'brien-smith" -> "O'Brien-Smith")
 * and preserves intentional internal capitalization ("McDonald").
 */
export function normalizeHolidayChildName(value: string | null | undefined): string {
    if (!value || typeof value !== 'string') return '';
    return value
        .trim()
        .replace(/\s+/g, ' ')
        .split(' ')
        .map(capitalizeNameToken)
        .join(' ');
}

const NAME_TOKEN_SEPARATOR = /^[-'\u2019]$/;

function capitalizeNameToken(token: string): string {
    if (!token) return token;
    return token
        .split(/([-'\u2019])/)
        .map((part) => (NAME_TOKEN_SEPARATOR.test(part) ? part : capitalizeNamePart(part)))
        .join('');
}

function capitalizeNamePart(part: string): string {
    if (!part) return part;
    // Keep deliberate mixed case such as "McDonald" or "DeLaCruz".
    if (/\p{Ll}/u.test(part) && /\p{Lu}/u.test(part.slice(1))) {
        return part;
    }
    const [first, ...rest] = Array.from(part);
    return (first?.toLocaleUpperCase() ?? '') + rest.join('').toLocaleLowerCase();
}
