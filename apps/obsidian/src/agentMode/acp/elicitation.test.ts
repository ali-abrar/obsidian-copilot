import {
  formToQuestionPrompt,
  structuredFormToQuestionPrompt,
} from "@/agentMode/acp/elicitation";
import type { CreateElicitationRequest } from "@agentclientprotocol/sdk";

const issue = "https://github.com/Brevilabs/obsidian-copilot-private/issues/551";

describe("elicitation", () => {
  describe("formToQuestionPrompt()", () => {
    it(`maps a Codex choice and its note field into one question that answers both fields (${issue})`, () => {
      const request = {
        mode: "form",
        sessionId: "session-1",
        message: "Codex needs your input to continue.",
        requestedSchema: {
          type: "object",
          required: ["approach"],
          properties: {
            approach: {
              type: "string",
              title: "Which approach?",
              description: "Approach",
              _meta: { codex: { isOther: true, isSecret: false } },
              oneOf: [
                { const: "Simple", title: "Simple", description: "Smallest change" },
                { const: "None of the above", title: "None of the above" },
              ],
            },
            approach_note: {
              type: "string",
              title: "Additional answer or note",
              _meta: { codex: { questionId: "approach", role: "user_note", isSecret: false } },
            },
          },
        },
      } as const satisfies CreateElicitationRequest;

      const form = formToQuestionPrompt(request, "rpc-1");
      expect(form?.prompt).toEqual({
        sessionId: "session-1",
        requestId: "rpc-1",
        questions: [
          {
            question: "Which approach?",
            header: "Approach",
            answerKey: "approach",
            options: [{ label: "Simple", description: "Smallest change" }],
            allowOther: true,
          },
        ],
      });
      expect(form?.toContent({ approach: "Simple" })).toEqual({ approach: "Simple" });
      expect(form?.toContent({ approach: "Use a script" })).toEqual({
        approach: "None of the above",
        approach_note: "Use a script",
      });
    });

    it(`maps a Codex question without a note field to one that hides Other (${issue})`, () => {
      const request = {
        mode: "form",
        sessionId: "s",
        message: "Codex needs your input to continue.",
        requestedSchema: {
          type: "object",
          required: ["mcp_install"],
          properties: {
            mcp_install: {
              type: "string",
              title: "Install MCP servers?",
              _meta: { codex: { isOther: false, isSecret: false } },
              oneOf: [
                { const: "Install", title: "Install" },
                { const: "Skip", title: "Skip" },
              ],
            },
          },
        },
      } as const satisfies CreateElicitationRequest;

      const form = formToQuestionPrompt(request, "rpc-2");
      expect(form?.prompt.questions).toEqual([
        {
          question: "Install MCP servers?",
          answerKey: "mcp_install",
          options: [{ label: "Install" }, { label: "Skip" }],
          allowOther: false,
        },
      ]);
      expect(form?.toContent({ mcp_install: "Skip" })).toEqual({ mcp_install: "Skip" });
    });

    it(`declines forms that are not Codex questions (${issue})`, () => {
      const thirdParty = {
        mode: "form",
        sessionId: "s",
        message: "Pick a region",
        requestedSchema: {
          type: "object",
          properties: {
            region: { type: "string", oneOf: [{ const: "us", title: "US" }] },
          },
        },
      } as const satisfies CreateElicitationRequest;
      expect(formToQuestionPrompt(thirdParty, "rpc-3")).toBeNull();
      expect(
        formToQuestionPrompt(
          {
            mode: "url",
            sessionId: "s",
            message: "Login",
            elicitationId: "id",
            url: "https://example.com",
          },
          "rpc-4"
        )
      ).toBeNull();
    });
  });

  describe("structuredFormToQuestionPrompt()", () => {
    it("normalizes an omp approval form with anyOf choice and other fields", () => {
      const request = {
        mode: "form",
        sessionId: "s1",
        message: "Allow write to notes/todo.md?",
        requestedSchema: {
          type: "object",
          required: ["decision"],
          properties: {
            decision: {
              oneOf: [
                { const: "allow", title: "Allow" },
                { const: "deny", title: "Deny" },
              ],
            },
            reason: { type: "string", title: "Reason" },
          },
        },
      } as const satisfies CreateElicitationRequest;

      const form = structuredFormToQuestionPrompt(request, "rpc-1");
      expect(form?.prompt.questions).toEqual([]);
      expect(form?.prompt.form?.message).toBe("Allow write to notes/todo.md?");
      expect(form?.prompt.form?.fields).toEqual([
        {
          kind: "select",
          key: "decision",
          title: "decision",
          required: true,
          options: [
            { value: "allow", label: "Allow" },
            { value: "deny", label: "Deny" },
          ],
        },
        { kind: "text", key: "reason", title: "Reason", required: false },
      ]);
      expect(form?.toContent({ decision: "allow", reason: "trusted" })).toEqual({
        decision: "allow",
        reason: "trusted",
      });
    });

    it("maps array items.anyOf to multiselect and preserves a choice value containing commas", () => {
      const request = {
        mode: "form",
        sessionId: "s",
        message: "Pick",
        requestedSchema: {
          type: "object",
          properties: {
            tags: {
              type: "array",
              title: "Tags",
              items: {
                anyOf: [
                  { const: "a,b", title: "A, B" },
                  { const: "c", title: "C" },
                ],
              },
            },
          },
        },
      } as const satisfies CreateElicitationRequest;

      const form = structuredFormToQuestionPrompt(request, "rpc-2");
      const tags = form?.prompt.form?.fields[0];
      expect(tags?.kind).toBe("multiselect");
      if (tags?.kind !== "multiselect") return;
      expect(tags.options.map((o) => o.value)).toEqual(["a,b", "c"]);
      expect(form?.toContent({ tags: ["a,b", "c"] })).toEqual({ tags: ["a,b", "c"] });
    });

    it("keeps typed zero/false and companion __other fields as ordinary fields", () => {
      const request = {
        mode: "form",
        sessionId: "s",
        message: "Numbers",
        requestedSchema: {
          type: "object",
          properties: {
            count: { type: "integer", title: "Count" },
            flag: { type: "boolean", title: "Flag", default: true },
            pick: {
              type: "string",
              title: "Pick",
              enum: ["x", "y"],
            },
            pick__other: { type: "string", title: "Other" },
          },
        },
      } as const satisfies CreateElicitationRequest;

      const form = structuredFormToQuestionPrompt(request, "rpc-3");
      expect(form?.prompt.form?.fields.map((f) => f.key)).toEqual([
        "count",
        "flag",
        "pick",
        "pick__other",
      ]);
      expect(form?.toContent({ count: 0, flag: false, pick: "", pick__other: "custom" })).toEqual({
        count: 0,
        flag: false,
        pick: "",
        pick__other: "custom",
      });
      // Absent optional values are filtered, not coerced.
      // https://github.com/Brevilabs/obsidian-copilot-private/issues/551
      expect(form?.toContent({ flag: false })).toEqual({ flag: false });
    });

    it("declines unsupported nested schemas and required anyOf choices", () => {
      const nested = {
        mode: "form",
        sessionId: "s",
        message: "m",
        requestedSchema: {
          type: "object",
          properties: {
            obj: { type: "object", title: "Obj", properties: { inner: { type: "string" } } },
          },
        },
      } as const satisfies CreateElicitationRequest;
      expect(structuredFormToQuestionPrompt(nested, "rpc-5")).toBeNull();

      const badDefaultChoice = {
        mode: "form",
        sessionId: "s",
        message: "m",
        requestedSchema: {
          type: "object",
          properties: {
            decision: {
              oneOf: [{ const: "a", title: "A" }],
              default: 42,
            },
          },
        },
      } as const satisfies CreateElicitationRequest;
      expect(structuredFormToQuestionPrompt(badDefaultChoice, "rpc-6")).toBeNull();

      const urlMode = {
        mode: "url",
        sessionId: "s",
        message: "Login",
        elicitationId: "id",
        url: "https://example.com",
      } as const satisfies CreateElicitationRequest;
      expect(structuredFormToQuestionPrompt(urlMode, "rpc-7")).toBeNull();
    });
  });
});
