import { useEffect, useState } from "react";
import { copyText } from "../lib/clipboard.ts";
import { livePlayerUrl } from "../live/route.ts";
import { subscribeSyncStatus, type SyncStatus } from "../live/operator-sync.ts";
import { Button } from "./ui/button.tsx";
import { Sheet } from "./ui/dialog.tsx";

function statusLine(status: SyncStatus): string {
  if (status === "offline") return "Offline. This phone will send the lineup when the signal returns.";
  if (status === "error") return "The live link couldn't be updated from this phone.";
  if (status === "saving") return "Sending the lineup…";
  if (status === "idle") return "Preparing the live link…";
  return "Players see the courts, scores, and who's next. Skill ratings stay on this phone.";
}

export function LiveSyncBanner() {
  const [status, setStatus] = useState<SyncStatus>("idle");
  useEffect(() => subscribeSyncStatus(setStatus), []);
  if (status !== "offline" && status !== "error") return null;
  return (
    <p role="status" data-testid="live-sync-status" className="bg-ball px-3 py-2 text-center text-sm font-black text-ink">
      {status === "offline" ? "Live link will catch up when the signal returns." : "Live link couldn't be updated."}
    </p>
  );
}

export function LiveShareButton({ sessionId, full = false }: { sessionId: string; full?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="lg" full={full} variant="yellow" data-testid="share-live" onClick={() => setOpen(true)}>
        Live link
      </Button>
      <LiveShareSheet open={open} onOpenChange={setOpen} sessionId={sessionId} />
    </>
  );
}

function LiveShareSheet({
  open,
  onOpenChange,
  sessionId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: string;
}) {
  const url = livePlayerUrl(sessionId, window.location.href);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState<SyncStatus>("saving");

  useEffect(() => subscribeSyncStatus(setStatus), []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void import("qrcode")
      .then(async (mod) => {
        const qrcode = mod as { toDataURL?: QrToDataUrl; default?: { toDataURL?: QrToDataUrl } };
        const toDataURL = qrcode.toDataURL ?? qrcode.default?.toDataURL;
        if (!toDataURL) return;
        const dataUrl = await toDataURL(url, { margin: 1, width: 320, errorCorrectionLevel: "M" });
        if (!cancelled) setQr(dataUrl);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, url]);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Live link"
      description="Players open this page to see the courts. They can't change scores or the lineup."
    >
      <div className="flex flex-col items-center gap-3">
        {qr ? (
          <img src={qr} alt="QR code for the live player page" width={280} height={280} className="rounded-2xl border-2 border-ink bg-white p-2" />
        ) : (
          <p className="py-8 text-center font-bold">QR code unavailable. Copy the link below.</p>
        )}
        <p className="w-full text-center text-sm font-black break-all" data-testid="live-url">
          {url}
        </p>
        <p role="status" className="w-full text-center text-sm font-semibold text-muted">
          {statusLine(status)}
        </p>
        <Button
          size="lg"
          full
          variant="yellow"
          data-testid="copy-live-link"
          onClick={() => {
            void copyText(url).then((ok) => setCopied(ok));
          }}
        >
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
    </Sheet>
  );
}

type QrToDataUrl = (
  text: string,
  options: { margin: number; width: number; errorCorrectionLevel: "M" },
) => Promise<string>;
