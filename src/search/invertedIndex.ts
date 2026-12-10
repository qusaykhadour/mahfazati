/**
 * الفهرس المعكوس للبحث — WS-D
 *
 * عقد الاستعمال (أداء): `searchBlob` يُحسب ويطُبَّع **مرة واحدة عند تعبئة
 * الكاش/الفهرس** — لا لكل ضغطة مفتاح. الواجهة تستقبل سجلات جاهزة بـ blob
 * مطبّع مسبقاً (`add(id, blob)`)؛ التطبيع الوحيد المسموح هنا هو تطبيع
 * مفتاح البحث نفسه (سلسلة قصيرة) داخل `searchPrefix`.
 *
 * البنية:
 *  - `Map<token, Set<id>>` للإضافات/الحذف بـ O(1) متوسطي.
 *  - مصفوفة توكنز **مرتبة المعجم** + بحث حد أدنى ثنائي (binary search)
 *    لمدى البادئة ⇒ بحث بادئة سريع دون مسح كامل.
 *  - `idTokens` (قائمة توكنز كل id) ⇒ الحذف/التحديث بمسح توكنز السجل فقط
 *    مع إزالة المفاتيح الفارغة ⇒ لا تسريب ذاكرة.
 *  - المخرجات مرتّبة (`sort`) ⇒ حتمية كاملة.
 */

import { normalizeForSearch, tokenizeNormalized } from './arabicNormalizer';

export class InvertedIndex {
  private readonly postings = new Map<string, Set<string>>();
  /** توكنز مرتبة المعجم (تُحفظ مرتبة دائماً لإبقاء البحث الثنائي صحيحاً) */
  private sortedTokens: string[] = [];
  /** قائمة توكنز كل id — أساس الحذف/التحديث بلا تسريب */
  private readonly idTokens = new Map<string, string[]>();

  /** عدد السجلّات المفهرسة */
  get entryCount(): number {
    return this.idTokens.size;
  }

  /** عدد التوكنز الفريدة الحية (للتحقق من عدم التسريب في الاختبارات) */
  get tokenCount(): number {
    return this.postings.size;
  }

  /** يضيف/يعيد فهرسة id بـ blob مطبّع مسبقاً (يستبدل أي فهرسة سابقة) */
  add(id: string, blob: string): void {
    // add = remove + insert: التحديث لا يترك توكنزاً قديمة خلفه
    this.remove(id);
    const tokens = Array.from(new Set(tokenizeNormalized(blob)));
    this.idTokens.set(id, tokens);
    if (tokens.length === 0) return;
    for (const token of tokens) {
      let set = this.postings.get(token);
      if (!set) {
        set = new Set<string>();
        this.postings.set(token, set);
        this.insertSorted(token);
      }
      set.add(id);
    }
  }

  /** يحذف id وكل آثاره من التوكنز والمصفوفة المرتبة — مزامنةً */
  remove(id: string): boolean {
    const tokens = this.idTokens.get(id);
    if (!tokens) return false;
    for (const token of tokens) {
      const set = this.postings.get(token);
      if (!set) continue;
      set.delete(id);
      if (set.size === 0) {
        // إزالة المفتاح الفارغ + إخراجه من المصفوفة المرتبة (لا تسريب)
        this.postings.delete(token);
        const at = this.lowerBound(token);
        if (at < this.sortedTokens.length && this.sortedTokens[at] === token) {
          this.sortedTokens.splice(at, 1);
        }
      }
    }
    this.idTokens.delete(id);
    return true;
  }

  /** تحديث blob سجل موجود (يكافئ add لأنه يستبدل) */
  update(id: string, blob: string): void {
    this.add(id, blob);
  }

  has(id: string): boolean {
    return this.idTokens.has(id);
  }

  /**
   * بحث بادئة: كل التوكنز التي تبدأ بالبادئة المطبَّعة، وجمع معرفاتها.
   * البادئة الفارغة/غير الصالحة ⇒ []. النتائج مرتّبة حتمياً.
   */
  searchPrefix(prefix: string, limit: number = Number.POSITIVE_INFINITY): string[] {
    const normalized = normalizeForSearch(prefix);
    if (!normalized) return [];
    const matches = new Set<string>();
    let at = this.lowerBound(normalized);
    while (at < this.sortedTokens.length && this.sortedTokens[at].startsWith(normalized)) {
      const set = this.postings.get(this.sortedTokens[at]);
      if (set) for (const id of set) matches.add(id);
      at += 1;
    }
    const sorted = Array.from(matches).sort();
    return Number.isFinite(limit) ? sorted.slice(0, Math.max(0, limit)) : sorted;
  }

  /** معرفات توكن معيّن (مرتّبة) — لأغراض الفحص/الاختبارات */
  idsForToken(token: string): string[] {
    return Array.from(this.postings.get(token) ?? []).sort();
  }

  /** إفراغ كامل — مزامنةً (يُستدعى عند الإبطال/تبديل المساحة) */
  clear(): void {
    this.postings.clear();
    this.sortedTokens = [];
    this.idTokens.clear();
  }

  /** إدراج توكن في المصفوفة المرتبة مع الحفاظ على الترتيب وعدم التكرار */
  private insertSorted(token: string): void {
    const at = this.lowerBound(token);
    if (this.sortedTokens[at] !== token) this.sortedTokens.splice(at, 0, token);
  }

  /** أول موضع قيمته ≥ value (lower bound) — بحث ثنائي */
  private lowerBound(value: string): number {
    let lo = 0;
    let hi = this.sortedTokens.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.sortedTokens[mid] < value) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}
