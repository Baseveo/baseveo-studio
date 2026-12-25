import { buildTree, destinations } from './scriptTree';

const folder = (id: string, parent_id: string | null = null) => ({ id, name: `F${id}`, parent_id });
const script = (id: string, folder_id: string | null = null) => ({
  id,
  name: `S${id}`,
  folder_id,
  favorite: false,
});

const tree = buildTree(
  [folder('1'), folder('2', '1'), folder('3', '2'), folder('4')],
  [script('a'), script('b', '2'), script('c', 'gone')],
);

describe('scriptTree', () => {
  it('nests folders and scripts, and shows at the top what lost its folder', () => {
    expect(tree.folders.map((node) => node.folder.id)).toEqual(['1', '4']);
    expect(tree.scripts.map((item) => item.id)).toEqual(['a', 'c']);
    expect(tree.folders[0]?.folders[0]?.scripts.map((item) => item.id)).toEqual(['b']);
  });

  it('lists where a script can go', () => {
    expect(destinations(tree).map((place) => place.path)).toEqual([
      'No folder',
      'F1',
      'F1 / F2',
      'F1 / F2 / F3',
      'F4',
    ]);
  });

  it('does not offer a folder what it holds', () => {
    expect(destinations(tree, '2').map((place) => place.id)).toEqual([null, '1', '4']);
  });
});
