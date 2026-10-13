#!/usr/bin/env node
/**
 * Script de generación de reglas Firestore desde la plantilla firestore.rules.template.
 * Sustituye __OWNER_UID__ por el UID correspondiente:
 * - 'dev': UID de pruebas locales (dev-fisiogestion-owner-uid)
 * - 'real': UID real de producción (JT5auGPr5NQi9Oar4pOrtRI5zRD3 o variable de entorno)
 */

import fs from "node:fs";
import path from "node:path";

const REAL_UID = process.env.OWNER_UID || process.env.VITE_OWNER_UID || "JT5auGPr5NQi9Oar4pOrtRI5zRD3";
const DEV_UID = "dev-fisiogestion-owner-uid";

const mode = process.argv[2] || "dev";
let targetUid = DEV_UID;

if (mode === "real" || mode === "prod") {
  targetUid = REAL_UID;
} else if (mode !== "dev" && mode.length > 5) {
  targetUid = mode;
}

const templatePath = path.resolve(process.cwd(), "firestore.rules.template");
const outputPath = path.resolve(process.cwd(), "firestore.rules");

if (!fs.existsSync(templatePath)) {
  console.error(`Error: No se encontró la plantilla en ${templatePath}`);
  process.exit(1);
}

const templateContent = fs.readFileSync(templatePath, "utf8");
const generatedContent = templateContent.replace(/__OWNER_UID__/g, targetUid);

fs.writeFileSync(outputPath, generatedContent, "utf8");
console.log(`[firestore.rules] Generado exitosamente para UID: ${targetUid.slice(0, 4)}...${targetUid.slice(-4)} (Modo: ${mode})`);
