import { Button } from "@/components/ui/button";
import type {
  AgentQuestionAnswers,
  AgentQuestionForm,
  AgentQuestionFormField,
  AgentQuestionResult,
  AskUserQuestionPrompt,
} from "@/agentMode/session/types";
import { ListChecks } from "lucide-react";
import React from "react";

interface AgentFormCardProps {
  request: AskUserQuestionPrompt;
  onResolve: (requestId: string, result: AgentQuestionResult) => void;
}

type FieldValues = Record<string, string | number | boolean | string[]>;
type FieldErrors = Record<string, string>;

function isBlank(field: AgentQuestionFormField, value: string | number | boolean | string[] | undefined): boolean {
  // An untouched checkbox submits false, not missing.
  // https://github.com/Brevilabs/obsidian-copilot-private/issues/551
  if (field.kind === "boolean") return false;
  if (value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function validateField(field: AgentQuestionFormField, value: string | number | boolean | string[] | undefined): string | null {
  const missing = isBlank(field, value);
  if (field.required && missing) return "This field is required.";
  if (missing) return null;

  if (field.kind === "text") {
    const text = String(value);
    if (field.minLength !== undefined && text.length < field.minLength) {
      return `Must be at least ${field.minLength} characters.`;
    }
    if (field.maxLength !== undefined && text.length > field.maxLength) {
      return `Must be at most ${field.maxLength} characters.`;
    }
    if (field.pattern !== undefined && !new RegExp(field.pattern).test(text)) {
      return "Does not match the expected format.";
    }
    if (field.format === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
      return "Must be a valid email address.";
    }
    if (field.format === "uri") {
      try {
        new URL(text);
      } catch {
        return "Must be a valid URL.";
      }
    }
    if (field.format === "date" && Number.isNaN(Date.parse(text))) {
      return "Must be a valid date.";
    }
    if (field.format === "date-time" && Number.isNaN(Date.parse(text))) {
      return "Must be a valid date and time.";
    }
    return null;
  }

  if (field.kind === "number") {
    const num = typeof value === "number" ? value : Number(String(value).trim());
    if (Number.isNaN(num)) return "Must be a number.";
    if (field.integer && !Number.isInteger(num)) return "Must be a whole number.";
    if (field.minimum !== undefined && num < field.minimum) {
      return `Must be at least ${field.minimum}.`;
    }
    if (field.maximum !== undefined && num > field.maximum) {
      return `Must be at most ${field.maximum}.`;
    }
    return null;
  }

  if (field.kind === "select") {
    return field.options.some((option) => option.value === value)
      ? null
      : "Choose one of the listed options.";
  }

  if (field.kind === "multiselect") {
    if (!Array.isArray(value)) return "Choose from the listed options.";
    if (field.minItems !== undefined && value.length < field.minItems) {
      return `Select at least ${field.minItems}.`;
    }
    if (field.maxItems !== undefined && value.length > field.maxItems) {
      return `Select at most ${field.maxItems}.`;
    }
    return value.every((entry) => field.options.some((option) => option.value === entry))
      ? null
      : "Choose from the listed options.";
  }

  return null;
}

function initialValues(form: AgentQuestionForm): FieldValues {
  const values: FieldValues = {};
  for (const field of form.fields) {
    if (field.defaultValue !== undefined) values[field.key] = field.defaultValue;
  }
  return values;
}

export const AgentFormCard: React.FC<AgentFormCardProps> = ({ request, onResolve }) => {
  const form = request.form as AgentQuestionForm;
  const [values, setValues] = React.useState<FieldValues>(() => initialValues(form));
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [resolved, setResolved] = React.useState(false);

  const submit = (): void => {
    if (resolved) return;
    const nextErrors: FieldErrors = {};
    for (const field of form.fields) {
      const error = validateField(field, values[field.key]);
      if (error) nextErrors[field.key] = error;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    // Blank optional fields are omitted; `false`, `0`, and empty-but-valid
    // strings/arrays are preserved as typed values.
    // https://github.com/Brevilabs/obsidian-copilot-private/issues/551
    const answers: AgentQuestionAnswers = {};
    for (const field of form.fields) {
      const value = values[field.key];
      if (field.kind === "boolean") {
        answers[field.key] = value === true;
      } else if (value === undefined) {
        continue;
      } else if (field.kind === "number") {
        const num = typeof value === "number" ? value : Number(String(value).trim());
        if (String(value).trim() === "" || Number.isNaN(num)) continue;
        answers[field.key] = num;
      } else {
        answers[field.key] = value;
      }
    }
    setResolved(true);
    onResolve(request.requestId, answers);
  };

  const cancel = (): void => {
    if (resolved) return;
    setResolved(true);
    onResolve(request.requestId, null);
  };

  return (
    <div className="tw-w-full tw-rounded-md tw-border tw-border-solid tw-border-border tw-bg-secondary">
      <div className="copilot-divider-b tw-flex tw-items-center tw-gap-2 tw-px-3 tw-py-2">
        <ListChecks className="tw-size-4 tw-shrink-0 tw-text-accent" />
        <div className="tw-truncate tw-text-sm tw-font-medium">Form from agent</div>
      </div>

      <div className="tw-flex tw-flex-col tw-gap-3 tw-px-3 tw-py-2">
        {form.message ? (
          <div className="tw-whitespace-pre-wrap tw-text-sm">{form.message}</div>
        ) : null}

        {form.fields.map((field) => (
          <FormField
            key={field.key}
            field={field}
            name={`agentform-${request.requestId}-${field.key}`}
            value={values[field.key]}
            error={errors[field.key]}
            disabled={resolved}
            onChange={(next) => {
              setValues((prev) => {
                const merged: FieldValues = { ...prev };
                if (next === undefined) delete merged[field.key];
                else merged[field.key] = next;
                return merged;
              });
              setErrors((prev) => {
                if (!prev[field.key]) return prev;
                const nextErrors: FieldErrors = { ...prev };
                delete nextErrors[field.key];
                return nextErrors;
              });
            }}
          />
        ))}
      </div>

      <div className="copilot-divider-t tw-flex tw-flex-wrap tw-items-center tw-justify-end tw-gap-2 tw-px-3 tw-py-2">
        <Button variant="secondary" size="sm" disabled={resolved} onClick={cancel}>
          Cancel
        </Button>
        <Button variant="default" size="sm" disabled={resolved} onClick={submit}>
          Submit
        </Button>
      </div>
    </div>
  );
};

interface FormFieldProps {
  field: AgentQuestionFormField;
  name: string;
  value: string | number | boolean | string[] | undefined;
  error?: string;
  disabled: boolean;
  onChange: (value: string | number | boolean | string[] | undefined) => void;
}

const FormField: React.FC<FormFieldProps> = ({ field, name, value, error, disabled, onChange }) => {
  const inputClass =
    "tw-min-h-9 tw-w-full tw-rounded tw-border tw-border-solid tw-border-border tw-bg-primary tw-px-2 tw-py-1 tw-text-sm tw-text-normal tw-outline-none focus:tw-border-border-focus";

  const control = (() => {
    if (field.kind === "text") {
      const text = typeof value === "string" ? value : "";
      if ((field.maxLength ?? 0) > 120 || field.format === "date" || field.format === "date-time") {
        return (
          <input
            type={field.format === "date" ? "date" : field.format === "date-time" ? "datetime-local" : "text"}
            aria-label={field.title}
            name={name}
            className={inputClass}
            value={text}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
          />
        );
      }
      return (
        <textarea
          aria-label={field.title}
          name={name}
          className={`${inputClass} tw-min-h-16 tw-resize-y`}
          value={text}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          rows={2}
        />
      );
    }

    if (field.kind === "number") {
      return (
        <input
          type="number"
          aria-label={field.title}
          name={name}
          className={inputClass}
          value={typeof value === "number" ? String(value) : typeof value === "string" ? value : ""}
          step={field.integer ? 1 : "any"}
          min={field.minimum}
          max={field.maximum}
          disabled={disabled}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw.trim() === "") {
              onChange(undefined);
              return;
            }
            const num = Number(raw);
            onChange(Number.isNaN(num) ? raw : num);
          }}
        />
      );
    }

    if (field.kind === "boolean") {
      return (
        <label className="tw-flex tw-cursor-pointer tw-items-center tw-gap-2">
          <input
            type="checkbox"
            name={name}
            aria-label={field.title}
            checked={value === true}
            disabled={disabled}
            onChange={(e) => onChange(e.target.checked)}
          />
          <span className="tw-text-sm">{field.title}</span>
        </label>
      );
    }

    if (field.kind === "select") {
      return (
        <select
          aria-label={field.title}
          name={name}
          className={inputClass}
          value={typeof value === "string" ? value : ""}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        >
          {!field.required && !field.defaultValue ? <option value="">(none)</option> : null}
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
    }

    const selected = new Set(Array.isArray(value) ? value : []);
    return (
      <div className="tw-flex tw-flex-col tw-gap-1" role="group" aria-label={field.title}>
        {field.options.map((option) => (
          <label
            key={option.value}
            className="tw-flex tw-cursor-pointer tw-items-start tw-gap-2 tw-rounded tw-px-2 tw-py-1 hover:tw-bg-modifier-hover"
          >
            <input
              type="checkbox"
              name={`${name}[]`}
              checked={selected.has(option.value)}
              disabled={disabled}
              onChange={(e) => {
                const next = new Set(selected);
                if (e.target.checked) next.add(option.value);
                else next.delete(option.value);
                onChange(Array.from(next));
              }}
            />
            <div className="tw-min-w-0">
              <div className="tw-text-sm tw-leading-5">{option.label}</div>
              {option.description ? (
                <div className="tw-text-xs tw-text-muted">{option.description}</div>
              ) : null}
            </div>
          </label>
        ))}
      </div>
    );
  })();

  return (
    <div className="tw-flex tw-flex-col tw-gap-1">
      {field.kind !== "boolean" ? (
        <label className="tw-text-sm tw-font-medium" htmlFor={name}>
          {field.title}
          {field.required ? <span className="tw-text-error"> *</span> : null}
        </label>
      ) : null}
      {field.description && field.kind !== "boolean" ? (
        <div className="tw-whitespace-pre-wrap tw-text-xs tw-text-muted">{field.description}</div>
      ) : null}
      {control}
      {error ? (
        <div role="alert" className="tw-text-xs tw-text-error">
          {error}
        </div>
      ) : null}
    </div>
  );
};
