import type { ReactNode } from "react";

type Props = {
  breadcrumb: string[];
  // where the same thing is in Gitea
  inGitea: string;
  title: string;
  children: ReactNode;
};

// what every page puts in the pane: its top bar and its title
export function Page({ breadcrumb, inGitea, title, children }: Props) {
  return (
    <>
      <header className="flex min-h-12 items-center justify-between gap-4 border-b border-hairline px-5 md:px-8">
        <nav aria-label="Breadcrumb">
          <ol className="flex gap-2">
            {breadcrumb.map((step, index) => (
              <li key={step} className="flex gap-2">
                {index > 0 && (
                  <span aria-hidden="true" className="text-faint">
                    ›
                  </span>
                )}
                <span aria-current={index === breadcrumb.length - 1 ? "page" : undefined}>
                  {step}
                </span>
              </li>
            ))}
          </ol>
        </nav>
        <a
          className="flex min-h-10 flex-none items-center text-needs-you-text hover:underline"
          href={inGitea}
        >
          Open in Gitea
        </a>
      </header>
      <div className="px-5 py-10 md:px-8">
        <h1 className="text-[30px] leading-tight font-bold tracking-[-0.03em] text-balance">
          {title}
        </h1>
        {children}
      </div>
    </>
  );
}
