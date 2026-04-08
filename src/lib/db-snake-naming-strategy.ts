import { DefaultNamingStrategy, NamingStrategyInterface } from 'typeorm';
import { snakeCase } from 'typeorm/util/StringUtils';
import crypto from 'crypto';

/**
 * Make an identifier safe for the DB by lowercasing it and ensuring it's under the length limit.
 * If it's too long, truncate and append a hash to ensure uniqueness.
 * 
 * @param name - The identifier to make safe.
 * @param maxLen - The maximum length for the identifier (default is 63 for Postgres).
 * 
 * @returns A safe identifier string.
 */
function safeIdentifier(name: string, maxLen = 63): string {
    const normalized = name.toLowerCase();
    if (normalized.length <= maxLen) return normalized;

    const hash = crypto.createHash('sha1').update(normalized).digest('hex').slice(0, 8);
    const keep = maxLen - 1 - hash.length; // 1 for underscore
    return `${normalized.slice(0, keep)}_${hash}`;
}

/**
 * Join path segments, snake_case them, and make the result safe for the DB.
 * 
 * @param parts - The parts of the identifier to join.
 * @param maxLen - The maximum length for the identifier (default is 63 for Postgres).
 * 
 * @returns A safe, snake_cased identifier string.
 */
function snakeJoinSafe(parts: (string | undefined | null)[], maxLen = 63): string {
    const filtered = parts.filter(Boolean).map(String);
    const joined = snakeCase(filtered.join('_'));
    return safeIdentifier(joined, maxLen);
}

/**
 * A robust snake_case naming strategy for TypeORM v0.3+.
 * - Uses snake_case everywhere at the DB layer
 * - Produces deterministic names for constraints & indexes
 * - Keeps identifiers under length limits (important for Postgres).
 */
export class SnakeNamingStrategy extends DefaultNamingStrategy implements NamingStrategyInterface {
    /**
     * Returns the table name in snake_case.
     * If a user-specified name is provided, it is used instead, but still converted to snake_case.
     * 
     * @param targetName - The default name of the table (usually the class name).
     * @param userSpecifiedName - An optional user-specified name for the table.
     *
     * @returns The table name in snake_case.
     */
    tableName(targetName: string, userSpecifiedName?: string): string {
        return userSpecifiedName ? snakeJoinSafe([userSpecifiedName]) : snakeJoinSafe([targetName]);
    }

    /**
     * Returns the column name in snake_case.
     * Embedded prefixes are also included in the column name, all in snake_case.
     * 
     * @param propertyName - The name of the property in the entity.
     * @param customName - An optional user-specified name for the column.
     * @param embeddedPrefixes - An array of prefixes from embedded entities.
     * 
     * @returns The column name in snake_case.
     */
    columnName(propertyName: string, customName?: string, embeddedPrefixes: string[] = []): string {
        return snakeJoinSafe([...embeddedPrefixes, customName ?? propertyName]);
    }

    /**
     * Returns the relation name in snake_case.
     * 
     * @param propertyName - The name of the property representing the relation.
     * 
     * @returns The relation name in snake_case.
     */
    relationName(propertyName: string): string {
        return snakeJoinSafe([propertyName]);
    }

    /**
     * Returns the join column name in snake_case.
     * 
     * @param relationName - The name of the relation.
     * @param referencedColumnName - The name of the referenced column.
     * 
     * @returns The join column name in snake_case.
     */
    joinColumnName(relationName: string, referencedColumnName: string): string {
        return snakeJoinSafe([relationName, referencedColumnName]);
    }

    /**
     * Returns the join table name in snake_case.
     * 
     * @param firstTableName - The name of the first table in the relation.
     * @param secondTableName - The name of the second table in the relation.
     * @param firstPropertyName - The property name on the first entity.
     * @param _secondPropertyName - The property name on the second entity (unused).
     * 
     * @returns The join table name in snake_case.
     */
    joinTableName(firstTableName: string, secondTableName: string, firstPropertyName: string, _secondPropertyName: string): string {
        return snakeJoinSafe([firstTableName, firstPropertyName, secondTableName]);
    }

    /**
     * Returns the join table column name in snake_case.
     * 
     * @param tableName - The name of the table.
     * @param propertyName - The property name on the entity.
     * @param columnName - An optional custom column name.
     * 
     * @returns The join table column name in snake_case.
     */
    joinTableColumnName(tableName: string, propertyName: string, columnName?: string): string {
        return snakeJoinSafe([tableName, columnName ?? propertyName]);
    }

