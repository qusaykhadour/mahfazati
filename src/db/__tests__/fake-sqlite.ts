/**
 * قاعدة SQLite وهمية في الذاكرة للاختبارات — **ليست محرّك SQL عاماً**.
 *
 * تدعم فقط اللهجة التي تُصدرها `src/db/repositories.ts` و`migration.ts`:
 *   INSERT INTO t (cols) VALUES (?, …)
 *   INSERT OR IGNORE / OR REPLACE INTO t (cols) VALUES (?, …)
 *   SELECT <*|COUNT(*)|MAX(col)|col,…> FROM t [WHERE …] [ORDER BY …] [LIMIT …]
 *   UPDATE t SET col = ?, … WHERE …
 *   DELETE FROM t [WHERE …]
 *   execAsync: BEGIN/COMMIT/ROLLBACK + PRAGMA/CREATE (تُسجَّل وتُتجاهل)
 *
 * لماذا وهمية؟ `expo-sqlite` وحدة أصلية لا تعمل في node، والاختبار يريد إثبات
 * منطق الهجرة/التشفير/البصمات فعلياً لا محاكاة نداءات فقط.
 *
 * قيود معلنة: لا JOIN، لا subquery، لا GROUP BY، لا CHECK/FK enforcement،
 * وقيود UNIQUE تُفرض على المفتاح الأساسي فقط. لذلك لا تُستخدم لإثبات صحة SQL
 * نفسه، بل لإثبات منطق الطبقة فوقه.
 *
 * @module db/__tests__/fake-sqlite
 */

import type { SqliteBindValue, SqliteHandle } from '../schema';

type Row = Record<string, SqliteBindValue>;

interface Table {
  columns: string[];
  rows: Row[];
  byKey: Map<string, Row>;
}

/** المفاتيح الأساسية المفروضة (ما لا يوجد له مدخل يُفترض أن مفتاحه `id`) */
const PRIMARY_KEYS: Record<string, string[]> = {
  schema_migrations: ['version'],
  app_settings: ['space_id'],
  migration_state: ['id'],
  live_ledger_state: ['space_id'],
  live_ledger_meta: ['space_id'],
  live_ledger_migration: ['space_id'],
};

/* ==================== محلّل شروط بسيط ==================== */

type TokenType =
  | 'lparen'
  | 'rparen'
  | 'operator'
  | 'identifier'
  | 'param'
  | 'number'
  | 'null'
  | 'and'
  | 'or'
  | 'not'
  | 'is'
  | 'like';

interface Token {
  type: TokenType;
  value: string;
}

function tokenizeWhere(input: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  const text = input;
  while (index < text.length) {
    const char = text[index];
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === '(') {
      tokens.push({ type: 'lparen', value: '(' });
      index += 1;
      continue;
    }
    if (char === ')') {
      tokens.push({ type: 'rparen', value: ')' });
      index += 1;
      continue;
    }
    if (char === '?') {
      tokens.push({ type: 'param', value: '?' });
      index += 1;
      continue;
    }
    if (char === "'") {
      let value = '';
      index += 1;
      while (index < text.length && text[index] !== "'") {
        value += text[index];
        index += 1;
      }
      index += 1;
      tokens.push({ type: 'identifier', value });
      continue;
    }
    const twoChar = text.slice(index, index + 2);
    if (twoChar === '<=' || twoChar === '>=' || twoChar === '<>' || twoChar === '!=') {
      tokens.push({ type: 'operator', value: twoChar });
      index += 2;
      continue;
    }
    if (char === '=' || char === '<' || char === '>') {
      tokens.push({ type: 'operator', value: char });
      index += 1;
      continue;
    }
    if (char === '-' || /[0-9]/.test(char)) {
      let value = char;
      index += 1;
      while (index < text.length && /[0-9.]/.test(text[index])) {
        value += text[index];
        index += 1;
      }
      tokens.push({ type: 'number', value });
      continue;
    }
    const wordMatch = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(index));
    if (!wordMatch) throw new Error(`fake-sqlite: unexpected char in where: ${char}`);
    const word = wordMatch[0];
    index += word.length;
    const lower = word.toLowerCase();
    if (lower === 'and') tokens.push({ type: 'and', value: word });
    else if (lower === 'or') tokens.push({ type: 'or', value: word });
    else if (lower === 'not') tokens.push({ type: 'not', value: word });
    else if (lower === 'is') tokens.push({ type: 'is', value: word });
    else if (lower === 'like') tokens.push({ type: 'like', value: word });
    else if (lower === 'null') tokens.push({ type: 'null', value: word });
    else tokens.push({ type: 'identifier', value: word });
  }
  return tokens;
}

