import { Play, Save, WandSparkles } from 'lucide-react';
import { useRef, useState } from 'react';

import type { ApiClient } from '../api/client';
import { savedScriptsError, type ScriptSummary } from '../api/savedScripts';
import { ConfirmDialog } from './ConfirmDialog';
import { CodeEditor, type CodeEditorHandle, type Selection } from './CodeEditor';
import { destructiveStatements, type DestructiveStatement } from './destructive';
import { formatScript } from './format';
import { firstLine, HistoryList } from './HistoryList';
import { Menu } from './Menu';
import { PlaceDialog } from './PlaceDialog';
import { PlanTable } from './PlanTable';
import { ResultView } from './ResultView';
import {
  addToHistory,
  historyKey,
  readHistory,
  writeHistory,
  type HistoryEntry,
} from './scriptHistory';
import { ScriptPanel } from './ScriptPanel';
import { destinations } from './scriptTree';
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
  withPlainLineEnds,
  type Tab,
} from './tabs';
import { templates } from './templates';
import { useCatalog } from './useCatalog';
import { useOpenTabs } from './useOpenTabs';
import { isWord, splitStatements, tokenize } from './tokens';
import { useRuns, type Runnable } from './useRuns';
import { useSavedScripts } from './useSavedScripts';
import { detached, useScriptSaving } from './useScriptSaving';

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

const explainChoices = [
  { value: 'plan', label: 'Show the plan' },
  { value: 'analyze', label: 'Explain analyze…' },
] as const;

const templateChoices = templates.map(({ name }) => ({ value: name, label: name }));

const nothingSelected: Selection = { from: 0, to: 0 };

/** The selection, unless it holds nothing to run. */
function selectedPart({ script }: Pick<Tab, 'script'>, { from, to }: Selection): Selection | null {
  return script.slice(from, to).trim() === '' ? null : { from, to };
}

