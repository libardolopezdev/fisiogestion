#!/usr/bin/env node
/**
 * Script de despliegue de reglas Firestore para fisiogestion-dev-2592d.
 * 
 * 1. Lee firestore.rules.template con el marcador __OWNER_UID__.
 * 2. Genera firestore.rules con el UID real del propietario (JT5auGPr5NQi9Oar4pOrtRI5zRD3 o variable de entorno).
 * 3. Ejecuta exactamente:
 *    firebase deploy --only firestore:rules --project fisiogestion-dev-2592d
 */

import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const TARGET_PROJECT = "fisiogestion-dev-2592d";
const REAL_UIDS = [
  "JT5auGPr5NQi9Oar4pOrtRI5zRD3",
  "lCnMBus3IHXoMczoYxk6SmSiGpy2",
];

const templatePath = path.resolve(process.cwd(), "firestore.rules.template");
const rulesPath = path.resolve(process.cwd(), "firestore.rules");

if (!fs.existsSync(templatePath)) {
  console.error(`Error: No se encontró la plantilla de reglas en ${templatePath}`);
  process.exit(1);
}

// 1. Generar firestore.rules con los UIDs reales
const templateContent = fs.readFileSync(templatePath, "utf8");
const formattedUids = REAL_UIDS.map((uid) => `"${uid}"`).join(", ");
const rulesWithRealUid = templateContent
  .replace(/__OWNER_UIDS__/g, formattedUids)
  .replace(/__OWNER_UID__/g, REAL_UIDS[0]);
fs.writeFileSync(rulesPath, rulesWithRealUid, "utf8");

console.log(`✓ Reglas generadas para el proyecto ${TARGET_PROJECT} con UIDs de propietarios: ${REAL_UIDS.join(", ")}`);
console.log(`✓ Archivo de reglas listo: ${rulesPath}`);

const deployCommand = `firebase deploy --only firestore:rules --project ${TARGET_PROJECT}`;

console.log("\n=======================================================");
console.log("COMANDO EXACTO DE DESPLIEGUE:");
console.log(`  ${deployCommand}`);
console.log("=======================================================\n");

// Si se pasa flag --execute, corre el comando
if (process.argv.includes("--execute")) {
  console.log(`Ejecutando despliegue en Firebase Cloud (${TARGET_PROJECT})...\n`);
  try {
    execSync(deployCommand, { stdio: "inherit" });
    console.log("\n✓ Despliegue de reglas completado con éxito.");
  } catch (err) {
    console.error("\n❌ Error durante el despliegue de reglas:", err.message);
    process.exit(1);
  }
} else {
  console.log("Modo de preparación completado. Para desplegar en la nube ejecute:");
  console.log(`  node scripts/deploy-rules.mjs --execute`);
  console.log("  o directamente:");
  console.log(`  ${deployCommand}\n`);
}
