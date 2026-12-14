export const BUILDER_URL = 'https://vinsdata.in';

/** A quiet builder credit shown under every screen. */
export function AppFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-200 px-400 py-400 text-200 leading-200 text-muted-foreground md:px-600">
        <span>Fabric Doctor · Not a Microsoft product</span>
        <span>
          Built by{' '}
          <a
            href={BUILDER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-brand-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            vinsdata.in
          </a>
        </span>
      </div>
    </footer>
  );
}
