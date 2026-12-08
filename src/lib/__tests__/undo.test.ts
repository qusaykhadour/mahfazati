import {
  UNDO_WINDOW_MS,
  __resetUndoForTests,
  dismiss,
  pushUndo,
  undo,
} from '../../context/UndoContext';

/**
 * اختبارات نظام التراجع العام (نافذة ٥ ثوانٍ) — منطق خالص بلا تصيير React.
 *
 * الوحدة نفسها تعمل بلا مزوّد (تماماً كما تستدعيها `store.tsx` عند الحذف)، لذلك
 * كل ما هنا يُثبت السلوك كما يراه كود غير React: دفعة واحدة، تراجع مرة واحدة،
 * نافذة تنتهي بصمت، وحذف جديد يُلغي فرصة استرجاع الحذف السابق.
 */

function spy() {
  return jest.fn();
}

describe('undo — نافذة التراجع العامة', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetUndoForTests();
  });

  afterEach(() => {
    __resetUndoForTests();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('نافذة التراجع خمس ثوانٍ بالضبط', () => {
    expect(UNDO_WINDOW_MS).toBe(5000);
  });

  it('حذف ثم تراجع: restore يُنفَّذ مرة واحدة فقط، والنداء الثاني لا يكرّره', () => {
    const restore = spy();
    const onRestored = spy();
    pushUndo({ label: 'غداء', restore, onRestored });

    // المعلّق لا يُنفَّذ تلقائياً — التراجع وحده يُنفّذه
    expect(restore).not.toHaveBeenCalled();
    expect(onRestored).not.toHaveBeenCalled();

    undo();
    expect(restore).toHaveBeenCalledTimes(1);
    expect(onRestored).toHaveBeenCalledTimes(1);

    // نقرة مزدوجة / نداء متأخر: لا استرجاع مكرر
    undo();
    undo();
    expect(restore).toHaveBeenCalledTimes(1);
    expect(onRestored).toHaveBeenCalledTimes(1);

    // انتهاء النافذة بعد التراجع لا يعيد التنفيذ
    jest.advanceTimersByTime(UNDO_WINDOW_MS * 2);
    expect(restore).toHaveBeenCalledTimes(1);
  });

  it('انتهاء الخمس ثوانٍ يُنهي الحذف بلا استرجاع، والتراجع بعده لا يفعل شيئاً', () => {
    const restore = spy();
    pushUndo({ label: 'حساب محذوف', restore });

    jest.advanceTimersByTime(UNDO_WINDOW_MS - 1);
    expect(restore).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(restore).not.toHaveBeenCalled();

    undo();
    jest.advanceTimersByTime(UNDO_WINDOW_MS * 3);
    expect(restore).not.toHaveBeenCalled();
  });

  it('حذف ثانٍ يستبدل الأول: الأول يصبح نهائياً ولا يُسترجع أبداً', () => {
    const first = spy();
    const second = spy();

    pushUndo({ label: 'الأول', restore: first });
    jest.advanceTimersByTime(2000); // انقضى ٢ من ٥
    pushUndo({ label: 'الثاني', restore: second });

    // مؤقّت الأول أُلغي: لا استرجاع تلقائي له عند الثانية الأصلية
    jest.advanceTimersByTime(UNDO_WINDOW_MS - 1);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();

    // انتهت نافذة الثاني: صار نهائياً هو أيضاً
    jest.advanceTimersByTime(1);
    undo();
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  });

  it('حذف ثانٍ يستبدل الأول، والتراجع بعد الاستبدال يُرجع الثاني فقط', () => {
    const first = spy();
    const second = spy();

    pushUndo({ label: 'الأول', restore: first });
    pushUndo({ label: 'الثاني', restore: second });
    undo();

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('pushUndo يعمل بلا مزوّد React ولا يرمي', () => {
    expect(() => {
      pushUndo({ label: 'بلا مزوّد', restore: spy() });
    }).not.toThrow();

    // وحتى التراجع يعمل في الوحدة وحدها (لا شجرة React مركّبة هنا إطلاقاً)
    const restore = spy();
    pushUndo({ label: 'بلا مزوّد ٢', restore });
    expect(() => undo()).not.toThrow();
    expect(restore).toHaveBeenCalledTimes(1);
  });

  it('dismiss يُلغي النافذة بلا استرجاع، وتكراره آمن', () => {
    const restore = spy();
    pushUndo({ label: 'سيُتجاهل', restore });

    expect(() => {
      dismiss();
      dismiss();
    }).not.toThrow();

    undo();
    jest.advanceTimersByTime(UNDO_WINDOW_MS * 2);
    expect(restore).not.toHaveBeenCalled();
  });
});
