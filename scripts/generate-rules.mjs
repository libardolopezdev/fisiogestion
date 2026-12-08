#!/usr/bin/env node
/**
 * Script de generación de reglas Firestore desde la plantilla firestore.rules.template.
 * 
 * - 'test' o 'dev' (por defecto): Genera firestore.test.rules con el UID de prueba (dev-fisiogestion-owner-uid).
 *   Este archivo es exclusivo para pruebas locales y emulador, y nunca sobreescribe el archivo de producción.
 * - 'real' o 'prod': Genera firestore.rules con el UID real del propietario (JT5auGPr5NQi9Oar4pOrtRI5zRD3 o variable OWNER_UID).
 */

import fs from "node:fs";
import path from "node:path";

const REAL_UIDS = [
  "JT5auGPr5NQi9Oar4pOrtRI5zRD3",
  "lCnMBus3IHXoMczoYxk6SmSiGpy2",
  "CaHv1IKbt5NAoh5qdjexkbxZ6tS2",
];
const DEV_UIDS = ["dev-fisiogestion-owner-uid"];

const mode = (process.argv[2] || "test").toLowerCase();
const templatePath = path.resolve(process.cwd(), "firestore.rules.template");

if (!fs.existsSync(templatePath)) {
  console.error(`Error: No se encontró la plantilla en ${templatePath}`);
  process.exit(1);
}

const templateContent = fs.readFileSync(templatePath, "utf8");

function renderRules(content, uids) {
  const formattedUids = uids.map((uid) => `"${uid}"`).join(", ");
  return content
    .replace(/__OWNER_UIDS__/g, formattedUids)
    .replace(/__OWNER_UID__/g, uids[0]);
}

if (mode === "real" || mode === "prod") {
  const outputPath = path.resolve(process.cwd(), "firestore.rules");
  const generatedContent = renderRules(templateContent, REAL_UIDS);
  fs.writeFileSync(outputPath, generatedContent, "utf8");
  console.log(`[firestore.rules] Generado para despliegue en la nube con UIDs reales: ${REAL_UIDS.join(", ")}`);
} else {
  // Modo test/dev: genera archivo separado firestore.test.rules
  const testOutputPath = path.resolve(process.cwd(), "firestore.test.rules");
  const testGeneratedContent = renderRules(templateContent, DEV_UIDS);
  fs.writeFileSync(testOutputPath, testGeneratedContent, "utf8");
  console.log(`[firestore.test.rules] Generado para emulador y pruebas con UID de prueba: ${DEV_UIDS.join(", ")}`);

  // Si no existe firestore.rules para el arranque inicial del emulador, crearlo también como fallback
  const rulesPath = path.resolve(process.cwd(), "firestore.rules");
  if (!fs.existsSync(rulesPath)) {
    fs.writeFileSync(rulesPath, testGeneratedContent, "utf8");
  }
}
