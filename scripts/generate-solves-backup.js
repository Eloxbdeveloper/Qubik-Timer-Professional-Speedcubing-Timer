import { randomUUID } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import { randomScrambleForEvent } from "cubing/scramble";

import { buildExportPayload } from "../src/domain/export/export_builder.js";
import { validateImportPayload } from "../src/domain/export/import_validator.js";

const CONFIG = Object.freeze({
  count: 25000,
  event: "3x3x3",
  modality: "standard",
  sessionName: "Session 1",
  minTimeMs: 15_000,
  maxTimeMs: 60_000,
  outputDir: "output",
  outputFile: "qubik-25000-solves-3x3x3.json",
  scrambleBatchSize: 50,
});

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

async function generateScrambles(count, batchSize) {
  const scrambles = [];
  const seen = new Set();

  for (let i = 0; i < count; i += batchSize) {
    const currentBatchSize = Math.min(batchSize, count - i);
    const batch = await Promise.all(
      Array.from({ length: currentBatchSize }, () =>
        randomScrambleForEvent("333"),
      ),
    );

    for (const scramble of batch) {
      const text = scramble.toString();
      // Resample on the astronomically unlikely collision.
      if (seen.has(text)) {
        const replacement = await randomScrambleForEvent("333");
        scrambles.push(replacement.toString());
      } else {
        scrambles.push(text);
      }
      seen.add(scrambles[scrambles.length - 1]);
    }

    process.stdout.write(
      `\rGenerating scrambles: ${Math.min(i + batchSize, count)}/${count}`,
    );
  }

  process.stdout.write("\n");
  return scrambles;
}

function generateSolves(scrambles, startDate, endDate) {
  const timeRange = CONFIG.maxTimeMs - CONFIG.minTimeMs;
  const dateRange = endDate - startDate;
  const usedUuids = new Set();

  return scrambles.map((scramble) => {
    let id = randomUUID();
    while (usedUuids.has(id)) {
      id = randomUUID();
    }
    usedUuids.add(id);

    const timeMs = randomInt(CONFIG.minTimeMs, CONFIG.maxTimeMs);
    const createdAt = Math.floor(startDate + Math.random() * dateRange);

    return {
      id,
      event: CONFIG.event,
      modality: CONFIG.modality,
      sessionName: CONFIG.sessionName,
      timeMs,
      scramble,
      penalty: null,
      createdAt,
      updatedAt: createdAt,
    };
  });
}

async function main() {
  const now = Date.now();
  const oneYearAgo = now - 365 * 24 * 60 * 60 * 1000;

  const session = {
    event: CONFIG.event,
    modality: CONFIG.modality,
    name: CONFIG.sessionName,
    createdAt: oneYearAgo,
    updatedAt: now,
  };

  console.log(
    `Creating ${CONFIG.count} solves for ${CONFIG.event} ${CONFIG.modality} (${CONFIG.sessionName})`,
  );

  const scrambles = await generateScrambles(
    CONFIG.count,
    CONFIG.scrambleBatchSize,
  );
  const solves = generateSolves(scrambles, oneYearAgo, now);

  // Realistic chronological order for session listings.
  solves.sort((a, b) => a.createdAt - b.createdAt);

  const payload = buildExportPayload({
    sessions: [session],
    solves,
    exportedAt: now,
  });

  // Ensure the payload is 100% valid before writing it to disk.
  validateImportPayload(payload);

  await mkdir(CONFIG.outputDir, { recursive: true });
  const outputPath = `${CONFIG.outputDir}/${CONFIG.outputFile}`;
  await writeFile(outputPath, JSON.stringify(payload, null, 2));

  console.log(`\nBackup written to: ${outputPath}`);
  console.log(`Sessions: ${payload.sessions.length}`);
  console.log(`Solves: ${payload.solves.length}`);
  console.log(`Unique UUIDs: ${new Set(payload.solves.map((s) => s.id)).size}`);
  console.log(
    `Unique scrambles: ${new Set(payload.solves.map((s) => s.scramble)).size}`,
  );
  console.log(`Time range: ${CONFIG.minTimeMs}ms - ${CONFIG.maxTimeMs}ms`);
  console.log(
    `Date range: ${new Date(oneYearAgo).toISOString()} - ${new Date(now).toISOString()}`,
  );
}

main().catch((error) => {
  console.error("Failed to generate backup:", error);
  process.exit(1);
});
