import { describe, expect, it } from 'vitest';
import { parseRoute } from './router';

describe('routage par URL', () => {
  it('reconnaît les routes du site', () => {
    expect(parseRoute('/', '')).toEqual({ kind: 'menu' });
    expect(parseRoute('/entrainement', '')).toEqual({ kind: 'training' });
    expect(parseRoute('/entrainement/', '')).toEqual({ kind: 'training' });
    expect(parseRoute('/entrainement/labo', '')).toEqual({ kind: 'training-lab' });
    expect(parseRoute('/labo/1', '?m=1b')).toEqual({ kind: 'lab', number: 1, manip: '1b' });
    expect(parseRoute('/labo/11', '')).toEqual({ kind: 'lab', number: 11, manip: null });
  });
  it('ignore les URL inconnues', () => {
    expect(parseRoute('/labo/abc', '')).toBeNull();
    expect(parseRoute('/autre', '')).toBeNull();
  });
});
