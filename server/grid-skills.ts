import type {
  PinnedSkillRepository,
  SkillRepository,
  SkillSettings,
} from "../shared/skills.js";
import type { Cell, GridInput } from "./domain.js";
import { parameterValue } from "./parameters.js";
import { variableToken } from "./prompt-variables.js";
import type { SkillCheckouts } from "./skill-checkouts.js";

function* skillSetups(input: GridInput): Iterable<SkillSettings> {
  const owner = input.parameters.skills;
  if (!owner) return;
  if (owner.kind === "common") yield owner.value;
  else for (const { skills } of input[owner.kind]) if (skills) yield skills;
}

function trustedBranch(
  matches: readonly SkillRepository[] | undefined,
  requested: SkillRepository,
) {
  if (!matches) return;
  const { branch, folder } = requested;
  if (branch && matches.some((prior) => prior.branch === branch)) return branch;
  const sameFolder = matches.filter((prior) => prior.folder === folder);
  const candidates = sameFolder.length ? sameFolder : matches;
  const [first] = candidates;
  if (candidates.every((prior) => prior.branch === first.branch))
    return first.branch;
}

export async function pinGridSkills(
  checkouts: SkillCheckouts,
  input: GridInput,
  cells: readonly Pick<Cell, "row" | "column" | "skills">[],
  source?: GridInput,
): Promise<void> {
  const inherited = new Map<string, SkillRepository[]>();
  if (source)
    for (const setup of skillSetups(source))
      for (const repository of setup.repositories) {
        const key = JSON.stringify([repository.url, repository.revision]);
        const matches = inherited.get(key);
        if (matches) matches.push(repository);
        else inherited.set(key, [repository]);
      }

  const resolved = new Map<string, PinnedSkillRepository>();
  const editor = new Map<SkillSettings, SkillRepository[]>();
  for (const cell of cells) {
    if (!cell.skills) continue;
    const raw = parameterValue(input, "skills", cell.row, cell.column)!;
    const editable: SkillRepository[] | undefined = editor.has(raw)
      ? undefined
      : [];
    const repositories: PinnedSkillRepository[] = [];
    for (const [index, repository] of cell.skills.repositories.entries()) {
      const original = raw.repositories[index];
      const template = original.revision.search(variableToken) !== -1;
      const url = repository.url.trim();
      const { folder } = repository;
      const ref = repository.revision.trim();
      const literalCommit = /^[a-f0-9]{40}$/i.test(ref);
      const revision = literalCommit ? ref.toLowerCase() : ref;
      const key = JSON.stringify([url, revision, folder]);
      let pinned = resolved.get(key);
      if (!pinned) {
        pinned = await checkouts.resolve({ url, revision, folder });
        resolved.set(key, pinned);
      }
      const branch =
        !template && literalCommit
          ? trustedBranch(
              inherited.get(JSON.stringify([url, revision])),
              original,
            )
          : undefined;
      const execution = branch ? { ...pinned, branch } : pinned;
      repositories.push(execution);
      editable?.push(
        template ? { url, revision: original.revision, folder } : execution,
      );
    }
    if (editable) editor.set(raw, editable);
    cell.skills = { context: cell.skills.context, repositories };
  }
  for (const [settings, repositories] of editor)
    settings.repositories = repositories;
}
