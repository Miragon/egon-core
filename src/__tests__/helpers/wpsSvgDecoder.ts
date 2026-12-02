import type { DomainStoryDocument } from "../../story/domain/DomainStoryDocument";

/**
 * Mirrors how WPS egon.io reads a story from an `.egn.svg`: it decodes the
 * whole file as raw text, not as XML, then takes the text between the first
 * `<DST>` and the first `</DST>` and strips legacy comment markers. Anything in
 * the markup that decodes to a delimiter therefore breaks the import there.
 */
export function decodeStoryLikeWps(svg: string): DomainStoryDocument {
    const decoded = svg
        .replaceAll("––", "--")
        .replaceAll("&#34;", '"')
        .replaceAll("&#39;", "'")
        .replaceAll("&#43;", "+")
        .replaceAll("&#61;", "=")
        .replaceAll("%3C", "<")
        .replaceAll("%3E", ">");
    let json = decoded
        .substring(0, decoded.indexOf("</DST>"))
        .substring(decoded.indexOf("<DST>"))
        .replace("<DST>", "")
        .replace("</DST>", "");
    while (json.includes("<!--") || json.includes("-->")) {
        json = json.replace("<!--", "").replace("-->", "");
    }
    return JSON.parse(json);
}
