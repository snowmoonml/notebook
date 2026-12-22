import { InstallCommand } from "./InstallCommand";
import styles from "./Hero.module.css";

export function Hero() {
  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <p className={styles.eyebrow}>
        <span className={styles.eyebrowMark} aria-hidden="true" />
        LuaJIT notebook for Snowmoon ML
      </p>
      <h1 id="hero-title" className={styles.title}>
        A local notebook<br />{" "}for Snowmoon ML.
      </h1>
      <p className={styles.lede}>
        Write and run Lua cells, inspect typed tensors, and train models in your browser — everything stays on your machine.
      </p>
      <InstallCommand />
    </section>
  );
}
