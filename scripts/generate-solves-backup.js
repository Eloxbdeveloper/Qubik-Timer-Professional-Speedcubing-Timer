import { randomUUID } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";

import { scrambleLocal } from "../src/scrambler/scramble_local.js";
import { buildExportPayload } from "../src/domain/export/export_builder.js";
import { validateImportPayload } from "../src/domain/export/import_validator.js";
import {
  isValidCombo,
  listModalities,
  EVENTS,
  MODALITY,
  MODALITY_LABELS,
} from "../src/domain/constants.js";

const DEFAULT_CONFIG = Object.freeze({
  count: 5000,
  event: "3x3x3",
  modality: MODALITY.STANDARD,
  sessionName: "Session 1",
  minTimeMs: 15_000,
  maxTimeMs: 60_000,
  outputDir: "output",
});

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const result = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const next = args[i + 1];

    if (arg === "-n") {
      const value = Number(next);
      if (!Number.isInteger(value) || value <= 0) {
        throw new Error(`Invalid value for -n: "${next}". Must be a positive integer.`);
      }
      result.count = value;
      i++;
    } else if (arg === "-e") {
      if (next === undefined || next.startsWith("-")) {
        throw new Error(`Missing value for -e option.`);
      }
      result.event = next;
      i++;
    } else if (arg === "-m") {
      if (next === undefined || next.startsWith("-")) {
        throw new Error(`Missing value for -m option.`);
      }
      result.modality = next;
      i++;
    } else if (arg === "-h" || arg === "--help") {
      result.help = true;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return result;
}

function buildConfig(args) {
  const event = args.event ?? DEFAULT_CONFIG.event;
  const modality = args.modality ?? DEFAULT_CONFIG.modality;

  if (!isValidCombo(event, modality)) {
    const validModalities = listModalities(event);
    const eventList = EVENTS.join(", ");

    if (!EVENTS.includes(event)) {
      throw new Error(
        `Invalid event "${event}". Supported events: ${eventList}`,
      );
    }

    const modalityList = Object.values(MODALITY).join(", ");
    throw new Error(
      `Invalid modality "${modality}" for event "${event}". ` +
        `Valid modalities for this event: ${validModalities.join(", ") || "none"}. ` +
        `All modality values: ${modalityList}`,
    );
  }

  return {
    ...DEFAULT_CONFIG,
    ...args,
    event,
    modality,
  };
}

function printHelp() {
  const eventList = EVENTS.join(", ");
  const modalityList = Object.values(MODALITY).join(", ");

  console.log(`
Usage: npm run generate-solves -- [options]

Options:
  -n <number>   Number of solves to generate (default: ${DEFAULT_CONFIG.count})
  -e <event>    Event name (default: ${DEFAULT_CONFIG.event})
  -m <modality> Modality name (default: ${DEFAULT_CONFIG.modality})
  -h, --help    Show this help message

Supported events: ${eventList}
Supported modalities: ${modalityList}

Examples:
  npm run generate-solves
  npm run generate-solves -- -n 10000
  npm run generate-solves -- -e 4x4x4 -m blindfolded -n 500
`);
}

function generateScrambles(count, event, modality) {
  const scrambles = [];
  const seen = new Set();

  for (let i = 0; i < count; i++) {
    let scramble = scrambleLocal(event, modality);
    // Resample on the astronomically unlikely collision.
    while (seen.has(scramble)) {
      scramble = scrambleLocal(event, modality);
    }
    scrambles.push(scramble);
    seen.add(scramble);

    if (i % 100 === 0 || i === count - 1) {
      process.stdout.write(`\rGenerating scrambles: ${i + 1}/${count}`);
    }
  }

  process.stdout.write("\n");
  return scrambles;
}

function generateSolves(scrambles, config, startDate, endDate) {
  const timeRange = config.maxTimeMs - config.minTimeMs;
  const dateRange = endDate - startDate;
  const usedUuids = new Set();

  return scrambles.map((scramble) => {
    let id = randomUUID();
    while (usedUuids.has(id)) {
      id = randomUUID();
    }
    usedUuids.add(id);

    const timeMs = randomInt(config.minTimeMs, config.maxTimeMs);
    const createdAt = Math.floor(startDate + Math.random() * dateRange);

    return {
      id,
      event: config.event,
      modality: config.modality,
      sessionName: config.sessionName,
      timeMs,
      scramble,
      penalty: null,
      createdAt,
      updatedAt: createdAt,
    };
  });
}

function buildOutputFileName(config) {
  return `qubik-${config.count}-solves-${config.event}-${config.modality}.json`;
}

async function main() {
  const args = parseArgs(process.argv);

  if (args.help) {
    printHelp();
    return;
  }

  const config = buildConfig(args);
  const outputFile = buildOutputFileName(config);

  const now = Date.now();
  const oneYearAgo = now - 365 * 24 * 60 * 60 * 1000;

  const session = {
    event: config.event,
    modality: config.modality,
    name: config.sessionName,
    createdAt: oneYearAgo,
    updatedAt: now,
  };

  console.log(
    `Creating ${config.count} solves for ${config.event} ${config.modality} (${config.sessionName})`,
  );

  const scrambles = generateScrambles(config.count, config.event, config.modality);
  const solves = generateSolves(scrambles, config, oneYearAgo, now);

  // Realistic chronological order for session listings.
  solves.sort((a, b) => a.createdAt - b.createdAt);

  const payload = buildExportPayload({
    sessions: [session],
    solves,
    exportedAt: now,
  });

  // Ensure the payload is 100% valid before writing it to disk.
  validateImportPayload(payload);

  await mkdir(config.outputDir, { recursive: true });
  const outputPath = `${config.outputDir}/${outputFile}`;
  await writeFile(outputPath, JSON.stringify(payload, null, 2));

  console.log(`\nBackup written to: ${outputPath}`);
  console.log(`Sessions: ${payload.sessions.length}`);
  console.log(`Solves: ${payload.solves.length}`);
  console.log(`Unique UUIDs: ${new Set(payload.solves.map((s) => s.id)).size}`);
  console.log(
    `Unique scrambles: ${new Set(payload.solves.map((s) => s.scramble)).size}`,
  );
  console.log(`Time range: ${config.minTimeMs}ms - ${config.maxTimeMs}ms`);
  console.log(
    `Date range: ${new Date(oneYearAgo).toISOString()} - ${new Date(now).toISOString()}`,
  );
}

main().catch((error) => {
  console.error("Failed to generate backup:", error.message);
  process.exit(1);
});
