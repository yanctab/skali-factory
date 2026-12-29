import type { ReactNode } from "react";
import { Link } from "react-router";

// a step of the breadcrumb, with where it leads when it is not this page
type Step = string | { name: string; to: string };

type Props = {
  breadcrumb: Step[];
  // where the same thing is in Gitea
  inGitea: string;
  title: string;
  // the ways to look at this page, when there is more than one
  views?: { name: string; to: string; current: boolean }[];
  children: ReactNode;
};

// what every page puts in the pane: its top bar and its title
export function Page({ breadcrumb, inGitea, title, views, children }: Props) {
  return (
    <>
      <header className="flex min-h-12 flex-wrap items-center gap-x-4 border-b border-hairline px-5 md:px-8">
        <nav aria-label="Breadcrumb">
          <ol className="flex gap-2">
            {breadcrumb.map((step, index) => (
              <li
                key={typeof step === "string" ? step : step.name}
                className="flex items-center gap-2"
              >
                {index > 0 && (
                  <span aria-hidden="true" className="text-faint">
                    ›
                  </span>
                )}
                {typeof step === "string" ? (
                  <span aria-current={index === breadcrumb.length - 1 ? "page" : undefined}>
                    {step}
                  </span>
                ) : (
                  <Link
                    to={step.to}
                    className="flex min-h-10 items-center text-needs-you-text underline underline-offset-4 hover:decoration-2"
                  >
                    {step.name}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </nav>
        {views && (
          <nav aria-label="Views" className="ml-auto flex gap-1 py-1">
            {views.map((view) => (
              <Link
                key={view.name}
                to={view.to}
                aria-current={view.current ? "page" : undefined}
                className="flex min-h-10 items-center rounded-full border border-transparent px-4 text-muted hover:bg-hover hover:text-text aria-[current=page]:border-needs-you aria-[current=page]:bg-needs-you/10 aria-[current=page]:text-needs-you-text"
              >
                {view.name}
              </Link>
            ))}
          </nav>
        )}
        <a
          className={`${views ? "" : "ml-auto "}flex min-h-10 flex-none items-center text-needs-you-text hover:underline`}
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
