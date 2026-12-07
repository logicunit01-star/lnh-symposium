"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ScanLine, X } from "lucide-react";

/**
 * The value put in the address: only the ticket number (workshop ticket) or the registration number (Symposium Pass /
 * registration QR), never the name or phone the QR also carries (8 Dec 2026).
 */
function scanQuery(raw: string) {
  const t = raw.trim();
  try {
    const j = JSON.parse(t);
    if (j && typeof j === "object" && j.RegistrationID) return String(j.TicketType === "Workshop" && j.TicketID ? j.TicketID : j.RegistrationID);
  } catch {}
  return t;
}

/**
 * 8 Dec 2026 (LNH approved): scan a pass or ticket QR with the phone's camera, in the browser (no app). Uses the rear camera
 * and jsQR (pure JavaScript, works on Android and iPhone); stops the camera as soon as a code is read and opens the result.
 */
function CameraScanner({ onCode, onClose }: { onCode: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stream: MediaStream | null = null, raf = 0, stopped = false, last = 0;
    const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
    const stop = () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setErr("This browser cannot use the camera here. Open the page in Chrome (Android) or Safari (iPhone)."); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } catch (e) {
        setErr((e as Error)?.name === "NotAllowedError" ? "Camera permission was refused. Allow the camera for this site in the browser settings, then try again." : "The camera could not be started.");
        return;
      }
      if (stopped) { stop(); return; }
      const v = video.current!;
      v.srcObject = stream; v.setAttribute("playsinline", "true"); v.muted = true;
      await v.play().catch(() => {});
      const jsQR = (await import("jsqr")).default;
      const tick = (now: number) => {
        if (stopped) return;
        raf = requestAnimationFrame(tick);
        if (now - last < 120 || v.readyState < 2 || !ctx) return; // about 8 reads a second
        last = now;
        const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
        canvas.width = Math.round(v.videoWidth * scale); canvas.height = Math.round(v.videoHeight * scale);
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
        if (code?.data) { stop(); try { navigator.vibrate?.(120); } catch {} onCode(code.data); }
      };
      raf = requestAnimationFrame(tick);
    })();
    return stop;
  }, [onCode]);
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-modal="true" aria-label="Scan a QR code">
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <p className="font-display text-base font-bold">Point the camera at the QR code</p>
        <button type="button" onClick={onClose} className="rounded-full bg-white/15 p-2" aria-label="Close the camera"><X className="h-5 w-5" /></button>
      </div>
      <div className="relative flex-1 overflow-hidden">
        <video ref={video} className="absolute inset-0 h-full w-full object-cover" playsInline muted />
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="aspect-square w-[70vw] max-w-[320px] rounded-3xl border-4 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
        </div>
        {err && <p role="alert" className="absolute inset-x-4 top-4 rounded-xl bg-rose-600 p-4 text-sm font-semibold text-white">{err}</p>}
      </div>
      <p className="px-4 py-4 text-center text-sm text-white/80">Symposium Pass or workshop ticket. It opens by itself once the code is read.</p>
    </div>
  );
}

export function ScanInput({ initial }: { initial: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [cam, setCam] = useState(false);
  useEffect(() => { if (!window.matchMedia("(pointer: coarse)").matches) { ref.current?.focus(); ref.current?.select(); } }, [initial]);
  const go = (v: string) => router.push(`/admin/checkin?q=${encodeURIComponent(scanQuery(v))}`);
  const onCode = useCallback((text: string) => { setCam(false); router.push(`/admin/checkin?q=${encodeURIComponent(scanQuery(text))}`); }, [router]);
  return (
    <>
      <button type="button" onClick={() => setCam(true)} className="a-btn-red mb-3 w-full justify-center py-4 text-base sm:hidden"><Camera className="h-5 w-5" />{initial ? "Scan next" : "Scan with camera"}</button>
      <form className="a-card flex gap-3 p-4" onSubmit={(e) => { e.preventDefault(); go(ref.current!.value); }}>
        <div className="relative flex-1">
          <ScanLine className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input ref={ref} defaultValue={initial} className="a-input py-3 pl-11 text-base" placeholder="Scan a pass or ticket QR, or type SYM-2027-00012 / name / phone…" autoComplete="off" />
        </div>
        <button type="button" onClick={() => setCam(true)} className="a-btn-ghost hidden sm:inline-flex" title="Scan with this device's camera"><Camera className="h-4 w-4" />Camera</button>
        <button className="a-btn-primary px-6">Find</button>
      </form>
      {cam && <CameraScanner onCode={onCode} onClose={() => setCam(false)} />}
    </>
  );
}
