/**
 * The 027Apps lockup used by the public site: the pulse mark plus the wordmark,
 * so the nav and the footer draw the same brand from one place.
 */
export function BrandLockup({ height = 22 }: { height?: number }) {
  return (
    <>
      <svg
        className="pulse"
        viewBox="0 0 48 26"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polyline
          points="2,14 9,14 11.5,10 14,14 17,14 18.5,16.5 20.5,1.5 22.5,23 25,14 27,10.5 29.5,14 46,14"
          transform="translate(0,-1)"
        />
      </svg>
      <img src="/brand/wordmark-bare-dark.svg" alt="027Apps" height={height} />
    </>
  );
}