    /**
     * Returns the class table inheritance parent column name in snake_case.
     * 
     * @param parentTableName - The name of the parent table.
     * @param parentIdColumnName - The name of the parent ID column.
     * 
     * @returns The class table inheritance parent column name in snake_case.
     */
    classTableInheritanceParentColumnName(parentTableName: string, parentIdColumnName: string): string {
        return snakeJoinSafe([parentTableName, parentIdColumnName]);
    }

    /**
     * Returns the primary key constraint name in snake_case.
     * 
     * @param tableOrName - The name of the table or table object.
     * @param columnNames - An array of column names that make up the primary key.
     * 
     * @returns The primary key constraint name in snake_case.
     */
    primaryKeyName(tableOrName: string | { name: string }, columnNames: string[]): string {
        const tableName = typeof tableOrName === 'string' ? tableOrName : tableOrName.name;
        return snakeJoinSafe(['pk', tableName, ...columnNames]);
    }

    /**
     * Returns the unique constraint name in snake_case.
     * 
     * @param tableOrName - The name of the table or table object.
     * @param columnNames - An array of column names that make up the unique constraint.
     * 
     * @returns The unique constraint name in snake_case.
     */
    uniqueConstraintName(tableOrName: string | { name: string }, columnNames: string[]): string {
        const tableName = typeof tableOrName === 'string' ? tableOrName : tableOrName.name;
        return snakeJoinSafe(['uq', tableName, ...columnNames]);
    }

    /**
     * Returns the index name in snake_case.
     * If a WHERE clause is provided, a hash of the clause is appended to ensure uniqueness.
     * 
     * @param tableOrName - The name of the table or table object.
     * @param columnNames - An array of column names that make up the index.
     * @param where - An optional WHERE clause for partial indexes.
     * 
     * @returns The index name in snake_case.
     */
    indexName(tableOrName: string | { name: string }, columnNames: string[], where?: string): string {
        const tableName = typeof tableOrName === 'string' ? tableOrName : tableOrName.name;
        const suffix = where
            ? crypto.createHash('sha1').update(where).digest('hex').slice(0, 6)
            : undefined;
        return snakeJoinSafe(['idx', tableName, ...columnNames, suffix]);
    }

    /**
     * Returns the foreign key constraint name in snake_case.
     * 
     * @param tableOrName - The name of the table or table object.
     * @param columnNames - An array of column names that make up the foreign key.
     * @param referencedTablePath - The name of the referenced table.
     * @param referencedColumnNames - An array of referenced column names.
     * 
     * @returns The foreign key constraint name in snake_case.
     */
    foreignKeyName(tableOrName: string | { name: string }, columnNames: string[], referencedTablePath?: string, referencedColumnNames?: string[]): string {
        const tableName = typeof tableOrName === 'string' ? tableOrName : tableOrName.name;
        return snakeJoinSafe(['fk', tableName, ...columnNames, referencedTablePath, ...(referencedColumnNames ?? [])]);
    }

    /**
     * Returns the check constraint name in snake_case.
     * A hash of the expression is used to ensure uniqueness.
     *
     * @param tableOrName - The name of the table or table object.
     * @param expression - The check constraint expression.
     * 
     * @returns The check constraint name in snake_case.
     */
    checkConstraintName(tableOrName: string | { name: string }, expression: string): string {
        const tableName = typeof tableOrName === 'string' ? tableOrName : tableOrName.name;
        const hash = crypto.createHash('sha1').update(expression).digest('hex').slice(0, 8);
        return snakeJoinSafe(['chk', tableName, hash]);
    }

    /**
     * Returns the exclusion constraint name in snake_case.
     * A hash of the expression is used to ensure uniqueness.
     *
     * @param tableOrName - The name of the table or table object.
     * @param expression - The exclusion constraint expression.
     * 
     * @returns The exclusion constraint name in snake_case.
     */
    exclusionConstraintName(tableOrName: string | { name: string }, expression: string): string {
        const tableName = typeof tableOrName === 'string' ? tableOrName : tableOrName.name;
        const hash = crypto.createHash('sha1').update(expression).digest('hex').slice(0, 8);
        return snakeJoinSafe(['excl', tableName, hash]);
    }
}

export default SnakeNamingStrategy;
