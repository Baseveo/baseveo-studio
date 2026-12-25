import { Play, WandSparkles } from 'lucide-react';
import { useRef, useState } from 'react';

import type { ApiClient } from '../api/client';
import { CodeEditor, type CodeEditorHandle, type Selection } from './CodeEditor';
import { formatScript } from './format';
import { firstLine, HistoryList } from './HistoryList';
import { ResultTable } from './ResultTable';
import {
  addToHistory,
  historyKey,
  readHistory,
  writeHistory,
  type HistoryEntry,
} from './scriptHistory';
import { TabBar } from './TabBar';
import {
  activeTab,
  addTab,
  changeTab,
  closeTab,
  isEdited,
  moveTab,
  openTab,
  tabsKey,
  type Tab,
} from './tabs';
import { templates } from './templates';
import { useCatalog } from './useCatalog';
import { useOpenTabs } from './useOpenTabs';
import { useRuns } from './useRuns';

interface SqlEditorProps {
  readonly client: ApiClient;
  /** The schema the API exposes, whose tables need no schema name. */
  readonly schema: string;
  /** Names the project in the browser's storage: the base URL of its API. */
  readonly project: string;
  /** The browser's localStorage; replaced in tests. */
  readonly storage?: Storage;
  /** The current time; replaced in tests. */
  readonly now?: () => Date;
}

const nothingSelected: Selection = { from: 0, to: 0 };

/** The selection, unless it holds nothing to run. */
function selectedPart({ script }: Pick<Tab, 'script'>, { from, to }: Selection): Selection | null {
  return script.slice(from, to).trim() === '' ? null : { from, to };
}

/** A command after which the names of the database may have changed. */
const changesNames = /^(?:CREATE|ALTER|DROP)\b/;

