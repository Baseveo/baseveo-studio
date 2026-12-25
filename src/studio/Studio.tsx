import { lazy, Suspense, useMemo, type ReactNode } from 'react';

import { createApiClient } from '../api/client';
import type { Transport } from '../api/transport';
import { FilesPage } from '../files/FilesPage';
import { FunctionsPage } from '../functions/FunctionsPage';
import { PoliciesPage } from '../policies/PoliciesPage';
import type { StudioLocation } from '../routing/location';
import { parseRoute, routePath } from '../routing/routes';
import { SchemaPage } from '../schema/SchemaPage';
import { TablesPage } from '../tables/TablesPage';
import { UsersPage } from '../users/UsersPage';
import { UnsavedChanges } from './UnsavedChanges';
import { useGuardedLocation } from './useGuardedLocation';
import { Sidebar, type HostLink } from './Sidebar';

/** Loaded when it is first opened: its code editor weighs more than the other screens together. */
const SqlEditor = lazy(async () => {
  try {
    return { default: (await import('../sql/SqlEditor')).SqlEditor };
  } catch {
    // The host may have replaced its files with those of another version since the page opened.
    return { default: () => <p role="alert">The SQL editor could not load: reload the page.</p> };
  }
});

/** What a host gives Studio to show one project. */
export interface StudioProps {
  /** How requests reach the project, with their credentials. */
  readonly transport: Transport;
  /** The schema the rest service exposes; Studio edits rows of this schema only. */
  readonly schema: string;
  /** The current path, with its query, and how to move, from the host's URL. */
  readonly location: StudioLocation;
  /** The host's top bar: project name and actions, or the organization and project switcher. */
  readonly topBar?: ReactNode;
  /** The host's links at the end of the sidebar. */
  readonly hostLinks?: readonly HostLink[];
}

/** The project screens of Studio, with their sidebar, inside the host's top bar. */
export function Studio({ transport, schema, location, topBar, hostLinks = [] }: StudioProps) {
  const client = useMemo(() => createApiClient(transport), [transport]);
  const guarded = useGuardedLocation(location);
  const route = parseRoute(guarded.path);

  let screen: ReactNode;
  switch (route.screen) {
    case 'tables':
      screen =
        route.schema !== null && route.schema !== schema ? (
          <p role="alert">
            Studio edits the rows of the exposed schema, {schema}, and not of {route.schema}.
          </p>
        ) : (
          <TablesPage
            key={guarded.departures}
            onUnsaved={guarded.setUnsaved}
            policiesHref={location.href('/policies')}
            onOpenPolicies={() => {
              location.navigate('/policies');
            }}
            client={client}
            schema={schema}
            selectedName={route.table}
            query={route.query}
            onOpen={(table, query) => {
              location.navigate(routePath({ screen: 'tables', schema, table, query }));
            }}
          />
        );
      break;
    case 'sql':
      screen = (
        <Suspense fallback={<p role="status">Loading the SQL editor…</p>}>
          <SqlEditor client={client} schema={schema} project={transport.baseURL} />
        </Suspense>
      );
      break;
    case 'schema':
      screen = (
        <SchemaPage
          client={client}
          schema={schema}
          tableHref={(table) =>
            location.href(routePath({ screen: 'tables', schema, table, query: '' }))
          }
          onOpenTable={(table) => {
            location.navigate(routePath({ screen: 'tables', schema, table, query: '' }));
          }}
        />
      );
      break;
    case 'users':
      screen = <UsersPage client={client} />;
      break;
    case 'policies':
      screen = <PoliciesPage client={client} schema={schema} />;
      break;
    case 'files':
      screen = <FilesPage client={client} />;
      break;
    case 'functions':
      screen = (
        <FunctionsPage
          client={client.functions}
          selectedName={route.name}
          onSelect={(name) => {
            location.navigate(routePath({ screen: 'functions', name }));
          }}
        />
      );
      break;
    case 'not-found':
      screen = (
        <p role="alert">
          This page does not exist.{' '}
          <a
            href={location.href('/tables')}
            onClick={(event) => {
              event.preventDefault();
              location.navigate('/tables');
            }}
          >
            Open the table editor
          </a>
        </p>
      );
      break;
  }

  return (
    <div className="baseveo-studio">
      {topBar}
      <div className="studio-body">
        <Sidebar route={route} location={location} hostLinks={hostLinks} />
        <main className="studio-screen">{screen}</main>
        {guarded.leaving !== null && (
          <UnsavedChanges table={guarded.leaving} onLeave={guarded.leave} onStay={guarded.stay} />
        )}
      </div>
    </div>
  );
}
