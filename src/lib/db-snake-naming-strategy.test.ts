import { SnakeNamingStrategy } from './db-snake-naming-strategy';

describe('SnakeNamingStrategy', () => {
    const s = new SnakeNamingStrategy();

    function expectLowercaseMax63(id: string) {
        expect(id).toBe(id.toLowerCase());
        expect(id.length).toBeLessThanOrEqual(63);
    }

    describe('tableName', () => {
        it('should use user-specified name (snake_cased & length-safe)', () => {
            const name = s.tableName('User', 'UsersTableCUSTOM');
            expect(name).toBe('users_table_custom');
            expectLowercaseMax63(name);
        });

        it('should generate snake_case from target name when none is specified', () => {
            const name = s.tableName('SuperLongEntityNameForUsersAndAccounts');
            expect(name).toBe('super_long_entity_name_for_users_and_accounts');
            expectLowercaseMax63(name);
        });
    });

    describe('columnName', () => {
        it('should convert camelCase to snake_case', () => {
            const name = s.columnName('createdAt');
            expect(name).toBe('created_at');
            expectLowercaseMax63(name);
        });

        it('should respect custom name and embedded prefixes', () => {
            const name = s.columnName('createdAt', 'CreatedOn', ['profile', 'social']);
            expect(name).toBe('profile_social_created_on');
            expectLowercaseMax63(name);
        });
    });

    describe('relationName', () => {
        it('should snake_case relation property', () => {
            const rel = s.relationName('accountOwner');
            expect(rel).toBe('account_owner');
            expectLowercaseMax63(rel);
        });
    });

    describe('joinColumnName', () => {
        it('should concat relation + referenced column in snake_case', () => {
            const join = s.joinColumnName('accountOwner', 'id');
            expect(join).toBe('account_owner_id');
            expectLowercaseMax63(join);
        });
    });

    describe('joinTableName', () => {
        it('should produce owner table + owner prop + inverse table in snake_case', () => {
            const jt = s.joinTableName('user', 'role', 'roles', 'ignored');
            expect(jt).toBe('user_roles_role');
            expectLowercaseMax63(jt);
        });
    });

    describe('joinTableColumnName', () => {
        it('should produce table + property (or explicit column) in snake_case', () => {
            const a = s.joinTableColumnName('user_roles_role', 'userId');
            const b = s.joinTableColumnName('user_roles_role', 'ignored', 'roleId');
            expect(a).toBe('user_roles_role_user_id');
            expect(b).toBe('user_roles_role_role_id');
            expectLowercaseMax63(a);
            expectLowercaseMax63(b);
        });
    });

    describe('classTableInheritanceParentColumnName', () => {
        it('should compose parent table + parent id', () => {
            const name = s.classTableInheritanceParentColumnName('user', 'id');
            expect(name).toBe('user_id');
            expectLowercaseMax63(name);
        });
    });

    describe('primaryKeyName', () => {
        it('should be deterministic, prefixed, and safe (string table name)', () => {
            const pk = s.primaryKeyName('user', ['id']);
            expect(pk).toBe('pk_user_id');
            expectLowercaseMax63(pk);
        });

        it('should be deterministic with table object { name }', () => {
            const pk = s.primaryKeyName({ name: 'user' } as any, ['id']);
            expect(pk).toBe('pk_user_id');
            expectLowercaseMax63(pk);
        });
    });

    describe('uniqueConstraintName', () => {
        it('should be deterministic, prefixed, and safe (string table name)', () => {
            const uq = s.uniqueConstraintName('user', ['email', 'tenant_id']);
            expect(uq).toBe('uq_user_email_tenant_id');
            expectLowercaseMax63(uq);
        });

        it('should be deterministic with table object { name }', () => {
            const uq = s.uniqueConstraintName({ name: 'user' } as any, ['email']);
            expect(uq).toBe('uq_user_email');
            expectLowercaseMax63(uq);
        });
    });

    describe('indexName', () => {
        it('should include hash for WHERE and stay <= 63 chars', () => {
            const idx1 = s.indexName('user', ['created_at'], 'created_at IS NOT NULL');
            const idx2 = s.indexName('user', ['created_at'], 'created_at IS NOT NULL');
            const idx3 = s.indexName('user', ['created_at'], "created_at > NOW() - INTERVAL '1 day'");

            expect(idx1).toBe(idx2);
            expect(idx1).not.toBe(idx3);
            expect(idx1.startsWith('idx_user_created_at')).toBe(true);

            expectLowercaseMax63(idx1);
            expectLowercaseMax63(idx3);
        });

        it('should handle very long identifiers with deterministic truncation', () => {
            const veryLongTable = 'RidiculouslyVerboseFeatureTrackingEventAuditLogForCompliancePurposes';
            const veryLongColumn = 'someAbsurdlyLongPropertyNameThatWillSurelyExceedSixtyThreeCharacters';
            const idx = s.indexName(veryLongTable, [veryLongColumn]);

            expectLowercaseMax63(idx);
            const idx2 = s.indexName(veryLongTable, [veryLongColumn]);
            expect(idx2).toBe(idx);
        });

        it('should work with table object { name }', () => {
            const idx = s.indexName({ name: 'user' } as any, ['created_at']);
            expect(idx).toBe('idx_user_created_at');
            expectLowercaseMax63(idx);
        });
    });

    describe('foreignKeyName', () => {
        it('should include tables and columns, snake_case, safe', () => {
            const fk = s.foreignKeyName('user', ['account_id'], 'account', ['id']);
            expect(fk).toBe('fk_user_account_id_account_id');
            expectLowercaseMax63(fk);
        });

        it('should work with table object { name }', () => {
            const fk = s.foreignKeyName({ name: 'user' } as any, ['account_id'], 'account', ['id']);
            expect(fk).toBe('fk_user_account_id_account_id');
            expectLowercaseMax63(fk);
        });

        it('should omit undefined referencedTablePath gracefully', () => {
            const fk = s.foreignKeyName('user', ['tenant_id']);
            expect(fk).toBe('fk_user_tenant_id');
            expectLowercaseMax63(fk);
        });
    });

    describe('checkConstraintName', () => {
        it('should be hashed & safe (string table name)', () => {
            const chk1 = s.checkConstraintName('user', 'age >= 18');
            const chk2 = s.checkConstraintName('user', 'age >= 18');
            const chk3 = s.checkConstraintName('user', 'age >= 21');

            expect(chk1).toBe(chk2);
            expect(chk1).not.toBe(chk3);
            expect(chk1.startsWith('chk_user_')).toBe(true);

            expectLowercaseMax63(chk1);
            expectLowercaseMax63(chk3);
        });

        it('should work with table object { name }', () => {
            const chk = s.checkConstraintName({ name: 'user' } as any, 'age >= 18');
            expect(chk.startsWith('chk_user_')).toBe(true);
            expectLowercaseMax63(chk);
        });
    });

    describe('exclusionConstraintName', () => {
        it('should be hashed & safe', () => {
            const ex1 = s.exclusionConstraintName('booking', 'daterange(start_at,end_at) WITH &&');
            const ex2 = s.exclusionConstraintName('booking', 'daterange(start_at,end_at) WITH &&');

            expect(ex1).toBe(ex2);
            expect(ex1.startsWith('excl_booking_')).toBe(true);
            expectLowercaseMax63(ex1);
        });

        it('should work with table object { name }', () => {
            const ex = s.exclusionConstraintName({ name: 'booking' } as any, 'daterange(start_at,end_at) WITH &&');
            expect(ex.startsWith('excl_booking_')).toBe(true);
            expectLowercaseMax63(ex);
        });
    });
});
