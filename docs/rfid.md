# RFID at Shoeboxx

Status: phases 2–3 built (Dec 2026). Admin → **RFID**. Web only, no app.

## What it does

| Job | How |
|---|---|
| **Receive** | Scan the tag on the box / hang tag. If it's new, the app decodes it (SGTIN-96 → GTIN + serial with `epc-tds`) and suggests in-stock pairs of the same product (untagged first). Tap **Link tag here**. A pair can carry several tags. |
| **Used pair with no tag** | Find the pair, tap **New tag number**. The app issues one of our own EPCs (GID-96, serial from `rfid_our_serial_seq`) already linked to the pair. Write it to a blank tag with the reader's app, stick it on. |
| **Sell** | Scan → the pair shows with **Sold** (same in-store sale flow as the catalog). |
| **Look up** | Scan a tag, a UPC/EAN, or type a name. |
| **Count** | **Start a count**, walk the store with the reader. Reads upload in batches every second. The report compares tags read vs. pairs that should be on the floor (available + reserved): **Found**, **Missing** (tagged, not read: go look), **No tag** (RFID can't count these: tag them), **Should be gone** (sold/removed pair whose tag was read: was it handed over?), **Unknown tags** (link them). Finish saves totals to the history list; a count can be reopened. |

Data: `rfid_tags` (EPC → unit, many per unit), `rfid_counts`, `rfid_count_reads`,
`record_rfid_reads()` (batch ingest, checks `manage_inventory`). Migration `0041_rfid.sql`.

Permissions: any staff can look up; linking tags and counting need **Manage inventory**;
selling needs **Mark items sold**.

## Ways a reader can connect

1. **Bluetooth, keyboard (HID) mode** — any device, any browser (iPhone, iPad, Mac, PC).
   The reader "types" each EPC + Enter into the focused box. ~1–2 tags/second: great for
   receive / sell / lookup, OK for counting a shelf, too slow for a whole store.
2. **USB / serial (Web Serial)** — Chrome or Edge on a Mac or PC, reader on USB (or a
   Bluetooth serial port) that prints one EPC per line. Hundreds of tags/second.
   **This is the fast full-store count path today.**
3. **HID (beta, WebHID)** — Chrome/Edge desktop, vendor HID readers that put EPC hex in
   their reports. Readers in keyboard mode can't use this (Chrome blocks keyboards from
   WebHID) — use option 1 for them.

Option 2 also works on **Android phones in Chrome 137+** (Bluetooth serial only, no USB).

iPhone/iPad browsers have no Web Serial, WebHID or Web Bluetooth (all iOS browsers use
WebKit), so an iPhone uses keyboard mode. **Decision (Dec 2026): no native app.** Full-store
counts run in Chrome on the MacBook / a laptop / a cheap Android phone kept at the shop.
The RFID page shows a "On this device" check that says which mode works where.

## Which reader (read + write, iPhone + Mac)

Prices checked Dec 2026; confirm before buying. All are UHF RAIN (EPC Gen2) and can
both read and write tags.

1. **Zebra RFD40 Premium** (Bluetooth, standalone or as a phone sled). 1,300+ tags/s,
   iOS + Android SDKs, Zebra's free *123RFID Mobile* app on iOS (writes tags), and a
   Bluetooth HID mode that works with iOS. Best all-rounder and the best count speed;
   priced above the TSL (get a reseller quote). Recommended if counts are the priority.
2. **TSL 1128** (pocket Bluetooth reader). iOS / Android / Windows, reads and writes,
   up to ~7 m. ~$1,369 at atlasRFIDstore. TSL documents a keyboard-wedge mode and an
   iOS *RFID Web Wedge* app for web apps; ASCII 2.0 protocol + SDKs for native. Best
   for the counter (small, fast to pick up).
3. **Chainway R6** (budget sled). iOS + Android SDKs (Xcode / Android Studio), reads
   and writes, long range. Quote-only, usually the cheapest of the three. No confirmed
   keyboard mode, so on iPhone it needs the native app path.

Building our own reader isn't worth it: a certified UHF module + antenna + battery +
Bluetooth + FCC work costs more than buying one, and the SDKs above already exist.

## Settings to use

- Output **EPC only** (no TID, no RSSI), one per line, **Enter** after each.
- Keyboard mode on iPhone: use the reader's "Apple / iOS keyboard" option if it has one so
  the on-screen keyboard stays available.
- Counting in keyboard mode: turn on the reader's **unique/de-dup** filter so it doesn't
  type the same tag over and over.
- Our own tags: write the EPC shown in the app (24 hex chars). Set
  `RFID_GID_MANAGER` only if GS1 ever assigns you a GID manager number (changing it
  later doesn't break existing tags; they're stored by EPC).

## Why there's no app

Michael asked for everything to live in the web admin with no app-store wait. Everything
above runs in the browser; the admin is installable to the home screen (PWA manifest at
`src/app/admin/manifest.webmanifest`). The only thing a native app would add is fast counts
*on an iPhone*, and an Android phone or the laptop in Chrome covers that.

If that ever changes: wrap the admin URL in Capacitor, add a plugin around the reader's iOS
SDK, and add a `connectNative()` in `src/lib/rfid/devices.ts` that feeds the same `onEpcs`
callback. Nothing else would change.
