import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test, type TestContext } from "node:test";
import { strToU8, zipSync } from "fflate";
import { Provider } from "../server/provider.js";
import { gridSchema, type Grid } from "../server/domain.js";
import type { SkillSettings } from "../shared/skills.js";
import { appFixture } from "./app-fixture.js";
import { currentDefinition } from "./current-grid-fixture.js";
import { parameterValue } from "../server/parameters.js";
import { until } from "./runtime-fixture.js";
import { pixelPng } from "./reference-image-fixture.js";

const first = "1".repeat(40);
const second = "2".repeat(40);
const oversized = "3".repeat(40);
const repo = {
  url: "git@github.com:example/skills.git",
  revision: "",
  folder: "skills",
};
const file = (sha: string) =>
  `---\nname: draw-cat\ndescription: How to draw a cat.\n---\n\nPrivate instructions for ${sha}.\n`;

function skillGitHub() {
  let tip = first;
  const downloads: string[] = [];
  const skillFetch: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === "api.github.com") {
      if (url.pathname === "/repos/example/skills")
        return Response.json({ default_branch: "main" });
      if (url.pathname.endsWith("/branches/main"))
        return Response.json({ name: "main", commit: { sha: tip } });
      if (url.pathname.endsWith("/branches/stable"))
        return Response.json({ name: "stable", commit: { sha: first } });
      const sha = url.pathname.split("/").at(-1);
      if (sha && [first, second, oversized].includes(sha))
        return Response.json({ sha });
      return new Response(null, { status: 404 });
    }
    assert.equal(url.hostname, "codeload.github.com");
    const sha = url.pathname.split("/").at(-1)!;
    downloads.push(sha);
    const root = `skills-${sha}`;
    return new Response(
      Buffer.from(
        zipSync({
          [`${root}/skills/draw-cat/SKILL.md`]: strToU8(file(sha)),
          [`${root}/skills/pick-colors/SKILL.md`]: strToU8(
            "---\nname: pick-colors\ndescription: How to pick colors.\n---\n\nColor instructions.\n",
          ),
          [`${root}/skills/invalid/SKILL.md`]: strToU8("No frontmatter"),
          ...(sha === oversized && {
            [`${root}/not-a-skill.bin`]: new Uint8Array(2_000_001),
          }),
        }),
      ),
    );
  };
  return {
    skillFetch,
    downloads,
    advance: () => {
      tip = second;
    },
  };
}