/** What waits for the user to agree. */
type Question = { readonly tabId: string; readonly runnable: Runnable } & (
  { readonly analyze: true } | { readonly analyze: false; readonly found: DestructiveStatement[] }
);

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
  const [asking, setAsking] = useState<Question | null>(null);
  const editor = useRef<CodeEditorHandle>(null);

  const saved = useSavedScripts(client);
  const saving = useScriptSaving({
    client,
    tabs: { latest, change },
    onProblem: setNotice,
    onSaved: (tab, thenClose) => {
      setNotice('Saved.');
      void saved.reload();
      const now = latest().tabs.find((candidate) => candidate.id === tab.id);
      if (thenClose && now !== undefined && !isEdited(now)) {
        close(tab);
      }
    },
  });

  // A saved script may have been renamed since its tab was opened.
  const named = {
    ...open,
    tabs: open.tabs.map((tab) => ({
      ...tab,
      name: saved.scripts.find((script) => script.id === tab.scriptId)?.name ?? tab.name,
    })),
  };
  const tab = activeTab(named);
  const { running, results, plan, failure } = runs.of(tab.id);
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

  // What follows reads the script and the selection as they are now: a shortcut may come before
  // the last key typed is on screen.

  function run() {
    const { id, script } = activeTab(latest());
    const part = selectedPart({ script }, latestSelection.current) ?? {
      from: 0,
      to: script.length,
    };
    if (script.slice(part.from, part.to).trim() === '' || runs.of(id).running) {
      return;
    }
    const runnable = { script, ...part };
    const lineBefore = script.slice(0, part.from).split('\n').length - 1;
    const found = destructiveStatements(script.slice(part.from, part.to)).map((statement) => ({
      ...statement,
      line: statement.line + lineBefore,
    }));
    if (found.length > 0) {
      setAsking({ tabId: id, runnable, analyze: false, found });
    } else {
      void start(id, runnable);
    }
  }

  async function start(tabId: string, runnable: Runnable) {
    const { script, from, to } = runnable;
    saveHistory(addToHistory(history, script.slice(from, to), now()));
    const finished = await runs.start(tabId, runnable);
    if (finished?.some((result) => changesNames.test(result.command)) === true) {
      refresh();
    }
  }

  /** Explains the statement selected, or the one where the cursor is. */
  function explain(analyze: boolean) {
    const { id, script } = activeTab(latest());
    const { from, to } = latestSelection.current;
    const part = selectedPart({ script }, latestSelection.current);
    const statements = splitStatements(tokenize(script));
    const chosen =
      part === null
        ? // After the last statement, the cursor still means that one.
          [statements.find((statement) => (statement.at(-1)?.to ?? 0) >= to) ?? statements.at(-1)]
        : splitStatements(tokenize(script.slice(from, to)));
    const [statement] = chosen;
    if (statement === undefined || chosen.length > 1) {
      setNotice('Select one statement to explain.');
      return;
    }
    if (isWord(statement[0], 'explain')) {
      setNotice('This statement is already an EXPLAIN: use Run.');
      return;
    }
    const start = part === null ? 0 : from;
    const runnable = {
      script,
      from: start + (statement[0]?.from ?? 0),
      to: start + (statement.at(-1)?.to ?? 0),
    };
    setNotice(null);
    if (analyze) {
      setAsking({ tabId: id, runnable, analyze });
    } else {
      void runs.explain(id, runnable, false);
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

  function openScript(name: string, script: string, scriptId: string | null = null) {
    show((current) => openTab(current, { name, script, baseline: script, scriptId }));
  }

  /** Shows a saved script as it is now, unless its tab has edits to keep. */
  async function openSaved({ id, name }: ScriptSummary) {
    const opened = () => latest().tabs.find((candidate) => candidate.scriptId === id);
    const before = opened();
    if (before !== undefined && isEdited(before)) {
      show((current) => ({ ...current, activeId: before.id }));
      return;
    }
    try {
      const { content } = await client.savedScripts.readScript(id);
      const already = opened();
      if (already === undefined) {
        openScript(name, content, id);
      } else {
        const script = withPlainLineEnds(content);
        show((current) => ({
          ...(isEdited(already)
            ? current
            : changeTab(current, already.id, { script, baseline: script })),
          activeId: already.id,
        }));
      }
    } catch (caught) {
      setNotice(savedScriptsError(caught));
      await saved.reload();
    }
  }

  async function rename(renamed: Tab, name: string) {
    try {
      if (renamed.scriptId !== null) {
        await client.savedScripts.updateScript(renamed.scriptId, { name });
        await saved.reload();
      }
      change((current) => changeTab(current, renamed.id, { name }));
    } catch (caught) {
      setNotice(`Not renamed. ${savedScriptsError(caught)}`);
    }
  }

  function close(closed: Tab) {
    runs.cancel(closed.id);
    setClosing(null);
    show((current) => closeTab(current, closed.id));
  }

  return (
    <div
      className="sql-page"
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
          event.preventDefault();
          void saving.save(tab.id);
        }
      }}
    >
      <aside aria-label="Scripts">
        <ScriptPanel
          client={client}
          saved={saved}
          shownId={tab.scriptId}
          onOpen={(script) => void openSaved(script)}
          onDeleted={(id) => {
            change((current) => {
              const orphan = current.tabs.find((candidate) => candidate.scriptId === id);
              return orphan === undefined ? current : changeTab(current, orphan.id, detached);
            });
          }}
        />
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
          open={named}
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
          onRename={(renamed, name) => void rename(renamed, name)}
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
              onClick={run}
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
              title="Ctrl+S or Cmd+S"
              onClick={() => void saving.save(tab.id)}
              disabled={tab.scriptId === null ? tab.script.trim() === '' : !isEdited(tab)}
            >
              <Save size={14} aria-hidden="true" />
              Save
            </button>
            <button
              type="button"
              title="Shift+Alt+F"
              onClick={format}
              disabled={tab.script.trim() === ''}
            >
              <WandSparkles size={14} aria-hidden="true" />
              Format
            </button>
            <Menu
              label="Explain"
              items={explainChoices}
              onChoose={(choice) => {
                explain(choice === 'analyze');
              }}
            />
            <Menu
              label="Templates"
              items={templateChoices}
              onChoose={(name) => {
                openScript(
                  name,
                  templates.find((template) => template.name === name)?.script ?? '',
                );
              }}
            />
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
            shortcuts={{ 'Mod-Enter': run, 'Shift-Alt-f': format }}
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
          {plan !== null && <PlanTable plan={plan} />}
          {results.map((result, index) => (
            <ResultView key={index} result={result} />
          ))}
        </div>
      </section>
      {closing !== null && (
        <ConfirmDialog
          label={`Close ${closing.name}`}
          confirm={isEdited(closing) ? 'Close without saving' : 'Close the tab'}
          refuse="Keep it open"
          {...(isEdited(closing) && {
            alternative: {
              label: 'Save',
              onChoose: () => {
                setClosing(null);
                void saving.save(closing.id, true);
              },
            },
          })}
          onConfirm={() => {
            close(closing);
          }}
          onRefuse={() => {
            setClosing(null);
          }}
        >
          <p>
            {runs.of(closing.id).running && 'The script that runs will be cancelled. '}
            {isEdited(closing) &&
              `What you typed in ${closing.name} is not saved and will be lost.`}
          </p>
        </ConfirmDialog>
      )}
      {saving.question?.ask === 'place' && (
        <PlaceDialog
          title="Save the script"
          action="Save"
          fields="both"
          initial={{ name: saving.question.tab.name, folderId: null }}
          destinations={destinations(saved.tree)}
          onSubmit={saving.saveAt}
          onClose={saving.dismiss}
        />
      )}
      {saving.question?.ask === 'replace' && (
        <ConfirmDialog
          label="The script changed elsewhere"
          confirm="Replace it"
          refuse="Cancel"
          alternative={{ label: 'Save as a new script', onChoose: saving.keepBoth }}
          onConfirm={() => void saving.replace()}
          onRefuse={saving.dismiss}
        >
          <p>
            Another text was saved under {saving.question.tab.name} since you opened it. Saving
            yours would replace it.
          </p>
        </ConfirmDialog>
      )}
      {asking !== null && (
        <ConfirmDialog
          label={asking.analyze ? 'Explain analyze' : 'Destructive statements'}
          confirm={asking.analyze ? 'Run and roll back' : 'Run anyway'}
          refuse="Cancel"
          onConfirm={() => {
            setAsking(null);
            if (asking.analyze) {
              void runs.explain(asking.tabId, asking.runnable, true);
            } else {
              void start(asking.tabId, asking.runnable);
            }
          }}
          onRefuse={() => {
            setAsking(null);
          }}
        >
          {asking.analyze ? (
            <p>
              This runs the statement to measure it, then rolls it back. The next values of
              sequences, and what a function did outside this database, are not undone.
            </p>
          ) : (
            <>
              <p>These statements may destroy data:</p>
              <ul>
                {asking.found.map((statement) => (
                  <li key={`${String(statement.line)} ${statement.text}`}>
                    Line {statement.line}: <code>{statement.text}</code> {statement.reason}.
                  </li>
                ))}
              </ul>
            </>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
