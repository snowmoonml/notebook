import { SITE } from "../config/site";
import { Brand } from "./Brand";
import { HeaderLink } from "./HeaderLink";
import styles from "./SiteHeader.module.css";

export function SiteHeader() {
  return (
    <header className={styles.siteHeader}>
      <Brand />
      <nav className={styles.links} aria-label="Notebook resources">
        <HeaderLink href={SITE.docsUrl} label="Docs" />
        <HeaderLink href={SITE.githubUrl} label="GitHub" />
      </nav>
    </header>
  );
}
