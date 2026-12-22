import { SITE } from "../config/site";
import styles from "./ShowcaseWindow.module.css";

export function ShowcaseWindow() {
  return (
    <section className={styles.showcase} id="preview" aria-label="Snowmoon Notebook preview">
      <figure className={styles.window}>
        <div className={styles.windowBar} aria-hidden="true">
          <span className={styles.windowDots}><i /><i /><i /></span>
          <span className={styles.windowTitle}>Snowmoon Notebook</span>
        </div>
        <img
          src={SITE.previewImage}
          alt={SITE.previewImageAlt}
          width={2174}
          height={1564}
          loading="lazy"
          decoding="async"
        />
      </figure>
    </section>
  );
}
