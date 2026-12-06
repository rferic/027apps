import type { ReactNode } from "react";

/**
 * One real capture: both theme files live in the DOM and the landing's theme
 * class chooses one, like the brand wordmark. The image itself is never tinted
 * or darkened with a filter.
 */
export interface ShowcaseShot {
  light: string;
  dark: string;
  alt: string;
  label?: string;
}

export function ThemeImage({
  light,
  dark,
  alt,
  width = 540,
  height = 1200,
}: {
  light: string;
  dark: string;
  alt: string;
  width?: number;
  height?: number;
}) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- static capture */}
      <img
        className="showcase-shot showcase-shot-light"
        src={light}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- static capture */}
      <img
        className="showcase-shot showcase-shot-dark"
        src={dark}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
      />
    </>
  );
}

/** A single capture in the same frame as the module shots. */
export function CaptureFigure({
  shot,
  className,
}: {
  shot: ShowcaseShot;
  className?: string;
}) {
  return (
    <figure className={`showcase-single${className ? ` ${className}` : ""}`}>
      <div className="showcase-frame">
        <ThemeImage light={shot.light} dark={shot.dark} alt={shot.alt} />
      </div>
      {shot.label ? <figcaption>{shot.label}</figcaption> : null}
    </figure>
  );
}

/** One module's real screens: a large hero and the secondary states that matter. */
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
          <ThemeImage light={hero.light} dark={hero.dark} alt={hero.alt} />
        </div>
        <figcaption>{hero.caption}</figcaption>
      </figure>
      <div className="showcase-thumbs">
        {shots.map((shot) => (
          <figure key={shot.light}>
            <div className="showcase-frame">
              <ThemeImage light={shot.light} dark={shot.dark} alt={shot.alt} />
            </div>
            {shot.label ? <figcaption>{shot.label}</figcaption> : null}
          </figure>
        ))}
      </div>
    </div>
  );
}