type Predicate = (row: Row) => boolean;

function valuesEqual(left: SqliteBindValue, right: SqliteBindValue): boolean {
  if (left === null || right === null) return left === right;
  return left === right;
}

function compareValues(left: SqliteBindValue, right: SqliteBindValue): number {
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  return String(left).localeCompare(String(right));
}

function likeMatcher(pattern: string): (value: SqliteBindValue) => boolean {
  const escaped = pattern
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/%/g, '.*')
    .replace(/_/g, '.');
  const regex = new RegExp(`^${escaped}$`, 'is');
  return (value) => (value === null ? false : regex.test(String(value)));
}

class WhereParser {
  private index = 0;
  private paramsUsed = 0;

  private readonly tokens: Token[];
  private readonly params: SqliteBindValue[];

  constructor(tokens: Token[], params: SqliteBindValue[]) {
    this.tokens = tokens;
    this.params = params;
  }

  get consumed(): number {
    return this.paramsUsed;
  }

  parse(): Predicate {
    if (this.tokens.length === 0) return () => true;
    const predicate = this.parseOr();
    if (this.index !== this.tokens.length) {
      throw new Error('fake-sqlite: trailing tokens in WHERE clause');
    }
    return predicate;
  }

  private peek(): Token | undefined {
    return this.tokens[this.index];
  }

  private nextToken(): Token {
    const token = this.tokens[this.index];
    if (!token) throw new Error('fake-sqlite: unexpected end of WHERE clause');
    this.index += 1;
    return token;
  }

  private takeParam(): SqliteBindValue {
    const value = this.params[this.paramsUsed];
    if (this.paramsUsed >= this.params.length) {
      throw new Error('fake-sqlite: missing bind parameter');
    }
    this.paramsUsed += 1;
    return value === undefined ? null : value;
  }

  private parseOr(): Predicate {
    let left = this.parseAnd();
    while (this.peek()?.type === 'or') {
      this.nextToken();
      const right = this.parseAnd();
      const previous = left;
      left = (row) => previous(row) || right(row);
    }
    return left;
  }

  private parseAnd(): Predicate {
    let left = this.parsePrimary();
    while (this.peek()?.type === 'and') {
      this.nextToken();
      const right = this.parsePrimary();
      const previous = left;
      left = (row) => previous(row) && right(row);
    }
    return left;
  }

  private parsePrimary(): Predicate {
    const token = this.peek();
    if (!token) throw new Error('fake-sqlite: empty predicate');
    if (token.type === 'lparen') {
      this.nextToken();
      const inner = this.parseOr();
      const closing = this.nextToken();
      if (closing.type !== 'rparen') throw new Error('fake-sqlite: missing )');
      return inner;
    }
    return this.parseComparison();
  }

