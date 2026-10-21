import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type BarcodeDetectorLike = {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue: string }>>;
};

/** Camera QR scanner. Calls onScan for every new code (good for animated QRs). */
export function QrScanDialog({
  open,
  onClose,
  onScan,
  title = "Scan QR",
  status,
}: {
  open: boolean;
  onClose: () => void;
  onScan: (text: string) => void;
  title?: string;
  status?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    let cancelled = false;
    let detector: BarcodeDetectorLike | null = null;
    let jsQR: typeof import("jsqr").default | null = null;
    setError(null);
    setReady(false);

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Camera not supported on this device.");
        return;
      }
      const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
      if (BD) {
        try { detector = new BD({ formats: ["qr_code"] }); } catch { detector = null; }
      }
      if (!detector) jsQR = (await import("jsqr")).default;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Camera unavailable");
        return;
      }
      if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      try { await video.play(); } catch { /* retry on tick */ }
      setReady(true);
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      let last = "";
      let lastAt = 0;
      const emit = (t: string) => {
        const now = Date.now();
        if (t === last && now - lastAt < 1500) return;
        last = t; lastAt = now;
        onScanRef.current(t);
      };
      const tick = async () => {
        if (cancelled) return;
        if (video.readyState >= 2 && video.videoWidth > 0) {
          try {
            if (detector) {
              const c = await detector.detect(video);
              if (c[0]?.rawValue) emit(c[0].rawValue);
            } else if (jsQR && ctx) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
              ctx.drawImage(video, 0, 0);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(img.data, canvas.width, canvas.height, { inversionAttempts: "attemptBoth" });
              if (code?.data) emit(code.data);
            }
          } catch { /* per-frame */ }
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }
    start();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm overflow-hidden p-0">
        <DialogHeader className="px-4 pt-4">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">Point your camera at the QR code.</DialogDescription>
        </DialogHeader>
        <div className="relative aspect-square bg-muted">
          <video ref={videoRef} className="absolute inset-0 h-full w-full object-cover" playsInline muted autoPlay />
        </div>
        <div className="min-h-[3rem] p-4 text-xs text-muted-foreground">
          {error ?? status ?? (ready ? "Point the camera at the QR code." : "Starting camera…")}
        </div>
      </DialogContent>
    </Dialog>
  );
}
