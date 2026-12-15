import Link from "next/link";
import { DeviceCheck } from "@/components/admin/rfid/device-check";

export const metadata = { title: "RFID setup" };

const READERS = [
  {
    name: "Zebra RFD40 Premium",
    why: "Fastest counts (1,300+ tags/s). Works with iPhone over Bluetooth, has an iOS keyboard (HID) mode and Zebra's free 123RFID Mobile app for writing tags. Best if full-store counts are the priority.",
    price: "Reseller quote (more than the TSL)",
  },
  {
    name: "TSL 1128",
    why: "Pocket-size Bluetooth reader for the counter. iPhone, Mac and Windows. Reads and writes, up to about 7 m. Keyboard-wedge mode for web apps.",
    price: "About $1,369 (atlasRFIDstore, Dec 2026)",
  },
  {
    name: "Chainway R6",
    why: "Budget sled with iOS and Android SDKs. Reads and writes. No confirmed keyboard mode, so it may not work from iPhone at all. Check before buying.",
    price: "Quote only, usually the cheapest",
  },
];

export default function RfidSetupPage() {
  return (
    <div className="max-w-3xl space-y-6 text-sm">
      <div>
        <Link href="/admin/rfid" className="text-xs text-muted-foreground hover:underline">
          ← RFID
        </Link>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Reader setup</h1>
      </div>

      <section className="space-y-2">
        <h2 className="font-semibold">Which reader to buy</h2>
        <p className="text-muted-foreground">
          All three are UHF RAIN (the kind on brand boxes and hang tags) and can read and write tags. An iPhone&rsquo;s
          own NFC can&rsquo;t read these tags.
        </p>
        <ul className="space-y-2">
          {READERS.map((r) => (
            <li key={r.name} className="rounded-xl border border-border bg-card p-3">
              <p className="font-medium">{r.name}</p>
              <p className="text-muted-foreground">{r.why}</p>
              <p className="mt-1 text-xs">{r.price}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">No app to install</h2>
        <p className="text-muted-foreground">
          RFID runs right here in the admin dashboard, in the browser. Updates ship with the website, so there&rsquo;s
          nothing to download and no app store to wait on. To open it like an app, add the admin to your home screen
          (Safari: Share, Add to Home Screen. Chrome: menu, Install app).
        </p>
        <DeviceCheck />
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Connect it</h2>
        <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground">
          <li>
            <b className="text-foreground">Everyday (iPhone, iPad, any computer):</b> pair the reader over Bluetooth in{" "}
            <b>keyboard (HID) mode</b>. Set it to send the <b>EPC only</b>, then <b>Enter</b>. Keep{" "}
            <b>Keyboard mode</b> picked under the scan box. About 1–2 tags a second: perfect for receiving, selling and
            look-ups.
          </li>
          <li>
            <b className="text-foreground">Full-store counts:</b> open this page in <b>Chrome</b> on the MacBook, a
            Windows laptop or an <b>Android phone</b> (Chrome 137 or newer). Pair the reader over Bluetooth (or plug it
            in on a computer), tap <b>Fast link</b> and pick it. Hundreds of tags a second.
          </li>
          <li>
            Counting in keyboard mode? Turn on the reader&rsquo;s duplicate filter so it doesn&rsquo;t type the same
            tag again and again.
          </li>
        </ol>
        <p className="text-muted-foreground">
          Why not fast counts on iPhone? Apple doesn&rsquo;t let iPhone or iPad browsers talk to Bluetooth or USB
          devices directly (no Web Bluetooth, Web Serial or WebHID in Safari, and every iPhone browser uses Safari&rsquo;s
          engine). The only way around that is a native app, which we&rsquo;re skipping on purpose. A basic Android
          phone kept at the shop works as the counting device.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Tags for used pairs</h2>
        <p className="text-muted-foreground">
          Used pairs often come without a tag. On the RFID page, find the pair and tap <b>New tag number</b>. Write that
          number to a blank tag with the reader&rsquo;s app (Write EPC) and stick it on. It&rsquo;s already linked.
        </p>
      </section>

    </div>
  );
}
