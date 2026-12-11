// Checks tool arguments against each tool's inputSchema before its handler
// runs, so that a missing or mistyped argument is reported by its own name
// instead of as a GraphQL variable error.

import {
  CallToolResult,
  fromJsonSchema,
  JsonSchemaType,
  Tool
} from '@modelcontextprotocol/server';

type InputSchema = Tool['inputSchema'];
type PropertySchema = Record<string, unknown>;

/**
 * The schema used for validation: `inputSchema` with every optional argument
 * also accepting null. Runbook accepts null for optional GraphQL arguments,
 * where it removes the value or means the same as leaving it out, so null is
 * passed through to Runbook as before instead of being rejected here.
 */
export function nullableOptionalArguments(
  schema: InputSchema
): Record<string, unknown> {
  const required = new Set(schema.required ?? []);
  const properties: Record<string, PropertySchema> = {};
  for (const [name, property] of Object.entries(schema.properties ?? {})) {
    properties[name] = required.has(name)
      ? (property as PropertySchema)
      : withNull(property as PropertySchema);
  }
  return { ...schema, properties };
}

function withNull(property: PropertySchema): PropertySchema {
  if (Array.isArray(property.anyOf)) {
    const anyOf = property.anyOf as PropertySchema[];
    return anyOf.some((branch) => branch.type === 'null')
      ? property
      : { ...property, anyOf: [...anyOf, { type: 'null' }] };
  }
  const result = { ...property };
  const type = property.type;
  if (typeof type === 'string' && type !== 'null') {
    result.type = [type, 'null'];
  } else if (Array.isArray(type) && !type.includes('null')) {
    result.type = [...type, 'null'];
  }
  if (Array.isArray(property.enum) && !property.enum.includes(null)) {
    result.enum = [...property.enum, null];
  }
  return result;
}

export type ArgumentValidator = (
  args: unknown
) => Promise<CallToolResult | undefined>;

/**
 * Compile a validator for a tool. It resolves to an error result when the
 * arguments do not match the schema, and to undefined when they do.
 */
export function argumentValidator(
  toolName: string,
  schema: InputSchema
): ArgumentValidator {
  const standard = fromJsonSchema(
    nullableOptionalArguments(schema) as JsonSchemaType
  )['~standard'];
  return async (args) => {
    const result = await standard.validate(args ?? {});
    if (!result.issues) return undefined;
    const messages = result.issues.map((issue) =>
      withAllowedValues(issue.message, schema)
    );
    return {
      content: [
        {
          type: 'text',
          text: `Error: Invalid arguments for ${toolName}: ${messages.join('; ')}`
        }
      ],
      isError: true
    };
  };
}

/** Ajv does not say which values an enum allows: name them. */
function withAllowedValues(message: string, schema: InputSchema): string {
  const match = message.match(
    /^data\/([^/\s]+) must be equal to one of the allowed values$/
  );
  if (!match) return message;
  const property = schema.properties?.[match[1]] as PropertySchema | undefined;
  if (!Array.isArray(property?.enum)) return message;
  return `${message}: ${property.enum.join(', ')}`;
}
