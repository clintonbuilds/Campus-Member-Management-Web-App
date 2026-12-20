import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, CameraOff, ImageUp, KeyRound, ScanLine } from 'lucide-react';
import { parseScannedQrTarget } from '../lib/qrPayload';
import { EventDoc } from '../types/aposa';

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue?: string }>>;
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

function getBarcodeDetector(): BarcodeDetectorLike | null {
  try {
    const ctor = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
      .BarcodeDetector;
    if (!ctor) return null;
    return new ctor({ formats: ['qr_code'] });
  } catch {
    return null;
  }
}

interface QrCameraScannerProps {
  events: EventDoc[];
  onDetectedPath: (path: string) => void;
}

export function QrCameraScanner({ events, onDetectedPath }: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<number>(0);
  const detectorRef = useRef<BarcodeDetectorLike | null>(null);
  const detectorBusyRef = useRef(false);
  const detectedRef = useRef(false);

  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [statusNote, setStatusNote] = useState('');

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    detectorBusyRef.current = false;
    setScanning(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const handleDecodedValue = useCallback(
    (rawValue: string): boolean => {
      if (detectedRef.current) return true;
      const target = parseScannedQrTarget(rawValue, events);
      if (!target) {
        setError('Scanned QR code is not an APOCASA event check-in code.');
        return false;
      }
      detectedRef.current = true;
      stopCamera();
      setError('');
      setStatusNote('QR code detected! Opening check-in...');
      onDetectedPath(target);
      return true;
    },
    [events, onDetectedPath, stopCamera]
  );

  const scanFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current || detectedRef.current) return;

    const now = performance.now();
    if (now - lastScanRef.current >= 90 && video.readyState >= video.HAVE_ENOUGH_DATA) {
      lastScanRef.current = now;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (vw > 0 && vh > 0) {
        if (detectorRef.current && !detectorBusyRef.current) {
          detectorBusyRef.current = true;
          detectorRef.current
            .detect(video)
            .then((codes) => {
              const hit = codes.find((c) => Boolean(c.rawValue));
              if (hit?.rawValue) {
                handleDecodedValue(hit.rawValue);
              }
            })
            .catch(() => {})
            .finally(() => {
              detectorBusyRef.current = false;
            });
        }

        const scale = Math.min(1, 640 / Math.max(vw, vh));
        const cw = Math.max(1, Math.round(vw * scale));
        const ch = Math.max(1, Math.round(vh * scale));
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, cw, ch);
          const imageData = ctx.getImageData(0, 0, cw, ch);
          const decoded = jsQR(imageData.data, cw, ch, {
            inversionAttempts: 'attemptBoth',
          });
          if (decoded?.data && handleDecodedValue(decoded.data)) {
            return;
          }
        }
      }
    }

    if (!detectedRef.current && streamRef.current) {
      rafRef.current = requestAnimationFrame(scanFrame);
    }
  }, [handleDecodedValue]);

  useEffect(() => {
    if (!scanning) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;

    let cancelled = false;
    video.srcObject = stream;
    const boot = async () => {
      try {
        await video.play();
      } catch {
        // muted + playsInline fallback
      }
      if (!cancelled && !detectedRef.current) {
        rafRef.current = requestAnimationFrame(scanFrame);
      }
    };
    void boot();

    return () => {
      cancelled = true;
    };
  }, [scanning, scanFrame]);

  const startCamera = async () => {
    setError('');
    setStatusNote('');
    detectedRef.current = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        'Live camera stream is unavailable here. Use "Take QR Photo" or "Upload QR Image" instead.'
      );
      return;
    }

    try {
      stopCamera();
      if (!detectorRef.current) {
        detectorRef.current = getBarcodeDetector();
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      streamRef.current = stream;
      setScanning(true);
    } catch (err) {
      stopCamera();
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('permission')) {
        setError('Camera permission was denied. Allow camera access or tap "Take QR Photo" below.');
      } else {
        setError('Could not start live camera. Tap "Take QR Photo" or "Upload QR Image" instead.');
      }
    }
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError('');
    setStatusNote('Decoding QR image...');
    detectedRef.current = false;
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = async () => {
      try {
        const maxSide = 1024;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = canvasRef.current || document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          setStatusNote('');
          setError('Unable to read image canvas.');
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        const imageData = ctx.getImageData(0, 0, width, height);
        const decoded = jsQR(imageData.data, width, height, {
          inversionAttempts: 'attemptBoth',
        });
        if (decoded?.data) {
          handleDecodedValue(decoded.data);
          return;
        }

        const detector = detectorRef.current || getBarcodeDetector();
        if (detector) {
          try {
            const hits = await detector.detect(canvas);
            const hit = hits.find((h) => Boolean(h.rawValue));
            if (hit?.rawValue) {
              handleDecodedValue(hit.rawValue);
              return;
            }
          } catch {
            // Fall through to error message
          }
        }

        setStatusNote('');
        setError('No QR code found in that image. Hold closer so the QR square fills the frame.');
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setStatusNote('');
      setError('Could not load the selected image.');
    };
    img.src = objectUrl;
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    detectedRef.current = false;
    const target = parseScannedQrTarget(manualInput, events);
    if (!target) {
      setError('Enter a valid APOCASA check-in link or Event Token (e.g. APOSA_SUN_LIVE_9482K).');
      return;
    }
    onDetectedPath(target);
  };

  return (
    <div className="space-y-4 rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/80 via-white to-slate-50 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
            <ScanLine className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Scan Event QR Code
            </h2>
            <p className="text-xs text-slate-500">
              Scan live with camera, snap a QR photo, upload a poster PNG, or enter an Event Token.
            </p>
          </div>
        </div>

        <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          {scanning ? (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700 sm:w-auto sm:py-2"
            >
              <CameraOff className="h-3.5 w-3.5 shrink-0" />
              Stop Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={startCamera}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 sm:w-auto sm:py-2"
            >
              <Camera className="h-3.5 w-3.5 shrink-0" />
              Scan with Camera
            </button>
          )}

          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-white px-2.5 py-2 text-xs font-semibold text-blue-700 shadow-xs transition hover:bg-blue-50 sm:px-3">
              <Camera className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Take QR Photo</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleImageUpload}
                className="sr-only"
              />
            </label>

            <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 sm:px-3">
              <ImageUp className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="truncate">Upload Image</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="sr-only"
              />
            </label>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {statusNote && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
          {statusNote}
        </div>
      )}

      {scanning && (
        <div className="relative mx-auto w-full max-w-xs overflow-hidden rounded-2xl border-2 border-blue-500 bg-slate-950 shadow-lg sm:max-w-sm">
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className="aspect-square w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-44 w-44 rounded-2xl border-2 border-amber-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] sm:h-48 sm:w-48" />
          </div>
          <div className="bg-slate-950/85 py-2 text-center text-[11px] font-semibold text-blue-100">
            Align QR code inside the frame...
          </div>
        </div>
      )}

      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      <form onSubmit={handleManualSubmit} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="Paste scanned QR link or Event Token (e.g. APOSA_SUN_LIVE_9482K)"
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-800"
        >
          Open Code
        </button>
      </form>
    </div>
  );
}