async function skillsFixture(t: TestContext) {
  const github = skillGitHub();
  const calls: {
    messages: { role: string; content: unknown }[];
    tools?: { function: { name: string } }[];
    response_format?: { json_schema: { name: string } };
  }[] = [];
  const imagePrompts: string[] = [];
  const upstream = createServer(async (req, res) => {
    if (req.url === "/images") {
      let data = "";
      for await (const chunk of req) data += chunk;
      const { prompt } = JSON.parse(data);
      imagePrompts.push(prompt);
      return res.writeHead(200, { "Content-Type": "application/json" }).end(
        JSON.stringify({
          created: 1,
          data: [{ b64_json: pixelPng.toString("base64") }],
        }),
      );
    }
    if (req.url !== "/chat/completions") {
      if (req.url === "/key") return res.writeHead(401).end();
      const response =
        req.url === "/credits"
          ? { data: { total_credits: 100, total_usage: 0 } }
          : {
              data:
                req.url === "/models"
                  ? [
                      {
                        id: "fixture/text",
                        name: "Fixture text",
                        supported_parameters: ["tools", "structured_outputs"],
                        architecture: {
                          input_modalities: ["text"],
                          output_modalities: ["text"],
                        },
                        pricing: { prompt: "0.000001", completion: "0.000001" },
                        context_length: 10_000,
                      },
                    ]
                  : req.url === "/images/models"
                    ? [
                        {
                          id: "fixture/image",
                          name: "Fixture image",
                          architecture: {
                            input_modalities: ["text"],
                            output_modalities: ["image"],
                          },
                        },
                      ]
                    : [],
            };
      return res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(response));
    }
    let data = "";
    for await (const chunk of req) data += chunk;
    const call = JSON.parse(data) as (typeof calls)[number];
    calls.push(call);
    const askForSkill =
      call.tools?.length && !call.messages.some(({ role }) => role === "tool");
    const names = JSON.stringify(call.messages.at(-1)?.content).includes(
      "Pick colors",
    )
      ? ["pick-colors", "draw-cat"]
      : ["draw-cat", "missing", "draw-cat"];
    const delta = askForSkill
      ? {
          tool_calls: names.map((name, index) => ({
            index,
            id: `skill-${index}`,
            type: "function",
            function: {
              name: "read_skill",
              arguments: JSON.stringify({ name }),
            },
          })),
        }
      : {
          content:
            call.response_format?.json_schema.name === "judgment"
              ? JSON.stringify({
                  results: [{ verdict: true, explanation: "Matches" }],
                })
              : "# A cat",
        };
    const chunk = {
      id: `generation-${calls.length}`,
      object: "chat.completion.chunk",
      model: "fixture/text",
      created: 0,
    };
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write(
      `data: ${JSON.stringify({ ...chunk, choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`,
    );
    res.end(
      `data: ${JSON.stringify({
        ...chunk,
        choices: [
          {
            index: 0,
            delta: {},
            finish_reason: askForSkill ? "tool_calls" : "stop",
          },
        ],
        usage: {
          prompt_tokens: 20,
          completion_tokens: 10,
          total_tokens: 30,
          cost: 0.001,
        },
      })}\n\ndata: [DONE]\n\n`,
    );
  }).listen(0, "127.0.0.1");
  t.after(async () => {
    const { promise, resolve } = Promise.withResolvers<void>();
    upstream.close(() => resolve());
    await promise;
  });
  await once(upstream, "listening");
  const address = upstream.address();
  assert.ok(address && typeof address !== "string");
  const { origin, store, generation } = await appFixture(t, {
    provider: new Provider(`http://127.0.0.1:${address.port}`),
    skillFetch: github.skillFetch,
  });
  const owner = "1".repeat(48);
  store.saveSession({ id: owner, key: "fixture", created: Date.now() });
  function create(input: Grid["input"], source?: string, invalidKey = false) {
    return fetch(`${origin}/api/grids`, {
      method: "POST",
      headers: {
        cookie: `slopgrid=${owner}`,
        origin,
        "content-type": "application/json",
        ...(invalidKey && { authorization: "Bearer invalid" }),
      },
      body: JSON.stringify({
        ...input,
        ...(source && { sourceGridId: source, reuseArtifacts: true }),
      }),
    });
  }
  async function settle(response: Response) {
    assert.equal(response.status, 201, await response.clone().text());
    const { id } = (await response.json()) as Grid;
    const grid = await until(
      () => generation.getGrid(id),
      (g) => g.status !== "running",
    );
    assert.equal(
      grid.status,
      "complete",
      grid.cells.map((cell) => cell.error ?? cell.judge?.error).join(", "),
    );
    return grid;
  }
  async function viewSkills(id: string) {
    const response = await fetch(`${origin}/api/grids/${id}`, {
      headers: { cookie: `slopgrid=${owner}` },
    });
    assert.equal(response.status, 200);
    const grid = (await response.json()) as {
      cells: { skillsRead?: string[] }[];
    };
    return grid.cells.map(({ skillsRead }) => skillsRead);
  }
  return { github, calls, imagePrompts, store, create, settle, viewSkills };
}

