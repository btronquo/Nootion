import { useEffect, useRef, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { AudioLines, Download, Upload } from "lucide-react";
import { AUDIO_ACCEPT, intlLocale, isPlayableAudio, nextAudioSpeed, t } from "@nootion/shared";
import { fileSources, type PluginFileSource } from "../plugins/registry";
import { formatSize } from "./nodes";
import { pickFiles, uploadFile } from "./upload";

/** Files of this server, or the same through a public link: what a player may load. */
const OWN_FILE = /^\/api\/(attachments|public)\//i;

/**
 * The browser's own player for a sound (play, pause, seek, time, volume), with the file's name, a speed button
 * (1×, 1.25×… 2×, 0.75×) and a link to download it. Shared by audio blocks and file blocks holding a sound.
 */
export function AudioPlayer({ src, name, size, selected }: { src: string; name: string; size?: number; selected?: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    if (audio.current && audio.current.playbackRate !== speed) audio.current.playbackRate = speed;
  }, [speed]);

  const label = name || t("audio.title");
  return (
    <div
      className={`my-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 dark:border-neutral-800 dark:bg-neutral-900 ${selected ? "ring-2 ring-blue-400" : ""}`}
      data-audio-player=""
    >
      <div className="flex items-center gap-2 pb-1.5 text-sm">
        <AudioLines size={16} className="shrink-0 text-neutral-500" />
        <span className="min-w-0 truncate font-medium" title={label}>
          {label}
        </span>
        {!!size && <span className="shrink-0 text-xs text-neutral-500">{formatSize(size)}</span>}
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => setSpeed((s) => nextAudioSpeed(s))}
          title={t("audio.speed")}
          aria-label={t("audio.speed")}
          className="h-7 min-w-[3rem] shrink-0 rounded-md px-1.5 text-xs font-medium tabular-nums text-neutral-600 hover:bg-neutral-200/70 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-700 dark:hover:text-neutral-100"
          data-audio-speed=""
        >
          {new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 2 }).format(speed)}×
        </button>
        <a
          href={`${src}?download`}
          download={name || true}
          title={t("audio.download")}
          aria-label={t("audio.download")}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-800 dark:hover:bg-neutral-700 dark:hover:text-neutral-100"
        >
          <Download size={15} />
        </a>
      </div>
      {/* The speed can also be changed in the browser's own menu: the button follows it. */}
      <audio ref={audio} src={src} controls preload="metadata" className="block h-10 w-full" onRateChange={(e) => setSpeed(e.currentTarget.playbackRate)} />
    </div>
  );
}

/** An audio block: a sound file of the page in a player. Empty, it asks for a file. */
export function AudioBlockView({ node, updateAttributes, deleteNode, editor, extension, selected, getPos }: NodeViewProps) {
  const pageId = (extension.options as { pageId: string | null }).pageId;
  const editable = editor.isEditable;
  const src = (node.attrs.src as string | null) ?? "";
  const name = (node.attrs.name as string | null) ?? "";
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  /** Once the sound is in, the cursor goes to the line under the block, to go on writing. */
  function placed(url: string, filename: string) {
    updateAttributes({ src: url, name: filename });
    const pos = getPos();
    if (typeof pos === "number") editor.commands.focus(pos + node.nodeSize + 1);
  }

  async function upload() {
    if (!pageId) return;
    const [file] = await pickFiles(AUDIO_ACCEPT);
    if (!file) return;
    if (!isPlayableAudio(file.type, file.name)) return setError(t("audio.unsupported"));
    setUploading(true);
    setError(null);
    try {
      const up = await uploadFile(pageId, file);
      placed(up.url, up.filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  }

  /** A sound picked in a cloud drive (Nextcloud…) of a plugin, copied into the page. */
  async function pickFrom(source: PluginFileSource) {
    if (!pageId) return;
    setError(null);
    try {
      const [up] = (await source.pick({ pageId, multiple: false, accept: "audio/" })) ?? [];
      if (up) placed(up.url, up.filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  if (src && OWN_FILE.test(src)) {
    return (
      <NodeViewWrapper className="audio-block" contentEditable={false} data-audio="">
        <AudioPlayer src={src} name={name} selected={selected} />
      </NodeViewWrapper>
    );
  }

  // No sound yet.
  return (
    <NodeViewWrapper className="audio-block my-2" contentEditable={false} data-audio="">
      <div
        className={`rounded-lg border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900 ${selected ? "ring-2 ring-blue-400" : ""}`}
      >
        {!editable || !pageId ? (
          <span className="flex items-center gap-2 text-sm text-neutral-500">
            <AudioLines size={16} /> {t("audio.title")}
          </span>
        ) : (
          <div
            className="flex flex-wrap items-center gap-2"
            tabIndex={-1}
            onKeyDown={(e) => {
              if (e.key === "Escape") deleteNode();
            }}
          >
            <AudioLines size={16} className="shrink-0 text-neutral-500" />
            <button
              type="button"
              autoFocus
              onClick={upload}
              disabled={uploading}
              className="flex items-center gap-1 rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50 dark:bg-white dark:text-neutral-900"
              data-audio-upload=""
            >
              <Upload size={14} /> {uploading ? t("audio.uploading") : t("audio.upload")}
            </button>
            {fileSources().map((source) => (
              <button
                key={source.label}
                type="button"
                onClick={() => void pickFrom(source)}
                disabled={uploading}
                data-audio-source={source.label}
                className="flex items-center gap-1 rounded-md px-2 py-1.5 text-sm text-neutral-600 hover:bg-neutral-200 disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800"
              >
                <span className="text-sm leading-none">{source.icon ?? "📁"}</span> {source.label}
              </button>
            ))}
          </div>
        )}
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        {editable && pageId && <p className="mt-2 text-xs text-neutral-500">{t("audio.help")}</p>}
      </div>
    </NodeViewWrapper>
  );
}
