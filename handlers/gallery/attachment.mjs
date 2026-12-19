const maxBytes = 200;

function truncate(text, budget) {
    let result = "";
    for (const character of text) {
        budget -= Buffer.byteLength(character);
        if (budget < 0) break;
        result += character;
    }
    return result.replace(/[. ]+$/, "");
}

export function attachment({ id, date, title, name }) {
    const prefix =
        date && !/^0001-01-01T00:00:00(?:\.0+)?Z$/.test(date)
            ? date.slice(0, 10).replaceAll("-", "") + " "
            : "";
    const source = name.trim().toWellFormed();
    const suffix = /.(\.[a-z0-9]+)$/i.exec(source)?.[1] ?? "";
    const extension =
        suffix.length + prefix.length + id.length <= maxBytes ? suffix : "";
    let stem = title?.trim() || source;
    while (extension && stem.toLowerCase().endsWith(extension.toLowerCase()))
        stem = stem.slice(0, -extension.length);
    stem = stem.replace(/[\p{Cc}\p{Bidi_Control}<>:"/\\|?*]/gu, "_");
    if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(\.|$)/i.test(stem))
        stem = "_" + stem;
    const filename =
        prefix +
        (truncate(stem, maxBytes - prefix.length - extension.length) || id) +
        extension;
    const fallback = filename.replace(/[^ -~]|%/gu, "_");
    const encoded = encodeURIComponent(filename).replace(
        /['()*]/g,
        (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
    );
    return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
