import { useRef } from "react";
import SignatureCanvas from "react-signature-canvas";

const SignatureCanvasComponent = SignatureCanvas as unknown as React.ComponentType<any>;

interface SignaturePadProps {
  onSave: (signatureData: string) => void;
  onCancel: () => void;
}

export function SignaturePad({ onSave, onCancel }: SignaturePadProps) {
  const sigCanvas = useRef<any>(null);

  const handleClear = () => {
    sigCanvas.current?.clear();
  };

  const handleSave = () => {
    if (!sigCanvas.current) {
      alert("Error interno: el lienzo no está inicializado. Intente de nuevo.");
      return;
    }
    
    // Use the native underlying canvas directly to be extra safe
    try {
      if (sigCanvas.current.isEmpty()) {
        alert("Por favor proporcione una firma antes de guardar.");
        return;
      }
      
      const canvasObj = sigCanvas.current.getCanvas();
      if (!canvasObj) {
        alert("No se pudo procesar la firma.");
        return;
      }
      
      const dataURL = canvasObj.toDataURL("image/png");
      if (dataURL) {
        onSave(dataURL);
      } else {
        alert("Error al procesar la imagen de la firma.");
      }
    } catch (e: any) {
      alert("Ocurrió un error al procesar la firma: " + e.message);
    }
  };

  return (
    <div className="flex flex-col items-center gap-4 w-full">
      <div className="bg-white border-2 border-dashed border-border/80 rounded-xl overflow-hidden w-full max-w-[500px] touch-none">
        <SignatureCanvasComponent
          ref={(ref: any) => { if (ref) sigCanvas.current = ref; }}
          canvasProps={{
            className: "w-full h-[200px] cursor-crosshair touch-none",
            style: { width: '100%', height: '200px' }
          }}
          backgroundColor="white"
          penColor="#0B3D91" // Main blue
        />
      </div>
      <div className="flex gap-2 justify-center w-full mt-2">
        <button type="button" className="btn-ghost btn-sm" onClick={handleClear}>
          Limpiar
        </button>
        <button type="button" className="btn-outline btn-sm text-destructive border-destructive/30" onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className="btn-primary btn-sm font-bold" onClick={handleSave}>
          Confirmar Firma
        </button>
      </div>
    </div>
  );
}
