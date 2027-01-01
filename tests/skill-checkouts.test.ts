import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { Zip, ZipDeflate, zipSync, type Zippable } from "fflate";
import {
  SkillCheckoutError,
  SkillCheckouts,
} from "../server/skill-checkouts.js";
import type { SkillRepository } from "../shared/skills.js";

const first = "a1".repeat(20);
const second = "b2".repeat(20);
const api = "https://api.github.com/repos/sample/tools";
const zipUrl = "https://codeload.github.com/sample/tools/zip/";
const source = {
  url: "https://github.com/sample/tools",
  revision: first,
  folder: "skills",
};
const mtime = new Date("2020-01-01T00:00:00Z");

async function storage(t: TestContext) {
  const root = await mkdtemp("/dev/shm/slopgrid-skill-checkouts-");
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

function github(replies: Record<string, () => Response>) {
  const seen: string[] = [];
  const request: typeof fetch = async (input, options) => {
    const url = String(input);
    seen.push(url);
    assert.equal(options?.redirect, "error");
    assert.equal(options?.credentials, "omit");
    const response = replies[url];
    assert.ok(response, `Unexpected GitHub request: ${url}`);
    return response();
  };
  return { request, seen };
}

function skill(name: string, content = "Handle the task.") {
  return Buffer.from(
    `---\nname: ${name}\ndescription: Use ${name}.\n---\n${content}`,
  );
}

function archive(files: Zippable) {
  return Buffer.from(zipSync(files, { mtime }));
}

function descriptorArchive(): Promise<Buffer<ArrayBuffer>> {
  const { promise, resolve, reject } =
    Promise.withResolvers<Buffer<ArrayBuffer>>();
  const chunks: Uint8Array[] = [];
  const zip = new Zip((error, chunk, final) => {
    if (error) return reject(error);
    chunks.push(chunk);
    if (final) resolve(Buffer.concat(chunks));
  });
  const file = new ZipDeflate("generated-prefix/skills/sample/SKILL.md");
  file.mtime = mtime;
  zip.add(file);
  file.push(skill("sample"), true);
  zip.end();
  return promise;
}

const valid = archive({
  "generated-prefix/skills/sample/SKILL.md": skill("sample"),
});

const invalidArchive = {
  name: "SkillCheckoutError",
  message: /invalid skill repository archive/,
};

test("resolves the default branch and shares one pinned index across repositories and folders", async (t) => {
  const root = await storage(t);
  const contents = archive({
    "tools-prefix/skills/sample/SKILL.md": skill("sample"),
    "tools-prefix/sample/SKILL.md": skill(
      "sample",
      "Use the repository root skill.",
    ),
    "tools-prefix/custom/nested/extra/SKILL.md": skill("extra"),
  });
  const network = github({
    [api]: () => Response.json({ default_branch: "primary/skills" }),
    [`${api}/branches/primary%2Fskills`]: () =>
      Response.json({
        name: "primary/skills",
        commit: { sha: first.toUpperCase() },
      }),
    [`${zipUrl}${first}`]: () => new Response(contents),
  });
  const url = "git@github.com:Sample/Tools.git";
  const pinned = await new SkillCheckouts(root, network.request).resolve({
    ...source,
    url,
    revision: "",
  });
  assert.deepEqual(pinned, {
    url,
    revision: first,
    folder: "skills",
    branch: "primary/skills",
  });
  assert.deepEqual(network.seen, [
    api,
    `${api}/branches/primary%2Fskills`,
    `${zipUrl}${first}`,
  ]);
  assert.deepEqual(await readdir(root), [`${first}.json`]);

  const offline = github({});
  const restarted = new SkillCheckouts(root, offline.request);
  const other = {
    url: "git://github.com/Other/Mirror.git",
    revision: first.toUpperCase(),
    folder: "",
  };
  assert.deepEqual(
    await restarted.load([
      other,
      pinned,
      { ...other, folder: "custom/nested" },
    ]),
    [
      {
        name: "sample",
        description: "Use sample.",
        content: skill("sample", "Use the repository root skill.").toString(),
      },
      {
        name: "extra",
        description: "Use extra.",
        content: skill("extra").toString(),
      },
    ],
  );
  assert.deepEqual(offline.seen, []);
});

test("verifies named branches, resolves tags without a branch suggestion, and keeps trusted pinned suggestions", async (t) => {
  const ref = "feature/skills#new%";
  const encodedBranch = "feature%2Fskills%23new%25";
  const network = github({
    [`${api}/branches/${encodedBranch}`]: () =>
      Response.json({ name: ref, commit: { sha: first } }),
    [`${api}/branches/v1.2.3`]: () => new Response(null, { status: 404 }),
    [`${api}/commits/v1.2.3`]: () => Response.json({ sha: first }),
    [`${api}/commits/${first}`]: () => Response.json({ sha: first }),
    [`${zipUrl}${first}`]: () => new Response(valid),
  });
  const checkouts = new SkillCheckouts(await storage(t), network.request);
  const url = "ssh://git@github.com/Sample/Tools.git";
  assert.deepEqual(
    await checkouts.resolve({
      ...source,
      url,
      revision: `refs/heads/${ref}`,
      branch: "unverified",
    }),
    {
      ...source,
      url,
      branch: ref,
    },
  );
  assert.deepEqual(
    await checkouts.resolve({
      ...source,
      revision: "v1.2.3",
      branch: "unverified",
    }),
    source,
  );
  assert.deepEqual(
    await checkouts.resolve({
      ...source,
      revision: first.toUpperCase(),
      branch: "previous",
    }),
    {
      ...source,
      branch: "previous",
    },
  );
  assert.deepEqual(network.seen, [
    `${api}/branches/${encodedBranch}`,
    `${zipUrl}${first}`,
    `${api}/branches/v1.2.3`,
    `${api}/commits/v1.2.3`,
    `${api}/commits/${first}`,
  ]);
});

test("rejects non-GitHub URLs, credentials, unsafe paths, redirects and mismatched commits", async (t) => {
  const network = github({
    [api]: () =>
      new Response(null, {
        status: 302,
        headers: { location: "https://example.test/repo" },
      }),
    [`${api}/commits/${first}`]: () => Response.json({ sha: second }),
  });
  const checkouts = new SkillCheckouts(await storage(t), network.request);
  for (const url of [
    "https://github.com.example.test/sample/tools",
    "https://github.com@localhost/sample/tools",
    "https://username:secret@github.com/sample/tools",
    "ssh://user@github.com/sample/tools",
    "git@localhost:sample/tools",
    "https://github.com:8443/sample/tools",
    "https://github.com/sample/%2e%2e",
    "https://github.com/sample/tools?unsafe",
  ]) {
    await assert.rejects(checkouts.resolve({ ...source, url }), {
      name: "SkillCheckoutError",
      message: /public GitHub repository URL/,
    });
  }
  await assert.rejects(checkouts.resolve({ ...source, revision: "../other" }), {
    name: "SkillCheckoutError",
    message: /Invalid GitHub revision/,
  });
  await assert.rejects(
    checkouts.resolve({ ...source, folder: "skills/../root" }),
    { name: "SkillCheckoutError", message: /repository-relative/ },
  );
  assert.deepEqual(network.seen, []);
  await assert.rejects(checkouts.resolve({ ...source, revision: "" }), {
    name: "SkillCheckoutError",
    message: /HTTP 302/,
  });
  await assert.rejects(checkouts.resolve(source), {
    name: "SkillCheckoutError",
    message: /different commit/,
  });
  assert.deepEqual(network.seen, [api, `${api}/commits/${first}`]);
});

test("loads only canonical immediate skill folders and resolves duplicate names in repository order", async (t) => {
  const folded = Buffer.from(
    "---\r\nname: alpha\r\ndescription: >-\r\n  Work with: records\r\n  and files.\r\nmetadata:\r\n  tags: [one, two]\r\n---\r\n    Preserve indentation.\r\n",
  );
  const left = archive({
    "prefix/skills/zeta/SKILL.md": skill("zeta"),
    "prefix/skills/alpha/SKILL.md": folded,
    "prefix/skills/nested/deeper/SKILL.md": skill("deeper"),
    "prefix/skills/Bad/SKILL.md": skill("Bad"),
    "prefix/skills/a--b/SKILL.md": skill("a--b"),
    "prefix/skills/not-a-match/SKILL.md": skill("different"),
    "prefix/skills/broken/SKILL.md": Buffer.from(
      "---\nname: broken\ndescription: [missing end\n---\nBody\n",
    ),
    "prefix/skills/alias/SKILL.md": Buffer.from(
      "---\nname: alias\nvalue: &value description\ndescription: *value\n---\nBody\n",
    ),
    "prefix/skills/duplicate/SKILL.md": Buffer.from(
      "---\nname: duplicate\nname: duplicate\ndescription: Duplicate key.\n---\nBody\n",
    ),
    "prefix/skills/large-metadata/SKILL.md": Buffer.from(
      `---\nname: large-metadata\ndescription: Oversized metadata.\nmetadata:\n  note: ${"x".repeat(16_384)}\n---\nBody\n`,
    ),
    "prefix/skills/missing-body/SKILL.md": skill("missing-body", " \n"),
    "prefix/skills/number/SKILL.md": Buffer.from(
      "---\nname: number\ndescription: 123\n---\nBody\n",
    ),
    "prefix/skills/lowercase/skill.md": skill("lowercase"),
    "prefix/skills/link/SKILL.md": [
      skill("link"),
      { mtime, os: 3, attrs: 0o120777 << 16 },
    ],
    "prefix/skills/SKILL.md": skill("skills"),
  });
  const right = archive({
    "fork-prefix/skills/alpha/SKILL.md": skill("alpha", "From the fork."),
    "fork-prefix/skills/beta/SKILL.md": skill("beta"),
  });
  const network = github({
    [`${zipUrl}${first}`]: () => new Response(left),
    [`${zipUrl}${second}`]: () => new Response(right),
  });
  const checkouts = new SkillCheckouts(await storage(t), network.request);
  const repositories: SkillRepository[] = [
    source,
    { ...source, revision: second },
  ];
  const [parallel, skills] = await Promise.all([
    checkouts.load(repositories),
    checkouts.load(repositories),
  ]);
  assert.deepEqual(skills, [
    {
      name: "alpha",
      description: "Work with: records and files.",
      content: folded.toString(),
    },
    {
      name: "zeta",
      description: "Use zeta.",
      content: skill("zeta").toString(),
    },
    {
      name: "beta",
      description: "Use beta.",
      content: skill("beta").toString(),
    },
  ]);
  assert.deepEqual(parallel, skills);
  assert.deepEqual(
    await checkouts.load([{ ...source, folder: "skills/missing" }]),
    [],
  );
  assert.deepEqual(network.seen, [`${zipUrl}${first}`, `${zipUrl}${second}`]);
});

test("a cold pinned load accepts ZIP data descriptors without resolving a branch", async (t) => {
  const contents = await descriptorArchive();
  const network = github({
    [`${zipUrl}${first}`]: () => new Response(contents),
  });
  const root = await storage(t);
  await writeFile(
    join(root, `${first}.json`),
    JSON.stringify({ version: 0, skills: [] }),
  );
  const checkouts = new SkillCheckouts(root, network.request);
  assert.deepEqual(await checkouts.load([{ ...source, branch: "obsolete" }]), [
    {
      name: "sample",
      description: "Use sample.",
      content: skill("sample").toString(),
    },
  ]);
  assert.deepEqual(network.seen, [`${zipUrl}${first}`]);
});

test("cancels a compressed download when streamed bytes exceed the limit despite its header", async (t) => {
  let cancelled = false;
  const chunk = new Uint8Array(500_001);
  const contents = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(chunk);
    },
    cancel() {
      cancelled = true;
    },
  });
  const network = github({
    [`${zipUrl}${first}`]: () =>
      new Response(contents, { headers: { "content-length": "1" } }),
  });
  const root = await storage(t);
  await assert.rejects(
    new SkillCheckouts(root, network.request).load([source]),
    {
      name: "SkillCheckoutError",
      message: /exceeds 2 MB compressed/,
    },
  );
  assert.equal(cancelled, true);
  assert.deepEqual(await readdir(root), []);
});

