import { SITE } from "../config/site";
import styles from "./GitHubButton.module.css";

export function GitHubButton() {
  return (
    <a
      className={styles.githubButton}
      href={SITE.githubUrl}
      target="_blank"
      rel="noopener noreferrer"
    >
      GitHub
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M4.5 11.5L11.5 4.5M11.5 4.5H6M11.5 4.5V10"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </a>
  );
}
