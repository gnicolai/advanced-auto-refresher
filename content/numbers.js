/**
 * Content script: number extraction for the numeric watcher.
 * "1.234,50" -> 123450, "4.5k" -> 4500, "2M" -> 2000000.
 */

const NUMBER_TOKEN_PATTERN = /\d[\d\s.,]*\s*[kKmMbBtT]?/g;
const NUMBER_SUFFIX_MULTIPLIERS = {
    k: 1_000,
    m: 1_000_000,
    b: 1_000_000_000,
    t: 1_000_000_000_000
};

function extractNumberCandidates(text) {
    const source = String(text || '');
    if (!source) {
        return [];
    }

    const matches = source.match(NUMBER_TOKEN_PATTERN) || [];
    return matches
        .map((match) => parseNumericCandidate(match))
        .filter((value) => Number.isFinite(value));
}

function parseNumericCandidate(token) {
    const rawToken = String(token || '').trim();
    if (!rawToken) {
        return null;
    }

    const suffixMatch = rawToken.match(/([kKmMbBtT])$/);
    const suffix = suffixMatch ? suffixMatch[1].toLowerCase() : '';
    const multiplier = NUMBER_SUFFIX_MULTIPLIERS[suffix] || 1;

    let normalized = suffix ? rawToken.slice(0, -1) : rawToken;
    normalized = normalized.replace(/\s+/g, '');

    if (suffix) {
        // With a suffix the last separator is a decimal separator ("4.5k").
        const lastComma = normalized.lastIndexOf(',');
        const lastDot = normalized.lastIndexOf('.');
        const decimalIndex = Math.max(lastComma, lastDot);
        if (decimalIndex >= 0) {
            const integerPart = normalized.slice(0, decimalIndex).replace(/[^\d]/g, '');
            const decimalPart = normalized.slice(decimalIndex + 1).replace(/[^\d]/g, '');
            normalized = decimalPart ? `${integerPart}.${decimalPart}` : integerPart;
        } else {
            normalized = normalized.replace(/[^\d]/g, '');
        }
    } else {
        // Without a suffix all separators are treated as thousands separators.
        normalized = normalized.replace(/[^\d]/g, '');
    }

    if (!normalized) {
        return null;
    }

    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) {
        return null;
    }

    return multiplier === 1 ? parsed : parsed * multiplier;
}

/** The last number is the default choice. */
function getDefaultCandidateIndex(candidates = []) {
    return sanitizeCandidateIndex(null, candidates.length);
}

function sanitizeCandidateIndex(candidateIndex, candidateCount) {
    if (!candidateCount) {
        return 0;
    }

    const parsed = parseInt(candidateIndex, 10);
    if (!Number.isFinite(parsed) || parsed < 0) {
        return candidateCount - 1;
    }

    return Math.min(parsed, candidateCount - 1);
}

function getSelectedNumericValue(candidates = [], candidateIndex = null) {
    if (!Array.isArray(candidates) || candidates.length === 0) {
        return null;
    }

    const safeIndex = sanitizeCandidateIndex(candidateIndex, candidates.length);
    const value = Number(candidates[safeIndex]);
    return Number.isFinite(value) ? value : null;
}
