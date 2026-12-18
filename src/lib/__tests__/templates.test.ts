import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset } from '../../__mocks__/async-storage';
import { decryptText, encryptText } from '../crypt';
import { setProfileScope } from '../storage';
import {
  MAX_TEMPLATES,
  __resetTemplatesForTests,
  applyTemplate,
  deleteTemplate,
  listTemplates,
  saveTemplate,
  templatesStorageKey,
} from '../templates';
import type { TemplateInput } from '../templates';
import type { Tx } from '../types';

function input(partial: Partial<TemplateInput> = {}): TemplateInput {
  return {
    name: 'قهوة الصباح',
    emoji: '☕',
    kind: 'expense',
    accountId: 'acc-cash',
    categoryId: 'cat-food',
    amountMinor: 7500,
    currency: 'SYP',
    ...partial,
  };
}

beforeEach(async () => {
  setProfileScope(null);
  __reset();
  await __resetTemplatesForTests();
});

describe('templates engine — encrypted per-space CRUD', () => {
  it('starts empty and returns [] (never throws) when nothing is stored', async () => {
    await expect(listTemplates()).resolves.toEqual([]);
    expect(templatesStorageKey()).toBe('mahfazati.templates.v1');
  });

  it('round-trips create → list → update → delete', async () => {
    const created = await saveTemplate(input());
    expect(created).not.toBeNull();
    expect(created).toMatchObject({
      name: 'قهوة الصباح',
      emoji: '☕',
      kind: 'expense',
      accountId: 'acc-cash',
      categoryId: 'cat-food',
      amountMinor: 7500,
      currency: 'SYP',
    });

    let list = await listTemplates();
    expect(list).toHaveLength(1);
    expect(list[0]).toEqual(created);

    // تعديل بنفس المعرّف = استبدال في מקומו (لا نسخة ثانية)
    const updated = await saveTemplate(input({ id: created!.id, name: 'شاي الصباح', amountMinor: 5000 }));
    expect(updated).not.toBeNull();
    expect(updated!.id).toBe(created!.id);
    expect(updated!.createdAt).toBe(created!.createdAt);
    list = await listTemplates();
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe('شاي الصباح');
    expect(list[0].amountMinor).toBe(5000);

    // قالب جديد يُضاف في المقدمة
    const second = await saveTemplate(input({ name: 'تاكسي', categoryId: 'cat-transport', amountMinor: 20000 }));
    list = await listTemplates();
    expect(list.map((item) => item.name)).toEqual(['تاكسي', 'شاي الصباح']);
    expect(list[0].id).toBe(second!.id);

    await expect(deleteTemplate(created!.id)).resolves.toBe(true);
    await expect(deleteTemplate(created!.id)).resolves.toBe(false);
    list = await listTemplates();
    expect(list.map((item) => item.id)).toEqual([second!.id]);
  });

  it('stores an encrypted payload only — never plaintext on disk', async () => {
    await saveTemplate(input({ name: 'قالب سرّي جداً' }));
    const raw = await AsyncStorage.getItem(templatesStorageKey());
    expect(typeof raw).toBe('string');
    expect(raw!.startsWith('mahfazati.enc.')).toBe(true);
    expect(raw).not.toContain('قالب سرّي جداً');
    expect(raw).not.toContain('amountMinor');
    expect(raw).not.toContain('acc-cash');
    // لكنه مقروء بمفتاح الجهاز نفسه (وإلا لضاعت القوالب)
    const decoded = JSON.parse(await decryptText(raw!)) as { version: number; items: unknown[] };
    expect(decoded.version).toBe(1);
    expect(decoded.items).toHaveLength(1);
  });

  it('returns an empty list for corrupted, plaintext, malformed or tampered payloads', async () => {
    const key = templatesStorageKey();

    await AsyncStorage.setItem(key, '{"version":1,"items":[]}');
    await expect(listTemplates()).resolves.toEqual([]);

    await AsyncStorage.setItem(key, await encryptText('{ not json'));
    await expect(listTemplates()).resolves.toEqual([]);

    await AsyncStorage.setItem(key, await encryptText(JSON.stringify({ version: 1, items: 'nope' })));
    await expect(listTemplates()).resolves.toEqual([]);

    // عبث بالحمولة (تغيير آخر بايت) → فشل MAC → قائمة فارغة بلا رمي
    await saveTemplate(input());
    const raw = (await AsyncStorage.getItem(key))!;
    const tampered = `${raw.slice(0, -2)}${raw.endsWith('00') ? '11' : '00'}`;
    await AsyncStorage.setItem(key, tampered);
    await expect(listTemplates()).resolves.toEqual([]);
  });

  it('keeps the healthy entries when one stored entry is corrupt', async () => {
    const key = templatesStorageKey();
    await AsyncStorage.setItem(
      key,
      await encryptText(
        JSON.stringify({
          version: 1,
          items: [
            input({ id: 'ok' }), // صالح
            { id: 'bad', name: '', kind: 'expense', accountId: 'acc-cash', amountMinor: 10, currency: 'SYP' },
            { id: 'bad2', name: 'سالب', kind: 'expense', accountId: 'acc-cash', amountMinor: -10, currency: 'SYP' },
            { name: 'بلا معرّف', kind: 'expense', accountId: 'acc-cash', amountMinor: 10, currency: 'SYP' },
            input({ id: 'second', name: 'قالب ثان', emoji: undefined }),
          ],
        })
      )
    );
    const list = await listTemplates();
    expect(list.map((item) => item.name)).toEqual(['قهوة الصباح', 'قالب ثان']);
    // الافتراضي عند غياب الإيموجي
    expect(list[1].emoji).toBe('🧾');
  });

  it('rejects invalid input with null and leaves the stored list untouched', async () => {
    expect(await saveTemplate(input({ name: '   ' }))).toBeNull();
    expect(await saveTemplate(input({ amountMinor: 0 }))).toBeNull();
    expect(await saveTemplate(input({ amountMinor: -500 }))).toBeNull();
    expect(await saveTemplate(input({ amountMinor: Number.NaN }))).toBeNull();
    expect(await saveTemplate(input({ currency: 'GBP' as never }))).toBeNull();
    expect(await saveTemplate(input({ kind: 'transfer' as never }))).toBeNull();
    expect(await saveTemplate(input({ accountId: '' }))).toBeNull();
    expect(await saveTemplate(input({ name: 'x'.repeat(61) }))).toBeNull();
    expect(await saveTemplate(input({ amountMinor: Number.MAX_SAFE_INTEGER + 1 }))).toBeNull();
    await expect(listTemplates()).resolves.toEqual([]);
  });

  it('omits an absent category instead of storing an empty string', async () => {
    const created = await saveTemplate(input({ categoryId: undefined }));
    expect(created).not.toHaveProperty('categoryId');
    const [stored] = await listTemplates();
    expect(stored).not.toHaveProperty('categoryId');
  });

  it('caps the number of templates at MAX_TEMPLATES but still allows updates', async () => {
    const items = Array.from({ length: MAX_TEMPLATES }, (_, index) => ({
      id: `tpl-${index}`,
      name: `قالب ${index}`,
      emoji: '🧾',
      kind: 'expense',
      accountId: 'acc-cash',
      amountMinor: 1000,
      currency: 'SYP',
      createdAt: new Date().toISOString(),
    }));
    await AsyncStorage.setItem(
      templatesStorageKey(),
      await encryptText(JSON.stringify({ version: 1, items }))
    );
    await expect(listTemplates()).resolves.toHaveLength(MAX_TEMPLATES);

    expect(await saveTemplate(input({ name: 'قالب زائد' }))).toBeNull();
    const updated = await saveTemplate(input({ id: 'tpl-5', name: 'قالب محدَّث' }));
    expect(updated).not.toBeNull();
    expect((await listTemplates()).find((item) => item.id === 'tpl-5')?.name).toBe('قالب محدَّث');
  });

  it('keeps templates isolated per space (profile storage key)', async () => {
    await saveTemplate(input({ name: 'قالب المساحة الأولى' }));
    const firstKey = templatesStorageKey();
    expect((await listTemplates()).length).toBe(1);

    setProfileScope('space-b');
    try {
      expect(templatesStorageKey()).not.toBe(firstKey);
      await expect(listTemplates()).resolves.toEqual([]);
      await saveTemplate(input({ name: 'قالب المساحة الثانية' }));
      expect((await listTemplates()).map((item) => item.name)).toEqual(['قالب المساحة الثانية']);
    } finally {
      setProfileScope(null);
    }

    expect(templatesStorageKey()).toBe(firstKey);
    expect((await listTemplates()).map((item) => item.name)).toEqual(['قالب المساحة الأولى']);
  });
});

