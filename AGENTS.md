# Project notes for coding agents

- Currently, all app data lives in browser IndexedDB (Dexie) with AES-encrypted rows via src/lib/db.ts. The project must keep running at $0 cost.
- The app renders client-only inside <ClientOnly> in __root because data is local to the browser.
- Dev server runs on port 8080 on purpose: IndexedDB is stored per origin, so changing the port hides existing local data.
- Never commit real patient data, backups or .env files.
