import { Hero } from "./components/Hero";
import { PixelSnow } from "./components/PixelSnow";
import { ShowcaseWindow } from "./components/ShowcaseWindow";
import { SiteHeader } from "./components/SiteHeader";
import styles from "./App.module.css";

export function App() {
  return (
    <>
      <PixelSnow />
      <div className={styles.page}>
        <SiteHeader />
        <main>
          <Hero />
          <ShowcaseWindow />
        </main>
      </div>
    </>
  );
}