/** Runs SQL scripts as the database owner and shows the result of each statement. */
export function SqlEditor({
  client,
  schema,
  project,
  storage = localStorage,
  now = () => new Date(),
}: SqlEditorProps) {
  const { open, latest, change, refused } = useOpenTabs(storage, tabsKey(project));
  const { catalog, error: catalogError, refresh } = useCatalog(client);
  const runs = useRuns(client);
  const [selection, setSelection] = useState(nothingSelected);
  const latestSelection = useRef(nothingSelected);
  const [history, setHistory] = useState<HistoryEntry[]>(() =>
    readHistory(storage, historyKey(project)),
  );
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [closing, setClosing] = useState<Tab | null>(null);
  const editor = useRef<CodeEditorHandle>(null);

  const tab = activeTab(open);
  const { running, results, failure } = runs.of(tab.id);
  const selected = selectedPart(tab, selection) !== null;

  function saveHistory(next: HistoryEntry[]) {
    setHistory(next);
    try {
      writeHistory(storage, historyKey(project), next);
      setHistoryError(null);
    } catch {
      setHistoryError('The browser did not let Studio keep the history: it lasts until you leave.');
    }
  }

  async function run() {
    // From the keyboard, this may come before the last key typed is on screen.
    const { id, script: whole } = activeTab(latest());
    const part = selectedPart({ script: whole }, latestSelection.current) ?? {
      from: 0,
      to: whole.length,
    };
    const script = whole.slice(part.from, part.to);
    if (script.trim() === '' || runs.of(id).running) {
      return;
    }
    saveHistory(addToHistory(history, script, now()));
    const finished = await runs.start(id, { script: whole, ...part });
    if (finished?.some((result) => changesNames.test(result.command)) === true) {
      refresh();
    }
  }

  function format() {
    try {
      const { id, script } = activeTab(latest());
      const formatted = formatScript(script);
      change((current) => changeTab(current, id, { script: formatted }));
      setNotice(null);
    } catch {
      setNotice('This script could not be formatted: it is left as it was.');
    }
  }

  function show(update: Parameters<typeof change>[0]) {
    change(update);
    setNotice(null);
    editor.current?.focus();
  }

  function openScript(name: string, script: string) {
    show((current) => openTab(current, { name, script, baseline: script }));
  }

  function close(closed: Tab) {
    runs.cancel(closed.id);
    setClosing(null);
    show((current) => closeTab(current, closed.id));
  }

  return (
    <div className="sql-page">
      <aside aria-label="Scripts">
        <HistoryList
          history={history}
          error={historyError}
          onOpen={(script) => {
            openScript(firstLine(script).slice(0, 40), script);
          }}
          onClear={() => {
            saveHistory([]);
          }}
        />
      </aside>
      <section aria-label="SQL editor" className="sql-editor">
        <TabBar
          open={open}
          onShow={(id) => {
            change((current) => ({ ...current, activeId: id }));
            setNotice(null);
          }}
          onAdd={() => {
            show(addTab);
          }}
          onClose={(closed) => {
            if (isEdited(closed) || runs.of(closed.id).running) {
              setClosing(closed);
            } else {
              close(closed);
            }
          }}
          onRename={(id, name) => {
            change((current) => changeTab(current, id, { name }));
          }}
          onMove={(id, place) => {
            change((current) => moveTab(current, id, place));
          }}
        />
        <div id="sql-script" role="tabpanel" aria-label={tab.name}>
          <div className="actions">
            <button
              type="button"
              className="primary"
              title="Ctrl+Enter or Cmd+Enter"
              onClick={() => void run()}
              disabled={running || tab.script.trim() === ''}
            >
              <Play size={14} aria-hidden="true" />
              {running ? 'Running…' : selected ? 'Run selection' : 'Run'}
            </button>
            {running && (
              <button
                type="button"
                onClick={() => {
                  runs.cancel(tab.id);
                }}
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              title="Shift+Alt+F"
              onClick={format}
              disabled={tab.script.trim() === ''}
            >
              <WandSparkles size={14} aria-hidden="true" />
              Format
            </button>
            <select
              aria-label="Templates"
              value=""
              onChange={(event) => {
                const chosen = templates.find(({ name }) => name === event.target.value);
                if (chosen !== undefined) {
                  openScript(chosen.name, chosen.script);
                }
              }}
            >
              <option value="">Templates</option>
              {templates.map(({ name }) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </div>
          <CodeEditor
            ref={editor}
            label="SQL script"
            documentId={tab.id}
            value={tab.script}
            catalog={catalog}
            defaultSchema={schema}
            onChange={(script) => {
              change((current) => changeTab(current, tab.id, { script }));
              setNotice(null);
            }}
            onSelect={(next) => {
              latestSelection.current = next;
              setSelection(next);
            }}
            shortcuts={{ 'Mod-Enter': () => void run(), 'Shift-Alt-f': format }}
          />
          <p className="muted">
            SQL runs as the database owner: it bypasses RLS and can change anything. A script runs
            in one transaction, unless it contains its own BEGIN and COMMIT.
          </p>
          {refused && (
            <p className="warning">
              The browser did not let Studio keep the tabs: they last until you leave this screen.
            </p>
          )}
          {catalogError !== null && (
            <p className="warning">The names of tables are not completed: {catalogError}</p>
          )}
          {notice !== null && <p role="status">{notice}</p>}
          {failure !== null && (
            <p role="alert">
              {failure.location !== null && <strong>{failure.location}: </strong>}
              {failure.message}
            </p>
          )}
          {results.map((result, index) => (
            <ResultTable key={index} result={result} />
          ))}
        </div>
      </section>
      {closing !== null && (
        <div className="studio-overlay">
          <div role="alertdialog" aria-modal="true" aria-label={`Close ${closing.name}`}>
            <p>
              {runs.of(closing.id).running && 'The script that runs will be cancelled. '}
              {isEdited(closing) &&
                `What you typed in ${closing.name} is not saved and will be lost.`}
            </p>
            <div className="actions">
              <button
                type="button"
                autoFocus
                onClick={() => {
                  setClosing(null);
                }}
              >
                Keep it open
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  close(closing);
                }}
              >
                Close the tab
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
