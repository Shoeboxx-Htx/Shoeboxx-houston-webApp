"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { connectHid, connectSerial, supportsHid, supportsSerial, type ReaderConnection } from "@/lib/rfid/devices";
import { cn } from "@/lib/utils";

type Mode = "keyboard" | "serial" | "hid";

const noop = () => () => {};

/**
 * One box for every way a reader can talk to us. In keyboard mode a
 * Bluetooth reader "types" each read followed by Enter; the box stays
 * focused. Serial/HID connect straight to a reader in Chrome on a computer.
 * `onCodes` gets each raw code (EPC hex, barcode digits or text).
 */
export function ReaderInput({
  onCodes,
  placeholder = "Scan a tag or barcode, or type to search",
  autoFocus = true,
  keepFocus = false,
  allowDevices = true,
  big = false,
}: {
  onCodes: (codes: string[]) => void;
  placeholder?: string;
  autoFocus?: boolean;
  /** Pull focus back to the box (counting: no other inputs on the page). */
  keepFocus?: boolean;
  allowDevices?: boolean;
  big?: boolean;
}) {
  const [mode, setMode] = useState<Mode>("keyboard");
  const [value, setValue] = useState("");
  const [conn, setConn] = useState<ReaderConnection | null>(null);
  const serialOk = useSyncExternalStore(noop, supportsSerial, () => false);
  const hidOk = useSyncExternalStore(noop, supportsHid, () => false);
  const inputRef = useRef<HTMLInputElement>(null);
  const onCodesRef = useRef(onCodes);

  useEffect(() => {
    onCodesRef.current = onCodes;
  }, [onCodes]);

  useEffect(() => () => void conn?.close(), [conn]);

  useEffect(() => {
    if (!keepFocus || mode !== "keyboard") return;
    const t = setInterval(() => {
      const active = document.activeElement;
      if (active === document.body || active === null) inputRef.current?.focus();
    }, 500);
    return () => clearInterval(t);
  }, [keepFocus, mode]);

  const flush = (text: string) => {
    const codes = text
      .split(/[\r\n\t]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (codes.length) onCodesRef.current(codes);
  };

  const connect = async (m: Mode) => {
    await conn?.close();
    setConn(null);
    setMode(m);
    if (m === "keyboard") {
      inputRef.current?.focus();
      return;
    }
    try {
      const c = m === "serial" ? await connectSerial((e) => onCodesRef.current(e)) : await connectHid((e) => onCodesRef.current(e));
      setConn(c);
      toast.success(`${c.label} connected.`);
    } catch (err) {
      setMode("keyboard");
      const msg = err instanceof Error ? err.message : "Could not connect.";
      if (!/No port selected|No device selected|cancel/i.test(msg)) toast.error(msg);
    }
  };

  return (
    <div className="space-y-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          flush(value);
          setValue("");
        }}
      >
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            // Pasted lists / readers that send a newline instead of Enter.
            if (/[\r\n]/.test(v)) {
              flush(v);
              setValue("");
            } else setValue(v);
          }}
          autoFocus={autoFocus}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="go"
          placeholder={conn ? `Reading from ${conn.label}… (you can still type here)` : placeholder}
          aria-label="Scan input"
          className={cn(
            "w-full rounded-md border border-input bg-background px-3 font-mono focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
            big ? "py-4 text-lg" : "py-3 text-base",
          )}
        />
      </form>
      {allowDevices && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">Reader:</span>
          <ModeButton on={mode === "keyboard"} onClick={() => connect("keyboard")}>
            Bluetooth (keyboard mode)
          </ModeButton>
          {serialOk && (
            <ModeButton on={mode === "serial"} onClick={() => connect("serial")}>
              {mode === "serial" && conn ? "USB/serial ✓" : "USB/serial"}
            </ModeButton>
          )}
          {hidOk && (
            <ModeButton on={mode === "hid"} onClick={() => connect("hid")}>
              {mode === "hid" && conn ? "HID ✓" : "HID (beta)"}
            </ModeButton>
          )}
        </div>
      )}
    </div>
  );
}

function ModeButton({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-1",
        on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
