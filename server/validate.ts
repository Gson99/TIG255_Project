export type JsonSchema = {
  type?: "object" | "array" | "string" | "number" | "integer" | "boolean";
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
  enum?: unknown[];
  description?: string;
};

/** Enkel validering av det schemat vi själva använder. Returnerar felmeddelanden (tom lista = giltigt). */
export function validate(schema: JsonSchema, value: unknown, path = "$"): string[] {
  const errors: string[] = [];
  if (schema.enum && !schema.enum.includes(value)) {
    return [`${path}: värdet är inte ett av de tillåtna`];
  }
  switch (schema.type) {
    case "string":
      if (typeof value !== "string") errors.push(`${path}: ska vara text`);
      break;
    case "boolean":
      if (typeof value !== "boolean") errors.push(`${path}: ska vara boolean`);
      break;
    case "number":
      if (typeof value !== "number") errors.push(`${path}: ska vara tal`);
      break;
    case "integer":
      if (!Number.isInteger(value)) errors.push(`${path}: ska vara heltal`);
      break;
    case "array":
      if (!Array.isArray(value)) {
        errors.push(`${path}: ska vara lista`);
      } else if (schema.items) {
        const items = schema.items;
        value.forEach((v, i) => errors.push(...validate(items, v, `${path}[${i}]`)));
      }
      break;
    case "object": {
      if (typeof value !== "object" || value === null || Array.isArray(value)) {
        errors.push(`${path}: ska vara objekt`);
        break;
      }
      const obj = value as Record<string, unknown>;
      const props = schema.properties ?? {};
      for (const key of schema.required ?? []) {
        if (!(key in obj)) errors.push(`${path}.${key}: saknas`);
      }
      for (const [key, v] of Object.entries(obj)) {
        if (key in props) errors.push(...validate(props[key], v, `${path}.${key}`));
        else if (schema.additionalProperties === false) errors.push(`${path}.${key}: okänt fält`);
      }
      break;
    }
  }
  return errors;
}
