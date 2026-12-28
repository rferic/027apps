#!/usr/bin/env node
/**
 * Living-spec traceability gate.
 *
 * Reads every requirement declared in docs/specs/*.md (headings
 * `### REQ-<area>-NNN — title`, each with Given/When/Then criteria) and
 * compares them with docs/specs/traceability.json (requirement -> test files).
 *
 * Fails when:
 *   - a requirement has no test mapped;
 *   - traceability points to a requirement that does not exist in any spec;
 *   - a mapped test file does not exist;
 *   - a requirement has no Given/When/Then criteria;
 *   - an id is declared twice.
 *
 * Usage: node scripts/check-traceability.mjs [--root <dir>]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let root = path.resolve(scriptDir, "..");
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--root" && args[i + 1]) {
    root = path.resolve(args[i + 1]);
    i += 1;
  }
}

const specsDir = path.join(root, "docs/specs");
const traceabilityPath = path.join(specsDir, "traceability.json");
const errors = [];

const REQ_HEADING = /^#{2,4}\s+(REQ-[a-z0-9-]+-\d{3})\b(.*)$/;
const REQ_ID = /^REQ-[a-z0-9-]+-\d{3}$/;
const HEADING = /^#{1,4}\s+/;

/** Parse requirements from every spec file (README and templates excluded). */
function readRequirements() {
  const requirements = new Map();
  if (!fs.existsSync(specsDir)) {
    errors.push("missing docs/specs directory");
    return requirements;
  }
  const specFiles = fs
    .readdirSync(specsDir)
    .filter((name) => name.endsWith(".md") && name !== "README.md" && !name.startsWith("_"))
    .sort();
  if (specFiles.length === 0) {
    errors.push("no living spec files found in docs/specs");
    return requirements;
  }
  for (const name of specFiles) {
    const relative = `docs/specs/${name}`;
    const lines = fs.readFileSync(path.join(specsDir, name), "utf8").split("\n");
    let current = null;
    const flush = () => {
      if (!current) return;
      const body = current.lines.join("\n");
      for (const word of ["Given", "When", "Then"]) {
        if (!new RegExp(`\\b${word}\\b`).test(body)) {
          errors.push(`${relative}: ${current.id} is missing a ${word} criterion`);
        }
      }
      current = null;
    };
    for (const line of lines) {
      const match = line.match(REQ_HEADING);
      if (match) {
        flush();
        const id = match[1];
        if (!REQ_ID.test(id)) {
          errors.push(`${relative}: invalid requirement id ${id}`);
        }
        if (requirements.has(id)) {
          errors.push(`${relative}: duplicate requirement id ${id} (also in ${requirements.get(id).file})`);
        } else {
          requirements.set(id, { file: relative, lines: [] });
        }
        current = { id, lines: [] };
      } else if (current && HEADING.test(line)) {
        flush();
      } else if (current) {
        current.lines.push(line);
      }
    }
    flush();
  }
  return requirements;
}

const requirements = readRequirements();

let traceability = null;
if (!fs.existsSync(traceabilityPath)) {
  errors.push("missing docs/specs/traceability.json");
} else {
  try {
    traceability = JSON.parse(fs.readFileSync(traceabilityPath, "utf8"));
  } catch (error) {
    errors.push(`invalid JSON in docs/specs/traceability.json: ${error.message}`);
  }
}

if (traceability) {
  if (traceability.version !== 1) {
    errors.push("docs/specs/traceability.json must declare version: 1");
  }
  const map = traceability.requirements;
  if (!map || typeof map !== "object" || Array.isArray(map)) {
    errors.push("docs/specs/traceability.json must have a requirements object");
  } else {
    for (const [id, tests] of Object.entries(map)) {
      if (!requirements.has(id)) {
        errors.push(`traceability maps ${id}, which is not declared in any living spec`);
      }
      if (!Array.isArray(tests) || tests.length === 0) {
        errors.push(`${id} has no test mapped in traceability.json`);
        continue;
      }
      for (const testPath of tests) {
        if (typeof testPath !== "string" || testPath.trim() === "") {
          errors.push(`${id} has an empty test path in traceability.json`);
          continue;
        }
        const absolute = path.join(root, testPath);
        if (!fs.existsSync(absolute)) {
          errors.push(`${id} maps missing test file: ${testPath}`);
        }
      }
    }
    for (const id of requirements.keys()) {
      if (!(id in map)) {
        errors.push(`${id} has no test mapped in traceability.json`);
      }
    }
  }
}

if (errors.length > 0) {
  for (const error of errors) console.error(`error: ${error}`);
  process.exit(1);
}

console.log(
  `Traceability check passed (${requirements.size} requirements, each covered by existing tests).`,
);
