/**
 * The two oracles of the icon sanitizer's bypass corpus. Each one re-parses
 * sanitized icon markup the way a consumer of a stored icon may parse it and
 * lists every construct that could run script or load an external resource.
 * An empty list is the only passing answer.
 *
 * - {@link activeConstructsInXml} parses as `image/svg+xml`, as the renderer
 *   and every file viewer do.
 * - {@link activeConstructsInHtml} assigns the markup to `innerHTML` of an
 *   inert HTML document, as a host may when it shows an icon in its own page.
 *   The HTML parser treats some markup differently from the XML parser
 *   (comments, processing instructions, HTML tag names inside `<svg>`), and
 *   that difference is where mutation XSS lives.
 *
 * Both oracles follow SVG data URLs into the artwork they carry, because a
 * nested `<image>` is drawn too.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

/** Elements that run script, load documents, or change attributes over time. */
const ACTIVE_ELEMENTS: ReadonlySet<string> = new Set([
    "animate",
    "animatecolor",
    "animatemotion",
    "animatetransform",
    "applet",
    "audio",
    "base",
    "discard",
    "embed",
    "foreignobject",
    "form",
    "frame",
    "frameset",
    "handler",
    "iframe",
    "link",
    "listener",
    "meta",
    "object",
    "script",
    "set",
    "style",
    "video",
]);

/** Attributes whose value the browser follows as a URL. */
const URL_ATTRIBUTES: ReadonlySet<string> = new Set([
    "action",
    "formaction",
    "href",
    "src",
]);

const RASTER_DATA_URL =
    /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const SVG_DATA_URL = /^data:image\/svg\+xml;base64,([A-Za-z0-9+/]+={0,2})$/;
const SCRIPT_SCHEME = /(?:java|vb|live)script:|data:text\/|data:application\//i;
const CSS_URL = /url\(\s*(["']?)([^"')]*)/gi;
const ACTIVE_CSS = /@import|expression\(|-moz-binding|behavior:/i;
const MAX_NESTING = 8;

export function activeConstructsInXml(markup: string, nesting = 0): string[] {
    const document = new DOMParser().parseFromString(markup, "image/svg+xml");
    if (document.getElementsByTagName("parsererror").length > 0) {
        return ["markup that is not well-formed XML"];
    }

    const findings: string[] = [];
    const root = document.documentElement;
    if (root.namespaceURI !== SVG_NS || root.localName !== "svg") {
        findings.push(`root <${root.nodeName}> in ${root.namespaceURI}`);
    }
    inspectNodes(document, findings, nesting);
    return findings;
}

export function activeConstructsInHtml(markup: string, nesting = 0): string[] {
    // An inert document runs no script and loads nothing, so a payload that
    // breaks out of the sanitizer cannot fire while the oracle looks at it.
    const document = window.document.implementation.createHTMLDocument("");
    document.body.innerHTML = markup;

    const findings: string[] = [];
    inspectNodes(document.body, findings, nesting);
    return findings;
}

function inspectNodes(parent: Node, findings: string[], nesting: number): void {
    for (const node of Array.from(parent.childNodes)) {
        switch (node.nodeType) {
            case Node.PROCESSING_INSTRUCTION_NODE:
                findings.push(
                    `processing instruction <?${(node as ProcessingInstruction).target}?>`,
                );
                break;
            case Node.DOCUMENT_TYPE_NODE:
                findings.push(`DOCTYPE ${(node as DocumentType).name}`);
                break;
            case Node.ELEMENT_NODE:
                inspectElement(node as Element, findings, nesting);
                inspectNodes(node, findings, nesting);
                break;
            default:
                break;
        }
    }
}

function inspectElement(
    element: Element,
    findings: string[],
    nesting: number,
): void {
    const name = element.localName.toLowerCase();
    if (element.namespaceURI !== SVG_NS) {
        findings.push(
            `<${element.nodeName}> outside SVG (${element.namespaceURI})`,
        );
    }
    if (ACTIVE_ELEMENTS.has(name)) {
        findings.push(`<${element.nodeName}> element`);
    }

    for (const attribute of Array.from(element.attributes)) {
        const attributeName = attribute.localName.toLowerCase();
        const label = `${attribute.name} on <${element.nodeName}>`;

        if (attributeName.startsWith("on")) {
            findings.push(`event handler ${label}`);
            continue;
        }
        if (URL_ATTRIBUTES.has(attributeName)) {
            const problem = urlProblem(attribute.value, nesting);
            if (problem) {
                findings.push(`${label}: ${problem}`);
            }
            continue;
        }
        for (const value of cssReadings(attributeName, attribute.value)) {
            const problem = cssProblem(value);
            if (problem) {
                findings.push(`${label}: ${problem}`);
                break;
            }
        }
    }
}

function urlProblem(value: string, nesting: number): string | undefined {
    const trimmed = value.trim();
    if (trimmed.startsWith("#") || RASTER_DATA_URL.test(trimmed)) {
        return undefined;
    }
    const svg = SVG_DATA_URL.exec(trimmed);
    if (svg) {
        if (nesting >= MAX_NESTING) {
            return "SVG data URLs nested too deep to inspect";
        }
        const nested = decodeBase64Utf8(svg[1]);
        if (nested === undefined) {
            return "an SVG data URL that does not decode";
        }
        const findings = [
            ...activeConstructsInXml(nested, nesting + 1),
            ...activeConstructsInHtml(nested, nesting + 1),
        ];
        return findings.length > 0
            ? `nested SVG with ${findings.join("; ")}`
            : undefined;
    }
    return `URL ${JSON.stringify(trimmed.slice(0, 60))}`;
}

/**
 * The value as written and, where it is CSS, as the CSS parser reads it:
 * escapes such as `\75 rl(` only become `url(` there.
 */
function cssReadings(name: string, value: string): string[] {
    const probe = window.document.createElementNS(SVG_NS, "g") as SVGElement;
    if (name === "style") {
        probe.setAttribute("style", value);
        return [value, probe.style.cssText];
    }
    probe.style.setProperty(name, value);
    const parsed = probe.style.getPropertyValue(name);
    return parsed ? [value, parsed] : [value];
}

function cssProblem(value: string): string | undefined {
    const compact = withoutSchemeNoise(value);
    if (SCRIPT_SCHEME.test(compact)) {
        return `script URL in ${JSON.stringify(value.slice(0, 60))}`;
    }
    if (ACTIVE_CSS.test(compact)) {
        return `active CSS in ${JSON.stringify(value.slice(0, 60))}`;
    }
    for (const match of value.matchAll(CSS_URL)) {
        if (!match[2].trim().startsWith("#")) {
            return `external url() in ${JSON.stringify(value.slice(0, 60))}`;
        }
    }
    return undefined;
}

/**
 * Browsers ignore ASCII whitespace and control characters inside a URL
 * scheme, so the oracle compares without them.
 */
function withoutSchemeNoise(value: string): string {
    return Array.from(value)
        .filter((character) => {
            const code = character.charCodeAt(0);
            return code > 0x20 && code !== 0x7f;
        })
        .join("");
}

function decodeBase64Utf8(base64: string): string | undefined {
    try {
        const binary = atob(base64);
        return new TextDecoder("utf-8", { fatal: true }).decode(
            Uint8Array.from(binary, (character) => character.charCodeAt(0)),
        );
    } catch {
        return undefined;
    }
}
