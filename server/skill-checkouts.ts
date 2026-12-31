import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { crc32, createInflateRaw } from "node:zlib";
import { isScalar, parseDocument, visit } from "yaml";
import { fromBufferPromise, type Entry, type ZipFile } from "yauzl";
import { z } from "zod";
import type {
  PinnedSkillRepository,
  Skill,
  SkillRepository,
} from "../shared/skills.js";
import { createRateLimiter } from "./rate-limit.js";

const checkoutLimit = 2_000_000;
const frontmatterLimit = 16_384;
const commitHash = /^[a-f0-9]{40}$/i;
const skillName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const pathControl = /[\\\x00-\x1f\x7f]/;
const pathDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const skillDecoder = new TextDecoder("utf-8", { fatal: true });
const indexSchema = z.object({
  version: z.literal(1),
  skills: z.array(
    z.object({
      folder: z.string(),
      skill: z.object({
        name: z.string(),
        description: z.string(),
        content: z.string(),
      }),
    }),
  ),
});
type CheckoutIndex = z.infer<typeof indexSchema>;

export class SkillCheckoutError extends Error {
  override name = "SkillCheckoutError";
  readonly status: number;

  constructor(message: string, options?: ErrorOptions & { status?: number }) {
    super(message, options);
    this.status = options?.status ?? 400;
  }
}

function githubRepository(url: string): string {
  const match =
    /^(?:https:\/\/github\.com\/|git:\/\/github\.com\/|ssh:\/\/(?:git@)?github\.com\/|(?:git@)?github\.com:)([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9_.-]+)\/?$/i.exec(
      url,
    );
  const repo = match?.[2].replace(/\.git$/i, "");
  if (!match || !repo || repo === "." || repo === ".." || repo.length > 100) {
    throw new SkillCheckoutError("Use a public GitHub repository URL.");
  }
  return `${match[1]}/${repo}`.toLowerCase();
}

function validComponent(part: string): boolean {
  return (
    part !== "" && part !== "." && part !== ".." && !pathControl.test(part)
  );
}

function validateFolder(folder: string): void {
  if (folder && !folder.split("/").every(validComponent)) {
    throw new SkillCheckoutError("Use a repository-relative skills folder.");
  }
}

function refSegment(ref: string): string {
  if (
    !ref.split("/").every(validComponent) ||
    /[ ~^:?*]|\[|\.\.|@\{/.test(ref)
  ) {
    throw new SkillCheckoutError("Invalid GitHub revision.");
  }
  try {
    return encodeURIComponent(ref);
  } catch {
    throw new SkillCheckoutError("Invalid GitHub revision.");
  }
}

async function responseBytes(
  response: Response,
  limit: number,
  message: string,
): Promise<Buffer> {
  const body = response.body;
  if (!body) throw new SkillCheckoutError(message);
  if (Number(response.headers.get("content-length")) > limit) {
    await body.cancel().catch(() => {});
    throw new SkillCheckoutError(message);
  }
  const reader = body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => {});
        throw new SkillCheckoutError(message);
      }
      chunks.push(
        Buffer.from(value.buffer, value.byteOffset, value.byteLength),
      );
    }
  } catch (error) {
    if (error instanceof SkillCheckoutError) throw error;
    throw new SkillCheckoutError("Could not read the GitHub response.", {
      cause: error,
    });
  } finally {
    reader.releaseLock();
  }
  return chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, total);
}

function invalidArchive(): never {
  throw new SkillCheckoutError(
    "GitHub returned an invalid skill repository archive.",
  );
}

function oversizedArchive(): never {
  throw new SkillCheckoutError("The expanded skill repository exceeds 2 MB.");
}

function centralDirectory(archive: Buffer) {
  const end = archive.lastIndexOf("PK\x05\x06", archive.length - 22, "latin1");
  if (
    end < 0 ||
    end + 22 > archive.length ||
    end + 22 + archive.readUInt16LE(end + 20) !== archive.length
  ) {
    invalidArchive();
  }
  const start = archive.readUInt32LE(end + 16);
  const count = archive.readUInt16LE(end + 10);
  if (
    archive.readUInt32LE(end + 4) !== 0 ||
    archive.readUInt16LE(end + 8) !== count ||
    start + archive.readUInt32LE(end + 12) !== end ||
    count === 0xffff
  ) {
    invalidArchive();
  }
  return { start, end, count };
}

