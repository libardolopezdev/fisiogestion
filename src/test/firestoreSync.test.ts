import { describe, it, expect, vi, beforeEach } from "vitest";
import { startRealtimeSync, stopRealtimeSync, isSyncing } from "@/lib/firestoreSync";
import { db } from "@/lib/db";
import * as firestoreModule from "firebase/firestore";

vi.mock("firebase/firestore", async () => {
  const actual = await vi.importActual<typeof import("firebase/firestore")>("firebase/firestore");
  return {
    ...actual,
    collection: vi.fn((_fs: any, path: string) => ({ path })),
    onSnapshot: vi.fn(),
  };
});

describe("firestoreSync - Motor de Sincronización en Tiempo Real", () => {
  const mockOnSnapshot = vi.mocked(firestoreModule.onSnapshot);

  beforeEach(() => {
    stopRealtimeSync();
    vi.clearAllMocks();
  });

  it("inicia escuchadores para las colecciones indicadas y actualiza isSyncing()", () => {
    mockOnSnapshot.mockReturnValue(vi.fn());

    expect(isSyncing()).toBe(false);
    startRealtimeSync(["patients", "appointments"]);

    expect(mockOnSnapshot).toHaveBeenCalledTimes(2);
    expect(isSyncing()).toBe(true);
  });

  it("cancela el listener previo si se vuelve a iniciar para la misma tabla", () => {
    const unsubFirst = vi.fn();
    const unsubSecond = vi.fn();
    mockOnSnapshot.mockReturnValueOnce(unsubFirst).mockReturnValueOnce(unsubSecond);

    startRealtimeSync(["patients"]);
    expect(mockOnSnapshot).toHaveBeenCalledTimes(1);

    startRealtimeSync(["patients"]);
    expect(unsubFirst).toHaveBeenCalledTimes(1);
    expect(mockOnSnapshot).toHaveBeenCalledTimes(2);
  });

  it("procesa documentos modificados y agregados guardándolos en Dexie", async () => {
    let snapshotCallback: ((snap: any) => void) | null = null;
    mockOnSnapshot.mockImplementation((_col: any, onNext: any) => {
      snapshotCallback = onNext;
      return vi.fn();
    });

    startRealtimeSync(["patients"]);
    expect(snapshotCallback).toBeTypeOf("function");

    const putSpy = vi.spyOn(db().table("patients"), "put").mockResolvedValue("p1" as any);

    snapshotCallback!({
      docChanges: () => [
        {
          type: "added",
          doc: { id: "p1", data: () => ({ is_active: true, cipher_text: "abc", iv: "123" }) },
        },
        {
          type: "modified",
          doc: { id: "p2", data: () => ({ is_active: false, cipher_text: "def", iv: "456" }) },
        },
      ],
    });

    expect(putSpy).toHaveBeenCalledWith({
      id: "p1",
      is_active: true,
      cipher_text: "abc",
      iv: "123",
    });
    expect(putSpy).toHaveBeenCalledWith({
      id: "p2",
      is_active: false,
      cipher_text: "def",
      iv: "456",
    });
  });

  it("procesa documentos eliminados borrándolos de Dexie", async () => {
    let snapshotCallback: ((snap: any) => void) | null = null;
    mockOnSnapshot.mockImplementation((_col: any, onNext: any) => {
      snapshotCallback = onNext;
      return vi.fn();
    });

    startRealtimeSync(["appointments"]);

    const deleteSpy = vi
      .spyOn(db().table("appointments"), "delete")
      .mockResolvedValue(undefined as any);

    snapshotCallback!({
      docChanges: () => [
        {
          type: "removed",
          doc: { id: "app-1", data: () => ({}) },
        },
      ],
    });

    expect(deleteSpy).toHaveBeenCalledWith("app-1");
  });

  it("stopRealtimeSync cancela todos los escuchadores y marca isSyncing() en false", () => {
    const unsub1 = vi.fn();
    const unsub2 = vi.fn();
    mockOnSnapshot.mockReturnValueOnce(unsub1).mockReturnValueOnce(unsub2);

    startRealtimeSync(["patients", "appointments"]);
    expect(isSyncing()).toBe(true);

    stopRealtimeSync();

    expect(unsub1).toHaveBeenCalledTimes(1);
    expect(unsub2).toHaveBeenCalledTimes(1);
    expect(isSyncing()).toBe(false);
  });
});
