import {
  activeTab,
  addTab,
  adoptTabs,
  changeTab,
  closeTab,
  isEdited,
  moveTab,
  openTab,
  parseTabs,
  type OpenTabs,
} from './tabs';

const names = (open: OpenTabs) => open.tabs.map((tab) => tab.name);
const three = addTab(addTab(addTab(null)));
const [first, second, third] = three.tabs.map((tab) => tab.id) as [string, string, string];

describe('tabs', () => {
  it('names a new tab with the first free number', () => {
    expect(names(three)).toEqual(['Query 1', 'Query 2', 'Query 3']);
    expect(names(addTab(closeTab(three, first)))).toEqual(['Query 2', 'Query 3', 'Query 1']);
  });

  it('opens a script in place of an empty tab only', () => {
    const script = {
      name: 'Saved',
      script: 'select 1;\r\n',
      baseline: 'select 1;\r\n',
      scriptId: null,
    };
    const opened = openTab(three, script);
    expect(names(opened)).toEqual(['Query 1', 'Query 2', 'Saved']);
    expect(activeTab(opened).script).toBe('select 1;\n');
    expect(isEdited(activeTab(opened))).toBe(false);
    expect(names(openTab(opened, script))).toHaveLength(4);
  });

  it('shows the neighbour of a closed tab, and never closes the last one for good', () => {
    expect(closeTab(three, third).activeId).toBe(second);
    expect(closeTab({ ...three, activeId: first }, first).activeId).toBe(second);
    expect(closeTab(three, first).activeId).toBe(third);
    expect(names(closeTab(addTab(null), activeTab(addTab(null)).id))).toHaveLength(1);
  });

  it('moves a tab, but not out of the bar', () => {
    expect(names(moveTab(three, third, 0))).toEqual(['Query 3', 'Query 1', 'Query 2']);
    expect(names(moveTab(three, first, 1))).toEqual(['Query 2', 'Query 1', 'Query 3']);
    expect(moveTab(three, first, -1)).toBe(three);
    expect(moveTab(three, third, 3)).toBe(three);
  });

  it('reads back what was stored, and nothing else', () => {
    expect(parseTabs(JSON.stringify(three))).toEqual(three);
    expect([null, '{', '{}', '{"tabs":[],"activeId":"a"}'].map(parseTabs)).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  it('follows another window without leaving the tab shown here', () => {
    const elsewhere = changeTab({ ...three, activeId: first }, first, { script: 'select 1' });
    expect(adoptTabs(three, elsewhere)).toEqual({ ...elsewhere, activeId: third });
    expect(adoptTabs(three, closeTab(elsewhere, third)).activeId).toBe(first);
  });
});
