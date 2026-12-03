import fs from "node:fs";
import path from "node:path";

const ROOT_DIR = process.cwd();

const REQUIRED_FILES = [
  "AGENTS.md",
  "docs/glossary.md",
  "docs/requirements.md",
  "docs/architecture/README.md",
  "docs/architecture/backend.md",
  "docs/architecture/frontend.md",
  "docs/architecture/data-model.md",
  "docs/architecture/decisions.md",
  "docs/features/gamification.md",
  "docs/features/expiry-and-lots.md",
  "docs/features/clear-bin.md",
  "data/seed.json",
];

const QTY_PATTERN = /\bqty\b|_qty\b/i;
const QTY_ALLOWLIST =
  /never `qty`|no `qty`|zero `qty`|\\bqty\\b|_qty\\b|\(\^\|_\)qty\(\$\|_\)/i;

const REQUIRED_ROLES = [
  "manager",
  "administrator",
  "receiver",
  "picker",
  "packer",
  "labeler",
];

const REQUIRED_ZONE_TYPES = [
  "receiving",
  "labeling",
  "storage",
  "packing",
  "consolidation",
];

const ALLOWED_LOCATION_KINDS = new Set(["bin", "drop", "container"]);
const ALLOWED_MOVEMENT_TYPES = new Set([
  "receive",
  "putaway",
  "transfer",
  "adjustment",
]);

function collectMarkdownFiles(dirPath) {
  if (!fs.existsSync(dirPath)) {
    return [];
  }
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectMarkdownFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      results.push(fullPath);
    }
  }
  return results;
}

function isPositiveNumberAtLeast(value, min) {
  return typeof value === "number" && Number.isFinite(value) && value >= min;
}

function isActiveItem(item) {
  return (
    Array.isArray(item.barcodes) &&
    item.barcodes.length > 0 &&
    isPositiveNumberAtLeast(item.widthMillimeters, 0.01) &&
    isPositiveNumberAtLeast(item.heightMillimeters, 0.01) &&
    isPositiveNumberAtLeast(item.lengthMillimeters, 0.01) &&
    isPositiveNumberAtLeast(item.weightGrams, 0.01) &&
    typeof item.photoUrl === "string" &&
    item.photoUrl.trim().length > 0
  );
}

const errors = [];

// 1. Check required files
for (const relPath of REQUIRED_FILES) {
  const absPath = path.join(ROOT_DIR, relPath);
  if (!fs.existsSync(absPath)) {
    errors.push(`Missing required file: ${relPath}`);
  }
}

// 2. Scan all markdown under docs/ and AGENTS.md for forbidden qty abbreviations
const markdownFiles = collectMarkdownFiles(path.join(ROOT_DIR, "docs"));
const agentsPath = path.join(ROOT_DIR, "AGENTS.md");
if (fs.existsSync(agentsPath)) {
  markdownFiles.push(agentsPath);
}

for (const filePath of markdownFiles) {
  const relPath = path.relative(ROOT_DIR, filePath).replaceAll("\\", "/");
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  lines.forEach((line, index) => {
    if (QTY_PATTERN.test(line) && !QTY_ALLOWLIST.test(line)) {
      errors.push(
        `Forbidden 'qty' abbreviation in ${relPath}:${index + 1}: ${line.trim()}`
      );
    }
  });
}

// 3. Validate docs/requirements.md
const requirementsPath = path.join(ROOT_DIR, "docs/requirements.md");
if (fs.existsSync(requirementsPath)) {
  const content = fs.readFileSync(requirementsPath, "utf8");
  const storyMatches = content.match(/\bAs an?\b/gi) ?? [];
  const givenMatches = content.match(/\*\*Given\*\*|\bGiven\b/g) ?? [];
  const whenMatches = content.match(/\*\*When\*\*|\bWhen\b/g) ?? [];
  const thenMatches = content.match(/\*\*Then\*\*|\bThen\b/g) ?? [];

  if (storyMatches.length < 6) {
    errors.push(
      `docs/requirements.md must contain at least 6 User Stories ("As a..."), found ${storyMatches.length}`
    );
  }
  if (
    givenMatches.length < 6 ||
    whenMatches.length < 6 ||
    thenMatches.length < 6
  ) {
    errors.push(
      `docs/requirements.md must contain at least 6 Given/When/Then blocks (found Given=${givenMatches.length}, When=${whenMatches.length}, Then=${thenMatches.length})`
    );
  }
  if (!/^#+\s+Out of Scope/im.test(content)) {
    errors.push("docs/requirements.md must contain an Out of Scope section");
  }
}

