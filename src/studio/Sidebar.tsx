import { Table2, SquareTerminal, Network, Users, ShieldCheck, Zap, HardDrive } from 'lucide-react';
import type { MouseEvent } from 'react';

import type { StudioLocation } from '../routing/location';
import type { Route } from '../routing/routes';

/** A link the host adds to the sidebar, such as Usage in the cloud console. */
export interface HostLink {
  readonly label: string;
  readonly href: string;
  /** Marks the link as the page shown. */
  readonly current?: boolean;
}

/** The screens Studio owns, grouped by domain. */
const symbols = {
  tables: Table2,
  sql: SquareTerminal,
  schema: Network,
  users: Users,
  policies: ShieldCheck,
  functions: Zap,
  files: HardDrive,
};
const sections = [
  {
    label: 'Database',
    entries: [
      { screen: 'tables', label: 'Table editor', path: '/tables' },
      { screen: 'sql', label: 'SQL editor', path: '/sql' },
      { screen: 'schema', label: 'Schema', path: '/schema' },
    ],
  },
  {
    label: 'Auth',
    entries: [
      { screen: 'users', label: 'Users', path: '/users' },
      { screen: 'policies', label: 'Policies', path: '/policies' },
    ],
  },
  {
    label: 'Edge functions',
    entries: [{ screen: 'functions', label: 'Functions', path: '/functions' }],
  },
  { label: 'Storage', entries: [{ screen: 'files', label: 'Buckets', path: '/files' }] },
] as const satisfies readonly {
  label: string;
  entries: readonly { screen: Route['screen']; label: string; path: string }[];
}[];

interface SidebarProps {
  readonly route: Route;
  readonly location: StudioLocation;
  /** The host's links, shown last under "Project". */
  readonly hostLinks: readonly HostLink[];
}

/** Moves within Studio without reloading the page, unless the user asked for a new tab. */
function followInside(
  event: MouseEvent<HTMLAnchorElement>,
  location: StudioLocation,
  path: string,
) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }
  event.preventDefault();
  location.navigate(path);
}

/** The project's sidebar: Studio's screens, then the host's links. */
export function Sidebar({ route, location, hostLinks }: SidebarProps) {
  return (
    <nav className="studio-sidebar" aria-label="Project">
      {sections.map((section) => (
        <div key={section.label} className="studio-sidebar-section">
          <span className="studio-sidebar-label">{section.label}</span>
          {section.entries.map((entry) => {
            const Icon = symbols[entry.screen];
            return (
              <a
                title={entry.label}
                key={entry.screen}
                href={location.href(entry.path)}
                aria-current={route.screen === entry.screen ? 'page' : undefined}
                onClick={(event) => {
                  followInside(event, location, entry.path);
                }}
              >
                <Icon size={19} aria-hidden="true" />
                <span>{entry.label}</span>
              </a>
            );
          })}
        </div>
      ))}
      {hostLinks.length > 0 && (
        <div className="studio-sidebar-section">
          <span className="studio-sidebar-label">Project</span>
          {hostLinks.map((link) => (
            <a key={link.href} href={link.href} aria-current={link.current ? 'page' : undefined}>
              {link.label}
            </a>
          ))}
        </div>
      )}
    </nav>
  );
}
