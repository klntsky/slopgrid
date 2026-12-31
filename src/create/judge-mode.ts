import type { CaseRecord, GridDraftInput } from "../../server/domain";
import { variableToken } from "../../server/prompt-variables";
import type { SkillSettings } from "../../shared/skills";

export function referencedVariableNames(input: GridDraftInput): Set<string> {
  const names = new Set<string>();
  function read(text: string) {
    for (const match of text.matchAll(variableToken)) names.add(match[1]);
  }
  const generator = input.parameters.input;
  if (generator.kind === "common")
    for (const message of generator.value) read(message.content);
  const criteria = input.parameters.judge_criteria;
  if (criteria?.kind === "common")
    for (const criterion of criteria.value) read(criterion.text);
  const system = input.parameters.judge_system;
  if (system?.kind === "common") read(system.value);
  const skills = input.parameters.skills;
  if (skills?.kind === "common")
    for (const { revision } of skills.value.repositories) read(revision);
  for (const side of ["rows", "columns"] as const)
    for (const entry of input[side]) {
      for (const message of entry.input ?? []) read(message.content);
      for (const criterion of entry.judge_criteria ?? []) read(criterion.text);
      if (entry.judge_system !== undefined) read(entry.judge_system);
      for (const { revision } of entry.skills?.repositories ?? [])
        read(revision);
    }
  return names;
}

export function rewriteVariableReferences(
  input: GridDraftInput,
  rename: (name: string) => string,
): GridDraftInput {
  const text = (value: string) =>
    value.replace(variableToken, (_, name: string) => `$${rename(name)}`);
  const revisions = (settings: SkillSettings): SkillSettings => ({
    ...settings,
    repositories: settings.repositories.map((repository) => ({
      ...repository,
      revision: text(repository.revision),
    })),
  });
  const cases = (entries: CaseRecord[]) =>
    entries.map((entry) => ({
      ...entry,
      ...(entry.input && {
        input: entry.input.map((message) => ({
          ...message,
          content: text(message.content),
        })),
      }),
      ...(entry.skills && { skills: revisions(entry.skills) }),
      ...(entry.judge_system !== undefined && {
        judge_system: text(entry.judge_system),
      }),
      ...(entry.judge_criteria && {
        judge_criteria: entry.judge_criteria.map((criterion) => ({
          ...criterion,
          text: text(criterion.text),
        })),
      }),
    }));
  const parameters = { ...input.parameters };
  const generator = parameters.input;
  if (generator.kind === "common")
    parameters.input = {
      kind: "common",
      value: generator.value.map((message) => ({
        ...message,
        content: text(message.content),
      })),
    };
  const criteria = parameters.judge_criteria;
  if (criteria?.kind === "common")
    parameters.judge_criteria = {
      kind: "common",
      value: criteria.value.map((criterion) => ({
        ...criterion,
        text: text(criterion.text),
      })),
    };
  const skills = parameters.skills;
  if (skills?.kind === "common")
    parameters.skills = { kind: "common", value: revisions(skills.value) };
  const system = parameters.judge_system;
  if (system?.kind === "common")
    parameters.judge_system = {
      kind: "common",
      value: text(system.value),
    };
  return {
    ...input,
    parameters,
    rows: cases(input.rows),
    columns: cases(input.columns),
  };
}