  private parseComparison(): Predicate {
    const columnToken = this.nextToken();
    if (columnToken.type !== 'identifier') {
      throw new Error(`fake-sqlite: expected column, got ${columnToken.type}`);
    }
    const column = columnToken.value;

    const operatorToken = this.peek();
    if (!operatorToken) throw new Error('fake-sqlite: expected operator');
    if (operatorToken.type === 'is') {
      this.nextToken();
      let negate = false;
      if (this.peek()?.type === 'not') {
        this.nextToken();
        negate = true;
      }
      const nullToken = this.nextToken();
      if (nullToken.type !== 'null') throw new Error('fake-sqlite: expected NULL after IS');
      return negate
        ? (row) => row[column] !== null && row[column] !== undefined
        : (row) => row[column] === null || row[column] === undefined;
    }

    if (operatorToken.type === 'like' || operatorToken.type === 'not') {
      if (operatorToken.type === 'not') {
        this.nextToken();
        const likeToken = this.nextToken();
        if (likeToken.type !== 'like') throw new Error('fake-sqlite: expected LIKE after NOT');
      } else {
        this.nextToken();
      }
      const pattern = this.takeParam();
      const matcher = likeMatcher(String(pattern ?? ''));
      return operatorToken.type === 'not'
        ? (row) => !matcher(row[column] ?? null)
        : (row) => matcher(row[column] ?? null);
    }

    if (operatorToken.type !== 'operator') {
      throw new Error(`fake-sqlite: expected operator, got ${operatorToken.type}`);
    }
    this.nextToken();
    const valueToken = this.nextToken();
    let value: SqliteBindValue;
    if (valueToken.type === 'param') value = this.takeParam();
    else if (valueToken.type === 'number') value = Number(valueToken.value);
    else if (valueToken.type === 'identifier') value = valueToken.value;
    else if (valueToken.type === 'null') value = null;
    else throw new Error(`fake-sqlite: unsupported comparison operand ${valueToken.type}`);

    switch (operatorToken.value) {
      case '=':
        return (row) => valuesEqual(row[column] ?? null, value);
      case '!=':
      case '<>':
        return (row) => !valuesEqual(row[column] ?? null, value);
      case '<':
        return (row) => row[column] != null && compareValues(row[column] ?? null, value) < 0;
      case '<=':
        return (row) => row[column] != null && compareValues(row[column] ?? null, value) <= 0;
      case '>':
        return (row) => row[column] != null && compareValues(row[column] ?? null, value) > 0;
      case '>=':
        return (row) => row[column] != null && compareValues(row[column] ?? null, value) >= 0;
      default:
        throw new Error(`fake-sqlite: unsupported operator ${operatorToken.value}`);
    }
  }
}

/* ==================== القاعدة الوهمية ==================== */

function normalize(sql: string): string {
  return sql.replace(/\s+/g, ' ').trim();
}

export interface FakeStats {
  writes: number;
  selects: number;
  statements: number;
}

export class FakeSqlite implements SqliteHandle {
  private readonly tables = new Map<string, Table>();

  /** نصوص DDL/PRAGMA التي مرّت (للتحقق من bootstrap) */
  readonly statements: string[] = [];

  readonly stats: FakeStats = { writes: 0, selects: 0, statements: 0 };

  private failureAt: number | null = null;
  private failureCounter = 0;
  private snapshot: Map<string, Row[]> | null = null;
  private depth = 0;

  /** تجهيز فشل محاكى عند الكتابة رقم `writes` — يُطلق مرة واحدة ثم يعطّل نفسه */
  armFailureAtWrite(writes: number): void {
    this.failureAt = writes;
    this.failureCounter = 0;
  }

  disarmFailure(): void {
    this.failureAt = null;
    this.failureCounter = 0;
  }

  private maybeFailWrite(): void {
    if (this.failureAt === null) return;
    this.failureCounter += 1;
    if (this.failureCounter >= this.failureAt) {
      this.failureAt = null;
      throw new Error('simulated-crash');
    }
  }

  /* ---------- أدوات اختبار ---------- */

  table(name: string): Table {
    let table = this.tables.get(name);
    if (!table) {
      table = { columns: [], rows: [], byKey: new Map() };
      this.tables.set(name, table);
    }
    return table;
  }

  rows<T = Row>(name: string): T[] {
    return (this.tables.get(name)?.rows ?? []) as T[];
  }

  count(name: string): number {
    return this.tables.get(name)?.rows.length ?? 0;
  }

  findRow(name: string, id: string): Row | undefined {
    return this.tables.get(name)?.byKey.get(id);
  }

