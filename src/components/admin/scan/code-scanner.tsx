"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Keyboard } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * One scanner for every input the store has:
 *  - the phone/laptop camera (QR labels, pickup QRs, UPC/EAN box barcodes),
 *    decoded in the browser with ZXing — works in iPhone Safari, no app;
 *  - a Bluetooth/USB barcode scanner or an RFID reader in keyboard (HID) mode,
 *    which "types" the code + Enter into the always-focused input;
 *  - typing a label code by hand.
 * The same code within 3 seconds is ignored (scanners repeat).
 */
export function CodeScanner({
  onCode,
  busy = false,
  className,
}: {
  onCode: (code: string) => void;
  busy?: boolean;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const lastRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");

  const emit = useCallback(
    (raw: string) => {
      const code = raw.trim();
      if (!code) return;
      const now = Date.now();
      if (lastRef.current.code === code && now - lastRef.current.at < 3000) return;
      lastRef.current = { code, at: now };
      if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(40);
      onCode(code);
    },
    [onCode],
  );

  const stopCamera = useCallback(() => {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setCameraOn(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!videoRef.current) return;
    try {
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import("@zxing/browser"),
        import("@zxing/library"),
      ]);
      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.QR_CODE,
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.CODE_128,
        BarcodeFormat.ITF,
      ]);
      const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 150 });
      controlsRef.current = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } }, audio: false },
        videoRef.current,
        (result) => {
          if (result) emit(result.getText());
        },
      );
      setCameraOn(true);
    } catch (err) {
      const name = (err as { name?: string }).name;
      setCameraError(
        name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access for this site in your browser settings."
          : name === "NotFoundError"
            ? "No camera found on this device. Use a scanner or type the code."
            : "Couldn't start the camera. Use a scanner or type the code.",
      );
      setCameraOn(false);
    }
  }, [emit]);

  // Stop the camera when leaving the page.
  useEffect(() => () => controlsRef.current?.stop(), []);

  // Keep the hidden-scanner input focused (HID scanners type into focus),
  // unless the user is typing somewhere else.
  useEffect(() => {
    const t = setInterval(() => {
      const active = document.activeElement;
      if (!active || active === document.body) inputRef.current?.focus({ preventScroll: true });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className={cn("space-y-3", className)}>
      <div className="relative overflow-hidden rounded-xl border border-border bg-black">
        <video
          ref={videoRef}
          className={cn("aspect-[4/3] w-full object-cover", !cameraOn && "opacity-0")}
          muted
          playsInline
        />
        {!cameraOn && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <button
              type="button"
              onClick={() => void startCamera()}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
            >
              <Camera className="size-4" /> Scan with camera
            </button>
            <p className="max-w-xs text-xs text-white/70">
              QR labels, pickup passes and box barcodes. A Bluetooth scanner or RFID reader in keyboard
              mode works too — just scan.
            </p>
            {cameraError && <p className="max-w-xs text-xs text-red-300">{cameraError}</p>}
          </div>
        )}
        {cameraOn && (
          <>
            <div className="pointer-events-none absolute inset-x-10 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80" />
            <button
              type="button"
              onClick={stopCamera}
              className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-xs text-white"
            >
              <CameraOff className="size-3.5" /> Stop
            </button>
          </>
        )}
        {busy && (
          <div className="absolute inset-x-0 bottom-0 bg-black/60 py-1.5 text-center text-xs text-white">Looking it up…</div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          emit(typed);
          setTyped("");
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1">
          <Keyboard className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={inputRef}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Scan, or type a label code (SBX-…) or UPC"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="search"
            className="w-full rounded-md border border-input bg-background py-2 pl-9 pr-3 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
        <button type="submit" className="rounded-md border border-border px-3 text-sm font-medium hover:bg-secondary">
          Look up
        </button>
      </form>
    </div>
  );
}