describe('applyTemplate — one-tap recording', () => {
  it('creates the transaction through the injected addTx with today date and template values', async () => {
    const saved = await saveTemplate(input());
    const addTx = jest.fn((_input: Omit<Tx, 'id'>) => 'tx-created');

    const created = await applyTemplate(saved!.id, addTx);

    expect(created).toBe('tx-created');
    expect(addTx).toHaveBeenCalledTimes(1);
    const arg = addTx.mock.calls[0][0];
    expect(arg).toMatchObject({
      kind: 'expense',
      amount: 7500,
      currency: 'SYP',
      accountId: 'acc-cash',
      categoryId: 'cat-food',
      note: 'قهوة الصباح',
    });
    expect(arg).not.toHaveProperty('id');
    // تاريخ اليوم (بلا تمرير تاريخ قديم من القالب)
    expect(Math.abs(Date.now() - new Date(arg.date).getTime())).toBeLessThan(60_000);
  });

  it('records an income template without inventing a category', async () => {
    const saved = await saveTemplate(
      input({ name: 'راتب', kind: 'income', categoryId: undefined, accountId: 'acc-cash-usd', currency: 'USD' })
    );
    const addTx = jest.fn((_input: Omit<Tx, 'id'>) => 'tx-income');

    await expect(applyTemplate(saved!.id, addTx)).resolves.toBe('tx-income');
    const arg = addTx.mock.calls[0][0];
    expect(arg.kind).toBe('income');
    expect(arg.currency).toBe('USD');
    expect(arg).not.toHaveProperty('categoryId');
  });

  it('returns null for unknown ids and never calls addTx', async () => {
    const addTx = jest.fn((_input: Omit<Tx, 'id'>) => 'tx-x');
    await expect(applyTemplate('missing', addTx)).resolves.toBeNull();
    await expect(applyTemplate('', addTx)).resolves.toBeNull();
    expect(addTx).not.toHaveBeenCalled();
  });

  it('never throws when addTx throws or returns nothing', async () => {
    const saved = await saveTemplate(input());
    const boom = jest.fn((_input: Omit<Tx, 'id'>): string => {
      throw new Error('store exploded');
    });
    await expect(applyTemplate(saved!.id, boom)).resolves.toBeNull();

    const empty = jest.fn((_input: Omit<Tx, 'id'>) => '');
    await expect(applyTemplate(saved!.id, empty)).resolves.toBeNull();
  });

  it('deletes without throwing even if the id is junk', async () => {
    await expect(deleteTemplate('')).resolves.toBe(false);
    await expect(deleteTemplate('   ')).resolves.toBe(false);
    await expect(deleteTemplate('nope')).resolves.toBe(false);
  });
});
