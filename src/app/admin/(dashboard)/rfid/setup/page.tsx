import Link from "next/link";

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
    why: "Budget sled with iOS and Android SDKs. Reads and writes. No confirmed keyboard mode, so on iPhone it needs the native app path.",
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
        <h2 className="font-semibold">Connect it</h2>
        <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground">
          <li>
            <b className="text-foreground">iPhone, iPad or any computer:</b> pair the reader over Bluetooth in{" "}
            <b>keyboard (HID) mode</b>. Set it to send the <b>EPC only</b>, then <b>Enter</b>. Pick &ldquo;Bluetooth
            (keyboard mode)&rdquo; on the RFID page and keep the scan box focused. About 1–2 tags a second: perfect for
            receiving, selling and lookups.
          </li>
          <li>
            <b className="text-foreground">Fast full-store counts:</b> use Chrome or Edge on the MacBook or laptop with
            the reader on USB (or its Bluetooth serial port) and pick &ldquo;USB/serial&rdquo;. Hundreds of tags a
            second.
          </li>
          <li>
            For counts in keyboard mode, turn on the reader&rsquo;s duplicate filter so it doesn&rsquo;t type the same tag
            again and again.
          </li>
        </ol>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Tags for used pairs</h2>
        <p className="text-muted-foreground">
          Used pairs often come without a tag. On the RFID page, find the pair and tap <b>New tag number</b>. Write that
          number to a blank tag with the reader&rsquo;s app (Write EPC) and stick it on. It&rsquo;s already linked.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Coming next: fast counts on iPhone</h2>
        <p className="text-muted-foreground">
          iPhone browsers can&rsquo;t talk to a reader directly at full speed. Once a reader is chosen, a small iPhone app
          (this same admin inside a Capacitor wrapper, plus the reader&rsquo;s SDK) adds full-speed counting and one-tap
          tag writing. Details are in <code>docs/rfid.md</code> in the code.
        </p>
      </section>
    </div>
  );
}