test("counts all expanded files and accepts the exact aggregate byte limit", async (t) => {
  const markdown = skill("sample");
  const padding = Buffer.alloc(2_000_000 - markdown.length, 65);
  const exact = archive({
    "prefix/skills/sample/SKILL.md": markdown,
    "prefix/padding": padding,
  });
  const over = archive({
    "prefix/skills/sample/SKILL.md": markdown,
    "prefix/padding": padding,
    "prefix/extra": Buffer.from("x"),
  });
  const network = github({
    [`${zipUrl}${first}`]: () => new Response(exact),
    [`${zipUrl}${second}`]: () => new Response(over),
  });
  const root = await storage(t);
  const checkouts = new SkillCheckouts(root, network.request);
  assert.deepEqual(await checkouts.load([source]), [
    {
      name: "sample",
      description: "Use sample.",
      content: markdown.toString(),
    },
  ]);
  await assert.rejects(checkouts.load([{ ...source, revision: second }]), {
    name: "SkillCheckoutError",
    message: /expanded skill repository exceeds 2 MB/,
  });
  assert.deepEqual(await readdir(root), [`${first}.json`]);
});

test("rejects understated expanded sizes without publishing an index and can retry the same commit", async (t) => {
  const lying = archive({ "prefix/padding": Buffer.alloc(2_000_001, 65) });
  const central = lying.readUInt32LE(lying.length - 6);
  assert.equal(lying.readUInt16LE(8), 8);
  lying.writeUInt32LE(8, 22);
  lying.writeUInt32LE(8, central + 24);
  let contents = lying;
  const network = github({
    [`${zipUrl}${first}`]: () => new Response(contents),
  });
  const root = await storage(t);
  const checkouts = new SkillCheckouts(root, network.request);
  await assert.rejects(checkouts.load([source]), invalidArchive);
  assert.deepEqual(await readdir(root), []);
  contents = valid;
  assert.deepEqual(
    (await checkouts.load([source])).map(({ name }) => name),
    ["sample"],
  );
});

test("rejects ambiguous ZIP paths, inconsistent local headers, and incorrect checksums", async (t) => {
  const mismatch = Buffer.from(valid);
  mismatch.write("Z", 30);
  const badChecksum = archive({
    "prefix/plain": [Buffer.from("hello"), { level: 0, mtime }],
  });
  const fileDataStart =
    30 + badChecksum.readUInt16LE(26) + badChecksum.readUInt16LE(28);
  badChecksum[fileDataStart] ^= 1;
  const cases = [
    archive({ "prefix/../skills/sample/SKILL.md": skill("sample") }),
    archive({
      "prefix/file": Buffer.from("file"),
      "prefix/file/sub/SKILL.md": skill("sub"),
    }),
    archive({
      "prefix/first": Buffer.from("a"),
      "other/second": Buffer.from("b"),
    }),
    mismatch,
    badChecksum,
  ];
  const root = await storage(t);
  for (const contents of cases) {
    const network = github({
      [`${zipUrl}${first}`]: () => new Response(contents),
    });
    await assert.rejects(
      new SkillCheckouts(root, network.request).load([source]),
      SkillCheckoutError,
    );
  }
  assert.deepEqual(await readdir(root), []);
});
