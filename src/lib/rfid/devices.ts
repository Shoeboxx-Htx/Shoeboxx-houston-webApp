/**
 * Browser connections to RFID readers. Three ways in, best first:
 *
 *   1. Keyboard (HID) mode — Bluetooth reader paired as a keyboard. Works on
 *      iPhone, iPad, Mac, Windows, Android in any browser. Each read is typed
 *      into the focused box followed by Enter. Slow (~1–2 tags/s), fine for
 *      receive / sell / lookup and OK for small counts.
 *   2. Web Serial ("Fast link" in the UI) — reader on USB or Bluetooth serial
 *      (SPP/RFCOMM) that prints one EPC per line. Chrome/Edge on a Mac or PC
 *      (Bluetooth since Chrome 117) and Chrome 137+ on Android (Bluetooth
 *      only). Fast: hundreds of tags/s, which is what a full-store count needs.
 *   3. WebHID — vendor HID readers that send reads as reports. Chrome/Edge
 *      desktop only, experimental: we look for EPC hex in each report. Readers
 *      in keyboard mode can't use this (Chrome blocks keyboards from WebHID);
 *      use mode 1 for them.
 *
 * iPhone/iPad browsers have neither Web Serial, WebHID nor Web Bluetooth, so
 * on iOS the reader runs in keyboard mode. Fast full-store counts happen on a
 * computer or Android phone in Chrome. No native app (see docs/rfid.md).
 */
import { extractEpcs } from "@/lib/rfid/epc";

// Minimal typings for Web Serial / WebHID (not in TypeScript's DOM lib).
interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
}
interface SerialLike {
  requestPort(options?: { filters?: { usbVendorId?: number }[] }): Promise<SerialPortLike>;
}
interface HidInputReportEventLike extends Event {
  data: DataView;
  reportId: number;
}
interface HidDeviceLike {
  opened: boolean;
  productName: string;
  open(): Promise<void>;
  close(): Promise<void>;
  addEventListener(type: "inputreport", cb: (e: HidInputReportEventLike) => void): void;
  removeEventListener(type: "inputreport", cb: (e: HidInputReportEventLike) => void): void;
}
interface HidLike {
  requestDevice(options: { filters: { vendorId?: number; usagePage?: number }[] }): Promise<HidDeviceLike[]>;
}

function nav(): Navigator & { serial?: SerialLike; hid?: HidLike } {
  return navigator as Navigator & { serial?: SerialLike; hid?: HidLike };
}

export function supportsSerial(): boolean {
  return typeof navigator !== "undefined" && !!nav().serial;
}
export function supportsHid(): boolean {
  return typeof navigator !== "undefined" && !!nav().hid;
}

export interface ReaderConnection {
  label: string;
  close(): Promise<void>;
}

/**
 * Ask for a serial port and stream EPCs from it. Lines are split on CR/LF;
 * anything that looks like an EPC is passed on.
 */
export async function connectSerial(onEpcs: (epcs: string[]) => void, baudRate = 115200): Promise<ReaderConnection> {
  const serial = nav().serial;
  if (!serial) throw new Error("This browser can't use Fast link. Use Chrome on a computer or an Android phone.");
  const port = await serial.requestPort();
  await port.open({ baudRate });
  if (!port.readable) throw new Error("The reader isn't sending data.");
  const reader = port.readable.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let stopped = false;

  (async () => {
    try {
      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n|\r/);
        buffer = lines.pop() ?? "";
        const epcs = lines.flatMap((l) => extractEpcs(l));
        if (epcs.length) onEpcs(epcs);
        if (buffer.length > 4096) buffer = "";
      }
    } catch {
      // port closed / unplugged
    } finally {
      reader.releaseLock();
    }
  })();

  return {
    label: "Reader",
    async close() {
      stopped = true;
      try {
        await reader.cancel();
      } catch {}
      try {
        await port.close();
      } catch {}
    },
  };
}

/** Experimental: vendor HID reader that sends reads as ASCII hex in its input reports. */
export async function connectHid(onEpcs: (epcs: string[]) => void): Promise<ReaderConnection> {
  const hid = nav().hid;
  if (!hid) throw new Error("This browser can't use HID readers. Use Chrome or Edge on a computer.");
  const [device] = await hid.requestDevice({ filters: [] });
  if (!device) throw new Error("No reader picked.");
  if (!device.opened) await device.open();
  const ascii = new TextDecoder("ascii");
  const onReport = (e: HidInputReportEventLike) => {
    const bytes = new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength);
    const epcs = extractEpcs(ascii.decode(bytes).replace(/[^0-9A-Fa-f\r\n ,;]/g, " "));
    if (epcs.length) onEpcs(epcs);
  };
  device.addEventListener("inputreport", onReport);
  return {
    label: device.productName || "HID reader",
    async close() {
      device.removeEventListener("inputreport", onReport);
      try {
        await device.close();
      } catch {}
    },
  };
}
