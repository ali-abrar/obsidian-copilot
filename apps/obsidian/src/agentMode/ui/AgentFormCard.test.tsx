import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import type {
  AgentQuestionFormField,
  AgentQuestionResult,
  AskUserQuestionPrompt,
} from "@/agentMode/session/types";
import { AgentFormCard } from "./AgentFormCard";

jest.mock("@/logger", () => ({
  logInfo: jest.fn(),
  logWarn: jest.fn(),
  logError: jest.fn(),
}));

function formRequest(
  fields: AgentQuestionFormField[],
  message = "Approval requested"
): AskUserQuestionPrompt {
  return {
    sessionId: "s1",
    requestId: "req-1",
    questions: [],
    form: { message, fields },
  };
}

describe("AgentFormCard", () => {
  it("shows the approval message and resolves a select choice", () => {
    const onResolve = jest.fn<void, [string, AgentQuestionResult]>();
    render(
      <AgentFormCard
        request={formRequest([
          {
            kind: "select",
            key: "decision",
            title: "Allow write?",
            required: true,
            options: [
              { value: "allow", label: "Allow" },
              { value: "deny", label: "Deny" },
            ],
          },
        ])}
        onResolve={onResolve}
      />
    );

    expect(screen.getByText("Approval requested")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Allow write?"), {
      target: { value: "deny" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(onResolve).toHaveBeenCalledWith("req-1", { decision: "deny" });
  });

  it("blocks submit on a missing required field and keeps the error in the card", () => {
    const onResolve = jest.fn<void, [string, AgentQuestionResult]>();
    render(
      <AgentFormCard
        request={formRequest([
          { kind: "text", key: "name", title: "Name", required: true, minLength: 3 },
        ])}
        onResolve={onResolve}
      />
    );

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "ab" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(onResolve).not.toHaveBeenCalled();
    expect(screen.getByText("Must be at least 3 characters.")).toBeTruthy();
  });

  it("validates numeric bounds and integrality with typed numbers", () => {
    const onResolve = jest.fn<void, [string, AgentQuestionResult]>();
    render(
      <AgentFormCard
        request={formRequest([
          {
            kind: "number",
            key: "count",
            title: "Count",
            required: true,
            integer: true,
            minimum: 1,
            maximum: 10,
          },
        ])}
        onResolve={onResolve}
      />
    );

    const input = screen.getByLabelText("Count");
    fireEvent.change(input, { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(screen.getByText("Must be at most 10.")).toBeTruthy();
    expect(onResolve).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "0.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(screen.getByText("Must be a whole number.")).toBeTruthy();
    expect(onResolve).not.toHaveBeenCalled();
  });

  it("submits typed zero as a value, not a missing answer", () => {
    const onResolve = jest.fn<void, [string, AgentQuestionResult]>();
    render(
      <AgentFormCard
        request={formRequest([
          {
            kind: "number",
            key: "count",
            title: "Count",
            required: true,
            integer: true,
            minimum: 0,
            maximum: 10,
          },
        ])}
        onResolve={onResolve}
      />
    );

    fireEvent.change(screen.getByLabelText("Count"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(onResolve).toHaveBeenCalledWith("req-1", { count: 0 });
  });

  it("submits a false required boolean and omits blank optional fields", () => {
    const onResolve = jest.fn<void, [string, AgentQuestionResult]>();
    render(
      <AgentFormCard
        request={formRequest([
          { kind: "boolean", key: "confirm", title: "Confirm", required: true },
          { kind: "text", key: "note", title: "Note", required: false },
        ])}
        onResolve={onResolve}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(onResolve).toHaveBeenCalledWith("req-1", { confirm: false });
  });

  it("handles multiselect with a default, typed arrays, and comma-bearing values", () => {
    const onResolve = jest.fn<void, [string, AgentQuestionResult]>();
    render(
      <AgentFormCard
        request={formRequest([
          {
            kind: "multiselect",
            key: "tags",
            title: "Tags",
            required: true,
            defaultValue: ["c"],
            options: [
              { value: "a,b", label: "A, B" },
              { value: "c", label: "C" },
            ],
          },
        ])}
        onResolve={onResolve}
      />
    );

    const boxes = screen.getAllByRole("checkbox");
    const ab = boxes.find((box) => (box as HTMLInputElement).checked === false)!;
    fireEvent.click(ab);
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(onResolve).toHaveBeenCalledWith("req-1", { tags: ["c", "a,b"] });
  });

  it("resolves null on cancel and disables repeat submission", () => {
    const onResolve = jest.fn<void, [string, AgentQuestionResult]>();
    render(
      <AgentFormCard
        request={formRequest([
          { kind: "text", key: "name", title: "Name", required: true },
        ])}
        onResolve={onResolve}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onResolve).toHaveBeenCalledWith("req-1", null);

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(onResolve).toHaveBeenCalledTimes(1);
  });
});
