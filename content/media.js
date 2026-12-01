/**
 * Content script: media inventory of an area (images, videos, media links)
 * used by the "area media" text source.
 */

const MEDIA_LINK_PATTERN = /\/(video|photo|reel|reels|shorts|clip|watch|p)\b/i;
const MEDIA_KIND_LABELS = {
    link: 'Link',
    img: 'Image',
    video: 'Video',
    poster: 'Poster',
    source: 'Source',
    bg: 'Background'
};

function getEmptyMediaText() {
    return getMessage('textWatch_mediaEmpty', 'No media items found yet.');
}

/**
 * Returns sorted, de-duplicated "kind:url" signatures for the media inside
 * `element`. Media wrapped by a media link are represented by the link only.
 */
function extractAreaMediaSnapshot(element) {
    if (!(element instanceof Element)) {
        return {
            signatures: [],
            previewText: getEmptyMediaText(),
            debugText: ''
        };
    }

    const signatureSet = new Set();
    const linkedMediaAnchors = new WeakSet();
    const roots = [element, ...element.querySelectorAll('*')];

    roots.forEach((node) => {
        if (!(node instanceof Element)) {
            return;
        }

        if (node.matches('a[href]')) {
            const href = normalizeMediaUrl(node.getAttribute('href') || node.href || '');
            const hrefLooksMedia = MEDIA_LINK_PATTERN.test(href);
            const hasEmbeddedMedia = Boolean(node.querySelector('img, video, picture, source'));
            if (href && (hrefLooksMedia || hasEmbeddedMedia)) {
                signatureSet.add(`link:${href}`);
                linkedMediaAnchors.add(node);
            }
        }
    });

    roots.forEach((node) => {
        if (!(node instanceof Element)) {
            return;
        }

        const enclosingAnchor = node.closest('a[href]');
        if (enclosingAnchor && linkedMediaAnchors.has(enclosingAnchor)) {
            return;
        }

        if (node.matches('img')) {
            collectMediaUrls(node.currentSrc || '', 'img', signatureSet);
            collectMediaUrls(node.getAttribute('src') || '', 'img', signatureSet);
            collectSrcsetUrls(node.getAttribute('srcset') || '', 'img', signatureSet);
        }

        if (node.matches('video')) {
            collectMediaUrls(node.currentSrc || '', 'video', signatureSet);
            collectMediaUrls(node.getAttribute('src') || '', 'video', signatureSet);
            collectMediaUrls(node.getAttribute('poster') || '', 'poster', signatureSet);
        }

        if (node.matches('source')) {
            collectMediaUrls(node.getAttribute('src') || '', 'source', signatureSet);
            collectSrcsetUrls(node.getAttribute('srcset') || '', 'source', signatureSet);
        }

        const backgroundImage = node instanceof HTMLElement ? node.style?.backgroundImage || '' : '';
        extractCssUrls(backgroundImage).forEach((url) => collectMediaUrls(url, 'bg', signatureSet));
    });

    const signatures = Array.from(signatureSet).sort();
    const previewItems = signatures.slice(0, 3).map(formatMediaSignatureDisplay);
    const previewText = signatures.length > 0
        ? `${signatures.length} media item(s): ${previewItems.join(' | ')}`
        : getEmptyMediaText();

    return {
        signatures,
        previewText: truncatePreview(previewText, 120),
        debugText: signatures.length > 0
            ? signatures.map(formatMediaSignatureDisplay).join('\n')
            : getEmptyMediaText()
    };
}

function collectMediaUrls(rawValue, kind, signatureSet) {
    const normalized = normalizeMediaUrl(rawValue);
    if (normalized) {
        signatureSet.add(`${kind}:${normalized}`);
    }
}

function collectSrcsetUrls(srcset, kind, signatureSet) {
    String(srcset || '')
        .split(',')
        .map((entry) => entry.trim().split(/\s+/)[0] || '')
        .filter(Boolean)
        .forEach((entry) => collectMediaUrls(entry, kind, signatureSet));
}

function extractCssUrls(value) {
    const matches = String(value || '').match(/url\((['"]?)(.*?)\1\)/gi) || [];
    return matches
        .map((match) => match.replace(/^url\((['"]?)/i, '').replace(/(['"]?)\)$/i, '').trim())
        .filter(Boolean);
}

/** Absolute URL without query and hash (CDN cache-busters are ignored). */
function normalizeMediaUrl(rawValue) {
    const value = String(rawValue || '').trim();
    if (!value || value.startsWith('data:') || value.startsWith('blob:') || value === 'about:blank') {
        return '';
    }

    try {
        const parsed = new URL(value, window.location.href);
        parsed.hash = '';
        parsed.search = '';
        return parsed.toString();
    } catch {
        return value.split('#')[0].split('?')[0].trim();
    }
}

function formatMediaSignatureDisplay(signature) {
    const [kind, rawValue = ''] = String(signature || '').split(/:(.+)/);
    const label = MEDIA_KIND_LABELS[kind] || 'Media';

    try {
        const parsed = new URL(rawValue);
        return `${label}: ${parsed.pathname || parsed.hostname || rawValue}`;
    } catch {
        return `${label}: ${rawValue}`;
    }
}