test("skill checkouts pin defaults, follow moved branches, and gate inference and artifact reuse", async (t) => {
  const { github, calls, imagePrompts, store, create, settle, viewSkills } =
    await skillsFixture(t);
  function submit(
    context: SkillSettings["context"],
    revision: string,
    source?: string,
    format: Grid["input"]["format"] = "markdown",
    invalidKey = false,
  ) {
    return create(
      currentDefinition({
        format,
        parameters: {
          ...(format === "chat-template" && {
            input: {
              kind: "common",
              value: [
                { role: "user", content: "Draw a cat" },
                { role: "unfilled", content: "" },
                { role: "user", content: "Pick colors" },
              ],
            },
          }),
          skills: {
            kind: "common",
            value: {
              context,
              repositories: [
                { ...repo, revision },
                {
                  ...repo,
                  revision: source && revision === first ? first : "stable",
                  folder: "alternate",
                },
              ],
            },
          },
        },
      }),
      source,
      invalidKey,
    );
  }
  async function generate(
    context: SkillSettings["context"],
    revision: string,
    source?: string,
    format?: Grid["input"]["format"],
  ) {
    return settle(await submit(context, revision, source, format));
  }
  const original = await generate("include", "");
  assert.deepEqual(await viewSkills(original.id), [undefined]);
  const pinned = parameterValue(original.input, "skills", 0, 0)
    ?.repositories[0];
  assert.equal(pinned?.revision, first);
  assert.equal(pinned?.branch, "main");
  assert.match(
    JSON.stringify(calls[0].messages),
    new RegExp(`Private instructions for ${first}`),
  );
  assert.doesNotMatch(JSON.stringify(calls[0].messages), /No frontmatter/);
  const same = await generate("include", "main", original.id);
  assert.equal(same.cells[0].artifactId, original.cells[0].artifactId);
  assert.equal(calls.length, 1);
  github.advance();
  const locked = await generate("include", first, original.id);
  assert.deepEqual(
    parameterValue(locked.input, "skills", 0, 0)?.repositories.map(
      ({ branch }) => branch,
    ),
    ["main", "stable"],
  );
  assert.equal(locked.cells[0].artifactId, original.cells[0].artifactId);
  const updated = await generate("include", "main", original.id);
  assert.equal(
    parameterValue(updated.input, "skills", 0, 0)?.repositories[0].revision,
    second,
  );
  assert.notEqual(updated.cells[0].artifactId, original.cells[0].artifactId);
  const lazy = await generate("on-demand", second, updated.id);
  assert.notEqual(lazy.cells[0].artifactId, updated.cells[0].artifactId);
  assert.equal(calls[2].tools?.[0].function.name, "read_skill");
  assert.match(JSON.stringify(calls[2].messages), /How to draw a cat/);
  assert.doesNotMatch(
    JSON.stringify(calls[2].messages),
    /Private instructions/,
  );
  const toolResult = calls[3].messages.find(({ role }) => role === "tool");
  assert.match(
    JSON.stringify(toolResult),
    new RegExp(`Private instructions for ${second}`),
  );
  assert.equal(lazy.cells[0].usage?.costUsd, 0.002);
  assert.deepEqual(await viewSkills(lazy.id), [["draw-cat"]]);

  const chat = await generate("on-demand", second, undefined, "chat-template");
  assert.deepEqual(await viewSkills(chat.id), [["draw-cat", "pick-colors"]]);
  assert.match(JSON.stringify(calls[4].messages[0]), /How to draw a cat/);
  assert.doesNotMatch(
    JSON.stringify(calls[4].messages),
    /Private instructions/,
  );
  assert.match(
    JSON.stringify(calls[5].messages.find(({ role }) => role === "tool")),
    new RegExp(`Private instructions for ${second}`),
  );

  await generate("include", second, undefined, "image");
  assert.match(
    imagePrompts[0],
    new RegExp(`Private instructions for ${second}`),
  );
  assert.match(imagePrompts[0], /Draw a cat/);
  const unsupported = await submit("on-demand", second, undefined, "image");
  assert.equal(unsupported.status, 400);
  assert.match(await unsupported.text(), /does not support loading skills/);

  const unverified = await submit(
    "include",
    oversized,
    undefined,
    "markdown",
    true,
  );
  assert.equal(unverified.status, 502);
  assert.deepEqual(github.downloads, [first, second]);
  const rejected = await submit("include", oversized);
  assert.equal(rejected.status, 400);
  assert.match(await rejected.text(), /2 MB/);
  assert.equal(calls.length, 8);
  assert.equal(store.all().length, 7);
});

