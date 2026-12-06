import type { ReactNode } from "react";

/**
 * One module's real screens: a large hero and the secondary states that matter.
 * Each shot carries both themes; CSS picks the one that matches the landing
 * (the same `-light`/`-dark` mechanism as the brand wordmark), so the capture
 * is never tinted or darkened with a filter.
 */
export interface ShowcaseShot {
  light: string;
  dark: string;
  alt: string;
  label?: string;
}

export function ModuleShowcase({
  hero,
  shots,
}: {
  hero: ShowcaseShot & { caption: ReactNode };
  shots: ShowcaseShot[];
}) {
  return (
    <div className="showcase">
      <figure className="showcase-hero">
        <div className="showcase-frame">
          {/* eslint-disable-next-line @next/next/no-img-element -- static capture */}
          <img
            className="showcase-shot showcase-shot-light"
            src={hero.light}
            alt={hero.alt}
            width={540}
            height={1200}
            loading="lazy"
            decoding="async"
          />
          {/* eslint-disable-next-line @next/next/no-img-element -- static capture */}
          <img
            className="showcase-shot showcase-shot-dark"
            src={hero.dark}
            alt={hero.alt}
            width={540}
            height={1200}
            loading="lazy"
            decoding="async"
          />
        </div>
        <figcaption>{hero.caption}</figcaption>
      </figure>
      <div className="showcase-thumbs">
        {shots.map((shot) => (
          <figure key={shot.light}>
            <div className="showcase-frame">
              {/* eslint-disable-next-line @next/next/no-img-element -- static capture */}
              <img
                className="showcase-shot showcase-shot-light"
                src={shot.light}
                alt={shot.alt}
                width={540}
                height={1200}
                loading="lazy"
                decoding="async"
              />
              {/* eslint-disable-next-line @next/next/no-img-element -- static capture */}
              <img
                className="showcase-shot showcase-shot-dark"
                src={shot.dark}
                alt={shot.alt}
                width={540}
                height={1200}
                loading="lazy"
                decoding="async"
              />
            </div>
            {shot.label ? <figcaption>{shot.label}</figcaption> : null}
          </figure>
        ))}
      </div>
    </div>
  );
}