  /** تعديل مباشر لصف — يُستخدم لمحاكاة العبث في القرص */
  patchRow(name: string, id: string, patch: Row): void {
    const row = this.findRow(name, id);
    if (!row) throw new Error(`fake-sqlite: row not found ${name}/${id}`);
    Object.assign(row, patch);
  }

  /* ---------- معاملات ---------- */

  private cloneAll(): Map<string, Row[]> {
    const clone = new Map<string, Row[]>();
    for (const [name, table] of this.tables) {
      clone.set(
        name,
        table.rows.map((row) => ({ ...row }))
      );
    }
    return clone;
  }

  private restore(snapshot: Map<string, Row[]>): void {
    // جداول أُنشئت بعد بدء المعاملة لا وجود لها في اللقطة ⇒ تُفرَّغ بالكامل
    for (const [name, table] of this.tables) {
      if (snapshot.has(name)) continue;
      table.rows = [];
      this.reindex(table);
    }
    for (const [name, rows] of snapshot) {
      const table = this.table(name);
      table.rows = rows.map((row) => ({ ...row }));
      this.reindex(table);
    }
  }

  private begin(): void {
    if (this.depth > 0) throw new Error('fake-sqlite: nested BEGIN');
    this.snapshot = this.cloneAll();
    this.depth = 1;
  }

  private commit(): void {
    if (this.depth === 0) throw new Error('fake-sqlite: COMMIT without transaction');
    this.depth = 0;
    this.snapshot = null;
  }

  private rollback(): void {
    if (this.depth === 0) throw new Error('fake-sqlite: ROLLBACK without transaction');
    if (this.snapshot) this.restore(this.snapshot);
    this.depth = 0;
    this.snapshot = null;
  }

  async withExclusiveTransactionAsync(task: (txn: SqliteHandle) => Promise<void>): Promise<void> {
    if (this.depth > 0) {
      // نفس سلوك expo: معاملة متداخلة مرفوضة
      throw new Error('fake-sqlite: withExclusiveTransactionAsync nested');
    }
    this.begin();
    try {
      await task(this);
      this.commit();
    } catch (error) {
      if (this.snapshot) this.restore(this.snapshot);
      this.depth = 0;
      this.snapshot = null;
      throw error;
    }
  }

  /** يزيل دعم المعاملات المغلّفة — لإجبار مسار BEGIN/COMMIT الصريح */
  disableExclusiveTransactions(): void {
    Object.defineProperty(this, 'withExclusiveTransactionAsync', {
      value: undefined,
      configurable: true,
      writable: true,
    });
  }

  /* ---------- التنفيذ ---------- */

  async execAsync(sql: string): Promise<void> {
    for (const raw of sql.split(';')) {
      const statement = normalize(raw);
      if (!statement) continue;
      this.stats.statements += 1;
      const upper = statement.toUpperCase();
      if (upper.startsWith('BEGIN')) {
        this.begin();
        continue;
      }
      if (upper.startsWith('COMMIT')) {
        this.commit();
        continue;
      }
      if (upper.startsWith('ROLLBACK')) {
        this.rollback();
        continue;
      }
      if (
        upper.startsWith('PRAGMA') ||
        upper.startsWith('CREATE') ||
        upper.startsWith('DROP') ||
        upper.startsWith('ALTER')
      ) {
        this.statements.push(statement);
        continue;
      }
      throw new Error(`fake-sqlite: unsupported exec: ${statement.slice(0, 80)}`);
    }
  }

