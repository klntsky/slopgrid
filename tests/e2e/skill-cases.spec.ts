import { test, expect } from "./fixtures";
import { defineCases, setVariableValues } from "./helpers";

test("move a whole skill setup into cases, edit repository lists independently, and keep revision variables with their axis", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "SVG", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Rows", exact: true })
    .selectOption("variable");
  await setVariableValues(page, "Rows", ["stable", "main"]);

  const shared = page.getByRole("region", { name: "Skills", exact: true });
  await shared
    .getByRole("button", { name: "Add skill repository", exact: true })
    .click();
  const commonRepos = shared.getByRole("listitem");
  const presets = page.getByRole("listbox", { name: "Skill repository presets" });
  const firstUrl = commonRepos.getByRole("combobox", {
    name: "GitHub repository URL",
  });
  await expect(commonRepos).toHaveCount(1);
  await expect(
    commonRepos.getByRole("textbox", { name: "Subfolder", exact: true }),
  ).toHaveValue("skills");
  await expect(presets.getByRole("option")).toHaveText([
    "pstack",
    "gstack",
    "superpowers",
    "icare.how skills",
  ]);
  await presets.screenshot({
    path: test.info().outputPath("skill-repository-presets.png"),
  });
  await presets.getByRole("option", { name: "gstack", exact: true }).click();
  await expect(firstUrl).toHaveValue("https://github.com/garrytan/gstack");
  await expect(
    commonRepos.getByRole("textbox", { name: "Revision", exact: true }),
  ).toHaveValue(/^[a-f0-9]{40}$/);
  await expect(
    commonRepos.getByRole("textbox", { name: "Subfolder", exact: true }),
  ).toHaveValue("");
  await firstUrl.fill("git@github.com:example/skills.git");
  await commonRepos
    .getByRole("textbox", { name: "Revision", exact: true })
    .fill("release/$ROW1");
  await shared
    .getByRole("combobox", { name: "Skill context", exact: true })
    .selectOption("on-demand");
  await shared
    .getByRole("button", { name: "Add skill repository", exact: true })
    .click();
  const secondUrl = commonRepos.nth(1).getByRole("combobox", {
    name: "GitHub repository URL",
  });
  await secondUrl.press("ArrowDown");
  await secondUrl.press("Enter");
  await expect(secondUrl).toHaveValue("https://github.com/cursor/plugins");
  await expect(
    commonRepos.nth(1).getByRole("textbox", { name: "Subfolder", exact: true }),
  ).toHaveValue("pstack/skills");
  await defineCases(page, "skills");

  const rowCase = (index: number) =>
    page.getByRole("group", { name: `Row case ${index} skills`, exact: true });
  const repositories = (index: number) => rowCase(index).getByRole("listitem");
  await expect(
    shared.getByRole("textbox", { name: "Revision", exact: true }),
  ).toHaveCount(0);
  await expect(repositories(1)).toHaveCount(2);
  await expect(repositories(2)).toHaveCount(2);
  const caseUrl = repositories(1).nth(1).getByRole("combobox", {
    name: "GitHub repository URL",
  });
  await caseUrl.click();
  await presets
    .getByRole("option", { name: "icare.how skills", exact: true })
    .click();
  await expect(caseUrl).toHaveValue("https://github.com/klntsky/icare");
  await repositories(1)
    .nth(1)
    .getByRole("button", { name: "Skill repository presets", exact: true })
    .click();
  await presets.getByRole("option", { name: "superpowers", exact: true }).click();
  await expect(caseUrl).toHaveValue("https://github.com/obra/superpowers");
  await expect(
    rowCase(2).getByRole("combobox", { name: "Skill context", exact: true }),
  ).toHaveValue("on-demand");
  const cross = repositories(2)
    .nth(1)
    .getByRole("button", { name: /remove|delete/i });
  await expect(cross).toHaveText("");
  await cross.click();
  await expect(repositories(2)).toHaveCount(1);
  await expect(repositories(1)).toHaveCount(2);
  await rowCase(2)
    .getByRole("combobox", { name: "Skill context", exact: true })
    .selectOption("include");
  await page
    .getByRole("button", { name: "Swap rows and columns", exact: true })
    .click();
  await page.reload();

  const columnCase = (index: number) =>
    page.getByRole("group", {
      name: `Column case ${index} skills`,
      exact: true,
    });
  await expect(columnCase(1).getByRole("listitem")).toHaveCount(2);
  await expect(columnCase(2).getByRole("listitem")).toHaveCount(1);
  await expect(
    columnCase(1).getByRole("combobox", { name: "Skill context", exact: true }),
  ).toHaveValue("on-demand");
  await expect(
    columnCase(2).getByRole("combobox", { name: "Skill context", exact: true }),
  ).toHaveValue("include");
  await expect(
    columnCase(2).getByRole("textbox", { name: "Revision", exact: true }),
  ).toHaveValue("release/$COLUMN1");
  await expect(
    columnCase(1).getByRole("combobox", { name: "GitHub repository URL" }).nth(1),
  ).toHaveValue("https://github.com/obra/superpowers");
  const screenshots = test.info().outputPath("skills-cases.png");
  await page
    .getByRole("table", { name: "Grid layout parameters" })
    .screenshot({ path: screenshots });
  await test
    .info()
    .attach("skill case editors after reload", {
      path: screenshots,
      contentType: "image/png",
    });
});
