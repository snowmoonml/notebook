import { Brand } from "./Brand";
import { GitHubButton } from "./GitHubButton";
import styles from "./SiteHeader.module.css";

export function SiteHeader() {
  return (
    <header className={styles.siteHeader}>
      <Brand />
      <GitHubButton />
    </header>
  );
}
