import { useEffect, useMemo, useState } from "react";

const API_URL =
  import.meta.env.VITE_API_URL?.replace(/\/+$/, "") || "http://127.0.0.1:8000";

const PLATFORM_OPTIONS = [
  { value: "youtube", label: "YouTube" },
  { value: "instagram", label: "Instagram" },
  { value: "facebook", label: "Facebook" },
  { value: "other", label: "Other" },
];

function Spinner({ label = "Loading" }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-white" />
      <span>{label}</span>
    </span>
  );
}

function Notice({ type, children }) {
  const styles = {
    success:
      "border-accent/30 bg-accent/10 text-accent",
    error:
      "border-rose-500/35 bg-rose-500/10 text-rose-200",
  };

  return (
    <div
      className={`rounded-2xl border px-4 py-3 text-sm shadow-lg backdrop-blur ${styles[type]}`}
      role={type === "error" ? "alert" : "status"}
    >
      {children}
    </div>
  );
}

function PreviewCard({ media }) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [media.thumbnail]);

  return (
    <div className="glass-panel overflow-hidden rounded-[28px]">
      <div className="relative aspect-video overflow-hidden rounded-[24px] border border-white/8 bg-[radial-gradient(circle_at_top,_rgba(43,252,202,0.22),_transparent_48%),linear-gradient(135deg,_rgba(20,184,255,0.35),_rgba(5,8,22,0.92))]">
        {media.thumbnail && !imageFailed ? (
          <img
            src={media.thumbnail}
            alt={media.title}
            className="h-full w-full object-cover"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div className="flex h-full items-center justify-center px-6 text-center">
            <div>
              <p className="brand-font text-2xl font-bold text-copy">777c8</p>
              <p className="mt-2 text-sm text-copy/70">Preview unavailable, but download metadata is ready.</p>
            </div>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-abyss via-transparent to-transparent" />
      </div>

      <div className="space-y-4 px-5 py-5 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="pill-badge">{media.platformLabel}</span>
          <span className="pill-badge border-accentBlue/25 bg-accentBlue/10 text-accentBlue">
            {media.available_formats.length} format{media.available_formats.length === 1 ? "" : "s"}
          </span>
        </div>

        <div>
          <h2 className="text-xl font-semibold text-copy sm:text-2xl">{media.title}</h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Select the best quality for your device, then download directly from the browser.
          </p>
        </div>
      </div>
    </div>
  );
}

function getPlatformLabel(value) {
  return PLATFORM_OPTIONS.find((platform) => platform.value === value)?.label || "Other";
}

function getErrorMessage(payload, fallbackMessage) {
  if (payload && typeof payload === "object" && "detail" in payload && payload.detail) {
    return payload.detail;
  }

  return fallbackMessage;
}

function sanitizeFilename(name) {
  return (name || "777c8-download").replace(/[\\/:*?"<>|]+/g, "").trim() || "777c8-download";
}

function filenameFromDisposition(disposition, fallbackName) {
  if (!disposition) {
    return fallbackName;
  }

  const utfMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utfMatch?.[1]) {
    return decodeURIComponent(utfMatch[1]);
  }

  const simpleMatch = disposition.match(/filename="?([^"]+)"?/i);
  return simpleMatch?.[1] || fallbackName;
}

function isStandaloneMode() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

export default function App() {
  const [platform, setPlatform] = useState("other");
  const [url, setUrl] = useState("");
  const [media, setMedia] = useState(null);
  const [selectedFormat, setSelectedFormat] = useState("");
  const [isFetching, setIsFetching] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [notice, setNotice] = useState(null);
  const [installPromptEvent, setInstallPromptEvent] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() => isStandaloneMode());

  useEffect(() => {
    function handleBeforeInstallPrompt(event) {
      event.preventDefault();
      setInstallPromptEvent(event);
    }

    function handleAppInstalled() {
      setInstallPromptEvent(null);
      setIsInstalled(true);
      setNotice({
        type: "success",
        message: "777c8 is installed. You can launch it from your device like a native app.",
      });
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const readyFormats = useMemo(() => media?.available_formats ?? [], [media]);

  async function handleFetch(event) {
    event.preventDefault();

    if (!url.trim()) {
      setNotice({ type: "error", message: "Paste a video URL to fetch download details." });
      return;
    }

    setIsFetching(true);
    setNotice(null);
    setMedia(null);
    setSelectedFormat("");

    try {
      const response = await fetch(`${API_URL}/fetch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          url: url.trim(),
          platform,
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(getErrorMessage(payload, "Unable to fetch media details."));
      }

      const nextMedia = {
        ...payload,
        platformLabel: getPlatformLabel(payload.platform || platform),
      };

      setMedia(nextMedia);
      setSelectedFormat(payload.available_formats?.[0]?.id || "");
      setNotice({
        type: "success",
        message: "Video details loaded. Choose a quality and start your download.",
      });
    } catch (error) {
      setNotice({
        type: "error",
        message: error instanceof Error ? error.message : "Unable to fetch media details.",
      });
    } finally {
      setIsFetching(false);
    }
  }

  async function handleDownload() {
    if (!media || !selectedFormat) {
      setNotice({ type: "error", message: "Fetch the video first and choose a format to continue." });
      return;
    }

    setIsDownloading(true);
    setNotice(null);

    try {
      const response = await fetch(`${API_URL}/download`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          url: url.trim(),
          platform,
          format_id: selectedFormat,
        }),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(getErrorMessage(payload, "Unable to download this video."));
      }

      const blob = await response.blob();
      const fallbackExtension = readyFormats.find((format) => format.id === selectedFormat)?.ext || "mp4";
      const fallbackName = `${sanitizeFilename(media.title)}.${fallbackExtension}`;
      const downloadName = filenameFromDisposition(
        response.headers.get("content-disposition"),
        fallbackName,
      );

      const blobUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = downloadName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000);

      setNotice({
        type: "success",
        message: "Your download has started. Keep this tab open until the browser saves the file.",
      });
    } catch (error) {
      setNotice({
        type: "error",
        message: error instanceof Error ? error.message : "Unable to download this video.",
      });
    } finally {
      setIsDownloading(false);
    }
  }

  async function handleInstall() {
    if (!installPromptEvent) {
      return;
    }

    await installPromptEvent.prompt();
    const { outcome } = await installPromptEvent.userChoice;

    if (outcome === "accepted") {
      setInstallPromptEvent(null);
    }
  }

  return (
    <main className="min-h-screen overflow-hidden px-4 py-6 text-copy sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-7xl flex-col">
        <div className="relative flex-1 overflow-hidden rounded-[36px] border border-white/10 bg-[linear-gradient(180deg,_rgba(15,23,40,0.96),_rgba(5,8,22,0.98))] p-5 shadow-neon sm:p-8 lg:p-10">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,_rgba(43,252,202,0.14),_transparent_28%),radial-gradient(circle_at_bottom_right,_rgba(20,184,255,0.14),_transparent_32%)]" />

          <div className="relative z-10 flex flex-col gap-8">
            <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="max-w-2xl">
                <p className="brand-font text-sm uppercase tracking-[0.45em] text-accent">777c8</p>
                <h1 className="mt-4 brand-font text-4xl font-bold tracking-tight text-copy sm:text-5xl">
                  Media Downloader for fast, polished browser downloads.
                </h1>
                <p className="mt-4 max-w-xl text-sm leading-7 text-muted sm:text-base">
                  Fetch video metadata, preview the media, pick a quality, and download on desktop,
                  mobile, or from the installed PWA.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                {!isInstalled && installPromptEvent ? (
                  <button
                    type="button"
                    onClick={handleInstall}
                    className="action-button action-button-secondary"
                  >
                    Install App
                  </button>
                ) : null}
                <div className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs text-muted">
                  API: <span className="font-medium text-copy">{API_URL}</span>
                </div>
              </div>
            </header>

            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(360px,0.9fr)]">
              <section className="glass-panel rounded-[28px] p-5 sm:p-6">
                <form className="space-y-5" onSubmit={handleFetch}>
                  <div className="grid gap-5 md:grid-cols-[220px_minmax(0,1fr)]">
                    <label className="field-shell">
                      <span className="field-label">Platform</span>
                      <select
                        value={platform}
                        onChange={(event) => setPlatform(event.target.value)}
                        className="field-input cursor-pointer"
                        disabled={isFetching || isDownloading}
                      >
                        {PLATFORM_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="field-shell">
                      <span className="field-label">Video URL</span>
                      <input
                        type="url"
                        inputMode="url"
                        placeholder="https://www.youtube.com/watch?v=..."
                        value={url}
                        onChange={(event) => setUrl(event.target.value)}
                        className="field-input"
                        disabled={isFetching || isDownloading}
                        autoComplete="off"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      className="action-button"
                      disabled={isFetching || isDownloading || !url.trim()}
                    >
                      {isFetching ? <Spinner label="Fetching" /> : "Fetch Video"}
                    </button>
                    <p className="text-sm text-muted">
                      Buttons stay disabled while requests are in progress to avoid duplicate API calls.
                    </p>
                  </div>
                </form>

                {notice ? (
                  <div className="mt-5">
                    <Notice type={notice.type}>{notice.message}</Notice>
                  </div>
                ) : null}

                <div className="mt-8 grid gap-5 xl:grid-cols-[minmax(0,1fr)_260px]">
                  <div className="rounded-[24px] border border-white/8 bg-white/[0.03] p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-copy">Quality selector</p>
                        <p className="mt-1 text-sm text-muted">
                          Progressive formats are prioritized for direct browser downloads.
                        </p>
                      </div>
                    </div>

                    <label className="mt-4 block">
                      <select
                        value={selectedFormat}
                        onChange={(event) => setSelectedFormat(event.target.value)}
                        className="field-input cursor-pointer"
                        disabled={!readyFormats.length || isFetching || isDownloading}
                      >
                        {readyFormats.length ? (
                          readyFormats.map((format) => (
                            <option key={format.id} value={format.id}>
                              {format.label}
                            </option>
                          ))
                        ) : (
                          <option value="">Fetch a video to load formats</option>
                        )}
                      </select>
                    </label>
                  </div>

                  <div className="rounded-[24px] border border-white/8 bg-[linear-gradient(160deg,_rgba(43,252,202,0.08),_rgba(255,255,255,0.03))] p-4 sm:p-5">
                    <p className="text-sm font-medium text-copy">Download action</p>
                    <p className="mt-1 text-sm leading-6 text-muted">
                      The selected format streams from the API and saves directly through your browser.
                    </p>

                    <button
                      type="button"
                      onClick={handleDownload}
                      className="action-button mt-5 w-full justify-center"
                      disabled={!media || !selectedFormat || isFetching || isDownloading}
                    >
                      {isDownloading ? <Spinner label="Downloading" /> : "Download Video"}
                    </button>

                    <p className="mt-3 text-xs leading-5 text-muted">
                      On iPhone or some in-app browsers, the file may open in a new viewer before you save it.
                    </p>
                  </div>
                </div>
              </section>

              <section>
                {media ? (
                  <PreviewCard media={media} />
                ) : (
                  <div className="glass-panel flex h-full min-h-[340px] flex-col justify-between rounded-[28px] p-6">
                    <div>
                      <p className="brand-font text-lg uppercase tracking-[0.3em] text-accentBlue">
                        Ready when you are
                      </p>
                      <h2 className="mt-3 text-2xl font-semibold text-copy">
                        Paste a link and fetch the video details.
                      </h2>
                      <p className="mt-3 max-w-md text-sm leading-7 text-muted">
                        Once the metadata is loaded, the app shows a preview, available formats, and
                        a one-tap download flow tailored for mobile and desktop browsers.
                      </p>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-4">
                        <p className="text-sm font-medium text-copy">PWA-ready</p>
                        <p className="mt-2 text-sm text-muted">
                          Install it on desktop or Android with the native browser prompt.
                        </p>
                      </div>
                      <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-4">
                        <p className="text-sm font-medium text-copy">Graceful errors</p>
                        <p className="mt-2 text-sm text-muted">
                          Invalid links, unsupported selections, and missing formats are surfaced clearly.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