// 4. Validate docs/architecture/decisions.md contains ADR-001 through ADR-010
const decisionsPath = path.join(ROOT_DIR, "docs/architecture/decisions.md");
if (fs.existsSync(decisionsPath)) {
  const decisionsContent = fs.readFileSync(decisionsPath, "utf8");
  for (let num = 1; num <= 10; num++) {
    const adrId = `ADR-${String(num).padStart(3, "0")}`;
    if (!decisionsContent.includes(adrId)) {
      errors.push(`docs/architecture/decisions.md missing ${adrId}`);
    }
  }
}

// 5. Validate data/seed.json
const seedPath = path.join(ROOT_DIR, "data/seed.json");
if (fs.existsSync(seedPath)) {
  let seed;
  try {
    seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
  } catch (err) {
    errors.push(`data/seed.json is invalid JSON: ${err.message}`);
  }

  if (seed && typeof seed === "object") {
    if (
      !seed.organization ||
      typeof seed.organization.name !== "string" ||
      seed.organization.name.trim().length === 0 ||
      seed.organization.slug !== "demo-warehouse"
    ) {
      errors.push(
        'data/seed.json organization must have non-empty name and slug === "demo-warehouse"'
      );
    }

    if (!Array.isArray(seed.warehouses) || seed.warehouses.length !== 1) {
      errors.push("data/seed.json must contain exactly 1 warehouse");
    }
    const warehouseCodes = new Set(
      (seed.warehouses ?? []).map((warehouse) => warehouse.code)
    );

    if (!Array.isArray(seed.zones)) {
      errors.push("data/seed.json must contain zones[]");
    } else {
      const zoneTypesPresent = new Set(seed.zones.map((zone) => zone.type));
      for (const zoneType of REQUIRED_ZONE_TYPES) {
        if (!zoneTypesPresent.has(zoneType)) {
          errors.push(`data/seed.json missing zone type: ${zoneType}`);
        }
      }
      for (const zone of seed.zones) {
        if (!warehouseCodes.has(zone.warehouseCode)) {
          errors.push(
            `data/seed.json zone ${zone.code} references unknown warehouseCode ${zone.warehouseCode}`
          );
        }
      }
    }

    const zoneByCode = new Map(
      (seed.zones ?? []).map((zone) => [zone.code, zone])
    );

    if (!Array.isArray(seed.locations)) {
      errors.push("data/seed.json must contain locations[]");
    } else {
      for (const loc of seed.locations) {
        if (!warehouseCodes.has(loc.warehouseCode)) {
          errors.push(
            `data/seed.json location ${loc.code} references unknown warehouseCode ${loc.warehouseCode}`
          );
        }
        if (!zoneByCode.has(loc.zoneCode)) {
          errors.push(
            `data/seed.json location ${loc.code} references unknown zoneCode ${loc.zoneCode}`
          );
        }
        if (!ALLOWED_LOCATION_KINDS.has(loc.kind)) {
          errors.push(
            `data/seed.json location ${loc.code} has invalid kind ${loc.kind}`
          );
        }
      }

      const hasDefaultReceiving = seed.locations.some(
        (loc) =>
          loc.isDefaultReceiving === true &&
          zoneByCode.get(loc.zoneCode)?.type === "receiving"
      );
      const hasStorageBin = seed.locations.some(
        (loc) =>
          loc.kind === "bin" && zoneByCode.get(loc.zoneCode)?.type === "storage"
      );
      const hasDrop = seed.locations.some((loc) => loc.kind === "drop");
      const hasContainer = seed.locations.some(
        (loc) => loc.kind === "container"
      );
      const hasConsolidationBin = seed.locations.some(
        (loc) =>
          loc.kind === "bin" &&
          zoneByCode.get(loc.zoneCode)?.type === "consolidation"
      );

      if (!hasDefaultReceiving) {
        errors.push(
          "data/seed.json must have at least one default receiving location (isDefaultReceiving: true in receiving zone)"
        );
      }
      if (!hasStorageBin) {
        errors.push("data/seed.json must have at least one storage bin");
      }
      if (!hasDrop) {
        errors.push("data/seed.json must have at least one drop location");
      }
      if (!hasContainer) {
        errors.push(
          "data/seed.json must have at least one container (tote) location"
        );
      }
      if (!hasConsolidationBin) {
        errors.push(
          "data/seed.json must have at least one consolidation bin"
        );
      }
    }

    if (!Array.isArray(seed.members) || seed.members.length !== 6) {
      errors.push("data/seed.json must contain exactly 6 demo members");
    } else {
      const coveredRoles = new Set();
      for (const member of seed.members) {
        if (
          typeof member.hireDate !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(member.hireDate)
        ) {
          errors.push(
            `data/seed.json member ${member.username} missing ISO date hireDate (YYYY-MM-DD)`
          );
        }
        for (const role of member.roles ?? []) {
          coveredRoles.add(role);
        }
      }
      for (const role of REQUIRED_ROLES) {
        if (!coveredRoles.has(role)) {
          errors.push(
            `data/seed.json members must cover preset role: ${role}`
          );
        }
      }
    }

    if (!Array.isArray(seed.items) || seed.items.length < 2) {
      errors.push("data/seed.json must contain at least 2 items");
    } else {
      const hasUkrainian = seed.items.some((item) =>
        /[\u0400-\u04FF]/.test(item.name ?? "")
      );
      const hasEnglish = seed.items.some(
        (item) =>
          /[A-Za-z]/.test(item.name ?? "") &&
          !/[\u0400-\u04FF]/.test(item.name ?? "")
      );
      const hasActive = seed.items.some((item) => isActiveItem(item));
      const hasDraft = seed.items.some((item) => !isActiveItem(item));

      if (!hasUkrainian) {
        errors.push(
          "data/seed.json items must include at least one Ukrainian item name"
        );
      }
      if (!hasEnglish) {
        errors.push(
          "data/seed.json items must include at least one English item name"
        );
      }
      if (!hasActive) {
        errors.push(
          "data/seed.json items must include at least one Active item (barcode, width/height/length >= 0.01, weight >= 0.01, photoUrl)"
        );
      }
      if (!hasDraft) {
        errors.push(
          "data/seed.json items must include at least one Draft item (missing at least one operational field)"
        );
      }
    }

    if (!Array.isArray(seed.customers) || seed.customers.length < 2) {
      errors.push("data/seed.json must contain at least 2 customers");
    }

    const itemSkus = new Set((seed.items ?? []).map((item) => item.sku));
    const locationCodes = new Set(
      (seed.locations ?? []).map((loc) => loc.code)
    );
    const memberUsernames = new Set(
      (seed.members ?? []).map((member) => member.username)
    );

    if (
      !Array.isArray(seed.initialMovements) ||
      seed.initialMovements.length === 0
    ) {
      errors.push("data/seed.json must contain non-empty initialMovements[]");
    } else {
      const stockMap = new Map();
      for (const [idx, movement] of seed.initialMovements.entries()) {
        if (
          !Number.isInteger(movement.quantity) ||
          movement.quantity <= 0
        ) {
          errors.push(
            `data/seed.json initialMovements[${idx}] quantity must be a positive integer`
          );
        }
        if (!ALLOWED_MOVEMENT_TYPES.has(movement.type)) {
          errors.push(
            `data/seed.json initialMovements[${idx}] invalid type ${movement.type}`
          );
        }
        if (!warehouseCodes.has(movement.warehouseCode)) {
          errors.push(
            `data/seed.json initialMovements[${idx}] unknown warehouseCode ${movement.warehouseCode}`
          );
        }
        if (!itemSkus.has(movement.itemSku)) {
          errors.push(
            `data/seed.json initialMovements[${idx}] unknown itemSku ${movement.itemSku}`
          );
        }
        if (!memberUsernames.has(movement.actorUsername)) {
          errors.push(
            `data/seed.json initialMovements[${idx}] unknown actorUsername ${movement.actorUsername}`
          );
        }
        if (
          movement.fromLocationCode !== null &&
          !locationCodes.has(movement.fromLocationCode)
        ) {
          errors.push(
            `data/seed.json initialMovements[${idx}] unknown fromLocationCode ${movement.fromLocationCode}`
          );
        }
        if (
          movement.toLocationCode !== null &&
          !locationCodes.has(movement.toLocationCode)
        ) {
          errors.push(
            `data/seed.json initialMovements[${idx}] unknown toLocationCode ${movement.toLocationCode}`
          );
        }

        if (movement.fromLocationCode !== null) {
          const fromKey = `${movement.itemSku}@${movement.fromLocationCode}`;
          const nextStock = (stockMap.get(fromKey) ?? 0) - movement.quantity;
          if (nextStock < 0) {
            errors.push(
              `data/seed.json initialMovements[${idx}] causes negative stock for ${fromKey}`
            );
          }
          stockMap.set(fromKey, nextStock);
        }
        if (movement.toLocationCode !== null) {
          const toKey = `${movement.itemSku}@${movement.toLocationCode}`;
          stockMap.set(toKey, (stockMap.get(toKey) ?? 0) + movement.quantity);
        }
      }
    }
  }
}

if (errors.length > 0) {
  console.error("FAIL: docs and seed.json validation failed:");
  for (const err of errors) {
    console.error(` - ${err}`);
  }
  process.exit(1);
}

console.log("OK: all docs and seed.json checks passed");
