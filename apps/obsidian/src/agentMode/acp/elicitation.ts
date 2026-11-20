import type {
  CreateElicitationRequest,
  ElicitationContentValue,
  ElicitationPropertySchema,
  ElicitationSchema,
  EnumOption,
  StringPropertySchema,
} from "@agentclientprotocol/sdk";
import type {
  AgentQuestion,
  AgentQuestionAnswers,
  AgentQuestionFormField,
  AgentQuestionFormOption,
  AskUserQuestionPrompt,
  SessionId,
} from "@/agentMode/session/types";
import { logWarn } from "@/logger";

type ElicitationContent = Record<string, ElicitationContentValue>;

const CODEX_OTHER_OPTION = "None of the above";

export interface ElicitationQuestionForm {
  prompt: AskUserQuestionPrompt;
  toContent: (answers: AgentQuestionAnswers) => ElicitationContent;
}

function codexMeta(field: ElicitationPropertySchema): Record<string, unknown> | undefined {
  const codex = (field._meta as { codex?: unknown } | null | undefined)?.codex;
  return typeof codex === "object" && codex !== null
    ? (codex as Record<string, unknown>)
    : undefined;
}

export function formToQuestionPrompt(
  request: CreateElicitationRequest,
  requestId: string
): ElicitationQuestionForm | null {
  if (request.mode !== "form" || !("sessionId" in request) || !("requestedSchema" in request))
    return null;
  const properties = Object.entries(
    (request.requestedSchema as ElicitationSchema).properties ?? {}
  );
  const noteIds = new Map<string, string>();
  for (const [id, field] of properties) {
    const meta = codexMeta(field);
    if (meta?.role === "user_note" && typeof meta.questionId === "string") {
      noteIds.set(meta.questionId, id);
    }
  }

  const questions: AgentQuestion[] = [];
  const choicesByKey = new Map<string, EnumOption[]>();
  for (const [id, field] of properties) {
    const meta = codexMeta(field);
    if (meta?.role === "user_note") continue;
    if (!meta || field.type !== "string") return null;
    const { title, description, oneOf: choices } = field as StringPropertySchema;
    if (!choices?.length) return null;
    const allowOther = noteIds.has(id);
    choicesByKey.set(id, choices);
    questions.push({
      question: title || id,
      ...(description ? { header: description } : {}),
      answerKey: id,
      options: choices
        .filter((choice) => !allowOther || choice.const !== CODEX_OTHER_OPTION)
        .map((choice) => ({
          label: choice.title,
          ...(choice.description ? { description: choice.description } : {}),
        })),
      allowOther,
    });
  }
  if (questions.length === 0) return null;

  return {
    prompt: { sessionId: request.sessionId as SessionId, requestId, questions },
    toContent: (answers) => {
      const content: ElicitationContent = {};
      for (const [id, choices] of choicesByKey) {
        const answer = answers[id];
        if (answer === undefined) continue;
        const choice = choices.find((option) => option.title === answer);
        const noteId = noteIds.get(id);
        if (choice) {
          content[id] = choice.const;
        } else if (noteId) {
          content[id] = CODEX_OTHER_OPTION;
          content[noteId] = answer;
        }
      }
      return content;
    },
  };
}

function optionLabel(
  constValue: unknown,
  schema: Record<string, unknown>
): string | undefined {
  if (typeof constValue !== "string") return undefined;
  const title = schema.title;
  return typeof title === "string" && title ? title : constValue;
}

function choiceOptions(
  variants: unknown
): AgentQuestionFormOption[] | null {
  if (!Array.isArray(variants)) return null;
  const options: AgentQuestionFormOption[] = [];
  for (const variant of variants) {
    if (!variant || typeof variant !== "object" || Array.isArray(variant)) return null;
    const schema = variant as Record<string, unknown>;
    const value = schema.const;
    if (typeof value !== "string") return null;
    const label = optionLabel(value, schema);
    if (label === undefined) return null;
    const { description } = schema;
    options.push(
      typeof description === "string" && description
        ? { value, label, description }
        : { value, label }
    );
  }
  return options;
}

