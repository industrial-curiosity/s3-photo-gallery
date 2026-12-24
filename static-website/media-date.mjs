import { validDay } from "./manager-view.mjs";

const labels = {
    capture: "Camera date",
    embedded: "Estimated from file metadata",
    filename: "Estimated from filename",
    modified: "Estimated from file modification time",
    manual: "Entered manually",
};

export function hasDate({ date }) {
    return !!date && !/^0001-01-01T00:00:00(?:\.0+)?Z$/.test(date);
}

export function dateFields({ date, dateSource, offsetUnknown }) {
    return dateSource ? { date, dateSource, offsetUnknown } : { date };
}

export function describeDate(item) {
    if (!hasDate(item)) return "Unknown date";
    const source =
        item.dateSource ??
        (item.dateOrigin === "manual" ? "manual" : undefined);
    const clock = item.date
        .replace("T", " ")
        .replace(/Z$/, item.offsetUnknown ? "" : " UTC");
    return [clock, labels[source], item.offsetUnknown && "Time zone unknown"]
        .filter(Boolean)
        .join(" · ");
}

export function manualDate(value) {
    if (
        !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(
            value,
        ) ||
        !validDay(value.slice(0, 10)) ||
        value.startsWith("0001-01-01T00:00")
    )
        return;
    return {
        date: value + (value.length === 16 ? ":00Z" : "Z"),
        dateSource: "manual",
        offsetUnknown: true,
    };
}