  async runAsync(
    sql: string,
    params: SqliteBindValue[] = []
  ): Promise<{ lastInsertRowId: number; changes: number }> {
    const text = normalize(sql);
    this.maybeFailWrite();
    this.stats.writes += 1;

    const insertOrIgnore = /^INSERT OR (IGNORE|REPLACE) INTO ([A-Za-z_][A-Za-z0-9_]*) \(([^)]*)\) VALUES \((.*)\)$/i.exec(
      text
    );
    const insert = /^INSERT INTO ([A-Za-z_][A-Za-z0-9_]*) \(([^)]*)\) VALUES \((.*)\)$/i.exec(text);
    if (insertOrIgnore || insert) {
      const match = (insertOrIgnore ?? insert) as RegExpExecArray;
      const mode = insertOrIgnore ? match[1].toUpperCase() : 'PLAIN';
      const tableName = insertOrIgnore ? match[2] : match[1];
      const columns = (insertOrIgnore ? match[3] : match[2])
        .split(',')
        .map((column) => column.trim())
        .filter(Boolean);
      const table = this.table(tableName);
      if (table.columns.length === 0) table.columns = columns.slice();

      const row: Row = {};
      columns.forEach((column, index) => {
        row[column] = params[index] === undefined ? null : params[index];
      });

      const keyColumns = PRIMARY_KEYS[tableName] ?? ['id'];
      const key = keyColumns.map((column) => String(row[column] ?? '')).join('|');

      if (table.byKey.has(key)) {
        if (mode === 'IGNORE') return { lastInsertRowId: 0, changes: 0 };
        if (mode !== 'REPLACE') {
          throw new Error(`fake-sqlite: UNIQUE constraint failed ${tableName}(${keyColumns.join(',')})`);
        }
        const existing = table.byKey.get(key) as Row;
        const position = table.rows.indexOf(existing);
        table.rows[position] = row;
        table.byKey.set(key, row);
        return { lastInsertRowId: position + 1, changes: 1 };
      }

      table.rows.push(row);
      table.byKey.set(key, row);
      return { lastInsertRowId: table.rows.length, changes: 1 };
    }

    const update = /^UPDATE ([A-Za-z_][A-Za-z0-9_]*) SET (.*?) WHERE (.*)$/i.exec(text);
    if (update) {
      const tableName = update[1];
      const table = this.tables.get(tableName);
      if (!table) return { lastInsertRowId: 0, changes: 0 };
      const assignments = update[2].split(',').map((part) => part.trim());
      let paramIndex = 0;
      for (const assignment of assignments) {
        const name = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\?$/.exec(assignment);
        if (!name) throw new Error(`fake-sqlite: unsupported SET part: ${assignment}`);
        void name;
        paramIndex += 1;
      }
      const predicate = new WhereParser(
        tokenizeWhere(update[3]),
        params.slice(paramIndex)
      ).parse();
      let changes = 0;
      for (const row of table.rows) {
        if (!predicate(row)) continue;
        assignments.forEach((assignment, index) => {
          const column = assignment.slice(0, assignment.indexOf('=')).trim();
          row[column] = params[index] === undefined ? null : params[index];
        });
        changes += 1;
      }
      this.reindex(table);
      return { lastInsertRowId: 0, changes };
    }

    const remove = /^DELETE FROM ([A-Za-z_][A-Za-z0-9_]*)(?: WHERE (.*))?$/i.exec(text);
    if (remove) {
      const tableName = remove[1];
      const table = this.tables.get(tableName);
      if (!table) return { lastInsertRowId: 0, changes: 0 };
      const predicate = remove[2]
        ? new WhereParser(tokenizeWhere(remove[2]), params).parse()
        : () => true;
      const kept = table.rows.filter((row) => !predicate(row));
      const changes = table.rows.length - kept.length;
      table.rows = kept;
      this.reindex(table);
      return { lastInsertRowId: 0, changes };
    }

    throw new Error(`fake-sqlite: unsupported run: ${text.slice(0, 80)}`);
  }

  private reindex(table: Table): void {
    table.byKey = new Map();
    const name = [...this.tables.entries()].find(([, value]) => value === table)?.[0];
    const keyColumns = name ? PRIMARY_KEYS[name] ?? ['id'] : ['id'];
    for (const row of table.rows) {
      const key = keyColumns.map((column) => String(row[column] ?? '')).join('|');
      table.byKey.set(key, row);
    }
  }

  async getAllAsync<T>(sql: string, params: SqliteBindValue[] = []): Promise<T[]> {
    const rows = this.select(sql, params);
    return rows as T[];
  }

  async getFirstAsync<T>(sql: string, params: SqliteBindValue[] = []): Promise<T | null> {
    const rows = this.select(sql, params);
    return (rows[0] as T | undefined) ?? null;
  }

  private select(sql: string, params: SqliteBindValue[]): Row[] {
    const text = normalize(sql);
    this.stats.selects += 1;
    const match = /^SELECT (.+?) FROM ([A-Za-z_][A-Za-z0-9_]*)(?: (.*))?$/i.exec(text);
    if (!match) throw new Error(`fake-sqlite: unsupported select: ${text.slice(0, 80)}`);
    const columnsText = match[1].trim();
    const tableName = match[2];
    const tail = (match[3] ?? '').trim();
    const table = this.tables.get(tableName) ?? this.table(tableName);

    let whereText = '';
    let orderText = '';
    let limitText = '';

    let rest = tail;
    const limitIndex = rest.search(/\bLIMIT\b/i);
    if (limitIndex >= 0) {
      limitText = rest.slice(limitIndex + 'LIMIT'.length).trim();
      rest = rest.slice(0, limitIndex).trim();
    }
    const orderIndex = rest.search(/\bORDER BY\b/i);
    if (orderIndex >= 0) {
      orderText = rest.slice(orderIndex + 'ORDER BY'.length).trim();
      rest = rest.slice(0, orderIndex).trim();
    }
    if (/^WHERE\b/i.test(rest)) {
      whereText = rest.slice('WHERE'.length).trim();
    } else if (rest) {
      throw new Error(`fake-sqlite: unexpected clause: ${rest}`);
    }

    const parser = new WhereParser(tokenizeWhere(whereText), params);
    const predicate = parser.parse();
    let rows = table.rows.filter((row) => predicate(row));

    if (orderText) {
      const orders = orderText.split(',').map((part) => {
        const [column, direction] = part.trim().split(/\s+/);
        return { column, descending: (direction ?? '').toUpperCase() === 'DESC' };
      });
      rows = rows.slice().sort((left, right) => {
        for (const order of orders) {
          const a = left[order.column] ?? null;
          const b = right[order.column] ?? null;
          const comparison = compareValues(a, b);
          if (comparison !== 0) return order.descending ? -comparison : comparison;
        }
        return 0;
      });
    }

    if (limitText) {
      let limit: number;
      if (limitText === '?') {
        const value = params[parser.consumed];
        limit = Number(value ?? 0);
      } else {
        limit = Number(limitText);
      }
      if (Number.isFinite(limit) && limit >= 0) rows = rows.slice(0, limit);
    }

    // تجميع بسيط: COUNT(*) أو MAX(col) بلا GROUP BY
    const aggregate = /^(COUNT\(\*\)|MAX\(([A-Za-z_][A-Za-z0-9_]*)\))\s+AS\s+([A-Za-z_][A-Za-z0-9_]*)$/i.exec(
      columnsText
    );
    if (aggregate) {
      const alias = aggregate[3];
      if (aggregate[1].toUpperCase().startsWith('COUNT')) {
        return [{ [alias]: rows.length }];
      }
      const column = aggregate[2];
      let max: number | null = null;
      for (const row of rows) {
        const value = row[column];
        if (typeof value !== 'number') continue;
        if (max === null || value > max) max = value;
      }
      return [{ [alias]: max }];
    }

    if (columnsText === '*') return rows.map((row) => ({ ...row }));

    const selected = columnsText.split(',').map((part) => part.trim());
    return rows.map((row) => {
      const output: Row = {};
      for (const column of selected) {
        output[column] = row[column] === undefined ? null : (row[column] as SqliteBindValue);
      }
      return output;
    });
  }
}

/** مصنع مختصر للاختبارات */
export function createFakeSqlite(): FakeSqlite {
  return new FakeSqlite();
}
