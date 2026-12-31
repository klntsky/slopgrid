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
  await expect(commonRepos).toHaveCount(1);
  await commonRepos
    .getByRole("textbox", { name: "GitHub repository URL" })
    .fill("git@github.com:example/skills.git");
  await commonRepos
    .getByRole("textbox", { name: "Revision", exact: true })
    .fill("release/$ROW1");
  await expect(
    commonRepos.getByRole("textbox", { name: "Subfolder", exact: true }),
  ).toHaveValue("skills");
  await shared
    .getByRole("combobox", { name: "Skill context", exact: true })
    .selectOption("on-demand");
  await shared
    .getByRole("button", { name: "Add skill repository", exact: true })
    .click();
  await commonRepos
    .nth(1)
    .getByRole("textbox", { name: "GitHub repository URL" })
    .fill("https://github.com/example/other");
  await defineCases(page, "skills");

  const rowCase = (index: number) =>
    page.getByRole("group", { name: `Row case ${index} skills`, exact: true });
  const repositories = (index: number) => rowCase(index).getByRole("listitem");
  await expect(
    shared.getByRole("textbox", { name: "Revision", exact: true }),
  ).toHaveCount(0);
  await expect(repositories(1)).toHaveCount(2);
  await expect(repositories(2)).toHaveCount(2);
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
