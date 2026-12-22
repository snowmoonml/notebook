import { useCopyToClipboard } from "../hooks/useCopyToClipboard";
import { cx } from "../lib/classnames";
import styles from "./CopyButton.module.css";

interface CopyButtonProps {
  text: string;
}

export function CopyButton({ text }: CopyButtonProps) {
  const { state, copy } = useCopyToClipboard();
  const label = state === "copied" ? "Copied" : state === "failed" ? "Select" : "Copy";
  const status = state === "copied"
    ? "Install command copied to clipboard"
    : state === "failed"
      ? "Could not copy automatically"
      : "";

  return (
    <>
      <button
        type="button"
        id="copy-install"
        className={cx(styles.copyButton, state === "copied" && styles.copied)}
        aria-label="Copy install command"
        onClick={() => void copy(text)}
      >
        {label}
      </button>
      <span className="sr-only" id="copy-status" aria-live="polite">{status}</span>
    </>
  );
}
