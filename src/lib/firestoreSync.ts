/**
 * Motor de Sincronización en Tiempo Real Multi-dispositivo para FisioGestión
 * Mantiene la caché local de IndexedDB (Dexie) sincronizada con Cloud Firestore
 * mediante escuchadores en tiempo real (onSnapshot).
 */

import { onSnapshot, collection, type QuerySnapshot, type Unsubscribe } from "firebase/firestore";
import { getFirestoreInstance } from "./firebase";
import { db, type TableName, SCHEMA } from "./db";

export { SCHEMA };

const activeListeners = new Map<TableName, Unsubscribe>();

/**
 * Inicia escuchadores en tiempo real para las tablas indicadas.
 * Los documentos remotos (cifrados) se reflejan inmediatamente en la caché local de Dexie.
 */
export function startRealtimeSync(tables: TableName[]): void {
  for (const t of tables) {
    // Si ya existe un listener para esa tabla, cancelarlo antes de crear uno nuevo
    const existingUnsub = activeListeners.get(t);
    if (existingUnsub) {
      try {
        existingUnsub();
      } catch (err) {
        console.warn(`Error al cancelar listener previo de Firestore para '${t}':`, err);
      }
      activeListeners.delete(t);
    }

    try {
      const colRef = collection(getFirestoreInstance(), t);
      const unsub = onSnapshot(
        colRef,
        (snapshot: QuerySnapshot) => {
          snapshot.docChanges().forEach((change) => {
            const doc = change.doc;
            if (change.type === "removed") {
              db()
                .table(t)
                .delete(doc.id)
                .catch((err) => {
                  console.warn(`Error al eliminar registro en caché local (${t}/${doc.id}):`, err);
                });
            } else {
              db()
                .table(t)
                .put({ id: doc.id, ...doc.data() })
                .catch((err) => {
                  console.warn(`Error al actualizar caché local (${t}/${doc.id}):`, err);
                });
            }
          });
        },
        (error) => {
          console.warn(`Error en listener onSnapshot para colección '${t}':`, error);
        },
      );

      activeListeners.set(t, unsub);
    } catch (err) {
      console.warn(`Error al iniciar listener onSnapshot para colección '${t}':`, err);
    }
  }
}

/**
 * Detiene todos los escuchadores en tiempo real activos y limpia el registro.
 */
export function stopRealtimeSync(): void {
  for (const [t, unsub] of activeListeners.entries()) {
    try {
      unsub();
    } catch (err) {
      console.warn(`Error al detener listener onSnapshot para tabla '${t}':`, err);
    }
  }
  activeListeners.clear();
}

/**
 * Retorna true si existe al menos un listener de sincronización activo.
 */
export function isSyncing(): boolean {
  return activeListeners.size > 0;
}
