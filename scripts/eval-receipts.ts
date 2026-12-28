import { readdirSync, readFileSync } from "node:fs";
import { basename, extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { CONTRACT_VERSION, type ReceiptImageMimeType, type ReceiptReadOutput } from "../src/core/reader/contract";
import { scoreReceipt, summarizeEval, type ReceiptScore } from "../src/core/reader/eval";
import { normalizeReceiptOutput } from "../src/core/reader/normalize";
import { resolveScanReader } from "../src/lib/scan/resolve-reader";

const IMAGE_TYPES: Record<string, ReceiptImageMimeType> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export function assertExternalReceiptDir(dir: string, repoRoot = process.cwd()): void {
  const resolvedDir = resolve(dir);
  const resolvedRoot = resolve(repoRoot);
  if (resolvedDir === resolvedRoot || resolvedDir.startsWith(resolvedRoot + sep)) {
    throw new Error("Receipt eval directory must stay outside the repo");
  }
}

export function loadEvalCases(dir: string): Array<{
  id: string;
  imagePath: string;
  mimeType: ReceiptImageMimeType;
  truth: ReceiptReadOutput;
}> {
  assertExternalReceiptDir(dir);
  const files = readdirSync(dir);
  const cases = [];
  for (const file of files) {
    const ext = extname(file).toLowerCase();
    const mimeType = IMAGE_TYPES[ext];
    if (!mimeType) continue;
    const id = basename(file, ext);
    const truthPath = join(dir, `${id}.json`);
    const truth = normalizeReceiptOutput(JSON.parse(readFileSync(truthPath, "utf8")));
    cases.push({
      id,
      imagePath: join(dir, file),
      mimeType,
      truth,
    });
  }
  return cases.sort((a, b) => a.id.localeCompare(b.id));
}

const PARALLEL_RECEIPTS = 3;
const RETRY_WAITS_MS = [5_000, 15_000, 30_000];

/** Retries rate limits, timeouts and brief outages. */
export async function withRetry<T>(
  run: () => Promise<T>,
  wait: (ms: number) => Promise<unknown> = (ms) => new Promise((done) => setTimeout(done, ms)),
): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (attempt >= RETRY_WAITS_MS.length || !/status (429|5\d\d)|timeout/i.test(message)) throw error;
      console.log(`  retrying after: ${message}`);
      await wait(RETRY_WAITS_MS[attempt]);
    }
  }
}

export async function runEval(dir: string): Promise<void> {
  const cases = loadEvalCases(dir);
  const reader = resolveScanReader(process.env);
  if (!reader) throw new Error("No reader key found. Add one to .env.local, such as GEMINI_API_KEY.");
  console.log(`Reader: ${reader.provider}, ${cases.length} receipts, 2 reads each`);

  const scores: ReceiptScore[] = [];
  const failed: string[] = [];
  const queue = [...cases];
  const worker = async () => {
    for (let evalCase = queue.shift(); evalCase; evalCase = queue.shift()) {
      const input = {
        contractVersion: CONTRACT_VERSION,
        images: [
          { mimeType: evalCase.mimeType, bytes: new Uint8Array(readFileSync(evalCase.imagePath)) },
        ],
      };
      let seconds = "";
      const timedRead = async () => {
        const started = Date.now();
        const read = await reader.read(input);
        seconds = ((Date.now() - started) / 1000).toFixed(1);
        return read;
      };
      let first: ReceiptReadOutput;
      let second: ReceiptReadOutput;
      try {
        first = await withRetry(timedRead);
        second = await withRetry(timedRead);
      } catch (error) {
        failed.push(evalCase.id);
        console.log(`${evalCase.id}: NOT SCORED | ${error instanceof Error ? error.message : error}`);
        continue;
      }
      const score = scoreReceipt({ truth: evalCase.truth, first, second });
      scores.push(score);
      const verdict = score.wrongButPassedChecks
        ? "SILENT MISTAKE"
        : score.fullyCorrect
          ? "correct"
          : "wrong, but flagged";
      console.log(
        `${evalCase.id}: ${verdict} | wrong lines ${score.wrongLines}, missing or invented ${score.missingOrInventedLines}, asked ${score.asked}, runs agree ${score.runsAgree}, ${seconds}s`,
      );
      if (!score.fullyCorrect) console.log(`  read: ${JSON.stringify(first)}`);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_RECEIPTS }, worker));

  const summary = summarizeEval(scores);
  console.log(JSON.stringify(summary, null, 2));
  console.log(
    failed.length > 0
      ? `INCOMPLETE: no result for ${failed.join(", ")}.`
      : summary.wrongButPassedChecks === 0
      ? "PASS: no silent mistakes. Twenty receipts are too few to publish an accuracy claim."
      : `FAIL: ${summary.wrongButPassedChecks} silent mistakes. The bar is zero.`,
  );
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (invokedDirectly) {
  const dir = process.argv[2];
  if (!dir) {
    console.error("Usage: npm run eval:receipts -- /absolute/path/outside/the/repo");
    process.exit(1);
  }
  runEval(dir).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
