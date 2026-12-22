import { SITE } from "../config/site";
import styles from "./Brand.module.css";

export function Brand() {
  return (
    <a className={styles.brand} href="./" aria-label="Snowmoon Notebook home">
      <img src={SITE.logo} width={30} height={30} alt="" />
      <span className={styles.name}>Snowmoon</span>
      <span className={styles.sub}>Notebook</span>
    </a>
  );
}