test("revision variables count as case inputs and report unknown tokens and image values at the repository field", () => {
  const definition = currentDefinition({
    caseAxes: ["columns"],
    columns: [{ variable: [{ text: "main" }] }],
    parameters: {
      skills: {
        kind: "common",
        value: {
          context: "include",
          repositories: [{ ...repo, revision: "release/$COLUMN1" }],
        },
      },
    },
  });
  assert.equal(gridSchema.safeParse(definition).success, true);
  const unknown = structuredClone(definition);
  const source = unknown.parameters.skills;
  assert.equal(source?.kind, "common");
  source.value.repositories[0].revision = "$UNKNOWN";
  const path = ["parameters", "skills", "value", "repositories", 0, "revision"];
  const badToken = gridSchema.safeParse(unknown);
  assert.equal(badToken.success, false);
  assert.ok(
    badToken.error.issues.some(
      (issue) =>
        JSON.stringify(issue.path) === JSON.stringify(path) &&
        issue.message.includes("$UNKNOWN"),
    ),
  );
  definition.columns[0].variable![0]!.images = [
    { id: "revision-image", name: "revision.png", width: 1, height: 1 },
  ];
  const badImage = gridSchema.safeParse(definition);
  assert.equal(badImage.success, false);
  assert.ok(
    badImage.error.issues.some(
      (issue) =>
        JSON.stringify(issue.path) === JSON.stringify(path) &&
        issue.message.includes("text variables"),
    ),
  );
  definition.columns[0].variable = [{ text: "x".repeat(255) }];
  const longRevision = gridSchema.safeParse(definition);
  assert.equal(longRevision.success, false);
  assert.ok(
    longRevision.error.issues.some(
      (issue) =>
        JSON.stringify(issue.path) === JSON.stringify(path) &&
        issue.message.includes("255 characters"),
    ),
  );
});

test("whole skill setups and text-variable revisions isolate judged generation and reuse matching commits", async (t) => {
  const { github, calls, store, create, settle, viewSkills } =
    await skillsFixture(t);
  github.advance();
  const input = currentDefinition({
    judge: true,
    caseAxes: ["rows", "columns"],
    parameters: { skills: { kind: "rows" } },
    rows: [
      {
        skills: {
          context: "include",
          repositories: [{ ...repo, revision: "$COLUMN1" }],
        },
      },
      {
        skills: {
          context: "on-demand",
          repositories: [{ ...repo, revision: "$COLUMN1" }],
        },
      },
      { skills: { context: "include", repositories: [] } },
    ],
    columns: [
      { variable: [{ text: "stable" }] },
      { variable: [{ text: "main" }] },
      { variable: [{ text: second }] },
    ],
  });
  const original = await settle(await create(input));
  const ids = original.cells.map((cell) => cell.artifactId);
  assert.equal(new Set(ids).size, 5);
  assert.equal(ids[1], ids[2]);
  assert.equal(ids[4], ids[5]);
  assert.deepEqual(ids.slice(6), [ids[6], ids[6], ids[6]]);
  assert.equal(
    original.input.rows[0].skills?.repositories[0].revision,
    "$COLUMN1",
  );
  const taskRevisions = store
    .workflow(original.id)
    .flatMap((task) =>
      task.kind === "generation" && task.input.skills
        ? task.input.skills.repositories.map(({ revision }) => revision)
        : [],
    );
  assert.deepEqual(taskRevisions.sort(), [first, first, second, second]);
  const generatorCalls = () => calls.filter((call) => !call.response_format);
  const includes = generatorCalls().filter(
    (call) =>
      !call.tools?.length &&
      JSON.stringify(call.messages).includes("Private instructions"),
  );
  assert.equal(includes.length, 2);
  for (const revision of [first, second])
    assert.equal(
      includes.filter(({ messages }) =>
        JSON.stringify(messages).includes(revision),
      ).length,
      1,
    );
  const before = generatorCalls().length;
  const fork = await settle(
    await create(
      {
        ...original.input,
        rows: [...original.input.rows].reverse(),
        columns: [...original.input.columns].reverse(),
      },
      original.id,
    ),
  );
  assert.deepEqual(
    fork.cells.map((cell) => cell.artifactId),
    [...ids].reverse(),
  );
  assert.deepEqual(await viewSkills(fork.id), [
    undefined,
    undefined,
    undefined,
    ["draw-cat"],
    ["draw-cat"],
    ["draw-cat"],
    undefined,
    undefined,
    undefined,
  ]);
  assert.equal(generatorCalls().length, before);
  assert.deepEqual(github.downloads.sort(), [first, second]);
});