function enumOptions(
  values: unknown
): AgentQuestionFormOption[] | null {
  if (!Array.isArray(values)) return null;
  const options: AgentQuestionFormOption[] = [];
  for (const value of values) {
    if (typeof value !== "string") return null;
    options.push({ value, label: value });
  }
  return options;
}

function normalizeTextField(
  key: string,
  schema: Record<string, unknown>
): AgentQuestionFormField | null {
  const title = typeof schema.title === "string" && schema.title ? schema.title : key;
  const field: AgentQuestionFormField & { kind: "text" } = {
    kind: "text",
    key,
    title,
    required: false,
  };
  if (typeof schema.description === "string" && schema.description) {
    field.description = schema.description;
  }
  const type = schema.type;
  if (type !== "string") return null;
  if (typeof schema.default === "string") field.defaultValue = schema.default;
  if (typeof schema.minLength === "number") field.minLength = schema.minLength;
  if (typeof schema.maxLength === "number") field.maxLength = schema.maxLength;
  if (typeof schema.pattern === "string") field.pattern = schema.pattern;
  const format = schema.format;
  if (format === "email" || format === "uri" || format === "date" || format === "date-time") {
    field.format = format;
  } else if (format !== undefined) {
    return null;
  }
  return field;
}

function normalizeNumberField(
  key: string,
  schema: Record<string, unknown>
): AgentQuestionFormField | null {
  const title = typeof schema.title === "string" && schema.title ? schema.title : key;
  const integer = schema.type === "integer";
  if (schema.type !== "number" && !integer) return null;
  const field: AgentQuestionFormField & { kind: "number" } = {
    kind: "number",
    key,
    title,
    required: false,
    integer,
  };
  if (typeof schema.description === "string" && schema.description) {
    field.description = schema.description;
  }
  if (typeof schema.default === "number") field.defaultValue = schema.default;
  if (typeof schema.minimum === "number") field.minimum = schema.minimum;
  if (typeof schema.maximum === "number") field.maximum = schema.maximum;
  return field;
}

function normalizeBooleanField(
  key: string,
  schema: Record<string, unknown>
): AgentQuestionFormField | null {
  if (schema.type !== "boolean") return null;
  const title = typeof schema.title === "string" && schema.title ? schema.title : key;
  const field: AgentQuestionFormField & { kind: "boolean" } = {
    kind: "boolean",
    key,
    title,
    required: false,
  };
  if (typeof schema.description === "string" && schema.description) {
    field.description = schema.description;
  }
  if (typeof schema.default === "boolean") field.defaultValue = schema.default;
  return field;
}

