import { useRef } from "react";
import { SITE } from "../config/site";
import { CopyButton } from "./CopyButton";
import styles from "./InstallCommand.module.css";

export function InstallCommand() {
  const command = useRef<HTMLElement>(null);

  const selectCommand = () => {
    const node = command.current;
    const selection = window.getSelection();
    if (!node || !selection) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  return (
    <div className={styles.installWrap}>
      <div className={styles.install} role="group" aria-label="Install Snowmoon Notebook">
        <code
          ref={command}
          id="install-command"
          className={styles.command}
          onClick={selectCommand}
        >
          {SITE.installCommand}
        </code>
        <CopyButton text={SITE.installCommand} />
      </div>
      <p className={styles.hint}>macOS and Linux · installs into <code>~/.local/bin</code></p>
    </div>
  );
}
