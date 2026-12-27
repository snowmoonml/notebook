import styles from "./HeaderLink.module.css";

export function HeaderLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      className={styles.headerLink}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {label}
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
