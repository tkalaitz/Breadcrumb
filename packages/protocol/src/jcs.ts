/**
 * JSON Canonicalization Scheme (RFC 8785).
 * Object keys are sorted by UTF-16 code units; numbers and strings use ECMAScript JSON serialization,
 * which is what RFC 8785 specifies. Keys whose value is `undefined` are omitted, matching JSON.stringify,
 * so a value canonicalizes identically before and after a JSON round trip.
 */
export function canonicalize(value: unknown): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      if (!Number.isFinite(value)) throw new TypeError("Cannot canonicalize a non-finite number");
      return JSON.stringify(value);
    case "string":
      return JSON.stringify(value);
    case "object": {
      if (Array.isArray(value)) {
        return `[${value
          .map((item) => {
            if (item === undefined) throw new TypeError("Cannot canonicalize undefined inside an array");
            return canonicalize(item);
          })
          .join(",")}]`;
      }
      const obj = value as Record<string, unknown>;
      const keys = Object.keys(obj)
        .filter((k) => obj[k] !== undefined)
        .sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(obj[k])}`).join(",")}}`;
    }
    default:
      throw new TypeError(`Cannot canonicalize a value of type ${typeof value}`);
  }
}
