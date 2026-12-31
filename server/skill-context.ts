import type { SkillSettings } from "../shared/skills.js";
import type { SkillCheckouts } from "./skill-checkouts.js";

export type SkillContext = {
  instructions: string;
  byName?: ReadonlyMap<string, string>;
};

export async function loadSkillContext(
  checkouts: SkillCheckouts,
  settings?: SkillSettings,
): Promise<SkillContext | undefined> {
  if (!settings?.repositories.length) return;
  const skills = await checkouts.load(settings.repositories);
  if (!skills.length) return;
  return settings.context === "include"
    ? {
        instructions: `Use these skills when relevant to the user's task.\n\n${skills.map((skill) => `## ${skill.name}\n\n${skill.content}`).join("\n\n")}`,
      }
    : {
        instructions: `Use read_skill to read a skill when it is relevant to the user's task. Available skills:\n${JSON.stringify(skills.map(({ name, description }) => ({ name, description })))}`,
        byName: new Map(skills.map(({ name, content }) => [name, content])),
      };
}

export function skillIdentity(settings?: SkillSettings) {
  if (!settings?.repositories.length) return;
  return {
    context: settings.context,
    sources: settings.repositories.map(({ revision, folder }) => [
      revision,
      folder,
    ]),
  };
}
