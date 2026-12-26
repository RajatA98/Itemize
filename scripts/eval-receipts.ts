import { readdirSync, readFileSync } from "node:fs";
import { basename, extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { checkAddUp } from "../src/core/reader/addup";
import { CONTRACT_VERSION, type ReceiptImageMimeType, type ReceiptReadOutput } from "../src/core/reader/contract";
import { scoreReceipt, summarizeEval } from "../src/core/reader/eval";
import { createReceiptReader } from "../src/core/reader/factory";
import { normalizeReceiptOutput } from "../src/core/reader/normalize";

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

export async function runEval(dir: string): Promise<void> {
  const cases = loadEvalCases(dir);
  const reader = createReceiptReader(process.env);
  const scores = [];
  for (const evalCase of cases) {
    const bytes = new Uint8Array(readFileSync(evalCase.imagePath));
    const input = {
      contractVersion: CONTRACT_VERSION,
      images: [{ mimeType: evalCase.mimeType, bytes }],
    };
    const first = await reader.read(input);
    const second = await reader.read(input);
    const score = scoreReceipt({ truth: evalCase.truth, first, second });
    const addUp = checkAddUp(first);
    scores.push(score);
    console.log(
      `${evalCase.id}: fullyCorrect=${score.fullyCorrect} asked=${score.asked} addUp=${addUp.ok} runsAgree=${score.runsAgree}`,
    );
  }
  const summary = summarizeEval(scores);
  console.log("Summary for RECEIPT_READING.md:");
  console.log(JSON.stringify(summary, null, 2));
  console.log(
    "Twenty receipts can choose a starting model. They are too few to publish an accuracy claim.",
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