async function localData(
  archive: Buffer,
  zip: ZipFile,
  entry: Entry,
  directoryStart: number,
) {
  const offset = entry.relativeOffsetOfLocalHeader;
  if (
    offset + 30 > directoryStart ||
    !entry.canDecodeFileData() ||
    entry.generalPurposeBitFlag & ~0x080e
  ) {
    invalidArchive();
  }
  const header = await zip.readLocalFileHeaderPromise(entry);
  const start = header.fileDataStart;
  const end = start + entry.compressedSize;
  if (
    end > directoryStart ||
    !header.fileName.equals(entry.fileNameRaw) ||
    header.compressionMethod !== entry.compressionMethod ||
    header.generalPurposeBitFlag !== entry.generalPurposeBitFlag
  ) {
    invalidArchive();
  }
  const matches = (crc: number, compressed: number, expanded: number) =>
    crc === entry.crc32 &&
    compressed === entry.compressedSize &&
    expanded === entry.uncompressedSize;
  if (!(entry.generalPurposeBitFlag & 8)) {
    if (!matches(header.crc32, header.compressedSize, header.uncompressedSize))
      invalidArchive();
    return { start, end, next: end };
  }
  if (
    (header.crc32 || header.compressedSize || header.uncompressedSize) &&
    !matches(header.crc32, header.compressedSize, header.uncompressedSize)
  )
    invalidArchive();
  let descriptor = end;
  if (
    end + 16 <= directoryStart &&
    archive.readUInt32LE(end) === 0x08074b50 &&
    matches(
      archive.readUInt32LE(end + 4),
      archive.readUInt32LE(end + 8),
      archive.readUInt32LE(end + 12),
    )
  ) {
    descriptor += 4;
  }
  if (
    descriptor + 12 > directoryStart ||
    !matches(
      archive.readUInt32LE(descriptor),
      archive.readUInt32LE(descriptor + 4),
      archive.readUInt32LE(descriptor + 8),
    )
  ) {
    invalidArchive();
  }
  return { start, end, next: descriptor + 12 };
}

async function expandedEntry(
  data: Buffer,
  entry: Entry,
  remaining: number,
  keep: boolean,
) {
  if (entry.uncompressedSize > remaining) oversizedArchive();
  if (entry.compressionMethod === 0) {
    if (data.length !== entry.uncompressedSize || crc32(data) !== entry.crc32)
      invalidArchive();
    return { length: data.length, bytes: keep ? data : undefined };
  }
  const inflater = createInflateRaw();
  const chunks: Buffer[] = [];
  let length = 0;
  let checksum = 0;
  try {
    inflater.end(data);
    for await (const chunk of inflater as AsyncIterable<Buffer>) {
      length += chunk.length;
      if (length > remaining) oversizedArchive();
      if (length > entry.uncompressedSize) invalidArchive();
      checksum = crc32(chunk, checksum);
      if (keep) chunks.push(chunk);
    }
  } finally {
    inflater.destroy();
  }
  if (
    length !== entry.uncompressedSize ||
    checksum !== entry.crc32 ||
    inflater.bytesWritten !== data.length
  ) {
    invalidArchive();
  }
  const bytes = keep
    ? chunks.length === 1
      ? chunks[0]
      : Buffer.concat(chunks, length)
    : undefined;
  return { length, bytes };
}

function parseSkill(bytes: Buffer, directory: string): Skill | undefined {
  try {
    const text = skillDecoder.decode(bytes);
    const frontmatter = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*\r?\n/m.exec(
      text.slice(0, frontmatterLimit),
    );
    if (!frontmatter || frontmatter.index !== 0) return;
    const document = parseDocument(frontmatter[1], { uniqueKeys: false });
    if (document.errors.length || document.warnings.length) return;
    let valid = true;
    visit(document, {
      Map(_, map) {
        const keys = new Set<unknown>();
        for (const { key } of map.items) {
          if (!isScalar(key) || keys.has(key.value)) {
            valid = false;
            return visit.BREAK;
          }
          keys.add(key.value);
        }
      },
    });
    if (!valid) return;
    const name = document.get("name");
    const description = document.get("description");
    if (name !== directory || typeof description !== "string") return;
    const summary = description.trim();
    if (
      !summary ||
      summary.length > 1024 ||
      !text.slice(frontmatter[0].length).trim()
    )
      return;
    return { name: directory, description: summary, content: text };
  } catch {
    return;
  }
}

