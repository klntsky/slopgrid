import { expect, test } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { expandGrid, type Grid } from "../../server/domain";
import { token } from "../../server/ids";
import { Store } from "../../server/store";
import { createWorkflow } from "../../server/workflow";
import { currentInput } from "../current-grid-fixture";
import { startGenerationFixture } from "../generation-fixture";
import { webFixture } from "../web-fixture";

test("read skills are visible beside a saved output on hover and tap", async (
  { browser },
  testInfo,
) => {
  const directory = await mkdtemp("/dev/shm/slopgrid-skills-footer-");
  const database = join(directory, "db.sqlite");
  const secret = Buffer.alloc(32, 7);
  let generation: Awaited<ReturnType<typeof startGenerationFixture>> | undefined;
  let web: Awaited<ReturnType<typeof webFixture>> | undefined;
  try {
    generation = await startGenerationFixture({ database, secret });
    web = await webFixture({ database, secret, socket: `${database}.sock` });
    const owner = token();
    const input = currentInput({
      caseAxes: ["rows"],
      parameters: { input: { kind: "rows" }, skills: { kind: "rows" } },
      rows: [
        {
          input: [{ role: "user", content: "Use a skill" }],
          skills: {
            context: "on-demand",
            repositories: [
              {
                url: "https://github.com/example/skills",
                revision: "1".repeat(40),
                folder: "skills",
              },
            ],
          },
        },
        {
          input: [{ role: "user", content: "No skills" }],
          skills: { context: "include", repositories: [] },
        },
      ],
    });
    const grid: Grid & { input: typeof input } = {
      id: token(),
      owner,
      input,
      status: "complete",
      visibility: "private",
      published: false,
      createdAt: new Date().toISOString(),
      cells: expandGrid(input).map((cell) => ({
        ...cell,
        id: token(),
        status: "complete",
      })),
    };
    const store = new Store(database, secret);
    try {
      store.saveSession({ id: owner, created: Date.now() });
      const tasks = createWorkflow(input, grid.cells);
      for (const task of tasks) {
        if (task.kind !== "generation") continue;
        task.status = "complete";
        const artifactId = token();
        const usesSkills = task.input.skills?.context === "on-demand";
        store.files.write(artifactId, {
          "index.md": usesSkills ? "With skills" : "Without skills",
        });
        task.output = {
          artifactId,
          provenance: {
            signature: token(),
            files: ["index.md"],
            ...(usesSkills && { skillsRead: ["draw-cat", "pick-colors"] }),
          },
        };
      }
      store.insert(grid, tasks);
    } finally {
      store.db.close();
    }
    for (const mobile of [false, true]) {
      const context = await browser.newContext({
        ignoreHTTPSErrors: true,
        ...(mobile && {
          hasTouch: true,
          isMobile: true,
          viewport: { width: 390, height: 844 },
        }),
      });
      try {
        await context.addCookies([
          { name: "__Host-slopgrid", value: owner, url: web.origin },
        ]);
        const page = await context.newPage();
        await page.goto(`${web.origin}/grid/${grid.id}`);
        const trigger = page.getByRole("button", { name: "Skills read" });
        const tooltip = page.getByRole("tooltip");
        await expect(
          page.getByRole("link", { name: "Open output" }),
        ).toHaveCount(2);
        await expect(trigger).toHaveCount(1);
        await expect(
          trigger.locator("xpath=preceding-sibling::*[1]"),
        ).toHaveAccessibleName("Open output");
        await expect(tooltip).toHaveCount(0);
        if (mobile) await trigger.tap();
        else await trigger.hover();
        await expect(tooltip.getByRole("listitem")).toHaveText([
          "draw-cat",
          "pick-colors",
        ]);
        const name = mobile ? "skills-read-mobile" : "skills-read-desktop";
        const path = testInfo.outputPath(`${name}.png`);
        await page.screenshot({ path });
        await testInfo.attach(name, { path, contentType: "image/png" });
        if (mobile) await page.getByText("With skills", { exact: true }).tap();
        else await page.keyboard.press("Escape");
        await expect(tooltip).toBeHidden();
      } finally {
        await context.close();
      }
    }
  } finally {
    try {
      await Promise.all([web?.close(), generation?.close()]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
});
