# RFID at Shoeboxx

Status: phases 2–3 built (Dec 2026). Admin → **RFID**.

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

iPhone/iPad Safari has no Web Serial, WebHID or Web Bluetooth, so **fast counts on an
iPhone need the reader's native SDK**. That's the Capacitor path below.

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

## iPhone fast counts: Capacitor wrapper (next step)

1. Wrap the existing site in **Capacitor** (iOS app that loads the live admin URL, so web
   deploys still update it).
2. Write a small Capacitor plugin around the chosen reader's iOS SDK (Zebra RFID SDK for
   iOS, TSL ASCII 2.0 SDK, or Chainway's iOS SDK): `connect()`, `startInventory()`,
   `stopInventory()`, `writeEpc(target, newEpc)`, emitting `tagsRead` events in batches.
3. In `src/lib/rfid/devices.ts` add a fourth connection, `connectNative()`, used when
   `window.Capacitor?.isNativePlatform()` is true. It feeds the same `onEpcs` callback,
   so the count page, batching and report need no changes. `writeEpc` powers a one-tap
   **Write** button next to **New tag number**.
4. Distribute through TestFlight / Apple Business Manager (internal app, no App Store
   review of the storefront).

Estimated effort: 2–4 days once a reader is chosen and in hand.