async function archiveIndex(archive: Buffer): Promise<CheckoutIndex> {
  const central = centralDirectory(archive);
  const zip = await fromBufferPromise(archive, {
    lazyEntries: true,
    strictFileNames: true,
  });
  const paths = new Map<string, boolean>();
  const ranges: { offset: number; next: number }[] = [];
  const skills: CheckoutIndex["skills"] = [];
  let expanded = 0;
  let centralCursor = central.start;
  let archiveRoot: string | undefined;
  try {
    if (zip.entryCount !== central.count) invalidArchive();
    for await (const entry of zip.eachEntry()) {
      centralCursor +=
        46 +
        entry.fileNameLength +
        entry.extraFieldLength +
        entry.fileCommentLength;
      const path = entry.fileName;
      const directory = path.endsWith("/");
      const key = directory ? path : `${path}/`;
      const parts = key.slice(0, -1).split("/");
      const mode = (entry.externalFileAttributes >>> 16) & 0o170000;
      if (
        centralCursor > central.end ||
        path !== pathDecoder.decode(entry.fileNameRaw) ||
        !parts.every(validComponent) ||
        paths.has(key) ||
        (parts.length === 1 && !directory) ||
        (directory && mode !== 0 && mode !== 0o040000) ||
        (!directory &&
          (mode === 0o040000 || (entry.externalFileAttributes & 0x10) !== 0))
      ) {
        invalidArchive();
      }
      archiveRoot ??= parts[0];
      if (parts[0] !== archiveRoot) invalidArchive();
      paths.set(key, directory);
      const name = parts.at(-2) ?? "";
      const candidate =
        !directory &&
        (mode === 0 || mode === 0o100000) &&
        parts.length >= 3 &&
        parts.at(-1) === "SKILL.md" &&
        name.length <= 64 &&
        skillName.test(name);
      const { start, end, next } = await localData(
        archive,
        zip,
        entry,
        central.start,
      );
      if (directory && entry.uncompressedSize !== 0) invalidArchive();
      ranges.push({ offset: entry.relativeOffsetOfLocalHeader, next });
      const { length, bytes } = await expandedEntry(
        archive.subarray(start, end),
        entry,
        checkoutLimit - expanded,
        candidate,
      );
      expanded += length;
      if (bytes) {
        const skill = parseSkill(bytes, name);
        if (skill) skills.push({ folder: parts.slice(1, -2).join("/"), skill });
      }
    }
    if (centralCursor !== central.end) invalidArchive();
    const keys = [...paths.keys()].sort();
    for (let i = 0; i + 1 < keys.length; i++) {
      if (!paths.get(keys[i]) && keys[i + 1].startsWith(keys[i]))
        invalidArchive();
    }
    let offset = 0;
    for (const range of ranges.sort((a, b) => a.offset - b.offset)) {
      if (range.offset !== offset) invalidArchive();
      offset = range.next;
    }
    if (offset !== central.start) invalidArchive();
  } finally {
    zip.close();
  }
  return {
    version: 1,
    skills: skills.sort((a, b) =>
      a.skill.name < b.skill.name ? -1 : a.skill.name > b.skill.name ? 1 : 0,
    ),
  };
}

const defaultBranchResponse = z.object({ default_branch: z.string().min(1) });
const commitResponse = z.object({ sha: z.string().regex(commitHash) });
const branchResponse = z.object({ name: z.string(), commit: commitResponse });

export class SkillCheckouts {
  private readonly pending = new Map<string, Promise<CheckoutIndex>>();
  private readonly apiRate = createRateLimiter();

  constructor(
    private readonly root: string,
    private readonly request: typeof fetch = fetch,
  ) {}

  async resolve(repository: SkillRepository): Promise<PinnedSkillRepository> {
    const url = repository.url.trim();
    const folder = repository.folder;
    const github = githubRepository(url);
    validateFolder(folder);
    const api = `https://api.github.com/repos/${github}`;
    const ref = repository.revision.trim();
    let revision: string;
    let branch: string | undefined;
    if (commitHash.test(ref)) {
      revision = await this.commit(api, ref.toLowerCase());
      if (revision !== ref.toLowerCase())
        throw new SkillCheckoutError(
          "GitHub returned a different commit than requested.",
        );
      branch = repository.branch;
    } else {
      const defaultBranch = !ref
        ? this.parseResponse(defaultBranchResponse, await this.api(api))
            .default_branch
        : undefined;
      const candidate =
        defaultBranch ??
        (ref.startsWith("refs/heads/")
          ? ref.slice("refs/heads/".length)
          : ref.startsWith("refs/")
            ? undefined
            : ref);
      const found =
        candidate !== undefined
          ? await this.api(`${api}/branches/${refSegment(candidate)}`, !!ref)
          : undefined;
      if (found !== undefined) {
        const result = this.parseResponse(branchResponse, found);
        if (result.name !== candidate)
          throw new SkillCheckoutError(
            "GitHub returned a different branch than requested.",
          );
        revision = result.commit.sha.toLowerCase();
        branch = result.name;
      } else {
        revision = await this.commit(api, ref);
      }
    }
    await this.checkout(github, revision);
    return { url, revision, folder, ...(branch ? { branch } : {}) };
  }

