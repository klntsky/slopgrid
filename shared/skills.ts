import { z } from "zod";

export const maxSkillRepositories = 10;
export const maxSkillRevisionLength = 255;

const skillRepositorySchema = z.strictObject({
  url: z.string().max(512),
  revision: z.string().max(maxSkillRevisionLength).default(""),
  folder: z.string().max(512).default("skills"),
  branch: z.string().max(255).optional(),
});

export const skillSettingsSchema = z.strictObject({
  context: z.enum(["include", "on-demand"]).default("include"),
  repositories: z.array(skillRepositorySchema).max(maxSkillRepositories),
});

export type SkillSettings = z.infer<typeof skillSettingsSchema>;
export type SkillContext = SkillSettings["context"];
export type SkillRepository = SkillSettings["repositories"][number];
export type PinnedSkillRepository = SkillRepository;
export type Skill = { name: string; description: string; content: string };