// omp encodes choice fields as `anyOf: [{const, title, ...}]` and multi-select
// as `items: {anyOf: [...]}`; both use anyOf, not oneOf.
// https://github.com/Brevilabs/obsidian-copilot-private/issues/551
function normalizeChoicesField(
  key: string,
  schema: Record<string, unknown>,
  required: boolean
): AgentQuestionFormField | null {
  const title = typeof schema.title === "string" && schema.title ? schema.title : key;
  const description =
    typeof schema.description === "string" && schema.description
      ? schema.description
      : undefined;
  const fail = (): null => {
    logWarn(`[AgentMode] declining unsupported form field: ${key}`);
    return null;
  };

  if (schema.oneOf !== undefined || schema.anyOf !== undefined) {
    const options = choiceOptions(schema.oneOf ?? schema.anyOf);
    if (!options || options.length === 0) return fail();
    const defaultValue = typeof schema.default === "string" ? schema.default : undefined;
    if (schema.default !== undefined && defaultValue === undefined) return fail();
    return {
      kind: "select",
      key,
      title,
      required,
      options,
      ...(description ? { description } : {}),
      ...(defaultValue !== undefined ? { defaultValue } : {}),
    };
  }

  if (schema.type === "string") {
    if (schema.enum !== undefined) {
      const options = enumOptions(schema.enum);
      if (!options || options.length === 0) return fail();
      const defaultValue = typeof schema.default === "string" ? schema.default : undefined;
      if (schema.default !== undefined && defaultValue === undefined) return fail();
      return {
        kind: "select",
        key,
        title,
        required,
        options,
        ...(description ? { description } : {}),
        ...(defaultValue !== undefined ? { defaultValue } : {}),
      };
    }
    return normalizeTextField(key, schema);
  }

  if (schema.type === "array") {
    const items = schema.items;
    if (!items || typeof items !== "object" || Array.isArray(items)) return fail();
    const itemSchema = items as Record<string, unknown>;
    const options = itemSchema.anyOf
      ? choiceOptions(itemSchema.anyOf)
      : itemSchema.enum
        ? enumOptions(itemSchema.enum)
        : null;
    if (!options || options.length === 0) return fail();
    const rawDefault = schema.default;
    if (
      rawDefault !== undefined &&
      (!Array.isArray(rawDefault) ||
        rawDefault.some((value) => typeof value !== "string") ||
        rawDefault.some((value: string) => !options.some((option) => option.value === value)))
    ) {
      return fail();
    }
    const minItems = typeof schema.minItems === "number" ? schema.minItems : undefined;
    const maxItems = typeof schema.maxItems === "number" ? schema.maxItems : undefined;
    return {
      kind: "multiselect",
      key,
      title,
      required,
      options,
      ...(description ? { description } : {}),
      ...(Array.isArray(rawDefault) ? { defaultValue: rawDefault as string[] } : {}),
      ...(minItems !== undefined ? { minItems } : {}),
      ...(maxItems !== undefined ? { maxItems } : {}),
    };
  }

  return fail();
}

// Normalizes omp's flat object form schemas. Anything the renderer cannot
// faithfully collect declines the whole request; there is no partial form.
// https://github.com/Brevilabs/obsidian-copilot-private/issues/551
export function structuredFormToQuestionPrompt(
  request: CreateElicitationRequest,
  requestId: string
): ElicitationQuestionForm | null {
  if (request.mode !== "form" || !("sessionId" in request) || !("requestedSchema" in request))
    return null;
  const schema = request.requestedSchema as ElicitationSchema;
  if (schema.type !== "object") return null;
  const properties = schema.properties;
  if (!properties || typeof properties !== "object" || Array.isArray(properties)) return null;
  const required = new Set(
    Array.isArray(schema.required) ? schema.required.filter((v): v is string => typeof v === "string") : []
  );

  const fields: AgentQuestionFormField[] = [];
  for (const [key, rawField] of Object.entries(properties)) {
    if (!rawField || typeof rawField !== "object" || Array.isArray(rawField)) return null;
    const fieldSchema = rawField as Record<string, unknown>;
    const isRequired = required.has(key);
    let field: AgentQuestionFormField | null;
    if (
      fieldSchema.oneOf !== undefined ||
      fieldSchema.anyOf !== undefined ||
      fieldSchema.type === "array"
    ) {
      field = normalizeChoicesField(key, fieldSchema, isRequired);
    } else if (fieldSchema.type === "boolean") {
      field = normalizeBooleanField(key, fieldSchema);
    } else if (fieldSchema.type === "number" || fieldSchema.type === "integer") {
      field = normalizeNumberField(key, fieldSchema);
    } else if (fieldSchema.type === "string") {
      field = normalizeTextField(key, fieldSchema);
    } else {
      return null;
    }
    if (!field) return null;
    fields.push(field);
  }
  if (fields.length === 0) return null;

  const rawMessage: unknown = "message" in request ? request.message : undefined;
  const message = typeof rawMessage === "string" ? rawMessage : "";

  return {
    prompt: {
      sessionId: request.sessionId as SessionId,
      requestId,
      questions: [],
      form: { message, fields },
    },
    toContent: (answers) =>
      Object.fromEntries(
        Object.entries(answers).filter(([, value]) => value !== undefined) as [
          string,
          ElicitationContentValue,
        ][]
      ),
  };
}