  async load(repositories: readonly PinnedSkillRepository[]): Promise<Skill[]> {
    const selected = new Map<string, Skill>();
    for (const repository of repositories) {
      const github = githubRepository(repository.url);
      validateFolder(repository.folder);
      if (!commitHash.test(repository.revision))
        throw new SkillCheckoutError("Skills need a pinned GitHub commit.");
      const index = await this.checkout(
        github,
        repository.revision.toLowerCase(),
      );
      for (const { folder, skill } of index.skills) {
        if (folder === repository.folder && !selected.has(skill.name))
          selected.set(skill.name, skill);
      }
    }
    return [...selected.values()];
  }

  private async githubRequest(
    url: string,
    accept: string,
    missing = false,
  ): Promise<Response> {
    let response: Response;
    try {
      response = await this.request(url, {
        headers: { accept },
        redirect: "error",
        credentials: "omit",
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      throw new SkillCheckoutError(
        "Could not fetch the public GitHub repository or revision.",
        { cause: error },
      );
    }
    if (
      !response.redirected &&
      (response.ok || (missing && response.status === 404))
    )
      return response;
    await response.body?.cancel().catch(() => {});
    throw new SkillCheckoutError(
      `GitHub could not open the requested public repository or revision (HTTP ${response.status}).`,
    );
  }

  private async api(url: string, missing = false): Promise<unknown> {
    if (!this.apiRate("github-skills", 60))
      throw new SkillCheckoutError(
        "GitHub skill repository limit reached. Try again in an hour.",
        { status: 429 },
      );
    const response = await this.githubRequest(
      url,
      "application/vnd.github+json",
      missing,
    );
    if (response.status === 404) {
      await response.body?.cancel().catch(() => {});
      return;
    }
    const bytes = await responseBytes(
      response,
      checkoutLimit,
      "The GitHub API response is too large or empty.",
    );
    try {
      return JSON.parse(bytes.toString("utf8"));
    } catch (error) {
      throw new SkillCheckoutError("GitHub returned an invalid API response.", {
        cause: error,
      });
    }
  }

  private parseResponse<T>(schema: z.ZodType<T>, value: unknown): T {
    const result = schema.safeParse(value);
    if (!result.success)
      throw new SkillCheckoutError("GitHub returned an invalid API response.");
    return result.data;
  }

  private async commit(api: string, ref: string): Promise<string> {
    const response = await this.api(`${api}/commits/${refSegment(ref)}`);
    return this.parseResponse(commitResponse, response).sha.toLowerCase();
  }

  private checkout(github: string, revision: string): Promise<CheckoutIndex> {
    const inFlight = this.pending.get(revision);
    if (inFlight) return inFlight;
    const pending = this.readOrDownload(github, revision).finally(() => {
      this.pending.delete(revision);
    });
    this.pending.set(revision, pending);
    return pending;
  }

  private async readOrDownload(
    github: string,
    revision: string,
  ): Promise<CheckoutIndex> {
    const target = join(this.root, `${revision}.json`);
    try {
      const cached = indexSchema.safeParse(
        JSON.parse(await readFile(target, "utf8")),
      );
      if (cached.success) return cached.data;
    } catch (error) {
      if (
        !(error instanceof SyntaxError) &&
        (error as NodeJS.ErrnoException).code !== "ENOENT"
      )
        throw error;
    }
    const response = await this.githubRequest(
      `https://codeload.github.com/${github}/zip/${revision}`,
      "application/zip",
    );
    const archive = await responseBytes(
      response,
      checkoutLimit,
      "The GitHub archive is empty or exceeds 2 MB compressed.",
    );
    let index: CheckoutIndex;
    try {
      index = await archiveIndex(archive);
    } catch (error) {
      if (error instanceof SkillCheckoutError) throw error;
      throw new SkillCheckoutError(
        "GitHub returned an invalid skill repository archive.",
        { cause: error },
      );
    }
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const temporary = join(this.root, `.pending-${crypto.randomUUID()}.json`);
    try {
      await writeFile(temporary, JSON.stringify(index), {
        flag: "wx",
        mode: 0o600,
      });
      await rename(temporary, target);
    } finally {
      await rm(temporary, { force: true });
    }
    return index;
  }
}
